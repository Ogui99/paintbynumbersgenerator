/**
 * Paper sizes offered for the PDF and for "Remplir la feuille".
 * Sizes are in mm, portrait (width <= height).
 */

export type PaperFormat = "a3" | "a4" | "a5" | "square";

export interface PaperSize {
    label: string;
    width: number;
    height: number;
}

export const PAPER_SIZES: Record<PaperFormat, PaperSize> = {
    a3: { label: "A3", width: 297, height: 420 },
    a4: { label: "A4", width: 210, height: 297 },
    a5: { label: "A5", width: 148, height: 210 },
    // 21 x 21 cm: the width of an A4 sheet, so it prints on any home printer and is trimmed to a square.
    square: { label: "carré", width: 210, height: 210 },
};

/** Print margin on the drawing pages, every side, in mm. */
export const MAP_MARGIN = 10;

export function isPaperFormat(v: unknown): v is PaperFormat {
    return typeof v === "string" && v in PAPER_SIZES;
}

/**
 * Printable area (inside MAP_MARGIN) as width / height, in the orientation that suits
 * an image that is wider than tall (landscape) or not.
 */
export function printableRatio(format: PaperFormat, landscape: boolean): number {
    const p = PAPER_SIZES[format];
    const r = (p.width - 2 * MAP_MARGIN) / (p.height - 2 * MAP_MARGIN);
    return landscape ? 1 / r : r;
}
