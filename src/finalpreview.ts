/**
 * Preview of the finished painting: every zone filled with its palette colour.
 * Optional watercolour look: paper tone, slightly translucent washes, darker pooled
 * edges, faint pencil lines showing through and a light paper grain.
 */

import { RGB } from "./common";
import { FacetResult } from "./facetmanagement";

export interface FinalPreviewOptions {
    /** Output pixels per source pixel. */
    scale: number;
    watercolour: boolean;
    /** Pencil line colour that shows through the paint in watercolour mode, e.g. "#BBBBBB". */
    lineColor: string;
}

const PAPER = "#fbf8f1";

function facetPath(points: { x: number; y: number }[], scale: number): Path2D {
    const p = new Path2D();
    p.moveTo(points[0].x * scale, points[0].y * scale);
    // same quadratic smoothing as the SVG output
    for (let i = 1; i < points.length; i++) {
        const mx = (points[i].x + points[i - 1].x) / 2;
        const my = (points[i].y + points[i - 1].y) / 2;
        p.quadraticCurveTo(mx * scale, my * scale, points[i].x * scale, points[i].y * scale);
    }
    p.closePath();
    return p;
}

const rgba = (c: RGB, a: number, k = 1) =>
    `rgba(${Math.round(c[0] * k)},${Math.round(c[1] * k)},${Math.round(c[2] * k)},${a})`;

export function renderFinalPreview(canvas: HTMLCanvasElement, facetResult: FacetResult, colorsByIndex: RGB[], opts: FinalPreviewOptions) {
    const s = opts.scale;
    canvas.width = Math.round(facetResult.width * s);
    canvas.height = Math.round(facetResult.height * s);
    const ctx = canvas.getContext("2d")!;
    ctx.lineJoin = "round";

    const shapes: { path: Path2D; color: RGB }[] = [];
    for (const f of facetResult.facets) {
        if (f == null || f.borderSegments.length === 0) { continue; }
        const pts = f.getFullPathFromBorderSegments(false);
        if (pts.length < 2) { continue; }
        shapes.push({ path: facetPath(pts, s), color: colorsByIndex[f.color] });
    }

    if (!opts.watercolour) {
        // Clean, flat result. Stroking with the fill colour closes hairline gaps between zones.
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.lineWidth = Math.max(1, s);
        for (const sh of shapes) {
            ctx.fillStyle = rgba(sh.color, 1);
            ctx.strokeStyle = rgba(sh.color, 1);
            ctx.fill(sh.path);
            ctx.stroke(sh.path);
        }
        return;
    }

    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 1. washes
    ctx.lineWidth = Math.max(1, s);
    for (const sh of shapes) {
        ctx.fillStyle = rgba(sh.color, 0.9);
        ctx.strokeStyle = rgba(sh.color, 0.9);
        ctx.fill(sh.path);
        ctx.stroke(sh.path);
    }

    // 2. pigment pooling at the edges, drawn inside each zone only
    ctx.lineWidth = Math.max(1.5, 1.6 * s);
    for (const sh of shapes) {
        ctx.save();
        ctx.clip(sh.path);
        ctx.strokeStyle = rgba(sh.color, 0.35, 0.82);
        ctx.stroke(sh.path);
        ctx.restore();
    }

    // 3. faint pencil lines still visible under the paint
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = opts.lineColor;
    ctx.lineWidth = Math.max(0.6, 0.35 * s);
    for (const sh of shapes) { ctx.stroke(sh.path); }
    ctx.globalAlpha = 1;

    // 4. paper grain (deterministic, so the preview does not flicker between renders)
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    let seed = 12345;
    for (let i = 0; i < d.length; i += 4) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        const n = ((seed >> 16) % 13) - 6;
        d[i] = Math.max(0, Math.min(255, d[i] + n));
        d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
        d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
}
