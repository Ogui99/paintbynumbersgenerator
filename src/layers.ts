/**
 * "Couches" mode: watercolour is built up light to dark by repeating the same transparent wash.
 * Instead of one number per colour, each zone gets a mix (letter) and a number of layers: A1, A2, B1...
 *
 * Model: n layers of a transparent wash have n times its optical density. For each hue family we
 * look for the fewest washes whose 1..maxLayers repetitions come close to the lightness wanted.
 * A family that goes from very light to very dark needs more than one dilution of the same colour.
 * Real pigments and papers differ, hence the test strip in the PDF.
 */

import { RGB } from "./common";
import { buildHintGroups, defaultHintCardOptions, rgbToLch } from "./hintcard";

export type Dilution = "light" | "medium" | "strong";

export interface Mix {
    letter: string;
    neutral: boolean;
    dilution: Dilution;
    /** The previous mix made from the same colour, if there is one. */
    sameColourAs: { letter: string; stronger: boolean } | null;
    /** Layer counts used on the map, ascending. */
    layers: number[];
}

export interface LayerPlan {
    mixes: Mix[];
    /** Per colour index: number of layers (0 = bare paper) and mix letter. */
    byColor: Map<number, { letter: string; layers: number }>;
    /** Number of passes needed for the whole painting. */
    passes: number;
    hasPaperWhite: boolean;
}

/** At least this light, and at most this colourful: leave the paper bare. */
const PAPER_L = 90;
const PAPER_C = 12;
/** Cost of asking for one more mix, in squared lightness error. */
const MIX_PENALTY = 200;
/** Cost of a series that starts at 2 layers or more: every zone of that mix needs extra coats. */
const LATE_START_PENALTY = 40;

const densityOfL = (L: number) => Math.max(0.02, -3 * Math.log10((L + 16) / 116));
const lOfDensity = (d: number) => 116 * Math.pow(10, -d / 3) - 16;

/**
 * Best single wash for these lightnesses (light to dark). Layer counts always follow each other
 * (A1, A2, A3): easier to paint than an exact but irregular series.
 */
function fitWash(Ls: number[], maxLayers: number): { cost: number; density: number; layers: number[] } {
    if (Ls.length === 1) { return { cost: 0, density: densityOfL(Ls[0]), layers: [1] }; }
    let best = { cost: Infinity, density: 0, layers: [] as number[] };
    for (let first = 1; first + Ls.length - 1 <= maxLayers; first++) {
        const layers = Ls.map((_, i) => first + i);
        for (let density = 0.02; density < 3; density *= 1.03) {
            let cost = (first - 1) * LATE_START_PENALTY;
            for (let i = 0; i < Ls.length; i++) { cost += (lOfDensity(density * layers[i]) - Ls[i]) ** 2; }
            if (cost < best.cost) { best = { cost, density, layers }; }
        }
    }
    return best;
}

/** Splits a family (light to dark) into consecutive runs, one wash per run, at the lowest total cost. */
function splitFamily(Ls: number[], maxLayers: number) {
    type Run = { start: number; density: number; layers: number[] };
    const best: { cost: number; runs: Run[] }[] = [{ cost: 0, runs: [] }];
    for (let end = 1; end <= Ls.length; end++) {
        best[end] = { cost: Infinity, runs: [] };
        for (let start = Math.max(0, end - maxLayers); start < end; start++) {
            const wash = fitWash(Ls.slice(start, end), maxLayers);
            const cost = best[start].cost + wash.cost + MIX_PENALTY;
            if (cost < best[end].cost) {
                best[end] = { cost, runs: [...best[start].runs, { start, density: wash.density, layers: wash.layers }] };
            }
        }
    }
    return best[Ls.length].runs;
}

/** A, B ... Z, AA, AB ... */
function letterAt(i: number): string {
    return (i >= 26 ? letterAt(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + i % 26);
}

export function buildLayerPlan(colorsByIndex: RGB[], usedIndices: number[], maxLayers: number, neutralChroma: number): LayerPlan {
    const plan: LayerPlan = { mixes: [], byColor: new Map(), passes: 0, hasPaperWhite: false };
    const painted: number[] = [];
    for (const i of usedIndices) {
        const { L, C } = rgbToLch(colorsByIndex[i]);
        if (L >= PAPER_L && C <= PAPER_C) {
            plan.byColor.set(i, { letter: "", layers: 0 });
            plan.hasPaperWhite = true;
        } else {
            painted.push(i);
        }
    }
    const families = buildHintGroups(colorsByIndex, painted, (i) => i, { ...defaultHintCardOptions, neutralChroma });
    for (const family of families) {
        let previous: { letter: string; density: number } | null = null;
        for (const run of splitFamily(family.zones.map((z) => z.L), maxLayers)) {
            const letter = letterAt(plan.mixes.length);
            run.layers.forEach((layers, k) => plan.byColor.set(family.zones[run.start + k].label, { letter, layers }));
            plan.mixes.push({
                letter,
                neutral: family.neutral,
                dilution: run.density < 0.2 ? "light" : run.density < 0.55 ? "medium" : "strong",
                sameColourAs: previous == null ? null
                    : { letter: previous.letter, stronger: run.density > previous.density * 1.1 },
                layers: run.layers,
            });
            plan.passes = Math.max(plan.passes, ...run.layers);
            previous = { letter, density: run.density };
        }
    }
    return plan;
}

/** Text printed in a zone: "A2", or "0" for bare paper. */
export function layerLabel(plan: LayerPlan, colorIndex: number): string {
    const z = plan.byColor.get(colorIndex);
    return z == null ? "" : z.layers === 0 ? "0" : z.letter + z.layers;
}

const DILUTION_TEXT: Record<Dilution, string> = {
    light: "très diluée (beaucoup d’eau)",
    medium: "moyennement diluée",
    strong: "concentrée (peu d’eau)",
};

export const layerIntro = [
    "La lettre indique le mélange, le chiffre le nombre de couches.",
    "Laissez bien sécher entre deux couches.",
];

const list = (items: string[]) => items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + " et " + items[items.length - 1];

/** One line per mix. Says how strong the wash is, never what the colour is. */
export function layerCardLines(plan: LayerPlan): string[] {
    const lines = plan.mixes.map((m) => {
        const what = m.sameColourAs != null
            ? `même couleur que ${m.sameColourAs.letter}, ${m.sameColourAs.stronger ? "mais plus concentrée" : DILUTION_TEXT[m.dilution]}`
            : `${m.neutral ? "une couleur neutre" : "une couleur"}, ${DILUTION_TEXT[m.dilution]}`;
        return `${m.letter}\u00a0: ${what}. Zones ${list(m.layers.map((n) => m.letter + n))}.`.replace(/Zones (\S+)\.$/, "Zone $1.");
    });
    if (plan.hasPaperWhite) { lines.push("0\u00a0: ne pas peindre, garder le blanc du papier."); }
    return lines;
}

/** Zone labels that get paint during a pass (1-based). */
export function passLabels(plan: LayerPlan, pass: number): string[] {
    return plan.mixes.flatMap((m) => m.layers.filter((n) => n >= pass).map((n) => m.letter + n));
}
