/**
 * 3-page PDF (A3, A4, A5 or square), generated entirely in the browser with jsPDF (vector output):
 *   1. faint outlines only (the sheet to paint on)
 *   2. numbered map (reference)
 *   3. hint card
 * and in layers mode:
 *   4. one small map per pass, the zones to paint shaded
 *   5. test strip
 */

import { jsPDF } from "jspdf";
import { RGB } from "./common";
import { FacetResult, usedColorIndices } from "./facetmanagement";
import { MAP_MARGIN, PAPER_SIZES, PaperFormat } from "./paper";
import { labelSizeDivisor, zoneLabel } from "./guiprocessmanager";
import { MarkerLegendEntry } from "./markers";
import { layerCardLines, layerIntro, LayerPlan, passLabels } from "./layers";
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
    /** Markers used in that preview. Only printed next to it, so the hint card itself gives nothing away. */
    markerLegend: { title: string; entries: MarkerLegendEntry[] } | null;
    /** Label size, % of the largest circle that fits in a facet (same meaning as the on-screen option). */
    labelFontSizePercent: number;
    labelOf: (colorIndex: number) => string;
    /** Layers mode, or null for one number per colour. */
    layerPlan: LayerPlan | null;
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

function drawOutlines(doc: jsPDF, facetResult: FacetResult, scale: number, ox: number, oy: number, color: string, lineWidthMm: number,
                      fillOf?: (colorIndex: number) => string) {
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
        if (fillOf == null) {
            doc.path(ops).stroke();
        } else {
            // Zones inside another one come later in the list, so they are painted over it.
            doc.setFillColor(fillOf(f.color));
            doc.path(ops).fillStroke();
        }
    }
}

function drawLabels(doc: jsPDF, facetResult: FacetResult, scale: number, ox: number, oy: number, color: string, opts: PdfOptions) {
    doc.setTextColor(color);
    doc.setFont("helvetica", "normal");
    for (const f of facetResult.facets) {
        if (f == null || f.borderSegments.length === 0 || f.labelBounds == null) { continue; }
        const text = opts.labelOf(f.color);
        const b = f.labelBounds;
        const boxMm = Math.min(b.width, b.height) * scale;
        const sizeMm = boxMm * (opts.labelFontSizePercent / 100) / labelSizeDivisor(text);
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
        const lines = opts.layerPlan != null ? layerCardLines(opts.layerPlan)
            : hintCardLines(buildHintGroups(colorsByIndex, usedColorIndices(facetResult), (i) => zoneLabel(i),
                { ...defaultHintCardOptions, neutralChroma: opts.neutralChroma }));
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
        for (const l of opts.layerPlan != null ? layerIntro : hintCardIntro) { doc.text(l, MARGIN, y); y += 5; }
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
            const legendH = opts.markerLegend == null ? 0 : markerLegendHeight(doc, opts.markerLegend.entries);
            const minHeight = 70 + legendH;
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
            const availH = pageH - MARGIN - footerSpace - imgTop - legendH;
            const c = opts.finalPreview;
            const k = Math.min(availW / c.width, availH / c.height);
            const w = c.width * k, h = c.height * k;
            const x = (pageW - w) / 2;
            // JPEG keeps the PDF small; quality 0.88 is visually indistinguishable at print size.
            doc.addImage(c.toDataURL("image/jpeg", 0.88), "JPEG", x, imgTop, w, h, undefined, "FAST");
            doc.setDrawColor("#cccccc");
            doc.setLineWidth(0.2);
            doc.rect(x, imgTop, w, h, "S");
            if (opts.markerLegend != null) { drawMarkerLegend(doc, opts.markerLegend, imgTop + h); }
        }
        addFooter(doc);
    }

    if (opts.layerPlan != null && opts.layerPlan.passes > 0) {
        doc.addPage(format, "portrait");
        drawPassGuide(doc, facetResult, opts.layerPlan);
        doc.addPage(format, "portrait");
        drawTestStrip(doc, opts.layerPlan);
    }

    return doc;
}

/** Page title and a short explanation. Returns the y where the content can start. */
function pageHeading(doc: jsPDF, title: string, text: string): number {
    let y = MARGIN + 6;
    doc.setTextColor("#1b5e20");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.text(title, MARGIN, y);
    y += 7;
    doc.setTextColor("#444444");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    const wrapped = doc.splitTextToSize(text, doc.internal.pageSize.getWidth() - 2 * MARGIN) as string[];
    doc.text(wrapped, MARGIN, y);
    return y + wrapped.length * 4.5 + 2;
}

/** One small map per pass: the zones that get a layer are grey, the others stay white. */
function drawPassGuide(doc: jsPDF, facetResult: FacetResult, plan: LayerPlan) {
    const top = pageHeading(doc, "Guide des passages",
        "À chaque passage, posez une couche sur les zones grises, avec le mélange indiqué par la lettre sur la carte. Laissez sécher avant le passage suivant.");
    const gap = 6;
    const captionH = 14;
    const availW = doc.internal.pageSize.getWidth() - 2 * MARGIN;
    const availH = doc.internal.pageSize.getHeight() - MARGIN - top;
    // one or two columns, whichever gives the larger maps
    const layout = [1, 2].map((cols) => {
        const rows = Math.ceil(plan.passes / cols);
        const cellW = (availW - (cols - 1) * gap) / cols;
        const cellH = (availH - (rows - 1) * gap) / rows;
        return { cols, cellW, cellH, scale: Math.min(cellW / facetResult.width, (cellH - captionH) / facetResult.height) };
    }).reduce((a, b) => b.scale > a.scale ? b : a);
    const { cols, cellW, cellH, scale } = layout;
    for (let pass = 1; pass <= plan.passes; pass++) {
        const x = MARGIN + ((pass - 1) % cols) * (cellW + gap);
        const y = top + Math.floor((pass - 1) / cols) * (cellH + gap);
        doc.setTextColor("#111111");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(11);
        doc.text(`Passage ${pass}`, x, y + 4);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.text((doc.splitTextToSize(passLabels(plan, pass).join(", "), cellW) as string[]).slice(0, 2), x, y + 8);
        drawOutlines(doc, facetResult, scale, x, y + captionH, "#8a8a8a", 0.08,
            (c) => (plan.byColor.get(c)?.layers ?? 0) >= pass ? "#bdbdbd" : "#ffffff");
    }
}

/** Empty boxes to try every mix with 1..n layers on the real paper. */
function drawTestStrip(doc: jsPDF, plan: LayerPlan) {
    const top = pageHeading(doc, "Bande de test",
        "Imprimez cette page sur votre papier aquarelle. Posez 1 couche dans la première case, 2 dans la deuxième, etc., en laissant sécher entre chaque. "
        + "Si les cases d’une ligne se ressemblent trop, ajoutez du pigment au mélange ; si la dernière est trop sombre, ajoutez de l’eau.") + 8;
    const labelW = 12;
    const gap = 3;
    const availW = doc.internal.pageSize.getWidth() - 2 * MARGIN - labelW;
    const availH = doc.internal.pageSize.getHeight() - MARGIN - top;
    const boxW = (availW - (plan.passes - 1) * gap) / plan.passes;
    const boxH = Math.min(24, (availH - (plan.mixes.length - 1) * gap) / plan.mixes.length);
    doc.setDrawColor("#aaaaaa");
    doc.setLineWidth(0.2);
    doc.setFontSize(9);
    doc.setTextColor("#444444");
    for (let n = 1; n <= plan.passes; n++) {
        doc.text(n === 1 ? "1 couche" : `${n} couches`, MARGIN + labelW + (n - 1) * (boxW + gap), top - 2);
    }
    plan.mixes.forEach((m, row) => {
        const y = top + row * (boxH + gap);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.text(m.letter, MARGIN, y + boxH / 2, { baseline: "middle" });
        for (let n = 1; n <= Math.max(...m.layers); n++) {
            doc.rect(MARGIN + labelW + (n - 1) * (boxW + gap), y, boxW, boxH, "S");
        }
    });
}

const LEGEND_ROW = 8;
const legendColumns = (doc: jsPDF) => Math.max(2, Math.floor((doc.internal.pageSize.getWidth() - 2 * MARGIN) / 45));

function markerLegendHeight(doc: jsPDF, entries: MarkerLegendEntry[]): number {
    return 9 + Math.ceil(entries.length / legendColumns(doc)) * LEGEND_ROW;
}

function drawMarkerLegend(doc: jsPDF, legend: { title: string; entries: MarkerLegendEntry[] }, top: number) {
    const cols = legendColumns(doc);
    const colW = (doc.internal.pageSize.getWidth() - 2 * MARGIN) / cols;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor("#444444");
    doc.text(`Feutres de l’exemple : ${legend.title}. Références les plus proches, à titre indicatif.`, MARGIN, top + 5);
    legend.entries.forEach((m, i) => {
        const x = MARGIN + (i % cols) * colW;
        const y = top + 8 + Math.floor(i / cols) * LEGEND_ROW;
        doc.setFillColor(m.rgb[0], m.rgb[1], m.rgb[2]);
        doc.setDrawColor("#999999");
        doc.setLineWidth(0.1);
        doc.rect(x, y, 6, 6, "FD");
        doc.setTextColor("#111111");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text(`${m.code} ${m.name}`.trim(), x + 7.5, y + 2.5);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        const zones = (m.zones.length > 1 ? "Zones " : "Zone ") + m.zones.join(", ");
        doc.text((doc.splitTextToSize(zones, colW - 9) as string[])[0], x + 7.5, y + 5.6);
    });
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
