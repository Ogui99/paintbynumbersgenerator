import $ from "jquery";
import { Tabs, Tooltip } from "@materializecss/materialize";
import "@materializecss/materialize/dist/css/materialize.css";
import "material-icons/iconfont/material-icons.css";
import {
    applyLineColorToPreview, applyPreset, downloadFinalPreview, downloadPalettePng, downloadPDF, downloadPNG, downloadSVG,
    drawToInputCanvas, hasResult, loadExample, moveCropBy, onImageReady, PresetName, process, renderFinal, showView,
    updateCropFrame, updatePaperTexts,
    updateLayerTexts, updateOutput, ViewName,
} from "./gui";
import { Clipboard } from "./lib/clipboard";
import { decodeImageFile } from "./imageloader";

$(document).ready(function () {

    Tabs.init(document.querySelectorAll<HTMLElement>(".tabs"));
    Tooltip.init(document.querySelectorAll<HTMLElement>(".tooltipped"));

    const clip = new Clipboard("canvas", true);

    const loadFile = async (file: File | undefined) => {
        if (!file) { return; }
        const note = $("#presetNote");
        const zone = $("#dropZone");
        zone.addClass("loading");
        try {
            // Decoded locally: the file never leaves the browser.
            const img = await decodeImageFile(file, (msg) => note.text(msg));
            drawToInputCanvas(img);
            if ("close" in img) { img.close(); }
        } catch (e: any) {
            note.text("");
            alert(e?.message === "not-an-image"
                ? "Ce fichier n’est pas une image. Choisissez une photo (JPG, PNG, HEIC, WebP ou GIF)."
                : "Impossible de lire cette image. Essayez de l’exporter en JPG.");
        } finally {
            zone.removeClass("loading");
        }
    };

    $("#file").on("change", () => {
        const input = document.getElementById("file") as HTMLInputElement;
        void loadFile(input.files?.[0]);
        input.value = "";
    });

    // drag & drop onto the photo area
    const drop = document.getElementById("dropZone")!;
    ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("dragover"); }));
    ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("dragover"); }));
    drop.addEventListener("drop", (e) => { void loadFile((e as DragEvent).dataTransfer?.files?.[0]); });
    // a file dropped anywhere else should not navigate away from the page
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", (e) => e.preventDefault());

    document.getElementById("canvas")!.addEventListener("imagepasted", () => onImageReady());

    // result views
    $(".view-switch button").on("click", (ev) => showView((ev.currentTarget as HTMLElement).dataset.view as ViewName));

    // the technical tabs live in a closed <details>: fix the tab indicator once it is visible
    document.querySelector(".tech")!.addEventListener("toggle", () => {
        Tabs.getInstance(document.getElementById("tabsOutput")!)?.updateTabIndicator();
    });

    applyPreset("watercolour");

    $("input[name=preset]").on("change", async (ev) => {
        applyPreset((ev.target as HTMLInputElement).value as PresetName);
        if (hasResult()) {
            await process();
        }
    });

    $("#chkFillPage").on("change", async () => { updateCropFrame(); if (hasResult()) { await process(); } });
    // The format changes the PDF; the drawing itself only changes when it is cropped to the page.
    $("input[name=paperFormat]").on("change", async () => {
        updatePaperTexts();
        updateCropFrame();
        if (hasResult() && $("#chkFillPage").prop("checked")) { await process(); }
    });
    updatePaperTexts();

    // draggable crop frame (mouse, touch, pen) + arrow keys
    const frame = document.getElementById("cropFrame")!;
    let drag: { x: number; y: number; moved: boolean } | null = null;
    let recropTimer = 0;
    const recropSoon = () => {
        if (!hasResult()) { return; }
        window.clearTimeout(recropTimer);
        recropTimer = window.setTimeout(() => { void process(); }, 350);
    };
    frame.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        frame.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, y: e.clientY, moved: false };
    });
    frame.addEventListener("pointermove", (e) => {
        if (drag == null) { return; }
        if (moveCropBy(e.clientX - drag.x, e.clientY - drag.y)) { drag.moved = true; }
        drag.x = e.clientX;
        drag.y = e.clientY;
    });
    const endDrag = () => { if (drag?.moved) { recropSoon(); } drag = null; };
    frame.addEventListener("pointerup", endDrag);
    frame.addEventListener("pointercancel", endDrag);
    // the frame sits inside the photo's <label>: a click on it must not open the file picker
    frame.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); });
    frame.addEventListener("keydown", (e) => {
        const step = e.shiftKey ? 40 : 8;
        const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        const m = moves[e.key];
        if (m) {
            e.preventDefault();
            if (moveCropBy(m[0], m[1])) { recropSoon(); }
        }
    });
    window.addEventListener("resize", () => updateCropFrame());

    $("#rngLineGrey").on("input", () => applyLineColorToPreview());
    $("#rngLineGrey").on("change", async () => { await updateOutput(); });

    $("#btnDownloadPDF").on("click", () => { void downloadPDF(); });
    $("#btnDownloadPreview").on("click", () => downloadFinalPreview());
    $("#chkWatercolourEffect, #selMarkers").on("change", () => renderFinal());
    // these change the labels on the sheet as well as the hint card
    $("#chkLayers, #txtMaxLayers, #txtGreyThreshold").on("change", async () => { updateLayerTexts(); await updateOutput(); });

    $("#btnProcess").click(async function () {
        try {
            await process();
        } catch (err) {
            alert("Erreur : " + err);
        }
    });

    $("#chkShowLabels, #chkFillFacets, #chkShowBorders, #txtSizeMultiplier, #txtLabelFontSize").change(async () => {
        await updateOutput();
    });

    $("#btnDownloadSVG").on("click", () => { downloadSVG(); return false; });
    $("#btnDownloadPNG").on("click", () => { downloadPNG(); return false; });
    $("#btnDownloadPalettePNG").on("click", () => { downloadPalettePng(); return false; });

    $("#lnkTrivial").click(() => { loadExample("imgTrivial"); return false; });
    $("#lnkSmall").click(() => { loadExample("imgSmall"); return false; });
    $("#lnkMedium").click(() => { loadExample("imgMedium"); return false; });
});
