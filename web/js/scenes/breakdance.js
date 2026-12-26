// Scene 5 (script 0x1313cd..0x1316b2, frames 1591-1747): the breakdancer video (HARL.LZW) with the sung words over it.
// The words (fx/lyrics.js) accumulate in the back buffer; the video is decoded into the work screen (rows 2..193) and the words are
// laid over it through truecol.fad: pixel = shade[(32 + (word >> 3)) * 256 + video], i.e. the words brighten the video.
// A new video frame is decoded every 6 timer ticks (callback 0x130990); the file loops after 200 frames.
import { Video, videoPalette } from '../data/video.js';
import { lyricsInit, lyricsDraw, lyricsDone, lyricsState } from '../fx/lyrics.js';

export function* breakdance(d) {
  const { vga, heap } = d;
  // --- set-up
  const words = lyricsInit(d, d.lyrics || (d.lyrics = lyricsState()));   // 0x12a34c(0x17)
  const video = new Video(d.files['harl.lzw']);                 // 0x112ccc([0x1580c4] = "harl.lzw")
  videoPalette(vga.pal);                                        // 0x113244 (it also writes the DAC, overwritten just below)
  const luma = new Uint8Array(0x3c00), chroma = new Uint8Array(0x3c00);   // [0x2493b8], [0x2493bc] (malloc 0x3c00 each)
  let frameNo = 0, newFrame = true;                             // [0x2493c0], [0x249a08]
  const clock = () => {                                         // 0x130990: raise the "next video frame" flag every 6 ticks
    if (d.videoCountdown) d.videoCountdown--;
    else { newFrame = true; d.videoCountdown = 5; }             // [0x1580c0] = 5
  };
  d.videoCountdown = d.videoCountdown || 0;                     // [0x2493b4]: not reset by the script
  d.addCallback(clock);
  heap.slot(0).set(d.pak.open('truecol.fad').read(0x4000));    // 0x1106a8: the shading table
  vga.scale = 1; vga.speed = 0; vga.level = 0x8000;             // white, then fade in
  vga.white();
  vga.speed = 1000; vga.target = 0x4000;
  d.work.fill(0);
  d.b840 = 0;
  const shade = heap.slot(0);

  do {
    lyricsDraw(d, words, d.back, true);                         // 0x12a34c(back)
    if (newFrame) {
      newFrame = false;
      if (frameNo === 0) video.rewind();                        // 0x111308([0x1978cc], 1)
      frameNo = (frameNo + 1) % 200;
      video.decodeLuma(luma);                                   // 0x113174
      video.decodeChroma(chroma);                               // 0x1131ac
    }
    if (d.skip) { if (d.drawFrom < Infinity) shadeBorder(d, shade); yield d.work; continue; }
    video.render(luma, chroma, d.work, 2 * 320);                // 0x11b819, two lines down
    // 0x11c3f4: work = shade[((back >> 3) + 32) * 256 + work]
    const back = d.back, work = d.work;
    for (let i = 0; i < 64000; i++) work[i] = shade[((back[i] >> 3) + 32) * 256 + work[i]];
    yield work;
  } while (d.pos < 0x680);
  // --- clean-up
  d.removeCallback(clock);
  lyricsDone(d, words);                                         // 0x12a34c(0x48)
}

// A jump's undrawn pictures (Demo.frames): the video leaves rows 0-1 and 194-199 alone, but the words brighten them again and again
// from the start of the scene, so these rows (and the words' trails) are kept up to date.
export function shadeBorder(d, shade) {
  const back = d.back, work = d.work;
  for (let i = 0; i < 64000; i++) {
    if (i === 640) i = 194 * 320;
    work[i] = shade[((back[i] >> 3) + 32) * 256 + work[i]];
  }
}
