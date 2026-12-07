// The demo's LZW decoder (0x11ba78, bit reader 0x11bb5e), streamed: read(n) returns exactly the next n decoded bytes, so a caller can pull
// one picture, one palette or one video frame at a time, as the original does.
// Codes are read MSB first, starting 9 bits wide. 0x100 = end of data, 0x101 = codes get one bit wider, 0x102 = reset the dictionary.
// Dictionary entries 0x103.. are (prefix code, last byte); a string is unwound backwards onto a small stack and emitted from its top.
export class LzwStream {
  constructor(bytes, pos = 0) {
    this.src = bytes; this.pos = pos;
    this.prefix = new Int32Array(1 << 16); this.suffix = new Uint8Array(1 << 16);
    this.stack = new Uint8Array(1 << 16); this.sp = 0;          // bytes decoded but not handed out yet (top = last)
    this.cur = 0; this.mask = 0x80;                              // bit reader: current byte, next bit
    this.width = 9; this.next = 0x103; this.done = false;
    // the opener (0x110f94) reads the first code by itself: it is a plain byte, pending on the stack
    this.prev = this.code(); this.first = this.prev & 255; this.stack[this.sp++] = this.first;
  }
  code() {                                                      // next `width` bits, most significant first
    let v = 0;
    for (let bit = 1 << (this.width - 1); bit; bit >>>= 1) {
      if (this.mask === 0x80) this.cur = this.src[this.pos++];
      if (this.cur & this.mask) v |= bit;
      this.mask = (this.mask >>> 1) | ((this.mask & 1) << 7);   // ror 1
    }
    return v;
  }
  read(n) { const out = new Uint8Array(n); return out.subarray(0, this.readInto(out, 0, n)); }
  readInto(out, at, n) {                                        // fills out[at..at+n), returns the number of bytes produced
    let o = at;
    for (;;) {
      while (this.sp) { out[o++] = this.stack[--this.sp]; if (--n === 0) return o - at; }
      if (this.done) return o - at;
      const c = this.code();
      if (c === 0x100) { this.done = true; return o - at; }
      if (c === 0x101) { this.width++; continue; }
      if (c === 0x102) {                                        // dictionary reset: the next code is a plain byte
        this.next = 0x103; this.width = 9;
        this.prev = this.code(); this.first = this.prev & 255; this.stack[this.sp++] = this.first; continue;
      }
      let x = c;
      if (c >= this.next) { this.stack[this.sp++] = this.first; x = this.prev; }   // the KwKwK case: string = prev + its first byte
      while (x > 0xff) { this.stack[this.sp++] = this.suffix[x]; x = this.prefix[x]; }
      this.stack[this.sp++] = x; this.first = x;
      this.suffix[this.next] = x; this.prefix[this.next] = this.prev; this.next++;
      this.prev = c;
    }
  }
}
