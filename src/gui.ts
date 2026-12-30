/**
 * Module that provides function the GUI uses and updates the DOM accordingly
 */

import { PaperFormat, PAPER_SIZES, isPaperFormat, printableRatio } from "./paper";
import $ from "jquery";
import { Tooltip } from "@materializecss/materialize";
import { saveSvgAsPng } from "save-svg-as-png";
import { CancellationToken, IMap, RGB } from "./common";
import { GUIProcessManager, ProcessResult, zoneLabel } from "./guiprocessmanager";
import { buildHintGroups, defaultHintCardOptions, hintCardLines } from "./hintcard";
import { buildLayerPlan, layerCardLines, layerIntro, layerLabel, LayerPlan, passLabels } from "./layers";
import { MarkerMatch, matchMarkers } from "./markermatch";
import { isMarkerSetId, MARKER_SETS, MarkerLegendEntry, MarkerSetId } from "./markers";
import { renderFinalPreview } from "./finalpreview";
import { usedColorIndices } from "./facetmanagement";
import { ClusteringColorSpace, Settings } from "./settings";



let processResult: ProcessResult | null = null;
let cancellationToken: CancellationToken = new CancellationToken();

const timers: IMap<Date> = {};
export function time(name: string) {
    console.time(name);
    timers[name] = new Date();
}

export function timeEnd(name: string) {
    console.timeEnd(name);
    const ms = new Date().getTime() - timers[name].getTime();
    log(name + ": " + ms + "ms");
    delete timers[name];
}

export function log(str: string) {
    $("#log").append("<br/><span>" + str + "</span>");
}

export function parseSettings(): Settings {
    const settings = new Settings();

    if ($("#optColorSpaceRGB").prop("checked")) {
        settings.kMeansClusteringColorSpace = ClusteringColorSpace.RGB;
    } else if ($("#optColorSpaceHSL").prop("checked")) {
        settings.kMeansClusteringColorSpace = ClusteringColorSpace.HSL;
    } else if ($("#optColorSpaceLAB").prop("checked")) {
        settings.kMeansClusteringColorSpace = ClusteringColorSpace.LAB;
    }

    if ($("#optFacetRemovalLargestToSmallest").prop("checked")) {
        settings.removeFacetsFromLargeToSmall = true;
    } else {
        settings.removeFacetsFromLargeToSmall = false;
    }

    settings.randomSeed = parseInt($("#txtRandomSeed").val() + "");
    settings.kMeansNrOfClusters = parseInt($("#txtNrOfClusters").val() + "");
    settings.kMeansMinDeltaDifference = parseFloat($("#txtClusterPrecision").val() + "");

    settings.removeFacetsSmallerThanNrOfPoints = parseInt($("#txtRemoveFacetsSmallerThan").val() + "");
    settings.maximumNumberOfFacets = parseInt($("#txtMaximumNumberOfFacets").val() + "");

    settings.nrOfTimesToHalveBorderSegments = parseInt($("#txtNrOfTimesToHalveBorderSegments").val() + "");

    settings.narrowPixelStripCleanupRuns = parseInt($("#txtNarrowPixelStripCleanupRuns").val() + "");

    settings.smoothBeforeClustering = $("#chkSmooth").prop("checked");
    settings.keepContrastingDetails = $("#chkKeepDetails").prop("checked");

    settings.resizeImageIfTooLarge = $("#chkResizeImage").prop("checked");
    settings.resizeImageWidth = parseInt($("#txtResizeWidth").val() + "");
    settings.resizeImageHeight = parseInt($("#txtResizeHeight").val() + "");

    const restrictedColorLines = ($("#txtKMeansColorRestrictions").val() + "").split("\n");
    for (const line of restrictedColorLines) {
        const tline = line.trim();
        if (tline.indexOf("//") === 0) {
            // comment, skip
        } else {
            const rgbparts = tline.split(",");
            if (rgbparts.length === 3) {
                let red = parseInt(rgbparts[0]);
                let green = parseInt(rgbparts[1]);
                let blue = parseInt(rgbparts[2]);
                if (red < 0) red = 0;
                if (red > 255) red = 255;
                if (green < 0) green = 0;
                if (green > 255) green = 255;
                if (blue < 0) blue = 0;
                if (blue > 255) blue = 255;

                if (!isNaN(red) && !isNaN(green) && !isNaN(blue)) {
                    settings.kMeansColorRestrictions.push([red, green, blue]);
                }
            }
        }
    }

    return settings;
}

// ---------- progress (one overall bar driven by the original per-step bars) ----------

const STEP_IDS = ["statusKMeans", "statusFacetBuilding", "statusFacetReduction", "statusFacetBorderPath",
    "statusFacetBorderSegmentation", "statusFacetLabelPlacement", "statusSVGGenerate"];

function refreshOverallProgress() {
    let total = 0;
    let label = "Préparation…";
    STEP_IDS.forEach((id) => {
        const el = document.getElementById(id)!;
        const status = el.closest(".status") as HTMLElement;
        const w = status.classList.contains("complete") ? 100 : (parseFloat(el.style.width) || 0);
        total += Math.min(100, w) / STEP_IDS.length;
        if (status.classList.contains("active")) { label = status.dataset.label + "…"; }
    });
    const pct = Math.round(total);
    $("#progressOverall").css("width", pct + "%");
    $("#progressPct").text(pct + "\u00a0%");
    $("#progressLabel").text(label);
}

let progressObserver: MutationObserver | null = null;
function watchProgress() {
    if (progressObserver == null) {
        progressObserver = new MutationObserver(() => refreshOverallProgress());
        progressObserver.observe(document.querySelector(".status-row")!, { attributes: true, subtree: true, attributeFilter: ["style", "class"] });
    }
    $(".status-row .determinate").css("width", "0%");
    $(".status").removeClass("complete active");
    refreshOverallProgress();
}

function setBusy(busy: boolean) {
    const btn = $("#btnProcess");
    btn.prop("disabled", busy).toggleClass("is-busy", busy);
    btn.find(".material-icons").text(busy ? "autorenew" : "brush");
    btn.find(".btn-label").text(busy ? "Création en cours…" : (hasResult() ? "Recréer ma feuille" : "Créer ma feuille"));
    $("#progressPanel").prop("hidden", !busy);
}

export async function process() {
    const started = performance.now();
    try {
        const settings: Settings = parseSettings();
        prepareInputCanvas();
        // cancel old process & create new
        cancellationToken.isCancelled = true;
        cancellationToken = new CancellationToken();
        watchProgress();
        setBusy(true);
        $("#presetNote").text("");
        if (window.matchMedia("(max-width: 900px)").matches) {
            document.getElementById("resultPanel")!.scrollIntoView({ behavior: "smooth" });
        }
        processResult = await GUIProcessManager.process(settings, cancellationToken);
        await updateOutput();
        $("#emptyState").prop("hidden", true);
        $("#views").prop("hidden", false);
        const secs = ((performance.now() - started) / 1000).toFixed(1).replace(".", ",");
        const zones = processResult.facetResult.facets.filter((f) => f != null && f.borderSegments.length > 0).length;
        $("#presetNote").text(`Terminé en ${secs}\u00a0s · ${zones} zones · ${usedColorIndices(processResult.facetResult).length} couleurs`);
    } catch (e: any) {
        log("Error: " + e.message + " at " + e.stack);
        $("#presetNote").text("Une erreur est survenue. Essayez avec une autre photo ou d’autres réglages.");
    } finally {
        setBusy(false);
    }
}

export async function updateOutput() {

    if (processResult != null) {
        const showLabels = $("#chkShowLabels").prop("checked");
        const fill = $("#chkFillFacets").prop("checked");
        const stroke = $("#chkShowBorders").prop("checked");

        const sizeMultiplier = parseInt($("#txtSizeMultiplier").val() + "");
        const fontSize = parseInt($("#txtLabelFontSize").val() + "");

        const lineColor = lineGreyHex();
        const fontColor = lineColor;

        $("#statusSVGGenerate").css("width", "0%");

        $(".status.SVGGenerate").removeClass("complete");
        $(".status.SVGGenerate").addClass("active");

        const svg = await GUIProcessManager.createSVG(processResult.facetResult, processResult.colorsByIndex, sizeMultiplier, fill, stroke, showLabels, fontSize, fontColor, (progress) => {
            if (cancellationToken.isCancelled) { throw new Error("Cancelled"); }
            $("#statusSVGGenerate").css("width", Math.round(progress * 100) + "%");
        }, lineColor, currentLabelOf());
        $("#svgContainer").empty().append(svg);
        renderHintCard();
        renderFinal();
        $(".status").removeClass("active");
        $(".status.SVGGenerate").addClass("complete");
    }
}

function createPaletteHtml(colorsByIndex: RGB[]) {
    const labelOf = currentLabelOf();
    let html = "";
    for (let c: number = 0; c < colorsByIndex.length; c++) {
        const label = labelOf(c);
        if (label === "") { continue; } // colour that ended up in no zone
        const style = "background-color: " + `rgb(${colorsByIndex[c][0]},${colorsByIndex[c][1]},${colorsByIndex[c][2]})`;
        html += `<div class="color" class="tooltipped" style="${style}" data-tooltip="${colorsByIndex[c][0]},${colorsByIndex[c][1]},${colorsByIndex[c][2]}">${label}</div>`;
    }
    return $(html);
}

export function downloadPalettePng() {
    if (processResult == null) { return; }
    const markers = currentMarkers();
    const colorsByIndex: RGB[] = exampleColors(markers);
    const labelOf = currentLabelOf();

    const canvas = document.createElement("canvas");

    const nrOfItemsPerRow = 10;
    const nrRows = Math.ceil(colorsByIndex.length / nrOfItemsPerRow);
    const margin = 10;
    const cellWidth = 80;
    const cellHeight = 70;

    canvas.width = margin + nrOfItemsPerRow * (cellWidth + margin);
    canvas.height = margin + nrRows * (cellHeight + margin);
    const ctx = canvas.getContext("2d")!;
    ctx.translate(0.5, 0.5);

    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < colorsByIndex.length; i++) {
        const color = colorsByIndex[i];

        const x = margin + (i % nrOfItemsPerRow) * (cellWidth + margin);
        const y = margin + Math.floor(i / nrOfItemsPerRow) * (cellHeight + margin);

        ctx.fillStyle = `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
        ctx.fillRect(x, y, cellWidth, cellHeight - 20);
        ctx.strokeStyle = "#888";
        ctx.strokeRect(x, y, cellWidth, cellHeight - 20);

        const nrText = labelOf(i);
        ctx.fillStyle = "black";
        ctx.strokeStyle = "#CCC";
        ctx.font = "20px Tahoma";
        const nrTextSize = ctx.measureText(nrText);
        ctx.lineWidth = 2;
        ctx.strokeText(nrText, x + cellWidth / 2 - nrTextSize.width / 2, y + cellHeight / 2 - 5);
        ctx.fillText(nrText, x + cellWidth / 2 - nrTextSize.width / 2, y + cellHeight / 2 - 5);
        ctx.lineWidth = 1;

        ctx.font = "10px Tahoma";
        const rgbText = markers?.get(i)?.marker.code ?? "RVB : " + Math.floor(color[0]) + "," + Math.floor(color[1]) + "," + Math.floor(color[2]);
        const rgbTextSize = ctx.measureText(rgbText);
        ctx.fillStyle = "black";
        ctx.fillText(rgbText, x + cellWidth / 2 - rgbTextSize.width / 2, y + cellHeight - 10);
    }

    const dataURL = canvas.toDataURL("image/png");
    const dl = document.createElement("a");
    document.body.appendChild(dl);
    dl.setAttribute("href", dataURL);
    dl.setAttribute("download", "palette.png");
    dl.click();
}

export function downloadPNG() {
    if ($("#svgContainer svg").length > 0) {
        saveSvgAsPng($("#svgContainer svg").get(0)!, "feuille-a-peindre.png");
    }
}

export function downloadSVG() {
    if ($("#svgContainer svg").length > 0) {
        const svgEl = $("#svgContainer svg").get(0) as any;

        svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
        const svgData = svgEl.outerHTML;
        const preface = '<?xml version="1.0" standalone="no"?>\r\n';
        const svgBlob = new Blob([preface, svgData], { type: "image/svg+xml;charset=utf-8" });
        const svgUrl = URL.createObjectURL(svgBlob);
        const downloadLink = document.createElement("a");
        downloadLink.href = svgUrl;
        downloadLink.download = "feuille-a-peindre.svg";
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);

        /*
        var svgAsXML = (new XMLSerializer).serializeToString(<any>$("#svgContainer svg").get(0));
        let dataURL = "data:image/svg+xml," + encodeURIComponent(svgAsXML);
        var dl = document.createElement("a");
        document.body.appendChild(dl);
        dl.setAttribute("href", dataURL);
        dl.setAttribute("download", "feuille-a-peindre.svg");
        dl.click();
        */
    }
}

export function loadExample(imgId: string) {
    // Example images are only fetched when asked for, so opening the page makes no third-party requests.
    const img = document.getElementById(imgId) as HTMLImageElement;
    const draw = () => drawToInputCanvas(img);
    if (img.complete && img.naturalWidth > 0) {
        draw();
    } else {
        img.onload = draw;
        img.onerror = () => alert("Impossible de charger l’exemple. Vérifiez votre connexion.");
        img.src = img.dataset.src!;
    }
}

export function drawToInputCanvas(img: HTMLImageElement | ImageBitmap) {
    const c = document.getElementById("canvas") as HTMLCanvasElement;
    const ctx = c.getContext("2d")!;
    c.width = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
    c.height = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
    ctx.drawImage(img, 0, 0);
    onImageReady();
}

/** Called whenever the input canvas receives a new image (file, drop, paste or example). */
export function onImageReady() {
    // Keep an untouched copy: processing resizes / crops the visible canvas in place.
    const c = document.getElementById("canvas") as HTMLCanvasElement;
    originalImage = document.createElement("canvas");
    originalImage.width = c.width;
    originalImage.height = c.height;
    originalImage.getContext("2d")!.drawImage(c, 0, 0);
    // what the user sees: a light copy of the original (max 800 px)
    const preview = document.getElementById("inputPreview") as HTMLCanvasElement;
    const k = Math.min(1, 800 / Math.max(c.width, c.height));
    preview.width = Math.round(c.width * k);
    preview.height = Math.round(c.height * k);
    preview.getContext("2d")!.drawImage(c, 0, 0, preview.width, preview.height);
    cropPos.x = 0.5;
    cropPos.y = 0.5;
    updateCropFrame();
    $("#dropZone").addClass("has-image");
    $("#btnProcess").prop("disabled", false);
    $("#presetNote").text(hasResult() ? "Nouvelle photo chargée. Cliquez pour recréer la feuille." : "Photo prête. Choisissez un style puis créez votre feuille.");
}

let originalImage: HTMLCanvasElement | null = null;

/** Paper format chosen in the sidebar. */
export function paperFormat(): PaperFormat {
    const v = $("input[name=paperFormat]:checked").val();
    return isPaperFormat(v) ? v : "a4";
}

const PAPER_NOTES: Record<PaperFormat, string> = {
    a3: "29,7 × 42 cm, deux fois plus grand qu’un A4 : plus de place pour les petites zones.",
    a4: "21 × 29,7 cm, le format d’une feuille d’imprimante.",
    a5: "14,8 × 21 cm, la moitié d’un A4.",
    square: "21 × 21 cm, s’imprime sur une feuille A4 à recouper.",
};

/** Updates the texts that name the paper format. */
export function updatePaperTexts() {
    const f = paperFormat();
    $("#paperNote").text(PAPER_NOTES[f]);
    $("#fillPageFormat").text(PAPER_SIZES[f].label);
}

/** Where the crop sits along its free axis: 0 = left/top, 0.5 = centred, 1 = right/bottom. */
const cropPos = { x: 0.5, y: 0.5 };

/** Part of the original photo kept when "Remplir la feuille" is ticked (whole photo otherwise). */
function cropRect() {
    const src = originalImage!;
    let sx = 0, sy = 0, sw = src.width, sh = src.height;
    if ($("#chkFillPage").prop("checked")) {
        // portrait or landscape page, whichever matches the photo
        const target = printableRatio(paperFormat(), src.width > src.height);
        if (sw / sh > target) {
            sw = Math.round(sh * target);
            sx = Math.round((src.width - sw) * cropPos.x);
        } else {
            sh = Math.round(sw / target);
            sy = Math.round((src.height - sh) * cropPos.y);
        }
    }
    return { sx, sy, sw, sh };
}

/** Shows / positions the draggable frame over the photo preview. */
export function updateCropFrame() {
    const frame = document.getElementById("cropFrame")!;
    const fill = $("#chkFillPage").prop("checked") && originalImage != null;
    frame.hidden = !fill;
    $("#cropHint").prop("hidden", !fill);
    if (!fill) { return; }
    const { sx, sy, sw, sh } = cropRect();
    const W = originalImage!.width, H = originalImage!.height;
    frame.style.left = (sx / W * 100) + "%";
    frame.style.top = (sy / H * 100) + "%";
    frame.style.width = (sw / W * 100) + "%";
    frame.style.height = (sh / H * 100) + "%";
    frame.setAttribute("aria-valuenow", Math.round((sw < W ? cropPos.x : cropPos.y) * 100) + "");
}

/** Moves the crop by a distance in preview pixels (drag) and returns true if it changed. */
export function moveCropBy(dxPx: number, dyPx: number): boolean {
    if (originalImage == null) { return false; }
    const preview = document.getElementById("inputPreview") as HTMLCanvasElement;
    const { sw, sh } = cropRect();
    const W = originalImage.width, H = originalImage.height;
    const shownW = preview.getBoundingClientRect().width, shownH = preview.getBoundingClientRect().height;
    const before = { ...cropPos };
    if (sw < W) {
        const freePx = shownW * (1 - sw / W);
        cropPos.x = Math.min(1, Math.max(0, cropPos.x + dxPx / freePx));
    }
    if (sh < H) {
        const freePx = shownH * (1 - sh / H);
        cropPos.y = Math.min(1, Math.max(0, cropPos.y + dyPx / freePx));
    }
    updateCropFrame();
    return before.x !== cropPos.x || before.y !== cropPos.y;
}

/**
 * Puts the original photo back on the working canvas, cropped to the paper's printable
 * proportions (at the chosen position) when "Remplir la feuille" is ticked.
 */
function prepareInputCanvas() {
    if (originalImage == null) { return; }
    const src = originalImage;
    const { sx, sy, sw, sh } = cropRect();
    const c = document.getElementById("canvas") as HTMLCanvasElement;
    c.width = sw;
    c.height = sh;
    c.getContext("2d")!.drawImage(src, sx, sy, sw, sh, 0, 0, sw, sh);
}

export function hasResult() {
    return processResult != null;
}

/** Grey from the line colour slider, as #RRGGBB. */
export function lineGreyHex(): string {
    const v = Math.max(0, Math.min(255, parseInt($("#rngLineGrey").val() + "") || 0));
    const h = v.toString(16).padStart(2, "0").toUpperCase();
    return "#" + h + h + h;
}

/** Restyle the current preview in place while the slider moves (no re-render needed). */
export function applyLineColorToPreview() {
    const color = lineGreyHex();
    $("#lineGreyHex").text(color);
    $("#lineGreySwatch").css("background-color", color);
    const stroke = $("#chkShowBorders").prop("checked");
    const fill = $("#chkFillFacets").prop("checked");
    if (stroke) {
        $("#svgContainer svg path").each((_, p) => { (p as unknown as SVGPathElement).style.stroke = color; });
    } else if (!fill) {
        $("#svgContainer svg path").each((_, p) => { (p as unknown as SVGPathElement).style.stroke = ""; });
    }
    $("#svgContainer svg text").attr("fill", color);
}

export type PresetName = "watercolour" | "classic";

export const presets: Record<PresetName, { colours: number; minFacet: number; fill: boolean; grey: number; watercolourLook: boolean; layers: boolean }> = {
    watercolour: { colours: 10, minFacet: 150, fill: false, grey: 0xBB, watercolourLook: true, layers: true },
    classic: { colours: 16, minFacet: 20, fill: false, grey: 0x00, watercolourLook: false, layers: false },
};

export function applyPreset(name: PresetName) {
    const p = presets[name];
    $("#txtNrOfClusters").val(p.colours);
    $("#txtRemoveFacetsSmallerThan").val(p.minFacet);
    $("#chkFillFacets").prop("checked", p.fill);
    $("#chkShowBorders").prop("checked", true);
    $("#chkShowLabels").prop("checked", true);
    $("#rngLineGrey").val(p.grey);
    $("#chkWatercolourEffect").prop("checked", p.watercolourLook);
    $("#chkLayers").prop("checked", p.layers);
    updateLayerTexts();
    applyLineColorToPreview();
}

// ---------- layers mode ----------

/** Mixes and layer counts for the current result, or null when the mode is off. */
function currentLayerPlan(): LayerPlan | null {
    if (processResult == null || !$("#chkLayers").prop("checked")) { return null; }
    const max = Math.min(4, Math.max(2, parseInt($("#txtMaxLayers").val() + "") || 4));
    return buildLayerPlan(processResult.colorsByIndex, usedColorIndices(processResult.facetResult), max, greyThreshold());
}

/** Text printed on the map for a palette index: "3", or "A2" in layers mode. */
function currentLabelOf(): (colorIndex: number) => string {
    const plan = currentLayerPlan();
    return plan == null ? (i) => zoneLabel(i) + "" : (i) => layerLabel(plan, i);
}

/** Shows the texts that match the mode (PDF contents, explanation of the hint card). */
export function updateLayerTexts() {
    const on = $("#chkLayers").prop("checked");
    $("#maxLayersField").prop("hidden", !on);
    $("#pdfLayerPages").prop("hidden", !on);
    $("#hintIntro").text(on
        ? layerIntro.join(" ") + " Les couleurs elles-mêmes ne sont jamais montrées."
        : "Les zones d’une même ligne sont des nuances d’une même famille de couleur, de la plus claire à la plus foncée. Les couleurs elles-mêmes ne sont jamais montrées.");
}

// ---------- result views ----------

export type ViewName = "sheet" | "final" | "hints";

export function showView(view: ViewName) {
    $(".view-switch button").each((_, b) => {
        const active = b.dataset.view === view;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", active + "");
    });
    $(".view").each((_, v) => { v.hidden = v.dataset.view !== view; });
}

/** Closest real marker per palette index for the example, or null when no marker set is chosen. */
function currentMarkers(): Map<number, MarkerMatch> | null {
    const id = $("#selMarkers").val();
    if (processResult == null || !isMarkerSetId(id)) { return null; }
    const colors = processResult.colorsByIndex;
    const used = usedColorIndices(processResult.facetResult);
    const matches = matchMarkers(used.map((i) => colors[i]), MARKER_SETS[id].markers);
    return new Map(used.map((i, k) => [i, matches[k]]));
}

/** One legend entry per marker, with every zone label that uses it. */
function markerLegend(markers: Map<number, MarkerMatch>): MarkerLegendEntry[] {
    const labelOf = currentLabelOf();
    const byCode = new Map<string, MarkerLegendEntry>();
    for (const [index, { marker, deltaE }] of markers) {
        const entry = byCode.get(marker.code) ?? { code: marker.code, name: marker.name, rgb: marker.rgb, zones: [], approximate: false };
        entry.zones.push(labelOf(index));
        entry.approximate ||= deltaE > 12;
        byCode.set(marker.code, entry);
    }
    return [...byCode.values()];
}

function renderPalette(markers: Map<number, MarkerMatch> | null) {
    const box = $("#palette").empty().toggleClass("marker-legend", markers != null);
    $("#paletteTitle").text(markers == null ? "Palette" : "Feutres utilisés dans l’exemple");
    if (markers == null) {
        box.append(createPaletteHtml(processResult!.colorsByIndex));
        Tooltip.init(document.querySelectorAll<HTMLElement>("#palette .color"));
        return;
    }
    for (const m of markerLegend(markers)) {
        box.append($("<div class='marker'>").append(
            $("<span class='marker-swatch'>").css("background-color", `rgb(${m.rgb.join(",")})`),
            $("<span>").append(
                $("<strong>").text(m.code), m.name === "" ? "" : ` ${m.name}`,
                $("<small>").text((m.zones.length > 1 ? "Zones " : "Zone ") + m.zones.join(", ") + (m.approximate ? " · teinte approchante" : "")))));
    }
}

/** Preview of the finished painting, at twice the processed image size, and the colours it uses. */
export function renderFinal() {
    const markers = currentMarkers();
    $("#markerNote, #pdfMarkerNote").prop("hidden", $("#selMarkers").val() === "");
    // acrylic markers are opaque: the watercolour look makes no sense with them
    $("#chkWatercolourEffect").prop("disabled", $("#selMarkers").val() !== "");
    if (processResult == null) { return; }
    renderPalette(markers);
    renderFinalPreview(document.getElementById("finalPreview") as HTMLCanvasElement,
        processResult.facetResult, exampleColors(markers), {
            scale: 2,
            watercolour: markers == null && $("#chkWatercolourEffect").prop("checked"),
            lineColor: lineGreyHex(),
        });
}

/** Palette of the example: the photo's colours, or those of the chosen markers. */
function exampleColors(markers: Map<number, MarkerMatch> | null): RGB[] {
    return processResult!.colorsByIndex.map((c, i) => markers?.get(i)?.marker.rgb ?? c);
}

export function downloadFinalPreview() {
    if (processResult == null) { return; }
    const canvas = document.getElementById("finalPreview") as HTMLCanvasElement;
    canvas.toBlob((blob) => {
        if (blob == null) { return; }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "apercu-final.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
}

function greyThreshold(): number {
    const v = parseFloat($("#txtGreyThreshold").val() + "");
    return isNaN(v) ? defaultHintCardOptions.neutralChroma : v;
}

export function renderHintCard() {
    if (processResult == null) { return; }
    const plan = currentLayerPlan();
    const passes = $("#passList").empty();
    $("#passSection").prop("hidden", plan == null);
    if (plan != null) {
        const card = $("#hintCard").empty();
        for (const line of layerCardLines(plan)) { card.append($("<li>").text(line)); }
        for (let p = 1; p <= plan.passes; p++) {
            passes.append($("<li>").text(`Passage ${p}\u00a0: ${passLabels(plan, p).join(", ")}`));
        }
        return;
    }
    const groups = buildHintGroups(processResult.colorsByIndex, usedColorIndices(processResult.facetResult), zoneLabel,
        { ...defaultHintCardOptions, neutralChroma: greyThreshold() });
    const list = $("#hintCard").empty();
    for (const line of hintCardLines(groups)) {
        list.append($("<li>").text(line));
    }
}

export async function downloadPDF() {
    const doc = await buildCurrentPdf();
    if (doc == null) {
        alert("Créez d’abord votre feuille.");
        return;
    }
    doc.save("peinture-par-numeros-" + (paperFormat() === "square" ? "carre" : paperFormat()) + ".pdf");
}

export async function buildCurrentPdf() {
    if (processResult == null) { return null; }
    // jsPDF is large: load it only when a PDF is actually requested.
    const { buildPdf } = await import("./pdfexport");
    const markers = currentMarkers();
    return buildPdf(processResult.facetResult, processResult.colorsByIndex, {
        paper: paperFormat(),
        faintColor: lineGreyHex(),
        // Page 2 uses the same colour as the slider, like page 1 and the on-screen sheet.
        mapLineColor: lineGreyHex(),
        mapLabelColor: lineGreyHex(),
        finalPreview: $("#chkPdfPreview").prop("checked") ? document.getElementById("finalPreview") as HTMLCanvasElement : null,
        labelFontSizePercent: parseInt($("#txtLabelFontSize").val() + "") || 50,
        markerLegend: markers == null ? null : { title: MARKER_SETS[$("#selMarkers").val() as MarkerSetId].label, entries: markerLegend(markers) },
        labelOf: currentLabelOf(),
        layerPlan: currentLayerPlan(),
        neutralChroma: greyThreshold(),
    });
}
