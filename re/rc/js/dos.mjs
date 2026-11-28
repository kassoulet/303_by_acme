// js/dos.mjs : the DOS/DPMI services the recompiled 303 uses after its first frame (file I/O for the .LZW assets, heap growth), same behaviour as re/emucore.py.
// makeDOS(files) : files = {lowercase name: Uint8Array}. Returns int(no,eax,ebx,ecx,edx,esi,edi,cf) -> [eax,ebx,ecx,edx,esi,edi,cf].
import * as R from './x86rt.mjs';
export function makeDOS(files, snap = {}) {   // snap = {dosfiles: {fd: [size, pos]}, nextfd}: handles the demo opened before the snapshot (matched to the host file by size)
  const open = new Map(); R.S.dslim = snap.dslim || 0x3ffffff; let nextfd = snap.nextfd || 5, arena = 0x6000000; const log = [];
  for (const [fd, [size, p]] of Object.entries(snap.dosfiles || {})) { const f = Object.values(files).find(x => x.length === size); if (!f) throw new Error('snapshot fd ' + fd + ' size ' + size + ' matches no file'); open.set(+fd, { f, p }); }
  const cstr = a => { let s = ''; while (R.m8[a]) s += String.fromCharCode(R.m8[a++]); return s; };
  const int = (no, eax, ebx, ecx, edx, esi, edi, cf) => {
    const ah = (eax >> 8) & 255, al = eax & 255, ok = (e = eax) => [e | 0, ebx, ecx, edx, esi, edi, false], err = c => [(eax & ~0xffff) | c, ebx, ecx, edx, esi, edi, true];
    if (no === 0x21) {
      if (ah === 0x3d) { const n = cstr(edx).replace(/\\/g, '/').split('/').pop().toLowerCase(), f = files[n]; log.push('open ' + n); if (!f) return err(2); open.set(nextfd, { f, p: 0 }); return ok(nextfd++); }
      if (ah === 0x3e) { open.delete(ebx); return ok(); }
      if (ah === 0x3f) { const o = open.get(ebx); if (!o) return err(6); const b = o.f.subarray(o.p, o.p + (ecx >>> 0)); R.m8.set(b, edx >>> 0); o.p += b.length; return ok((eax & ~0xffffffff) | b.length); }
      if (ah === 0x42) { const o = open.get(ebx); if (!o) return err(6); const off = ((ecx << 16) | (edx & 0xffff)) | 0; o.p = al === 0 ? off : al === 1 ? o.p + off : o.f.length + off; return [(eax & ~0xffff) | (o.p & 0xffff), ebx, ecx, (edx & ~0xffff) | (o.p >>> 16), esi, edi, false]; }
      if (ah === 0x40) return ok(ecx);   // write: nothing visible
      if (ah === 0x4a && ebx) R.S.dslim = (ebx << 12) - 1;
      if (ah === 0x4a || ah === 0x44) return [eax, ebx, ecx, ah === 0x44 ? 0x80 : edx, esi, edi, false];
      if (ah === 0x2c || ah === 0x2a) return ok();
    }
    if (no === 0x31) {
      const ax = eax & 0xffff;
      if (ax === 0x0501) { const n = ((ebx & 0xffff) << 16) | (ecx & 0xffff), a = arena; arena += (n + 0xfff) & ~0xfff; if (arena > R.m8.length) throw new Error('DPMI arena exhausted'); return [eax, a >>> 16, a & 0xffff, edx, 0, (a & 0xffff) | 1, false]; }
      if (ax === 0x0502) return ok();
    }
    throw new Error('unhandled int 0x' + no.toString(16) + ' ax=' + (eax & 0xffff).toString(16));
  };
  return { int, log };
}

// I/O ports as re/emucore.py: one shared counter over all IN instructions drives the retrace bit (0x3da) and the PIT low byte (0x40); other ports read back the last OUT.
export function makePorts(inctr = 0) {
  const ports = {};
  return { inp: p => { inctr++; return p === 0x3da ? (inctr & 1 ? 8 : 0) : p === 0x40 ? (65535 - inctr * 37) & 255 : (ports[p] | 0); }, out: (p, v) => { ports[p] = v; } };
}
