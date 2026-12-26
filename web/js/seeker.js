// seeker.js: gives any picture of the demo, in order or not. Used by the worker and by the node tests, so both seek the same way.
// At the start the whole demo runs once without drawing (about a second, see Demo.frames), keeping a snapshot of the state at each scene
// start. A jump then restores the snapshot of the scene WARM_UP pictures before the target, runs up to there without drawing, and
// draws the rest: the trails (pictures fed back into the next one) build up again during the warm-up. A jump to a picture therefore
// always gives the same result, wherever it comes from. Against playing from the start, the trails can keep small differences
// for a while (README, "What is exact").
import { Demo } from './demo.js';
export class Seeker {
  constructor(demo) { this.demo = demo; this.snaps = []; this.at = -1; this.goal = 0; this.picture = null; this.last = demo.timeline.frames - 1; }
  // the undrawn run; a generator, so the worker can answer in between. Yields the picture it has reached.
  *prepare() {
    const d = this.demo;
    d.onScene = i => { this.snaps[i] ??= d.snapshot(); };
    d.drawFrom = Infinity;
    for (const { k } of d.frames()) if (k % 250 === 0) yield k;
    d.onScene = null;
    this.restart(0, 0);
  }
  restart(scene, drawFrom) {
    const d = this.demo, k = d.scenes[scene][0];
    d.restore(this.snaps[scene]); d.drawFrom = drawFrom;
    this.run = d.frames(d.script(scene), k); this.at = k - 1; this.picture = null;
  }
  // sets out for picture k: goes on if k is close ahead of the present picture, or of the one a jump is under way to; else jumps.
  // Then call step() until at === k.
  aim(k) {
    const ahead = Math.max(this.at, this.goal);
    if (k >= this.at && k >= this.goal && k <= ahead + Demo.WARM_UP) this.goal = k;
    else this.jump(k);
  }
  jump(k) {
    this.goal = k;
    const from = Math.max(0, k - Demo.WARM_UP);
    let s = this.demo.scenes.length - 1; while (this.demo.scenes[s][0] > from) s--;
    this.restart(s, from);
  }
  step() {
    const r = this.run.next();
    if (r.done) return false;
    this.at = r.value.k; this.picture = r.value;
    return true;
  }
}
