# aether-drifter

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/zesty-sparrow-80-3384/aether-drifter/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/zesty-sparrow-80-3384/aether-drifter/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

AETHER DRIFTER: SECTOR ZERO — a Canvas 2D top-down space exploration game. Pilot a survey ship across a procedurally generated sector (Mulberry32 seed 20261204): scan planets, travel between 4 worlds, a 45-asteroid belt, 3 anomalies and a jump gate, extract Xeno-Ore, land the rover on a Cryo-Crystal surface, buy 4 upgrades across 2 levels, and complete 3 missions to uncover the Precursor trail. Mouse-follow flight, Web Audio synth, no libraries, no network.

## Run it

```sh
# Play: open game/index.html in desktop Chrome (static files, no server needed)
# Regenerate the hand-in dossier (deterministic, stdlib only):
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` validates the entry on disk, copies `game/` and `screenshots/` to the output directory, and writes `dossier.json` — two runs over the same repository write the same bytes.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
