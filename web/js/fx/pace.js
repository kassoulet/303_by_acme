// The two effects whose progress goes one step per picture in the original, held here at the speed of the emulator capture the port was
// made from. The original draws without waiting for anything, so they run as fast as the PC does: at one picture per timer tick (70 a
// second, what the player shows) they would go 5.4 and 3.85 times faster than in the capture. This is a choice, not a measurement of
// a real PC: nobody knows which speed the authors saw. new Demo(..., { original: true }) gives the original's one step per picture.
//   RINGS   scenes/rings.js: one new picture of the blob in the ring of 64, and one step of the frame count that starts the full tube
//           and its acceleration, per 5.4 timer ticks (705 ticks for 131 pictures)
//   SPIRAL  fx/spiralMesh.js: one turn of the mesh, handed from part to part, per 3.85 ticks (904 ticks / 235 pictures)
const RINGS = 5.4, SPIRAL = 3.85;
export const ringsPace = d => d.original ? 1 : RINGS;
export const spiralPace = d => d.original ? 1 : SPIRAL;
