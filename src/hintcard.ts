/**
 * Hint card: groups palette colours into families by hue (in CIE LCh) so a painter
 * knows which zones are shades of the same colour, without ever revealing the colours.
 *
 * - Low-chroma colours (greys, near-neutrals) go in their own group.
 * - Chromatic colours are sorted by hue around the colour wheel and split into groups
 *   wherever there is a large hue gap, or when a group would span too wide a hue range.
 * - Each group is sorted by lightness, lightest first.
 */

import { RGB } from "./common";
import { rgb2lab } from "./lib/colorconversion";

export interface HintCardOptions {
    /** Below this LCh chroma a colour counts as neutral (grey / near-neutral). */
    neutralChroma: number;
    /** Start a new group when the hue gap to the previous colour is larger than this (degrees). */
    maxHueGap: number;
    /** Never let one group span more hue than this (degrees). */
    maxGroupSpan: number;
}

export const defaultHintCardOptions: HintCardOptions = {
    neutralChroma: 8,
    maxHueGap: 25,
    maxGroupSpan: 35,
};

export interface HintZone {
    /** Number printed on the map for this colour. */
    label: number;
    L: number;
    C: number;
    h: number;
}

export interface HintGroup {
    neutral: boolean;
    /** Lightest to darkest. */
    zones: HintZone[];
}

export function rgbToLch(rgb: RGB): { L: number; C: number; h: number } {
    const [L, a, b] = rgb2lab(rgb);
    const C = Math.sqrt(a * a + b * b);
    let h = Math.atan2(b, a) * 180 / Math.PI;
    if (h < 0) { h += 360; }
    return { L, C, h };
}

/**
 * @param colorsByIndex palette, indexed by colour index
 * @param usedIndices colour indices that actually appear on the map (others are skipped)
 * @param labelOf maps a colour index to the number printed on the map
 */
export function buildHintGroups(colorsByIndex: RGB[], usedIndices: number[], labelOf: (index: number) => number,
                                options: HintCardOptions = defaultHintCardOptions): HintGroup[] {
    const zones: HintZone[] = usedIndices.map((i) => ({ label: labelOf(i), ...rgbToLch(colorsByIndex[i]) }));

    const neutrals = zones.filter((z) => z.C < options.neutralChroma);
    const chromatic = zones.filter((z) => z.C >= options.neutralChroma).sort((a, b) => a.h - b.h);

    const groups: HintGroup[] = [];

    if (chromatic.length > 0) {
        // Hue is circular: start walking right after the largest gap so no family is split across 0/360.
        let startIdx = 0;
        let largestGap = -1;
        for (let i = 0; i < chromatic.length; i++) {
            const prev = chromatic[(i - 1 + chromatic.length) % chromatic.length];
            const gap = (chromatic[i].h - prev.h + 360) % 360 || (chromatic.length === 1 ? 360 : 0);
            if (gap > largestGap) { largestGap = gap; startIdx = i; }
        }
        const ordered = chromatic.slice(startIdx).concat(chromatic.slice(0, startIdx));

        let current: HintZone[] = [ordered[0]];
        for (let i = 1; i < ordered.length; i++) {
            const gap = (ordered[i].h - ordered[i - 1].h + 360) % 360;
            const span = (ordered[i].h - current[0].h + 360) % 360;
            if (gap > options.maxHueGap || span > options.maxGroupSpan) {
                groups.push({ neutral: false, zones: current });
                current = [];
            }
            current.push(ordered[i]);
        }
        groups.push({ neutral: false, zones: current });
    }

    if (neutrals.length > 0) {
        groups.push({ neutral: true, zones: neutrals });
    }

    for (const g of groups) {
        g.zones.sort((a, b) => b.L - a.L);
    }
    return groups;
}

/** One line of text per group, in French. Never mentions what the colours are. */
export function hintCardLines(groups: HintGroup[]): string[] {
    const colon = "\u00a0:";
    return groups.map((g) => {
        const labels = g.zones.map((z) => z.label).join(", ");
        if (g.zones.length === 1) {
            return g.neutral
                ? `Zone ${labels}${colon} un ton neutre à part`
                : `Zone ${labels}${colon} une couleur à part`;
        }
        return g.neutral
            ? `Zones ${labels}${colon} tons neutres, du plus clair au plus foncé`
            : `Zones ${labels}${colon} même couleur, de la plus claire à la plus foncée`;
    });
}

export const hintCardIntro = [
    "Les zones d’une même ligne sont des nuances d’une même famille de couleur.",
    "Sur chaque ligne, elles vont de la plus claire à la plus foncée.",
    "Les tons neutres sont les gris et les quasi-gris.",
];
