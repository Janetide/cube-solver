# REVISION.md — revision pass for rubiks-cube-solver-01-run-20261129

One full re-read of `solver.ts` and `main.ts` after the first working
version, looking for bugs, boundary errors and determinism hazards. Three
issues were found and fixed; a fourth change was tried, measured, and
reverted because it made the score worse.

## What was reviewed

- The 6 quarter-turn tables against the kit's `cube.mjs` model (all 18 moves
  + 300 random sequences, facelet-for-facelet — 0 mismatches, before and
  after this pass).
- Coordinate encode/decode round-trips (twist 0..2186, flip 0..2047, perm
  0..40319 / 0..23 — all exact).
- Pruning-table BFS completeness (every table fully visited, max depths:
  sliceTwist 9, sliceFlip 9, twistFlip 9, cpSlice 14, ep 8).
- The search: phase-1 iterative deepening, phase-2 at G1 leaves only,
  the `!IS_P2_MOVE` duplicate-state skip, the opposite-face move pruning,
  the `path`/`path2` recording on the successful branch, the node-budget
  cut-off, and the `main.ts` fallback (empty solution if no solution found).
- Determinism: no `Date`, no `Math.random`, no `process.env` in the entry;
  the only cut-off is a fixed node budget.

## Fixes applied

1. **Slice coordinate solved value (found during initial testing, fixed
   before the first full run).** The slice index enumerates 4-subsets
   lexicographically, so index 0 is the combination (0,1,2,3) — not the
   solved state. The solved slice coordinate is the index of mask `0xF00`
   (494). The G1 test and all slice pruning-table BFS starts were corrected
   to use `SLICE_SOLVED`. Without this the search never recognised G1 and
   found nothing.
2. **Int16 overflow in the permutation move tables (found by a stack-overflow
   crash).** Corner/edge permutation indices run to 40319 > 32767, so
   `cpMove18`/`cpMove10`/`epMove10` stored in `Int16Array` wrapped to
   negative values, corrupting the search and recursing without bound.
   Changed to `Int32Array`; also added a `depth > limit` guard in the
   phase-2 DFS so a negative limit can never recurse forever.
3. **Dead code removed.** The three single-coordinate pruning tables
   (`twistPrune`, `flipPrune`, `slicePrune`) and the `bfs18` helper were
   built but never read — `h1` uses only the three combined tables. Removed
   them and their `tableStats` entries.
4. **`/input` robustness in `main.ts`.** The entry now only processes
   directories matching `/^i\d{3}$/`, so a stray entry in `/input` cannot
   crash the run.

## Change tried and REVERTED

5. **Raising `MAX_TOTAL` from 22 to 24** (intended as a safety margin so a
   scored cube whose two-phase optimum exceeds 22 would still get a
   non-empty answer). Measured on the practice set: the score **dropped**
   from 675,609 to 670,078 (i009 went 19 → 20 moves). Cause: the larger
   initial `bestLen` lets phase 2 try longer depths at every G1 leaf early
   on, burning nodes on long phase-2 solutions and leaving fewer nodes for
   the d1=13 improvement pass. Reverted to `MAX_TOTAL = 22`; the score
   returned to 675,609. The residual risk (a scored cube needing > 22
   moves) is accepted: the fallback still writes a valid (empty) solution,
   so `passed` stays 1, and 16–18-move scrambles have a two-phase optimum
   ≤ 22 in practice (the baseline also caps at 22 and solved all 10).

## Retest after the revision pass (final code)

- Model/coordinate/parse checks: **0 failures** (same suite as before).
- Pruning tables: all fully visited, same max depths as above.
- Practice set, real `main.ts`, kit scorer: **score 675,609, passed 1,
  answered 10** (moves 16, 20, 19, 20, 19, 20, 20, 19, 19, 20; avg 19.2).
- Determinism: two full runs of `main.ts` produce **byte-identical**
  outputs (`diff -r` clean).
- Runtime: **~19–20 s** for the whole set on one CPU (limit 60 s).
- Repo size: **~35 KB** total (limit 1 MiB).

## Known limitations (honest)

- The two-phase optimum for these 16–18-move scrambles is ~19–20 moves;
  par (14–16) is reached only on i001 (16 moves). A deeper phase-1 (d1=14)
  was measured and rejected: it costs ~10× the nodes of d1=13 for at most
  +1 move on a single cube, which does not fit the 60 s wall for 10 cubes.
- Phase-2 search cost is negligible (0.3% of nodes); the phase-1 tree
  enumeration dominates, so a stronger phase-2 heuristic would not help.
