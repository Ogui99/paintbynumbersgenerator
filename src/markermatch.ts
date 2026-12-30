/** Finds the closest real marker for each palette colour. */

import { RGB } from "./common";
import { rgb2lab } from "./lib/colorconversion";
import { Marker } from "./markers";

export interface MarkerMatch {
    marker: Marker;
    /** Perceived difference with the colour wanted (CIEDE2000). Under 5 is close, over 10 is clearly another colour. */
    deltaE: number;
}

/** CIEDE2000 colour difference: unlike a plain Lab distance it also behaves for dark and greyish colours. */
export function deltaE2000(a: number[], b: number[]): number {
    const rad = Math.PI / 180;
    const [L1, a1, b1] = a, [L2, a2, b2] = b;
    const cMean7 = Math.pow((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, 7);
    const G = 0.5 * (1 - Math.sqrt(cMean7 / (cMean7 + 25 ** 7)));
    const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G);
    const C1 = Math.hypot(ap1, b1), C2 = Math.hypot(ap2, b2);
    const hue = (y: number, x: number) => x === 0 && y === 0 ? 0 : (Math.atan2(y, x) / rad + 360) % 360;
    const h1 = hue(b1, ap1), h2 = hue(b2, ap2);
    let dh = 0;
    let hMean = h1 + h2;
    if (C1 * C2 !== 0) {
        dh = h2 - h1;
        if (dh > 180) { dh -= 360; } else if (dh < -180) { dh += 360; }
        hMean = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : (h1 + h2 + (h1 + h2 < 360 ? 360 : -360)) / 2;
    }
    const dL = L2 - L1, dC = C2 - C1;
    const dH = 2 * Math.sqrt(C1 * C2) * Math.sin(dh / 2 * rad);
    const L50 = ((L1 + L2) / 2 - 50) ** 2;
    const C = (C1 + C2) / 2;
    const T = 1 - 0.17 * Math.cos((hMean - 30) * rad) + 0.24 * Math.cos(2 * hMean * rad)
        + 0.32 * Math.cos((3 * hMean + 6) * rad) - 0.2 * Math.cos((4 * hMean - 63) * rad);
    const SL = 1 + 0.015 * L50 / Math.sqrt(20 + L50);
    const SC = 1 + 0.045 * C;
    const SH = 1 + 0.015 * C * T;
    const RT = -2 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hMean - 275) / 25) ** 2)) * rad);
    return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

/** Cost of giving two colours the same marker, in squared deltaE: use a neighbour only if it is nearly as good. */
const SHARED_PENALTY = 60;

/**
 * Marker ranges have next to nothing between dark brown and black, so the dark half of many photos
 * would end up as one black blob. Like a painter would, spread the lightnesses out a little (halfway
 * to evenly spaced), within what the markers can do. The order from light to dark does not change.
 */
function spreadLightness(labs: number[][], markerLabs: number[][]): number[][] {
    if (labs.length < 3) { return labs; }
    const order = labs.map((_, i) => i).sort((a, b) => labs[a][0] - labs[b][0]);
    const low = Math.min(...markerLabs.map((l) => l[0]));
    const high = Math.max(low, labs[order[order.length - 1]][0]);
    const out = labs.map((l) => [...l]);
    order.forEach((i, rank) => {
        const even = low + (high - low) * rank / (labs.length - 1);
        // never darken: only the crowded dark end needs help
        out[i][0] = Math.max(labs[i][0], (labs[i][0] + even) / 2);
    });
    return out;
}

/**
 * One marker per colour. Different colours get different markers when a good alternative exists, so
 * details stay visible; otherwise they share one rather than taking a wrong colour.
 */
export function matchMarkers(colors: RGB[], markers: Marker[]): MarkerMatch[] {
    const labs = markers.map((m) => rgb2lab(m.rgb));
    const wanted = colors.map((c) => rgb2lab(c));
    const dist = spreadLightness(wanted, labs).map((c) => labs.map((m) => deltaE2000(c, m)));
    const pick = dist.map((d) => d.indexOf(Math.min(...d)));
    const uses = markers.map(() => 0);
    pick.forEach((m) => uses[m]++);
    const cost = (i: number, m: number) => dist[i][m] ** 2;

    // Improve one colour at a time, or swap two, until nothing gets better. Each step lowers the total, so it ends.
    for (let improved = true; improved;) {
        improved = false;
        for (let i = 0; i < pick.length; i++) {
            for (let m = 0; m < markers.length; m++) {
                const from = pick[i];
                if (m === from) { continue; }
                const change = cost(i, m) - cost(i, from)
                    + (uses[m] > 0 ? SHARED_PENALTY : 0) - (uses[from] > 1 ? SHARED_PENALTY : 0);
                if (change < -1e-9) { uses[from]--; uses[m]++; pick[i] = m; improved = true; }
            }
            for (let j = i + 1; j < pick.length; j++) {
                const a = pick[i], b = pick[j];
                if (cost(i, b) + cost(j, a) - cost(i, a) - cost(j, b) < -1e-9) { pick[i] = b; pick[j] = a; improved = true; }
            }
        }
    }
    return pick.map((m, i) => ({ marker: markers[m], deltaE: deltaE2000(wanted[i], labs[m]) }));
}
