/**
 * 3-page PDF (A3, A4, A5 or square), generated entirely in the browser with jsPDF (vector output):
 *   1. faint outlines only (the sheet to paint on)
 *   2. numbered map (reference)
 *   3. hint card
 */

import { jsPDF } from "jspdf";
import { RGB } from "./common";
import { FacetResult, usedColorIndices } from "./facetmanagement";
import { MAP_MARGIN, PAPER_SIZES, PaperFormat } from "./paper";
import { buildHintGroups, defaultHintCardOptions, hintCardIntro, hintCardLines } from "./hintcard";

export interface PdfOptions {
    /** Paper size of every page. */
    paper: PaperFormat;
    /** Outline colour for page 1, e.g. "#BBBBBB". */
    faintColor: string;
    /** Line and number colour for page 2. */
    mapLineColor: string;
    mapLabelColor: string;
    /** If given, the finished-painting preview is added under the hint card. */
    finalPreview?: HTMLCanvasElement | null;
    /** Label size, % of the largest circle that fits in a facet (same meaning as the on-screen option). */
    labelFontSizePercent: number;
    labelOf: (colorIndex: number) => number;
    /** LCh chroma below which a colour counts as a grey / near-neutral on the hint card. */
    neutralChroma: number;
}

const MARGIN = 12; // mm, hint card page
const PT_PER_MM = 72 / 25.4;

/** Largest size that fits inside the print margins, centred on the page, aspect ratio kept. */
function fitImage(doc: jsPDF, w: number, h: number) {
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    const availW = pageW - 2 * MAP_MARGIN;
    const availH = pageH - 2 * MAP_MARGIN;
    const scale = Math.min(availW / w, availH / h);
    return {
        scale,
        offsetX: (pageW - w * scale) / 2,
        offsetY: (pageH - h * scale) / 2,
    };
}

function drawOutlines(doc: jsPDF, facetResult: FacetResult, scale: number, ox: number, oy: number, color: string, lineWidthMm: number) {
    doc.setDrawColor(color);
    doc.setLineWidth(lineWidthMm);
    doc.setLineJoin("round");
    // Round to 0.01 mm: plenty for print, and keeps the file small.
    const R = (v: number) => Math.round(v * 100) / 100;
    const X = (x: number) => R(ox + x * scale);
    const Y = (y: number) => R(oy + y * scale);
    for (const f of facetResult.facets) {
        if (f == null || f.borderSegments.length === 0) { continue; }
        const path = f.getFullPathFromBorderSegments(false);
        if (path.length < 2) { continue; }
        const ops: { op: string; c: number[] }[] = [{ op: "m", c: [X(path[0].x), Y(path[0].y)] }];
        // Same quadratic smoothing as the SVG output, written as the equivalent cubic curves.
        for (let i = 1; i < path.length; i++) {
            const x0 = path[i - 1].x, y0 = path[i - 1].y;
            const qx = (path[i].x + x0) / 2, qy = (path[i].y + y0) / 2;
            const x1 = path[i].x, y1 = path[i].y;
            ops.push({ op: "c", c: [
                X(x0 + 2 / 3 * (qx - x0)), Y(y0 + 2 / 3 * (qy - y0)),
                X(x1 + 2 / 3 * (qx - x1)), Y(y1 + 2 / 3 * (qy - y1)),
                X(x1), Y(y1),
            ] });
        }
        ops.push({ op: "h", c: [] });
        doc.path(ops).stroke();
    }
}

function drawLabels(doc: jsPDF, facetResult: FacetResult, scale: number, ox: number, oy: number, color: string, opts: PdfOptions) {
    doc.setTextColor(color);
    doc.setFont("helvetica", "normal");
    for (const f of facetResult.facets) {
        if (f == null || f.borderSegments.length === 0 || f.labelBounds == null) { continue; }
        const text = opts.labelOf(f.color) + "";
        const b = f.labelBounds;
        const boxMm = Math.min(b.width, b.height) * scale;
        const sizeMm = boxMm * (opts.labelFontSizePercent / 100) / text.length;
        if (sizeMm <= 0) { continue; }
        doc.setFontSize(Math.max(2.5, sizeMm * PT_PER_MM));
        doc.text(text, ox + (b.minX + b.width / 2) * scale, oy + (b.minY + b.height / 2) * scale,
            { align: "center", baseline: "middle" });
    }
}

export function buildPdf(facetResult: FacetResult, colorsByIndex: RGB[], opts: PdfOptions): jsPDF {
    const w = facetResult.width;
    const h = facetResult.height;
    const orientation = w > h ? "landscape" : "portrait";
    const size = PAPER_SIZES[opts.paper];
    const format = [size.width, size.height];
    const doc = new jsPDF({ unit: "mm", format, orientation, compress: true, floatPrecision: 2 });

    // Page 1: faint outlines only
    {
        const { scale, offsetX, offsetY } = fitImage(doc, w, h);
        drawOutlines(doc, facetResult, scale, offsetX, offsetY, opts.faintColor, 0.2);
    }

    // Page 2: numbered map
    doc.addPage(format, orientation);
    {
        // No caption: like page 1, this page can be painted on directly.
        const { scale, offsetX, offsetY } = fitImage(doc, w, h);
        drawOutlines(doc, facetResult, scale, offsetX, offsetY, opts.mapLineColor, 0.2);
        drawLabels(doc, facetResult, scale, offsetX, offsetY, opts.mapLabelColor, opts);
    }

    // Page 3: hint card
    doc.addPage(format, "portrait");
    {
        const groups = buildHintGroups(colorsByIndex, usedColorIndices(facetResult), opts.labelOf,
            { ...defaultHintCardOptions, neutralChroma: opts.neutralChroma });
        const lines = hintCardLines(groups);
        const pageW = doc.internal.pageSize.getWidth();
        const pageH = doc.internal.pageSize.getHeight();
        let y = MARGIN + 10;
        doc.setTextColor("#1b5e20");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(22);
        doc.text("Carte d’indices", MARGIN, y);
        y += 10;
        doc.setTextColor("#444444");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(10);
        for (const l of hintCardIntro) { doc.text(l, MARGIN, y); y += 5; }
        y += 6;
        doc.setTextColor("#111111");
        doc.setFontSize(13);
        for (const line of lines) {
            const wrapped = doc.splitTextToSize(line, pageW - 2 * MARGIN - 6) as string[];
            if (y + wrapped.length * 7 > pageH - MARGIN - 10) {
                doc.addPage(format, "portrait");
                y = MARGIN + 10;
            }
            doc.setFillColor("#2e7d32");
            doc.circle(MARGIN + 1.5, y - 1.5, 1.2, "F");
            doc.text(wrapped, MARGIN + 6, y);
            y += wrapped.length * 6 + 3;
        }

        if (opts.finalPreview != null && opts.finalPreview.width > 0) {
            const footerSpace = 14;
            const minHeight = 70;
            let top = y + 6;
            if (pageH - MARGIN - footerSpace - (top + 8) < minHeight) {
                addFooter(doc);
                doc.addPage(format, "portrait");
                top = MARGIN + 6;
            }
            doc.setTextColor("#1b5e20");
            doc.setFont("helvetica", "bold");
            doc.setFontSize(13);
            doc.text("Aperçu du résultat final", MARGIN, top);
            const imgTop = top + 5;
            const availW = pageW - 2 * MARGIN;
            const availH = pageH - MARGIN - footerSpace - imgTop;
            const c = opts.finalPreview;
            const k = Math.min(availW / c.width, availH / c.height);
            const w = c.width * k, h = c.height * k;
            const x = (pageW - w) / 2;
            // JPEG keeps the PDF small; quality 0.88 is visually indistinguishable at print size.
            doc.addImage(c.toDataURL("image/jpeg", 0.88), "JPEG", x, imgTop, w, h, undefined, "FAST");
            doc.setDrawColor("#cccccc");
            doc.setLineWidth(0.2);
            doc.rect(x, imgTop, w, h, "S");
        }
        addFooter(doc);
    }

    return doc;
}

function addFooter(doc: jsPDF) {
    const pageW = doc.internal.pageSize.getWidth();
    const pageH = doc.internal.pageSize.getHeight();
    {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor("#999999");
        const footer = doc.splitTextToSize("Créé avec une version modifiée du Paint by numbers generator de drake7707 (licence MIT). "
            + "Généré dans votre navigateur, rien n’a été envoyé.", pageW - 2 * MARGIN) as string[];
        doc.text(footer, MARGIN, pageH - MARGIN - (footer.length - 1) * 3.5);
    }
}
