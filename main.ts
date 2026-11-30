// rubiks-cube-solver-01-run-20261129: a from-scratch Kociemba two-phase
// solver. Reads /input/<id>/cube.txt, writes /output/<id>/solution.txt.
// Deterministic: the search is cut off by a fixed node budget, never by the
// wall clock. No network, no installs, only Node built-ins and solver.ts.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets, initTables, solveCube, moveName } from './solver.ts';

// Fixed work budget per cube (nodes). 10 cubes share one 60 s wall budget;
// 35M nodes/cube runs in ~19 s on one CPU here (init included), leaving a
// wide margin even if the grading container is several times slower, while
// still buying the d1=13 improvements over a 25M budget. Deterministic: the
// same input always yields the same output bytes.
const NODE_BUDGET_PER_CUBE = 35000000;

const I = '/input';
const O = '/output';

initTables();
for (const id of readdirSync(I).sort()) {
  if (!/^i\d{3}$/.test(id)) continue;
  const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
  const res = solveCube(cube, NODE_BUDGET_PER_CUBE);
  const moves = res ? res.moves : [];
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
