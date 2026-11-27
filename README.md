# Diff two texts faster — a fast makefun-diff drop-in

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/competitions/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/muhamadfajar160299-ctrl/makefun-entry-diff-speed-20261127/rank.svg)](https://make.fun/competitions/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/muhamadfajar160299-ctrl/makefun-entry-diff-speed-20261127/reward.svg)](https://make.fun/competitions/diff-speed-01-run-20261126)

An original, dependency-free implementation of makefun-diff 1.0.0 that
answers exactly as the reference does on every case, only faster.

`solve.js` exports `run(input)`, which returns makefun-diff's patch of
`{ old, new }` as one string: common prefix and suffix trimming, then
Myers' greedy search over interned line ids (deletion wins ties, as
makefun-diff specifies), rendered with 3 lines of context, hunks merged
across gaps of at most 6 kept lines, and a `%` line after any line that
ends its text without a newline. `main.ts` reads the cases from
`/input/cases.json` and writes the answers to `/output/answers.json`.

No public diff library is used or copied; the implementation was written
from the competition's prose specification.
