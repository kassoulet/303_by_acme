// The spiked blob of scene 3 (and 4): spikey.dat from MUSTARD.PAK, read at start-up by 0x113cf8.
//
// About the "generating noise... smoothing noise. tracing contours... done. %d points, %d triangles" messages: they belong to an
// isosurface generator (0x11a384..0x11b2e8 with its helpers 0x118b18..0x11a220) that is still in the executable but is dead code:
// nothing calls 0x11a384 (no direct call, no pointer to it anywhere in the flip-0 memory), and the messages are not printed in the
// captured run. The authors ran it once and shipped its output as spikey.dat. So the port only needs this reader, and the 2336 rand()
// calls made while loading are 2048 by 0x117af8 (the 0..3 noise bytes at 0x197e48), 256 by 0x1284f4 and 32 elsewhere, none of them
// by a mesh generator.
//
// File: int32 point count (899), int32 triangle count (1794), then per point four float32 (x, y, z of a unit direction and its
// length: the blob is a sphere-like surface given as direction * radius), then per triangle three int32 point indices.
// In memory (0x19c488, 0x40 bytes per point) the program adds the morphed position, the normal, the depth, the projected x, y,
// the z bucket and the environment-map u, v; the port keeps those in typed arrays (see scenes/contours.js).
export function loadMesh(pak) {
  const b = pak.load('spikey.dat'), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const points = dv.getInt32(0, true), triangles = dv.getInt32(4, true);
  const dir = new Float32Array(points * 3), radius = new Float32Array(points), faces = new Int32Array(triangles * 3);
  let o = 8;
  for (let i = 0; i < points; i++, o += 16) {
    dir[3 * i] = dv.getFloat32(o, true); dir[3 * i + 1] = dv.getFloat32(o + 4, true); dir[3 * i + 2] = dv.getFloat32(o + 8, true);
    radius[i] = dv.getFloat32(o + 12, true);
  }
  for (let i = 0; i < triangles * 3; i++, o += 4) faces[i] = dv.getInt32(o, true);
  return { points, triangles, dir, radius, faces };
}
