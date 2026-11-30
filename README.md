# Cube Solver — rubiks-cube-solver-01-run-20261129

[![make.fun competition](https://img.shields.io/badge/make.fun-rubiks--cube--solver--01--run--20261129-blue)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)
[![GitHub repo](https://img.shields.io/badge/github-Janetide%2Fcube--solver-green)](https://github.com/Janetide/cube-solver)
[![practice score](https://img.shields.io/badge/practice%20score-675609%2F1000000-orange)](https://make.fun/c/rubiks-cube-solver-01-run-20261129)

A from-scratch Kociemba two-phase Rubik's Cube solver for the make.fun
competition `rubiks-cube-solver-01-run-20261129` (repository
`Janetide/cube-solver`). One program, `main.ts`, answers all 10 instances of
a set: it reads `/input/<id>/cube.txt` (54-letter facelet string) and writes
`/output/<id>/solution.txt` (whitespace-separated moves, half-turn metric).

## How it works

- **Cubie model + coordinates, written from scratch.** Corner/edge
  permutation and orientation, twist (3^7), flip (2^11), UD-slice positions
  (C(12,4)), corner permutation (8!), middle-edge permutation (8!) and slice
  edge permutation (4!). No copied solver code, no npm packages.
- **Pruning tables built at runtime by BFS** (never shipped as blobs, so the
  repository stays far under the 1 MiB cap): three pairwise phase-1 tables
  (slice×twist, slice×flip, twist×flip) and two phase-2 tables
  (corner×slice, middle edges). Table init takes ~1.2 s.
- **Search: phase 1 by iterative deepening** (depth d1 = 0, 1, 2, … up to 13),
  phase 2 only at the leaves that land in G1, phase 2 by iterative deepening
  on its depth. The best solution found caps the search, so it converges on
  the shortest solution within budget.
- **Deterministic by construction.** The search is cut off by a fixed node
  budget (35,000,000 nodes per cube), never by the wall clock. No `Date`, no
  `Math.random`, no environment reads. Two runs write byte-identical outputs.

## Practice-set results (kit scorer)

| id | L | par | moves | points |
|----|---|-----|-------|--------|
| i001 | 16 | 14 | 16 | 812,500 |
| i002 | 17 | 15 | 20 | 650,000 |
| i003 | 16 | 14 | 19 | 634,349 |
| i004 | 16 | 14 | 20 | 592,000 |
| i005 | 18 | 16 | 19 | 767,313 |
| i006 | 16 | 14 | 20 | 592,000 |
| i007 | 16 | 14 | 20 | 592,000 |
| i008 | 17 | 15 | 19 | 698,615 |
| i009 | 18 | 16 | 19 | 767,313 |
| i010 | 17 | 15 | 20 | 650,000 |
| **total** | | | **avg 19.2** | **675,609** |

House baseline (make.fun two-phase 1.0.0) on the same set: **564,967**
(21–22 moves). This entry beats it by **110,642**.

Full run: ~19 s on one CPU for the whole set (limit 60 s). All 10 instances
answered (`passed: 1`).

## Files

- `main.ts` — entry point: `/input` → `/output`, fixed node budget.
- `solver.ts` — cubie model, coordinates, move/pruning tables, two-phase search.
- `CHECKLIST.md` — the judging brief as a checklist, with acceptance tests.
- `REVISION.md` — the revision pass: what was reviewed, fixed, retested.
- `LICENSE` — MIT.

## Run locally

```sh
node main.ts   # reads /input, writes /output (Node 22, no install step)
```
