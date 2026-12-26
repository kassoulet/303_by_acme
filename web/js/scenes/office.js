// Scene 19 (script 0x131a13..0x131ff6, frames 3977-4282): two office videos (VS.LZW, then ALEX.LZW) with the sung words over them,
// this time the words of the song as they are sung ("... all i do can never be surpassed by you"): fx/lyricsOrder.js, word mode 1.
// Each video part is scene 5's recipe (scenes/breakdance.js): words accumulated in the back buffer, the video decoded into the work
// screen two lines down, the two mixed through truecol.fad. A new video frame every 8 timer ticks ([0x1580c0] = 7 here). Each part
// starts from white and fades in. The first part runs until 0x60 song positions after the pattern start [0x19b840], the second
// until 0x90.
import { Video, videoPalette } from '../data/video.js';
import { lyricsInit, lyricsDraw, lyricsDone } from '../fx/lyricsOrder.js';
import { lyricsState } from '../fx/lyrics.js';
import { shadeBorder } from './breakdance.js';

export function* office(d) {
  const { vga, heap } = d;
  const words = lyricsInit(d, d.lyrics || (d.lyrics = lyricsState()));   // 0x12a34c(0x17)
  words.byOrder = 1;                                            // [0x2473b8] = 1: words cued by song order/row
  d.videoCountdown = d.videoCountdown || 0;                     // [0x2493b4], never reset by the script
  const luma = new Uint8Array(0x3c00), chroma = new Uint8Array(0x3c00);   // [0x2493b8], [0x2493bc]
  let video, frameNo, newFrame;                                 // [0x1978cc], [0x2493c0], [0x249a08]
  const clock = () => {                                         // 0x130990 with the period [0x1580c0] = 7
    if (d.videoCountdown) d.videoCountdown--;
    else { newFrame = true; d.videoCountdown = 7; }
  };
  const open = name => {                                        // 0x131a31..0x131af2 and 0x131d03..0x131de3
    video = new Video(d.files[name]);                           // 0x112ccc([0x1580c4])
    videoPalette(vga.pal);                                      // 0x113244
    frameNo = 0; newFrame = true;
    d.addCallback(clock);
    heap.slot(0).set(d.pak.open('truecol.fad').read(0x4000));   // 0x1106a8: the shading table
    vga.scale = 1; vga.speed = 0; vga.level = 0x8000;           // white, then fade in
    vga.white();
    vga.speed = 1000; vga.target = 0x4000;
    d.work.fill(0);                                             // (0xA0000 is cleared too: the next flip overwrites it)
  };
  const shade = heap.slot(0);
  function* play(until) {                                       // 0x131b17..0x131ced / 0x131df9..0x131fd1
    do {
      lyricsDraw(d, words, d.back, true);                       // 0x12a34c(back)
      if (newFrame) {
        newFrame = false;
        if (frameNo === 0) video.rewind();                      // 0x111308([0x1978cc], 1)
        frameNo = (frameNo + 1) % 200;
        video.decodeLuma(luma);                                 // 0x113174
        video.decodeChroma(chroma);                             // 0x1131ac
      }
      if (d.skip) { if (d.drawFrom < Infinity) shadeBorder(d, shade); yield d.work; continue; }
      video.render(luma, chroma, d.work, 2 * 320);              // 0x11b819
      const back = d.back, work = d.work;                       // 0x11c3f4: work = shade[((back >> 3) + 32) * 256 + work]
      for (let i = 0; i < 64000; i++) work[i] = shade[((back[i] >> 3) + 32) * 256 + work[i]];
      yield work;
    } while (d.b840 + until > d.pos);
  }

  open('vs.lzw');
  d.b840 = (d.pos + 0x20) & ~0x3f;                              // 0x131af7: the next pattern start
  yield* play(0x60);
  d.removeCallback(clock);                                      // 0x131d12
  open('alex.lzw');
  yield* play(0x90);
  d.removeCallback(clock);                                      // 0x131fec
  lyricsDone(d, words);                                         // 0x12a34c(0x48)
}
