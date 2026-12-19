/**
 * Turns a user-chosen file into something drawable, entirely in the browser.
 * JPG / PNG / WebP / GIF are decoded natively. HEIC / HEIF (the iPhone default) is
 * decoded with heic-to (libheif compiled to WebAssembly), which is only downloaded
 * the first time someone actually picks a HEIC photo.
 */

const HEIF_BRANDS = ["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs", "mif1", "msf1"];

/** Looks at the file's first bytes (ISO-BMFF "ftyp" box) rather than trusting the name or MIME type. */
export async function isHeifFile(file: File): Promise<boolean> {
    const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    const ascii = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
    if (head.length < 12 || ascii(4, 8) !== "ftyp") {
        return /\.(heic|heif)$/i.test(file.name) || /image\/hei[cf]/i.test(file.type);
    }
    const brands = [ascii(8, 12)];
    for (let i = 16; i + 4 <= head.length; i += 4) { brands.push(ascii(i, i + 4)); }
    // AVIF also uses "mif1" as a compatible brand but browsers decode it natively.
    if (brands[0] === "avif" || brands[0] === "avis") { return false; }
    return brands.some((b) => HEIF_BRANDS.includes(b));
}

function loadNative(file: Blob): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("decode failed")); };
        img.src = url;
    });
}

export type Drawable = HTMLImageElement | ImageBitmap;

/**
 * @param onSlowStep called with a short French message before a step that can take a few seconds
 */
export async function decodeImageFile(file: File, onSlowStep: (msg: string) => void): Promise<Drawable> {
    if (await isHeifFile(file)) {
        // Safari can often decode HEIC itself: try that first, it is instant.
        try {
            return await loadNative(file);
        } catch {
            // fall through to the WebAssembly decoder
        }
        onSlowStep("Conversion de la photo HEIC…");
        const { heicTo } = await import("heic-to");
        return await heicTo({ blob: file, type: "bitmap" });
    }
    if (file.type !== "" && !file.type.startsWith("image/")) {
        throw new Error("not-an-image");
    }
    return await loadNative(file);
}
