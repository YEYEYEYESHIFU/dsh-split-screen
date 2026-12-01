# VERIFICATION — dsh-split-screen 1.8.0 on DSH 0.2.2-rc.5

Date: 2026-12-01. Scope: the four user reports behind 1.8.0 — a new
conversation could not be started while the split was up, the app was
sometimes resource intensive (plugin or host?), a conversation dropped on a
pane always grew the tree instead of replacing the pane, and a general review.

**Host under test:** the real desktop host, `@deepseek-ai/dsh-desktop
0.2.2-rc.5` (release commit `3f85d88`, the 2026-11-18 app build), launched
straight from `app.asar` — the same client packages the Electron app runs.
The live app, the live `~/.dsh` home and the live desktop profile were never
touched. (The plugin had only been verified on 0.2.1-rc.2 before.)

**Artifact under test:** `dsh-split-screen` 1.8.0 (repo `lib/client.js`).

## Harness (reusable)

`D:\Hermes\.tmp\dsh-harness\` — an isolated scratch `DSH_HOME` + scratch
`desktop` profile whose `node_modules/dsh-split-screen` is a copy of the repo.

| piece | role |
|---|---|
| `scripts/launch-host.cjs` | boots the real desktop host with no Electron window (Route B of `VERIFICATION-2026-10-19.md`): `DeepSeek Harness.exe` with `ELECTRON_RUN_AS_NODE=1`, `DSH_HOME=<scratch>`; prints the authenticated URL |
| `scripts/restart-host.sh` | stop + relaunch + wait for READY |
| `scripts/sync-plugin.sh` | copy the repo's plugin into the scratch profile |
| `scripts/probe_lib.py` | Playwright (headless Chromium 1600×900) page with console capture |
| `sc_new_session.py`, `sc_drop_replace.py`, `sc_send_in_blank_pane.py` | the three reported problems, end to end |
| `measure.py`, `profile.py`, `perf_counters.py`, `x_ab.py`, `x_cover2.py`, `x_reload.py`, `x_regression.py` | CPU/heap accounting, CPU profiles, A/B switches, crash-guard reloads, interaction regression |

The scratch home was seeded with read-only COPIES of 12 real conversations so
the panes show realistic transcripts. Evidence (screenshots, JSON) is in
`evidence/`. Streaming scenarios send short "no tools" prompts to those
copies only.

## Method

1. `node --check lib/client.js`, `npm test` → **176 ok / 0 FAIL** (16 smoke +
   160 safety; 1.7.0 had 133).
2. Reproduce each report on 1.7.0 with the same host and harness.
3. Fix, re-run the identical scenario.
4. Attribute cost with CDP `Performance.getMetrics` deltas and CPU profiles
   (`Profiler`), then A/B each change.

## Results

| Check | 1.7.0 on 0.2.2-rc.5 | 1.8.0 |
|---|---|---|
| **New session** while split is up, main view already on the blank | **FAIL** — panes and tree unchanged | **PASS** — blank opens in the focused pane, composer focused |
| New session, main view on a conversation | pass (root follower) | PASS |
| Ctrl+Alt+N with the blank already in a pane | no visible change | PASS (focus) |
| Typing + Enter in a pane opened by New session | pass | **PASS** — reply rendered in the pane (`pong`) |
| ⬎/⬏ → "New conversation" | — (did not exist) | **PASS** — new session created, third pane beside the anchor |
| **Drop on a pane's centre** | **FAIL** — tree grew to 3 panes | **PASS** — pane replaced, 2 panes, shape kept; ghost "Replace this pane" |
| Edge drop still splits | pass | PASS |
| Reboot/reload within 9 s of a split | **FAIL** — "paused after a crash" | **PASS** — split returns, no chip |
| Divider drag, Alt+T, picker pick, close pane, sidebar click-to-load | pass | PASS |
| Idle CPU (2–3 panes) | ≤0.1% core | ≤0.4% core |

### Resource use (main-thread time per second while streaming)

| scenario | 1.7.0 | 1.8.0 | notes |
|---|---|---|---|
| stock single view, 1 stream (reference) | 0.23 Task/s | 0.32 Task/s | heavier only because the seeded transcript grew between runs |
| split, 2 panes, 1 streaming | **0.52** Task/s, 0.27 Script/s | **0.32** Task/s, 0.12 Script/s | at parity with the stock view |
| split, 1 streaming, stock view on the same conversation | 0.55 Task/s, 372 MB | **0.31** Task/s, **79 MB** | the covered-column rule |
| split, 2 panes, 2 streaming | 0.55 Task/s | 0.36 Task/s | |
| split, 3 panes, 3 streaming | 0.56 Task/s, **543 MB** | 0.43 Task/s, **68 MB** | |
| idle, 3 panes | 276 MB | 50 MB | |

**Attribution (CPU profile, 1.7.0, one pane streaming):** the plugin's own
bundle was the largest single consumer — ~1.2 s of every 10 s, almost all in
one selector closure: the node dispatcher replaced the host's per-key
`useTurnData` with a whole-session `useSyncExternalStore` per chat node
(~15,000 node renders per stream, each re-evaluated on every token batch).
Keeping the host hook removed ~90% of the plugin's JS time. A/B of the other
observers (dock-row alignment loop, pane composer measure) showed no
measurable cost during streaming and they were left functional.

**Is it the plugin or DSH?** Both. Idle, the plugin costs nothing measurable;
streaming, 1.7.0 roughly doubled the main-thread work — that part was the
plugin and is fixed. What remains is the host's own rendering cost per
streaming conversation (plus its React work for the covered stock view, which
the plugin cannot unmount).

## Full-composition smoke (the live profile's plugin set)

A second scratch profile was built from COPIES of the live desktop profile's
`node_modules` with the live bundle order — `dsh-base`, `dsh-web-app`,
`dsh-session-hotkeys`, `dsh-cost-meter`, `dsh-split-screen` 1.8.0 — and booted
on the same real host (`x_full.py`, `x_hotkeys.py`). `@xmanrui/dsh-im` was left
out deliberately: it would connect the user's real chat bots from the scratch
home.

| check | result |
|---|---|
| boot, all bundles active; `health()` → `pluginVersion 1.8.0`, `testedHost: true` | PASS |
| split with two panes, both with a native composer; covered column stamped | PASS |
| `dsh-session-hotkeys` Alt+↓ / Alt+↑ / Alt+2 move the focused pane like a sidebar click | PASS |
| stock `/` command menu inside a pane composer (24 options) | PASS |
| New session → blank in the focused pane, keyboard focus in its composer; second press → same pane | PASS |
| centre drop replaces the pane | PASS |
| page errors / plugin failures | none |

## Residual limits

- With the covered column hidden, Chromium logs a *verbose*-level DevTools note
  ("Rendering was performed in a subtree hidden by content-visibility") each
  time the host's own scroll code reads layout inside that column while a
  conversation streams (≈25 per second). It is diagnostic output only — not
  shown at the default console level and not persisted — and the measured
  saving was taken with it present.

- Verified on the web composition of the real desktop host in headless
  Chromium, not inside the Electron window; Electron-specific behaviour
  (native menus, window chrome) is untested.
- The scratch profile has only `dsh-base`, `dsh-web-app` and this plugin. The
  live desktop profile also runs `dsh-session-hotkeys`, `dsh-im`,
  `dsh-cost-meter` and `dsh-result-only-view`; they were not part of this run.
- Model output varies between runs, so absolute numbers move by a few points;
  the stock reference in the same run is the fair baseline.
