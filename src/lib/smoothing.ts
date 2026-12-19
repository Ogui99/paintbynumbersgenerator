/**
 * Edge-preserving smoothing (bilateral filter) applied before colour reduction.
 * It flattens texture such as fur or skin grain, which otherwise turns into hundreds of
 * tiny zones, while keeping strong edges (pupils, eye outlines, silhouettes) sharp.
 */
export function bilateralSmooth(src: ImageData, radius = 2, sigmaSpace = 2, sigmaColor = 22, passes = 2): ImageData {
    const w = src.width, h = src.height;
    let input = new Uint8ClampedArray(src.data);
    let output = new Uint8ClampedArray(input.length);

    // lookup tables for the gaussian weights
    const spatial: number[] = [];
    for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
            spatial.push(Math.exp(-(dx * dx + dy * dy) / (2 * sigmaSpace * sigmaSpace)));
        }
    }
    const maxDiff2 = 3 * 255 * 255;
    const rangeLut = new Float32Array(1025);
    for (let i = 0; i <= 1024; i++) {
        const d2 = (i / 1024) * maxDiff2;
        rangeLut[i] = Math.exp(-d2 / (2 * 3 * sigmaColor * sigmaColor));
    }

    for (let p = 0; p < passes; p++) {
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const ci = (y * w + x) * 4;
                const r0 = input[ci], g0 = input[ci + 1], b0 = input[ci + 2];
                let sr = 0, sg = 0, sb = 0, sw = 0, k = 0;
                for (let dy = -radius; dy <= radius; dy++) {
                    const yy = Math.min(h - 1, Math.max(0, y + dy));
                    for (let dx = -radius; dx <= radius; dx++, k++) {
                        const xx = Math.min(w - 1, Math.max(0, x + dx));
                        const ni = (yy * w + xx) * 4;
                        const dr = input[ni] - r0, dg = input[ni + 1] - g0, db = input[ni + 2] - b0;
                        const d2 = dr * dr + dg * dg + db * db;
                        const wgt = spatial[k] * rangeLut[(d2 / maxDiff2 * 1024) | 0];
                        sr += input[ni] * wgt; sg += input[ni + 1] * wgt; sb += input[ni + 2] * wgt; sw += wgt;
                    }
                }
                output[ci] = sr / sw;
                output[ci + 1] = sg / sw;
                output[ci + 2] = sb / sw;
                output[ci + 3] = input[ci + 3];
            }
        }
        const t = input; input = output; output = t;
    }
    return new ImageData(input, w, h);
}
