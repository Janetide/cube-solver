// solver.ts — a from-scratch Kociemba two-phase Rubik's Cube solver.
//
// Written in this session for rubiks-cube-solver-01-run-20261129. No code is
// copied from min2phase, Cube Explorer, kociemba, cubejs or the kit baseline:
// the cubie model, the coordinates, the pruning tables (built by BFS at
// runtime) and the IDA* search below are my own implementation of the
// published two-phase algorithm. The 6 quarter-turn permutations are the
// geometry of the cube itself (a corner/edge moves where a face turn sends
// it); they are verified against the kit's checker model by the test script
// in /tmp (not shipped).
//
// Determinism: the search is cut off by a fixed node budget, never by the
// wall clock. No Date, no Math.random, no environment reads anywhere here.

export const FACE_NAMES = 'URFDLB';

// Corners: 0=URF 1=UFL 2=ULB 3=UBR 4=DFR 5=DLF 6=DBL 7=DRB
// Edges:   0=UR 1=UF 2=UL 3=UB 4=DR 5=DF 6=DL 7=DB 8=FR 9=FL 10=BL 11=BR
//
// A move is {cp, co, ep, eo} in destination-indexed form: applying move m to
// a cube C gives C' with
//   C'.cp[to] = C.cp[m.cp[to]],  C'.co[to] = (C.co[m.cp[to]] + m.co[to]) % 3
//   C'.ep[to] = C.ep[m.ep[to]],  C'.eo[to] = (C.eo[m.ep[to]] + m.eo[to]) % 2
// i.e. m.cp[to] is the source position whose cubie moves to position `to`.

interface MoveDef { cp: number[]; co: number[]; ep: number[]; eo: number[]; }

const BASIC: MoveDef[] = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Compose "apply a, then apply b".
function composeMove(a: MoveDef, b: MoveDef): MoveDef {
  const cp = new Array(8); const co = new Array(8);
  const ep = new Array(12); const eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    cp[to] = a.cp[b.cp[to]];
    co[to] = (a.co[b.cp[to]] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    ep[to] = a.ep[b.ep[to]];
    eo[to] = (a.eo[b.ep[to]] + b.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

const IDENTITY: MoveDef = {
  cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};

// The 18 moves: move m = face*3 + power (power 0 = quarter, 1 = half, 2 = prime).
export const MOVES18: MoveDef[] = [];
for (let f = 0; f < 6; f++) {
  let acc: MoveDef = IDENTITY;
  for (let p = 0; p < 3; p++) {
    acc = composeMove(acc, BASIC[f]);
    MOVES18.push(acc);
  }
}

export function moveName(m: number): string {
  return FACE_NAMES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}

// ---- Facelet string <-> cubie form (Kociemba order U,R,F,D,L,B) ----
// Facelet index = face*9 + (n-1). Corner positions list their facelets with
// the U/D facelet first; edge positions list the U/D (or F/B) facelet first.
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[]; }

export function fromFacelets(s: string): Cubie | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACE_NAMES[i]) return null;
  const cp = new Array(8); const co = new Array(8);
  const ep = new Array(12); const eo = new Array(12);
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const c0 = s[CORNER_FACELET[i][ori]];
    const c1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const c2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === c0 && cc[1] === c1 && cc[2] === c2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    cp[i] = j; co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    ep[i] = j; eo[i] = o;
  }
  return { cp, co, ep, eo };
}

export function toFacelets(c: Cubie): string {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACE_NAMES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) {
      out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
    }
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) {
      out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
    }
  }
  return out.join('');
}

export function applyMove(c: Cubie, m: number): Cubie {
  const mv = MOVES18[m];
  const cp = new Array(8); const co = new Array(8);
  const ep = new Array(12); const eo = new Array(12);
  for (let to = 0; to < 8; to++) { cp[to] = c.cp[mv.cp[to]]; co[to] = (c.co[mv.cp[to]] + mv.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { ep[to] = c.ep[mv.ep[to]]; eo[to] = (c.eo[mv.ep[to]] + mv.eo[to]) % 2; }
  return { cp, co, ep, eo };
}

export function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// ---- Coordinates ----
// twist: corner orientation, base-3 over co[0..6] (co[7] is forced). 0..2186.
// flip:  edge orientation, base-2 over eo[0..10] (eo[11] is forced). 0..2047.
// slice: positions of the 4 UD-slice edges (ep values 8..11) among the 12
//        edge positions, as a 4-subset index. 0..494.
// cpPerm:    corner permutation, factorial index. 0..40319.
// epPerm:    permutation of the 8 non-slice edges (values 0..7) among edge
//            positions 0..7 (only meaningful inside G1). 0..40319.
// slicePerm: permutation of the 4 slice edges among positions 8..11 (G1). 0..23.

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];

// Permutation (values 0..n-1) -> factorial (Lehmer) index.
export function permToIndex(p: ArrayLike<number>, n: number): number {
  let idx = 0;
  let used = 0;
  for (let i = 0; i < n; i++) {
    const v = p[i];
    let mask = ((1 << v) - 1) & ~used;
    let c = 0;
    while (mask) { mask &= mask - 1; c++; }
    idx = idx * (n - i) + c;
    used |= 1 << v;
  }
  return idx;
}

// Factorial index -> permutation, written into out (length n).
export function indexToPerm(idx: number, n: number, out: number[]): void {
  let rem = idx;
  let avail = 0;
  for (let k = 0; k < n; k++) avail |= 1 << k;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const c = (rem / f) | 0;
    rem -= c * f;
    // c-th set bit of avail
    let v = -1; let cnt = -1;
    for (let k = 0; k < n; k++) {
      if ((avail >> k) & 1) { cnt++; if (cnt === c) { v = k; break; } }
    }
    out[i] = v;
    avail &= ~(1 << v);
  }
}

export function twistOf(co: ArrayLike<number>): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}

export function coOfTwist(t: number, out: number[]): void {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { out[i] = t % 3; sum += out[i]; t = (t / 3) | 0; }
  out[7] = (3 - (sum % 3)) % 3;
}

export function flipOf(eo: ArrayLike<number>): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f = f * 2 + eo[i];
  return f;
}

export function eoOfFlip(f: number, out: number[]): void {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { out[i] = f % 2; sum += out[i]; f = (f / 2) | 0; }
  out[11] = sum % 2;
}

// Slice: mask (12 bits, 4 set) <-> index 0..494, lexicographic by positions.
const SLICE_MASK_TO_IDX = new Int16Array(4096).fill(-1);
const SLICE_IDX_TO_MASK = new Int16Array(495);
{
  let idx = 0;
  for (let a = 0; a < 9; a++) for (let b = a + 1; b < 10; b++)
    for (let c = b + 1; c < 11; c++) for (let d = c + 1; d < 12; d++) {
      const mask = (1 << a) | (1 << b) | (1 << c) | (1 << d);
      SLICE_MASK_TO_IDX[mask] = idx;
      SLICE_IDX_TO_MASK[idx] = mask;
      idx++;
    }
}

export function sliceOf(ep: ArrayLike<number>): number {
  let mask = 0;
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) mask |= 1 << i;
  return SLICE_MASK_TO_IDX[mask];
}

// The solved slice coordinate: slice edges (values 8..11) at positions 8..11.
// (Index 0 is the combination (0,1,2,3), not the solved state.)
export const SLICE_SOLVED = SLICE_MASK_TO_IDX[(1 << 8) | (1 << 9) | (1 << 10) | (1 << 11)];

// ---- Move tables (built once, at runtime) ----
const NTWIST = 2187, NFLIP = 2048, NSLICE = 495, NCP = 40320, NSP = 24;

let twistMove: Int16Array;   // [2187][18]
let flipMove: Int16Array;    // [2048][18]
let sliceMove: Int16Array;   // [495][18]
// Corner/edge permutation indices run to 40319 > 32767, so these MUST be
// Int32 (an Int16 silently wraps them and corrupts the search).
let cpMove18: Int32Array;    // [40320][18] corner permutation under any move
let cpMove10: Int32Array;    // [40320][10] corner permutation under phase-2 moves
let epMove10: Int32Array;    // [40320][10] middle-edge permutation, phase-2 moves
let spMove10: Int8Array;     // [24][10] slice-edge permutation, phase-2 moves

// Phase-2 moves (face*3+power): U,U2,U', D,D2,D', R2, L2, F2, B2.
const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
// Opposite face of each face (U<->D, R<->L, F<->B).
const OPP = [3, 4, 5, 0, 1, 2];

function buildMoveTables(): void {
  twistMove = new Int16Array(NTWIST * 18);
  flipMove = new Int16Array(NFLIP * 18);
  sliceMove = new Int16Array(NSLICE * 18);
  const co = new Array(8); const nco = new Array(8);
  for (let t = 0; t < NTWIST; t++) {
    coOfTwist(t, co);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES18[m];
      for (let to = 0; to < 8; to++) nco[to] = (co[mv.cp[to]] + mv.co[to]) % 3;
      twistMove[t * 18 + m] = twistOf(nco);
    }
  }
  const eo = new Array(12); const neo = new Array(12);
  for (let f = 0; f < NFLIP; f++) {
    eoOfFlip(f, eo);
    for (let m = 0; m < 18; m++) {
      const mv = MOVES18[m];
      for (let to = 0; to < 12; to++) neo[to] = (eo[mv.ep[to]] + mv.eo[to]) % 2;
      flipMove[f * 18 + m] = flipOf(neo);
    }
  }
  for (let s = 0; s < NSLICE; s++) {
    const mask = SLICE_IDX_TO_MASK[s];
    for (let m = 0; m < 18; m++) {
      const epT = MOVES18[m].ep;
      let nmask = 0;
      for (let to = 0; to < 12; to++) if ((mask >> epT[to]) & 1) nmask |= 1 << to;
      sliceMove[s * 18 + m] = SLICE_MASK_TO_IDX[nmask];
    }
  }
  cpMove18 = new Int32Array(NCP * 18);
  cpMove10 = new Int32Array(NCP * 10);
  epMove10 = new Int32Array(NCP * 10);
  spMove10 = new Int8Array(NSP * 10);
  const p = new Array(8); const np = new Array(8);
  for (let i = 0; i < NCP; i++) {
    indexToPerm(i, 8, p);
    for (let m = 0; m < 18; m++) {
      const cpT = MOVES18[m].cp;
      for (let to = 0; to < 8; to++) np[to] = p[cpT[to]];
      cpMove18[i * 18 + m] = permToIndex(np, 8);
    }
    for (let mi = 0; mi < 10; mi++) {
      const m = P2_MOVES[mi];
      const cpT = MOVES18[m].cp;
      for (let to = 0; to < 8; to++) np[to] = p[cpT[to]];
      cpMove10[i * 10 + mi] = permToIndex(np, 8);
      const epT = MOVES18[m].ep;
      for (let to = 0; to < 8; to++) np[to] = p[epT[to]];
      epMove10[i * 10 + mi] = permToIndex(np, 8);
    }
  }
  const sp = new Array(4); const nsp = new Array(4);
  for (let i = 0; i < NSP; i++) {
    indexToPerm(i, 4, sp);
    for (let mi = 0; mi < 10; mi++) {
      const epT = MOVES18[P2_MOVES[mi]].ep;
      for (let to = 0; to < 4; to++) nsp[to] = sp[epT[8 + to] - 8];
      spMove10[i * 10 + mi] = permToIndex(nsp, 4);
    }
  }
}

// ---- Pruning tables (BFS distances from solved, built at runtime) ----
let sliceTwistPrune: Int8Array; // [495*2187]
let sliceFlipPrune: Int8Array;  // [495*2048]
let twistFlipPrune: Int8Array;  // [2187*2048]
let cpSlicePrune: Int8Array;    // [40320*24]
let epPrune: Int8Array;         // [40320]

function buildPruningTables(): void {
  // Combined (slice, twist): distance in the product space, 18 moves.
  // BFS starts at the solved combined state (slice solved, twist 0).
  sliceTwistPrune = new Int8Array(NSLICE * NTWIST);
  sliceTwistPrune.fill(-1);
  {
    const q = new Int32Array(NSLICE * NTWIST);
    let head = 0; let tail = 0;
    const start = SLICE_SOLVED * NTWIST;
    sliceTwistPrune[start] = 0; q[tail++] = start;
    while (head < tail) {
      const s = q[head++];
      const slice = (s / NTWIST) | 0;
      const twist = s % NTWIST;
      const d = sliceTwistPrune[s] + 1;
      const sb = slice * 18; const tb = twist * 18;
      for (let m = 0; m < 18; m++) {
        const ns = sliceMove[sb + m] * NTWIST + twistMove[tb + m];
        if (sliceTwistPrune[ns] === -1) { sliceTwistPrune[ns] = d; q[tail++] = ns; }
      }
    }
  }
  // Combined (slice, flip).
  sliceFlipPrune = new Int8Array(NSLICE * NFLIP);
  sliceFlipPrune.fill(-1);
  {
    const q = new Int32Array(NSLICE * NFLIP);
    let head = 0; let tail = 0;
    const start = SLICE_SOLVED * NFLIP;
    sliceFlipPrune[start] = 0; q[tail++] = start;
    while (head < tail) {
      const s = q[head++];
      const slice = (s / NFLIP) | 0;
      const flip = s % NFLIP;
      const d = sliceFlipPrune[s] + 1;
      const sb = slice * 18; const fb = flip * 18;
      for (let m = 0; m < 18; m++) {
        const ns = sliceMove[sb + m] * NFLIP + flipMove[fb + m];
        if (sliceFlipPrune[ns] === -1) { sliceFlipPrune[ns] = d; q[tail++] = ns; }
      }
    }
  }
  // Combined (twist, flip): distance in the product space, 18 moves.
  // This third pairwise table tightens the phase-1 heuristic (h1 is the max
  // of the three), which is what makes deeper phase-1 depths affordable.
  twistFlipPrune = new Int8Array(NTWIST * NFLIP);
  twistFlipPrune.fill(-1);
  {
    const q = new Int32Array(NTWIST * NFLIP);
    let head = 0; let tail = 0;
    twistFlipPrune[0] = 0; q[tail++] = 0;
    while (head < tail) {
      const s = q[head++];
      const twist = (s / NFLIP) | 0;
      const flip = s % NFLIP;
      const d = twistFlipPrune[s] + 1;
      const tb = twist * 18; const fb = flip * 18;
      for (let m = 0; m < 18; m++) {
        const ns = twistMove[tb + m] * NFLIP + flipMove[fb + m];
        if (twistFlipPrune[ns] === -1) { twistFlipPrune[ns] = d; q[tail++] = ns; }
      }
    }
  }
  // Phase 2: combined (corner perm, slice perm), 10 moves.
  cpSlicePrune = new Int8Array(NCP * NSP);
  cpSlicePrune.fill(-1);
  {
    const q = new Int32Array(NCP * NSP);
    let head = 0; let tail = 0;
    cpSlicePrune[0] = 0; q[tail++] = 0;
    while (head < tail) {
      const s = q[head++];
      const cp = (s / NSP) | 0;
      const sp = s % NSP;
      const d = cpSlicePrune[s] + 1;
      const cb = cp * 10; const sb = sp * 10;
      for (let mi = 0; mi < 10; mi++) {
        const ns = cpMove10[cb + mi] * NSP + spMove10[sb + mi];
        if (cpSlicePrune[ns] === -1) { cpSlicePrune[ns] = d; q[tail++] = ns; }
      }
    }
  }
  // Phase 2: middle-edge permutation, 10 moves.
  epPrune = new Int8Array(NCP);
  epPrune.fill(-1);
  {
    const q = new Int32Array(NCP);
    let head = 0; let tail = 0;
    epPrune[0] = 0; q[tail++] = 0;
    while (head < tail) {
      const s = q[head++];
      const d = epPrune[s] + 1;
      const base = s * 10;
      for (let mi = 0; mi < 10; mi++) {
        const ns = epMove10[base + mi];
        if (epPrune[ns] === -1) { epPrune[ns] = d; q[tail++] = ns; }
      }
    }
  }
}

let tablesBuilt = false;
export function initTables(): void {
  if (tablesBuilt) return;
  buildMoveTables();
  buildPruningTables();
  tablesBuilt = true;
}

// Debug/verification: max BFS depth and unvisited count per pruning table.
export function tableStats(): Record<string, { max: number; unvisited: number; size: number }> {
  const stat = (a: Int8Array) => {
    let max = 0; let unvisited = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === -1) unvisited++;
      else if (a[i] > max) max = a[i];
    }
    return { max, unvisited, size: a.length };
  };
  return {
    sliceTwist: stat(sliceTwistPrune), sliceFlip: stat(sliceFlipPrune), twistFlip: stat(twistFlipPrune),
    cpSlice: stat(cpSlicePrune), ep: stat(epPrune),
  };
}

// ---- Search ----
// Structure (the published Kociemba two-phase search): phase 1 by iterative
// deepening on its depth d1 (0, 1, 2, ...), phase 2 only at the leaves that
// land in G1, phase 2 by iterative deepening on its depth d2. The best
// solution found so far caps the search (only strictly shorter totals are
// accepted), so the loop converges on the shortest solution within budget.
//
// Node budget: the only cut-off. Counting nodes (not wall time) keeps the
// search byte-for-byte deterministic across executions.

const MAX_DEPTH = 24;
const MAX_D1 = 13; // phase-1 depth cap: 12 is the max phase-1 distance, 13 is
// one extra depth for shorter totals (its tree is large, so the node budget
// bounds it); deeper is not affordable inside the 60 s wall.
const MAX_TOTAL = 22;

// Phase-2 moves (face*3+power): U,U2,U', D,D2,D', R2, L2, F2, B2.
// (P2_MOVES is defined above, in the move-table section.)
const P2_INDEX = new Int8Array(18).fill(-1);
for (let i = 0; i < P2_MOVES.length; i++) P2_INDEX[P2_MOVES[i]] = i;
const IS_P2_MOVE = new Uint8Array(18);
for (const m of P2_MOVES) IS_P2_MOVE[m] = 1;

// Allowed next moves by last face (0..5, 6 = start): the same face is
// excluded, and of an opposite-face pair only the increasing order is kept
// (U before D, R before L, F before B) since opposite turns commute.
function allowedMoves(lastFace: number, moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (lastFace < 6 && OPP[f] === lastFace && f < lastFace) continue;
    out.push(m);
  }
  return out;
}
const ALL_MOVES: number[] = [];
for (let m = 0; m < 18; m++) ALL_MOVES.push(m);
const NEXT1: number[][] = [];
const NEXT2: number[][] = [];
for (let last = 0; last <= 6; last++) {
  NEXT1.push(allowedMoves(last, ALL_MOVES));
  NEXT2.push(allowedMoves(last, P2_MOVES));
}

function h1(twist: number, flip: number, slice: number): number {
  const a = sliceTwistPrune[slice * NTWIST + twist];
  const b = sliceFlipPrune[slice * NFLIP + flip];
  const c = twistFlipPrune[twist * NFLIP + flip];
  let m = a > b ? a : b;
  return c > m ? c : m;
}

function h2(cp: number, ep: number, sp: number): number {
  const a = cpSlicePrune[cp * NSP + sp];
  const b = epPrune[ep];
  return a > b ? a : b;
}

// Per-solve state.
const path: number[] = new Array(MAX_DEPTH).fill(-1);
let S_best: number[] | null = null;
let S_bestLen = MAX_TOTAL + 1;
let S_stop = false;
let S_used = 0;
let S_p1 = 0;
let S_p2 = 0;
let S_limit = 0;
let S_cp0 = 0;
const S_ep0 = new Int8Array(12);
// Scratch edge arrays for replaying a phase-1 path.
const S_eA = new Int8Array(12);
const S_eB = new Int8Array(12);

// Phase-2 exact-depth DFS: can this state be solved in exactly `togo`
// phase-2 moves? `depth` is the absolute depth (path[depth] is written).
function phase2DFS(cp: number, ep: number, sp: number, depth: number, togo: number, lastFace: number): boolean {
  S_p2++;
  if (++S_used > S_limit) { S_stop = true; return false; }
  if (togo === 0) return h2(cp, ep, sp) === 0;
  if (h2(cp, ep, sp) > togo) return false;
  for (const m of NEXT2[lastFace]) {
    const mi = P2_INDEX[m];
    path[depth] = m;
    if (phase2DFS(cpMove10[cp * 10 + mi], epMove10[ep * 10 + mi], spMove10[sp * 10 + mi], depth + 1, togo - 1, (m / 3) | 0)) return true;
    if (S_stop) return false;
  }
  return false;
}

// Phase 2 for a G1 state reached by path[0..d1): replay the path from the
// initial cube to get the phase-2 coordinates, then try d2 = d2min, ... while
// the total stays under the best found so far.
function startPhase2(d1: number): void {
  let cp = S_cp0;
  S_eA.set(S_ep0);
  let cur = S_eA; let nxt = S_eB;
  for (let i = 0; i < d1; i++) {
    const m = path[i];
    cp = cpMove18[cp * 18 + m];
    const epT = MOVES18[m].ep;
    for (let j = 0; j < 12; j++) nxt[j] = cur[epT[j]];
    const tmp = cur; cur = nxt; nxt = tmp;
  }
  const ep = permToIndex(cur.subarray(0, 8), 8);
  const sp = permToIndex([cur[8] - 8, cur[9] - 8, cur[10] - 8, cur[11] - 8], 4);
  const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
  const d2min = h2(cp, ep, sp);
  for (let d2 = d2min; d1 + d2 < S_bestLen; d2++) {
    if (phase2DFS(cp, ep, sp, d1, d2, last)) {
      S_best = Array.from(path.slice(0, d1 + d2));
      S_bestLen = d1 + d2;
      return;
    }
    if (S_stop) return;
  }
}

// Phase-1 DFS to exactly `togo` more moves. At a leaf (togo 0) in G1, try
// phase 2 — unless the last phase-1 move was itself a phase-2 move, in which
// case that G1 state was already tried at a shorter d1.
function phase1DFS(depth: number, togo: number, twist: number, flip: number, slice: number, lastFace: number): void {
  S_p1++;
  if (++S_used > S_limit) { S_stop = true; return; }
  if (togo === 0) {
    if (twist === 0 && flip === 0 && slice === SLICE_SOLVED &&
        (depth === 0 || !IS_P2_MOVE[path[depth - 1]])) {
      startPhase2(depth);
    }
    return;
  }
  if (h1(twist, flip, slice) > togo) return;
  for (const m of NEXT1[lastFace]) {
    path[depth] = m;
    phase1DFS(depth + 1, togo - 1, twistMove[twist * 18 + m], flipMove[flip * 18 + m], sliceMove[slice * 18 + m], (m / 3) | 0);
    if (S_stop) return;
  }
}

export interface SolveStats {
  moves: number[];
  nodes: number;
  attempts: { d1: number; nodes: number; bestLen: number }[];
  p1: number;
  p2: number;
}

// Solve one cube within `nodeBudget` nodes. Returns null only when no
// solution of at most 22 moves was found inside the budget.
export function solveCube(cube: Cubie, nodeBudget: number): SolveStats | null {
  const twist = twistOf(cube.co);
  const flip = flipOf(cube.eo);
  const slice = sliceOf(cube.ep);
  S_cp0 = permToIndex(cube.cp, 8);
  S_ep0.set(cube.ep);
  S_best = null;
  S_bestLen = MAX_TOTAL + 1;
  S_stop = false;
  S_used = 0; S_p1 = 0; S_p2 = 0;
  S_limit = nodeBudget;
  const attempts: SolveStats['attempts'] = [];
  for (let d1 = 0; d1 < S_bestLen && d1 <= MAX_D1 && !S_stop; d1++) {
    const before = S_used;
    phase1DFS(0, d1, twist, flip, slice, 6);
    attempts.push({ d1, nodes: S_used - before, bestLen: S_bestLen });
  }
  if (!S_best) return null;
  return { moves: S_best, nodes: S_used, attempts, p1: S_p1, p2: S_p2 };
}
