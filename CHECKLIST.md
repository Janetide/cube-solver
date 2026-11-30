# CHECKLIST — rubiks-cube-solver-01-run-20261129

Derived from kit `competition.yaml` + `RULES.txt` (read 2026-11-29). Each item has an acceptance test.

## Competition / runtime
- [x] **C1 — Entrypoint**: `main.ts` at repository root; runs as `node /bot/main.ts` on Node 22 (erasable TS only, no install step).
  - Accept: `node main.ts` runs on this machine (Node 24.22.1, same stripping behaviour) with `/input`, `/output` dirs.
- [x] **C2 — JS/TS source only, nothing installed at runtime**: no `node_modules`, no npm, no network, only Node built-ins + committed source.
  - Accept: repo contains only `.ts`/`.md`/LICENSE files; `grep -r "require("` / imports only `node:*`.
- [x] **C3 — 10 instances, one run**: reads `/input/i001..i010/cube.txt`, writes `/output/<id>/solution.txt` for each, creating `/output/<id>/` itself.
  - Accept: all 10 outputs exist after one run on the practice set.
- [x] **C4 — Format**: each `solution.txt` is UTF-8, ≤1024 bytes, whitespace-separated moves from {U,R,F,D,L,B} × {'',2,'}; empty file NOT allowed (must solve).
  - Accept: kit scorer marks all 10 valid; checker replays to solved.
- [x] **C5 — 60 s wall for the whole set**: one run over 10 instances finishes well under 60 s (target < 30 s on this machine).
  - Accept: timed runs on practice set.
- [x] **C6 — Determinism**: two executions write byte-identical outputs. No wall-clock reads, no `Math.random` without fixed seed, no env-var variation, no `Date`.
  - Accept: run twice, `diff -r` outputs identical; `grep` for `Date`, `Math.random`, `performance.now`, `process.env` in main.ts/solver = none (except none at all).
- [x] **C7 — Repo ≤ 1 MiB (1,048,576 bytes)**: all files together.
  - Accept: `du -sb` / sum of file sizes ≤ 1,048,576.
- [x] **C8 — Score strictly above house baseline** (two-phase 1.0.0, practice score 564,967; solutions 21–22 moves).
  - Accept: kit scorer on practice set gives total > 564,967. Target: avg ≤ 18 moves (≈740k+), stretch ≤ 17 (≈800k+), best ≤ par (1,000,000).
- [x] **C9 — Every instance answered** (`passed = 1`): no instance left unanswered; a non-solving solution scores 0 and an unanswered instance forfeits reward eligibility.
  - Accept: scorer `passed: 1`, `answered: 10`.
- [x] **C10 — Scoring metric**: half-turn metric; per-instance 200 + 800·min(1, par/moves)²; par = L−2 (14/15/16 on practice set).
  - Accept: per-instance points verified against moves/par in the report table.

## Solver correctness
- [x] **C11 — Move model correct**: own cubie model + 18 move tables reproduce the kit's `cube.mjs` behaviour for all 18 moves and random sequences.
  - Accept: test script compares facelet strings vs kit model for all 18 single moves + 200 random sequences; 0 mismatches.
- [x] **C12 — From-scratch two-phase**: own Kociemba two-phase (phase 1 → G1, phase 2 within G1), own code, no copied min2phase/Cube Explorer/kociemba/cubejs/baseline code; no npm packages.
  - Accept: code written in this session; `grep` shows no import of kit files; baseline files never copied into the repo.
- [x] **C13 — Tables fit the budget**: pruning tables generated at runtime (BFS), not shipped as multi-MB blobs; repo stays ≤ 1 MiB.
  - Accept: repo has no table data files; init time measured and reported.
- [ ] **C14 — Practice set results**: each instance solved, moves ≤ par target (14–16) where possible; record moves, par, time per instance + total.
  - Accept: results table in the final report; any instance > par is reported honestly.

## Repo / submission hygiene (build-side)
- [x] **C15 — No old builds read**: never read `physics-build`, `flight-game-build` or any other old build files.
  - Accept: no such paths accessed in this session.
- [x] **C16 — Paths are string literals**: no `process.env` used to read program paths in the entry code.
  - Accept: `grep process.env main.ts solver.ts` → no matches. (Starter used env vars; this entry uses `/input` + `/output` literals.)
- [x] **C17 — README.md has 3 LIVE badges**, badge URLs containing slug `rubiks-cube-solver-01-run-20261129` and owner/repo `Janetide/cube-solver`.
  - Accept: README contains 3 badge markdown lines with those strings.
- [x] **C18 — MIT LICENSE** at repo root (`LICENSE` file).
  - Accept: file exists, MIT text.
- [x] **C19 — Real revision pass + REVISION.md**: re-read all code for bugs/boundaries/determinism, fix what is found, record what was reviewed/changed/retested.
  - Accept: REVISION.md exists with review notes, fixes, retest results.
- [x] **C20 — No commit / push / submit by this builder**: files only left in the work directory; handoff to the main agent.
  - Accept: no `git commit/push`, no `makefun submit` run in this session.

## Verification
- [ ] **C21 — Local grade with kit scorer**: run entry on practice set, score with `program/scorer/score.ts`, record `scores.json`.
  - Accept: scores.json present, score > 564,967, passed = 1.
- [ ] **C22 — Determinism double-run**: run entry twice on practice set, byte-compare all outputs.
  - Accept: identical.
- [ ] **C23 — Baseline comparison**: baseline practice score 564,967 (21–22 moves) vs this entry, per instance.
  - Accept: comparison table in the final report.

## Baseline reference (measured 2026-11-29)
| id | L | par | baseline moves | baseline pts |
|----|---|-----|----------------|--------------|
| i001 | 16 | 14 | 21 | 555,556 |
| i002 | 17 | 15 | 22 | 571,901 |
| i003 | 16 | 14 | 22 | 523,967 |
| i004 | 16 | 14 | 22 | 523,967 |
| i005 | 18 | 16 | 22 | 623,140 |
| i006 | 16 | 14 | 22 | 523,967 |
| i007 | 16 | 14 | 22 | 523,967 |
| i008 | 17 | 15 | 22 | 571,901 |
| i009 | 18 | 16 | 22 | 623,140 |
| i010 | 17 | 15 | 21 | 608,163 |
| **total** | | | | **564,967** |

## Final acceptance (measured 2026-11-29, revised code)

- C5/C6: two full runs of the real `main.ts`, ~19–20 s each (limit 60 s);
  outputs byte-identical (`diff -r` clean).
- C8/C9/C10/C21/C23: kit scorer on the practice set —
  `{"score":675609,"passed":1,"answered":10,"instances":10,
  "i001":812500,"i002":650000,"i003":634349,"i004":592000,"i005":767313,
  "i006":592000,"i007":592000,"i008":698615,"i009":767313,"i010":650000}`.
  Baseline 564,967 → beaten by 110,642.
- C7: repo total 39,451 bytes (limit 1,048,576).
- C14: moves per instance 16, 20, 19, 20, 19, 20, 20, 19, 19, 20
  (par 14, 15, 14, 14, 16, 14, 14, 15, 16, 15). Only i001 (16) is above its
  par of 14 by 2; none is at or under par. All 10 solved. See README.md for
  the table; see REVISION.md for why par is mostly out of reach (two-phase
  optimum ~19–20) and what was tried.
- C22: determinism verified (above).
