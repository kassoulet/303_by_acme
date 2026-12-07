// MUSTARD.PAK, the demo's "packed library file" (opener 0x110e00, lookup 0x110f94): "ALEX", entry count, directory offset;
// each directory entry is 24 bytes: name (12, NUL padded), offset, packed size, unpacked size. Every entry is LZW packed (lzw.js).
import { LzwStream } from './lzw.js';
export class Pak {
  constructor(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== 0x58454c41) throw new Error('not an ALEX library');
    const n = dv.getUint32(4, true), dir = dv.getUint32(8, true);
    this.bytes = bytes; this.entries = new Map();
    for (let i = 0; i < n; i++) {
      const e = dir + 24 * i; let name = '';
      for (let j = 0; j < 12 && bytes[e + j]; j++) name += String.fromCharCode(bytes[e + j]);
      this.entries.set(name.toLowerCase(), { offset: dv.getUint32(e + 12, true), packed: dv.getUint32(e + 16, true), size: dv.getUint32(e + 20, true) });
    }
  }
  open(name) {                                                  // a stream over the unpacked bytes (read(n) as in the demo)
    const e = this.entries.get(name.toLowerCase()); if (!e) throw new Error('no ' + name + ' in the library');
    const s = new LzwStream(this.bytes.subarray(e.offset, e.offset + e.packed)); s.size = e.size; return s;
  }
  load(name) { const s = this.open(name); return s.read(s.size); }
}
