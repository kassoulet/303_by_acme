// 0x11c789: animated film grain (WRITEUP-asm.md s6). A 32 KB buffer of small signed noise bytes is made once; every frame the
// picture gets four 16000-byte runs of that noise, each run read from a random offset (rand() & 0x3fff) and added byte by byte
// with a saturation that relies on the picture staying in palette entries 0..127: after the 8-bit add the sign flag set means
// either a negative result (SF = 1, OF = 0: clamp to 0) or an overflow past 127 (SF = 1, OF = 1: clamp to 127); a sum below -128
// (impossible with this noise) would wrap to a positive value and be kept, as in the asm.
//
//   makeGrainNoise(noise, rand, picks)  0x1157ee: noise[i] = 2 * picks[rand() & 15], i < 0x8000 (picks: signed bytes, 0x152f10)
//   addGrain(noise, dst, rand)          0x11c789: dst[0..64000) += noise runs, saturated to 0..127
export function makeGrainNoise(noise, rand, picks) {
  for (let i = 0; i < 0x8000; i++) noise[i] = (picks[rand.next() & 15] * 2) & 0xff;
}

export function addGrain(noise, dst, rand) {
  let p = 0;
  for (let run = 0; run < 4; run++) {
    const start = rand.next() & 0x3fff;   // replaces the low word of the noise pointer (the noise buffer is 64 KB aligned)
    for (let k = 0; k < 16000; k++, p++) {
      const sum = ((dst[p] << 24) >> 24) + ((noise[start + k] << 24) >> 24);   // signed bytes
      if (sum > 127) dst[p] = 0x7f;                 // overflow: SF = OF = 1 -> jl not taken
      else if (sum >= -128 && sum < 0) dst[p] = 0;  // negative: SF = 1, OF = 0
      else dst[p] = sum & 0xff;
    }
  }
}
