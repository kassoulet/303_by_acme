// Colour arithmetic by table. 303 loads two kinds of 8-bit lookup tables from MUSTARD.PAK for every scene:
//  - a mixing table (*.gst, 64 KB): mix[a * 256 + b] = the palette entry closest to a blend of colours a and b;
//  - a shading table (*.fad, 16 KB = 64 rows): shade[level * 256 + c] = colour c at brightness level 0..63.
// The asm loops do four pixels per dword with the two bytes of bx as the table index; here they are plain per-pixel loops.

// 0x11c9da: dst[i] = mix[src[i] * 256 + dst[i]], in place over the whole screen (scene 1 mixes the new frame into the old one:
// the light trails are the previous frames fading out through the table).
export function mixInto(mix, dst, src, n = 64000) { for (let i = 0; i < n; i++) dst[i] = mix[src[i] * 256 + dst[i]]; }

// 0x11c445: dst[i] = shade[(level[i] >> 2) * 256 + dst[i]] (a byte image used as a per-pixel brightness, 0-255 -> 0-63)
export function shadeBy(shade, dst, level, n = 64000) { for (let i = 0; i < n; i++) dst[i] = shade[(level[i] >> 2) * 256 + dst[i]]; }

// 0x11c74e: dst[i] = shade[level[i] * 256 + dst[i]] (level already 0-63)
export function shadeByLevel(shade, dst, level, n) { for (let i = 0; i < n; i++) dst[i] = shade[level[i] * 256 + dst[i]]; }
