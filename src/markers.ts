/**
 * Real marker colours, used only for the finished example (never on the hint card).
 *
 * All values are approximations read from screens and photos: inks vary with paper, light and coats.
 *
 * Ohuhu Kahuku: sampled from the swatch photos on the product page, white-balanced on marker 101.
 * Each colour appears in the 120 chart and in the 48 or 72 chart; the two were averaged. Where they
 * clearly disagree (the 120 chart seems to have some labels swapped, e.g. Y46 / Y22) the 48 / 72
 * charts win, since they agree with each other. Affected codes:
 * Y46, Y22, YR111, BR09, Y09, YR48, R417, R422, R315, B37, B210, B823, B820, YGY33, CG116, N03.
 * https://ohuhu.com/products/ohuhu-kahuku-series-direct-ink-acrylic-paint-markers
 *
 * Posca: numbers and values from the chart by Jenny's Crayon Collection. Fluorescent, glitter and
 * metallic inks are left out because a flat screen colour says little about them, and so is
 * Apricot P4, whose listed value is a yellow.
 * https://www.jennyscrayoncollection.com/2023/01/all-posca-colors-nib-sizes-and-hexrgb.html
 */

import { RGB } from "./common";

export interface Marker {
    /** Reference printed on the marker. */
    code: string;
    /** Colour name, when the brand uses one. */
    name: string;
    rgb: RGB;
}

/** A marker used in the example, with the zones it colours. */
export interface MarkerLegendEntry extends Marker {
    zones: string[];
    /** No marker of the set is really close to the colour wanted. */
    approximate: boolean;
}

export type MarkerSetId = "kahuku48" | "kahuku72" | "kahuku120" | "posca";

/** code:hex:sets, where sets says which smaller box has the marker (4 = 48 colours, 7 = 72 colours). */
const KAHUKU = `
    Y30:FFF6D9:7 YR10:FFF9F3:7 Y02:FFF4DE:4 Y46:FFE02F:4 Y70:FFF9E2:7 Y75:FFEC6F:4
    Y72:FFF79C:7 Y22:FFE889:7 Y42:FFF5C5:4 Y29:FFC932:7 YG33:E8EEDC:7 YG02:FEFDC5:7
    YG17:D4E176:7 YG114:C7C19D:7 YR11:FFF5EB:4 YR05:FFE8E2:4 YR07:FFE7DC:7 YR09:FFB9B2:7
    YR013:FF917F:7 YR111:FF926C:7 R12:FFEEED:7 R27:FFE0E1:7 BR09:FFAE9C:4 RV03:FFEDF9:7
    RV15:FFE7F8:4 RV48:FFB6D1:7 RV412:FE98C1:7 YR14:FFE9DB:4 Y11:FFF1DD:7 Y04:FFE6BA:4
    Y111:FFC57E:4 Y09:FFC231:7 YR48:FFAE40:4 R417:E64E50:7 R314:FF7169:7 R518:FD3D39:4
    R422:B83441:7 R315:FF6C6A:4 R018:D45E76:4 R021:A6536C:4 YG63:DFEDDC:4 YG55:DEF3B6:4
    YG46:D9F69C:7 YG412:A0DD4F:4 G43:DAFAE9:4 G39:8DE8B1:4 G112:6CE09C:7 G57:AAEFE2:7
    YG612:94B5A7:7 YG713:74B479:7 BG02:D7F6F4:7 BG55:C2F4F1:4 BG211:54E0DD:7 BG213:27B4BA:4
    BG516:30B7C9:4 BG815:02B7DF:7 BG613:37B7CA:7 BG618:4292A8:7 YG617:5F7D56:4 G420:36857C:7
    B37:86CCEC:7 B46:B1E1F7:4 B210:01B6ED:7 BG93:C3F0FC:7 B911:6AB5EA:4 B714:1FACEB:4
    BV018:0272CC:4 B823:26679D:4 B922:025DBE:7 B822:29669F:7 RG64:FFEBF8: RG67:F2C0DD:4
    V06:E5E0F9:7 RV013:F888D5:7 BV25:CFD9F3:4 V112:C3A8E3:7 BV518:7B69BF:4 V122:8462AD:7
    B820:2E82BA:7 BGY221:065075:7 BR71:F6F1E9:4 BR03:FAE8E4:7 BR27:FBDBD5:7 BR64:F8E0D4:4
    BR75:EBDCD2:4 BR510:C3A89E:7 BR119:9D8083:4 BR314:D2A08C:4 BR313:C5917E:7 BR617:B86464:7
    BGY00:F1F4F8:4 CG06:DCE1E4:7 YGY61:FDF8F2:7 YGY33:FFEABF:4 YGY46:F6DDB6:7 BR813:EDB382:7
    BR512:A6826A:4 BR215:C38377:7 BR011:F09995:7 BR322:634A48:7 GG16:D9DAD7:7 GG30:F7FBFC:
    GG36:BFD4D2:7 GG46:A1C8CB:7 BV03:C4D6EC:4 GG58:AEE2E2:4 BGY87:A8D9E5:7 BGY85:CBE8ED:7
    BGY28:A0C4D5:7 GG418:61B2B5:7 101:FCFCFC:47 CG310:BDCFD9:4 CG116:94A1AE:7 CG417:5C7A97:7
    CG211:BBC9D4:7 BGY020:4D6478:4 120:29282B:47 N01:FFA8C0:4 N03:FFCA91:7 N04:C8FBCB:7
`;

/** number|name|hex */
const POSCA = `
    24|Black|2D2926
    1|White|FFFFFF
    37|Grey|98999D
    61|Slate Grey|5B6870
    82|Deep Grey|545859
    31|Emerald Green|169387
    6|Green|0E793D
    83|English Green|205C40
    7|Khaki|3E4827
    P6|Aqua Green|4DB7B6
    5|Light Green|80E0A7
    72|Apple Green|78BE21
    33|Blue|005E9E
    9|Navy Blue|002B49
    10|Prussian Blue|320071
    71|Turquoise|0097CD
    48|Sky Blue|009CDE
    8|Light Blue|5BC2E7
    34|Lilac|7D55C7
    12|Violet|8246AF
    P11|Lavender|D8A5F3
    57|Raspberry|893B67
    11|Fuchsia|9A1E66
    60|Red Wine|934953
    14|Dark Red|9D2236
    56|Ruby Red|B8312D
    15|Red|E13E53
    13|Pink|F57EB6
    51|Light Pink|E9B8E5
    66|Coral Pink|FF8CA1
    54|Light Orange|FFBE9E
    4|Orange|FF901D
    3|Bright Yellow|EF9021
    2|Yellow|FFD101
    73|Straw Yellow|FBD872
    P2|Sunshine Yellow|FBFC72
    46|Ivory|F2EEC9
    45|Beige|F6E1CC
    19|Ochre|C59213
    21|Brown|C07D59
    84|Cacao Brown|7C3A2D
    22|Dark Brown|572D2D
`;

function hexToRgb(hex: string): RGB {
    return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;
}

const kahuku = KAHUKU.trim().split(/\s+/).map((entry) => {
    const [code, hex, boxes] = entry.split(":");
    return { boxes, marker: { code, name: "", rgb: hexToRgb(hex) } as Marker };
});

export const MARKER_SETS: Record<MarkerSetId, { label: string; markers: Marker[] }> = {
    kahuku48: { label: "Ohuhu Kahuku, 48 couleurs", markers: kahuku.filter((k) => k.boxes.includes("4")).map((k) => k.marker) },
    kahuku72: { label: "Ohuhu Kahuku, 72 couleurs", markers: kahuku.filter((k) => k.boxes.includes("7")).map((k) => k.marker) },
    kahuku120: { label: "Ohuhu Kahuku, 120 couleurs", markers: kahuku.map((k) => k.marker) },
    posca: {
        label: "Posca",
        markers: POSCA.trim().split("\n").map((line) => {
            const [code, name, hex] = line.trim().split("|");
            return { code, name, rgb: hexToRgb(hex) };
        }),
    },
};

export function isMarkerSetId(v: unknown): v is MarkerSetId {
    return typeof v === "string" && v in MARKER_SETS;
}
