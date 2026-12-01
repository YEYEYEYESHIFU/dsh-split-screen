# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [1.8.0] - 2026-12-01

Release for the **DSH 0.2.2 host** (`@deepseek-ai/dsh-desktop 0.2.2-rc.5`, the
November 2026 desktop build — the plugin had only ever been verified on
0.2.1-rc.2). Driven by four user reports: a new conversation could not be
started while the split was up, the app was sometimes resource intensive, and
a conversation dropped on a pane always grew the tree instead of replacing the
pane. Everything below was reproduced and verified on the real 0.2.2-rc.5 host
in an isolated scratch home (`docs/VERIFICATION-2026-12-01.md`). No build step,
no new dependencies.

### Fixed

- **New conversations work while the split is up.** 0.2.2's New Session
  *reuses one blank session per workspace*. When the stock main view already
  showed that blank (the normal state right after launching the app), the
  action changed nothing observable — no new row, no selection move — so the
  plugin's root follower never fired and the conversation the user asked for
  was only rendered by the stock view *under* the overlay. `uiWorkspace.
  startSession` is now shadowed for the plugin's lifetime (every caller is
  seen: sidebar button, Ctrl+Alt+N / Ctrl+N, command palette, other plugins)
  and the action is reconciled into the focused pane: if the main view moves,
  the new conversation lands there; if it does not move and already shows a
  blank, that blank is brought forward. The pane's composer takes focus.
- **Dropping a conversation on the centre of a pane replaces that pane.** The
  centre drop called `addPane`, which split a NEW pane off the *focused* leaf —
  so a drop on the right-hand pane grew the tree, and not even beside the pane
  under the cursor (the README already promised a swap). New
  `treeStore.replacePane`: the leaf keeps its position and size; when the
  dropped conversation is already shown by another pane the two panes trade
  conversations (a tree never holds one session twice). Edge drops still
  split. The ghost now says "Replace this pane" for a sidebar drag and "Move
  pane here" for a pane-header drag.
- **"Split screen paused after a crash" after a perfectly clean restart.** The
  crash-loop guard read "did not stay up 9 s" as a crash, so reloading or
  restarting the app within 9 s of a split appearing — or closing the
  second-to-last pane quickly and reloading later — parked the saved layout in
  safe mode on the next boot. A page that is alive at unload and a workspace
  that went inactive with no pane failure on record now count as healthy.

### Added

- **New conversation inside the split** — the pane-header split buttons
  (⬎ / ⬏) open on a "New conversation" row that opens a brand-new
  conversation in a NEW pane beside that pane (through the host's own
  `sessions.create`, so it really is a second new conversation even when a
  blank is already on screen). The sidebar's New Session keeps opening in the
  focused pane; the help card documents both.

### Changed — resource use while streaming

Measured on the real 0.2.2-rc.5 host (headless Chromium, 1600×900, main-thread
time per second of one streaming pane; the stock single view is the reference):

| scenario | 1.7.0 | 1.8.0 | stock view |
|---|---|---|---|
| one pane streaming | 52% of a core | **32%** | ~26% |
| … with the stock view on the same conversation | 55% | **31%** | — |
| two panes streaming | 55% | **36%** | — |
| three panes streaming | 57% | **43%** | — |
| JS heap, three panes streaming | 543 MB | **68 MB** | — |

- **Chat nodes use the host's per-key `useTurnData`.** The node dispatcher
  overwrote the hook the host already binds (`CHAT_NODE_INJECT`:
  `turnData.source(key)`) with a whole-session selector of its own, so every
  token batch re-evaluated that selector once per chat node per pane and
  re-rendered the nodes — the plugin's single hottest path (~12% of all
  main-thread time, more than the host's own React work). The plugin's
  selector is now a fallback for hosts that declare no node inject.
- **The covered stock column is not rendered twice.** The stock conversation
  column stays mounted under the overlay and the host keeps rendering it; when
  its conversation is also a pane, every token batch was styled, laid out and
  painted twice (about twice the DOM and up to 543 MB of heap). While the
  split is operational the column is stamped `data-dsv-covered`
  (`content-visibility: hidden`): its box is unchanged, its contents are
  skipped. The covered stock controls also stop catching Tab.
- **Less churn per pane**: the pane frame stores threshold flags instead of
  the exact pixel size (a divider drag used to rebuild the composer observers
  and re-render both panes' native stacks every frame), no longer subscribes
  to the whole session list for one drag check, and the pane body is memoized.
- **Bounded observers**: the compaction-notice scan is coalesced and rate
  limited (it scanned every added element of the whole document); the inactive
  drag bridge measures the conversation column once per drag instead of on
  every `dragover`.
- **Caches evict per pane**: the store instances minted for a pane's entries
  and its derived composer mode were the only caches that grew with each
  conversation *visited*; they are released when the pane leaves the split.

### Notes

- `0.2.2-rc.5` joins `TESTED_RELEASES`; the informational "not in this
  build's tested list" note is gone on that host.
- Not addressed (by design, documented): the stock view still performs its own
  React work under the overlay (the plugin cannot unmount host UI); the
  `content-visibility` rule removes its style, layout and paint cost only.
- Tests: 176 checks (16 smoke + 160 safety), covering the replace-on-drop tree
  rewrite and store contract, the service shadow/unwind, and the hot-path
  contracts above.

## [1.7.0] - 2026-10-20

Follow-up hardening release for DSH 0.2.1-rc.2 driven by four user-reported
split-view regressions: Alt+Up/Down session switching diverged from a sidebar
click, a new conversation could be created invisibly behind the overlay, pane
typing/Enter/Ctrl+A died after ordinary navigation, and `/` suggestions plus
`/compact` completion feedback were missing in some pane states. Root causes
were reproduced on an isolated 0.2.1-rc.2 harness (see
`docs/VERIFICATION-2026-10-20.md`); no build step, no new dependencies.

### Fixed

- **Programmatic session navigation now drives the split (Alt+Up/Down parity,
  New Session visibility).** 1.6.0's S2 change kept only a genuine sidebar-row
  click as the focused-pane swap trigger. Every programmatic main-view move —
  dsh-session-hotkeys `Alt+↑/↓` and digit jumps, stock **New Session**,
  agent-team / IM / notification opens — changed the covered root view but
  left the panes (and the visible split) on the old conversation. The
  workspace now follows the root session binding itself (the rendered sidebar
  row's `aria-selected` carrier, which the pane's own DOM list source already
  observes) with a priming pass so a restored layout is never yanked at boot
  and with the same `swapFocus`/`setFocus` mutation path as a real click.
- **Pane composer no longer permanently orphans after navigation (typing,
  Enter, Ctrl+A, and the `/` trigger feed).** The shared per-session Lexical
  editor is mounted twice (hidden stock composer + pane composer); the root
  guard used to count every legitimate main-view re-point against a 6/10 s
  budget, trip a breaker after a few normal sidebar switches, and then stand
  down for good. The visible pane composer then stayed a plain contenteditable
  — characters painted, Lexical never saw them, Enter was not consumed,
  Ctrl+A selected stray native text, and typing `/` never opened the command
  menu, while `health()` stayed green. The guard now only *throttles* to one
  repair per second when contested (never stops), re-arms after stable
  ownership, never calls `setRootElement()` synchronously inside
  `keydown`/`beforeinput` (deferred to the next frame to preserve
  caret/selection and the model update), repairs on `focusin`/`pointerdown`,
  adds a Ctrl/Cmd+A fallback for an orphaned host, repairs from the pane's
  last-resort Enter path, and publishes per-pane ownership through
  `health().editorRoots` so this state can never be silently "green" again.
- **`/compact` completion is no longer silent.** Native DSH renders the
  outcome only as a muted transcript-tail row (and the pane command's inline
  notice can land in the covered stock composer). A new flow observer
  announces a newly settled `manual-compaction` row with a short transient
  toast — "context compacted" or "compaction did not complete" — in both stock
  and split views.

### Notes

- Known remaining gap: the compact/TUI composer (`Alt+T`, or panes shorter
  than ~280 px) is the plugin's own single-line textarea and still has no
  native slash-suggestion menu; switch that pane to the full composer
  (`Alt+T`) for suggestions. The orphan case above was the reason `/`
  appeared dead in otherwise-standard panes.

## [1.6.0] - 2026-10-19

Hardening release driven by the static audit (`docs/AUDIT-2026-10-19.md`) and a
live run on the real `@deepseek-ai/dsh-desktop 0.2.1-rc.2` host
(`docs/DIAGNOSIS-2026-10-19.md`): the 0.2.1 shell had silently made the plugin a
const-correct no-op, and once forced to activate, 0.2.1's new factory-slot
render dispatcher broke every user bubble and model label. This release makes
the plugin work again on 0.2.1 and, more importantly, makes failure isolated,
visible, recoverable and controllable. No build step, no new dependencies.

### Fixed — 0.2.1 compatibility (headline)

- **0.2.1 frame geometry (split view was permanently inactive).** The 0.2.1
  shell added a fourth static frame child, the `shell.bottom` row
  (`[data-shell-bottom]`, full window width, 0 height). The old column picker
  treated the LAST static child as the details column, so it measured
  `width = 1600 − 280 − 1600 = −280 < 360` and failed its confidence gate —
  split view never appeared on the user's exact build, while swallowing the
  Alt+T / Alt+Shift+Arrow chords of a persisted split. Column selection is now
  structural (skip `[data-shell-overlay]`, `[data-shell-bottom]`,
  `[data-shell-leading]`, `[data-side]`, absolute/fixed children AND
  full-frame-width short rows), the conversation column is identified from the
  `[data-conversation-scroll]` probe instead of child index/count, the vertical
  insets come from that centre column's own rect (so a populated `shell.bottom`
  is never covered), and the `grid-template-columns` tracks are a *validated*
  fallback: if the element-derived box is inconsistent but the grid-derived
  conversation track is sane, the grid wins. Both the 0.2.0 and 0.2.1 frame
  shapes are regression-tested (`tests/safety.mjs`).
- **0.2.1 factory-slot parity (`renderFactorySlot` / `renderSlot`).** 0.2.1
  migrated content to a second dispatcher: every stock kit carries
  `renderFactorySlot`, and user-message bubbles (`UserStyleBubble` →
  `conversation.chat.user.content`) plus the model selector label
  (`renderModelLabel` → `conversation.input.model.label`) call it
  unconditionally. The plugin never attached it, so every user bubble and model
  label threw into the pane boundary on the live host. Panes now get a guarded
  factory outlet built on the public host face
  (`slotsService.hostFace()`: `subscribeFactory` / `getFactoryVersion` /
  `factoryOf` / `factoryStoreOf` / `retainFactoryOccurrence`) with an ancestry
  recursion guard, its own error boundary (renders the caller's fallback and
  logs once — never escalates to the pane boundary), declared-children
  `renderSlot`/`renderSlotChain` seats, factory locale binding, factory inject
  and factory store support. When the host exposes no factory face the outlet
  renders `options.fallback ?? null` and logs one note — it can never throw into
  React render. `renderSlot`/`renderSlotChain` are now also attached to every
  re-hosted entry (kit + views + header + composer + composer-chain), matching
  0.2.1's `standardKit` rules.
- **In-pane questions/approvals actually render.** Two defects had to be fixed:
  0.2.x has no `uiSession.pendingInteractions` property (that premise was always
  wrong), so the composer chain could never elect the take-over cards — ChatPane
  now reads the ROOT standard
  `useSessionStatus((snap) => snap.get(sessionId)?.pendingInteraction)` (the
  same source the stock conversation uses) through a small probe component that
  keeps the pane's hook list fixed, with the old uiSession read as the 0.1.x
  fallback. And ChatPane's own chain-election path rendered the elected entry
  with only the kit/owner props, omitting the entry's own inject face: the
  `conversation.composer` entry from ui-user-questions declares
  `inject: { keyedHooks: { questionCard } }` (materialized as the
  `useQuestionCard` prop), so the elected `QuestionFlow` threw
  "useQuestionCard is not a function" and rendered the fallback composer while
  the turn stayed pending. The election now merges in the stock order
  kit → entry inject face → slot-level injected props → entry store pair →
  owner props → `matched` → locale `t`, plus `renderSlot`/`renderSlotChain` and
  the `data-slot="conversation.composer"` outlet stamp; the slot boundary gets a
  `slotKey` for diagnostics. The pure `composerChainProps` / `electComposerChain`
  helpers are exposed through `window.__dshSplitView.__test` and covered by the
  safety suite.

### Fixed — host-safety / lifecycle

- **Rules-of-Hooks crash in `NativeViewArea`.** Conditional
  `useSyncExternalStore`/`useStore` calls sat after early returns; a `prepared`
  rebuild could flip the branch, React threw "more/fewer hooks", and the
  workspace-wide boundary unmounted ALL panes (a persisted tree turned that into
  a boot crash loop). The view area is now a hook-free dispatcher rendering a
  separate hooky `NativeViewTabs` component; every hook runs unconditionally.
- **Pane teardown on EVERY leaf mutation path.** Cleanup used to exist only in
  the ✕ handler, so sidebar click-to-load (`swapFocus`), `closeFocused()` and
  `movePane` leaked retained `SessionReference`s, an editor guard with five
  document capture listeners, typing subscriptions and image intakes — every
  stale guard then ran on every keystroke app-wide. `treeStore.commit` now
  schedules disposal for every leaf id that disappeared, ChatPane retains/
  releases per React mount (`disposePane` is idempotent, refcounted per
  sessionId), and the guard map's superseded entries are retired. `movePane`
  and rebuild paths also stop leaking their previous typing subscription.
- **Root-standard harvest can no longer storm.** It no longer mutates the store
  during render (write-once lazy adoption only) and never notifies from render.
  Later renders may ADD missing faces; a whole-kit identity swap is treated as
  a host-renderer GENERATION change: the kit is replaced once and panes remount
  through a generation key (clearing the per-generation inject/store caches and
  disposing the dead generation's guards/references once) instead of
  `prepareNative` re-running under live panes.
- **Entry `inject()` caching (streaming hot path).** The per-entry
  `inject(sessionId, actions)` factory used to run on EVERY render of EVERY
  captured entry — including per-chat-node renderers during streaming — minting
  fresh hook props each time. It is now cached per (entry record, session,
  store scope) exactly like the stock renderer, bounded by MAX_PANES.
- **Per-pane fail isolation + retry.** Every pane body rides its own
  `PaneShellBoundary`: a throw isolates THAT pane with a visible "Retry" card
  while the other panes keep streaming (the old coverage gaps took the whole
  workspace down). Slot boundaries get a controlled reset key; the workspace
  boundary no longer latches invisibly forever.
- **Sticky pane sessions.** A pane's session face no longer depends on the
  scraped sidebar row still being visible: filtered/collapsed/virtualized rows
  keep the last-known face and title instead of rendering "Session ended" over
  a live conversation.
- **Session-face retention retry (regression found by the release verifier on
  the real 0.2.1 desktop host, fixed in place).** 1.6.0 attempted
  `sessions.retain()` exactly once, at pane mount; on 0.2.1 that attempt races
  the host session catalog — retain returned `undefined` (the session was not
  resolvable yet), the error was swallowed, no retry was armed, and the pane sat
  on "Session ended" forever (deterministic; 1.5.1 was only saved by an
  incidental re-run when the scraped list snapshot arrived). There is now one
  bounded retry driver (`sessionFaceResolver`, backoff
  200/600/1500/3000/5000 ms, max 6 attempts) shared by the face hook and the
  binding-ready gate: it retries `sessions.retain` + `sessions.binding`, re-arms
  on `reference.ready`, on late session-list snapshots and on pane remounts, and
  distinguishes "not yet" (loading hint) from "gone" (fallback after
  exhaustion). The exact caught retain/binding error is recorded in
  `paneDebug.faces[sid].lastRetainError` and `health().lastError`, and one
  actionable `console.warn` is emitted when the retries are exhausted — the
  1.6.0 silent-failure path is gone. Disposal stops the driver's timers before
  releasing the reference.
- **DOM-truth fixes.** The document-wide `aria-selected` observer that swapped
  the focused pane on ANY programmatic selection change is gone — only a
  genuine click on a sidebar `session:` row swaps, and only while the workspace
  is actually rendered. The drag bridge no longer claims all `text/plain`
  drags: a capture-phase `dragstart` stamps `application/x-dsv-session` on stock
  sidebar session drags and only those are claimed (pane drop zones read the
  same MIME; a known-sidebar-id plain-text fallback remains conservative).
  Global chords keep `preventDefault` but no longer `stopPropagation`, so they
  can co-exist with other plugins. A populated `shell.bottom` can never be
  covered by the overlay.

### Added — safety layer (the point of 1.6.0)

- **Kill switch.** `localStorage["dsh.split-view.enabled.v1"] === "0"` disables
  the workspace unconditionally (persisted); `window.__dshSplitView.setEnabled(false|true)`
  toggles and persists it. The saved layout is not touched.
- **Crash-loop guard / SAFE MODE.** The plugin persists
  `dsh.split-view.health.v1 = {attempts, lastAttemptAt, lastHealthyAt,
  safeMode, release}`. Every deliberate activation writes `lastAttemptAt`
  BEFORE it can crash; once the workspace has been up and responsive for ~9 s
  it writes `lastHealthyAt` and resets `attempts`. On the next boot, if the
  previous activation never reached healthy or `attempts >= 2`, the persisted
  tree is NOT auto-activated: the plugin stays in SAFE MODE with the tree KEPT,
  renders only one small dismissible bottom-right chip ("Split screen paused
  after a crash — Retry / Disable") and logs one actionable warning. Retry
  clears the counters and re-activates; Disable sets the kill switch. A
  different plugin release resets the guard automatically.
- **Error budget.** Boundary catches while the workspace is active are counted;
  >=3 inside ~20 s switches to safe mode with ONE console warning (never a
  render loop). The workspace boundary crash does the same immediately.
- **Invisible-active fix (B3).** `operationalActive = active && geometryConfident`;
  key handlers, the inactive drag bridge, the sidebar click-to-load effect and
  the DOM list observer all gate on it. A persisted 2-pane tree whose column
  cannot be measured renders nothing AND no longer swallows Alt+T /
  Alt+Shift+Arrow, leaving the tree intact; an unobtrusive chip explains the
  state with Retry / Disable / help.
- **Diagnostics API.** `window.__dshSplitView` now also exposes `health()`
  (pluginVersion, hostRelease, testedHost, enabled, safeMode, active,
  geometryBlocked, panes, maxPanes, blockedReason, failures, lastError,
  geometry, persistedTree, crashGuard), `reset()` (clear tree + health, stay in
  the stock view), `retry()`, `help()`, `setHelpOpen()`, plus the existing
  `focusChat()` / `closeFocused()` / `composerChain`. All methods return plain
  serializable data and never throw.
- **Host compatibility note.** `window.__DSH_BOOT__?.release?.version` is read
  against a `TESTED_RELEASES` list (`0.2.0-rc.2` in this build); an untested
  release logs ONE informational note and is reported in `health()` — activation
  is never blocked by it (the crash-loop guard is the protection).
- **Persistence hardening.** The stored tree is untrusted capability input:
  schema/leaf-id validation, duplicate leaf de-duplication (two panes on one
  session mounted two composers on one Lexical editor), hard caps
  (`MAX_PANES = 6`/`MAX_TREE_DEPTH = 6`), discard + clear on invalid, immediate
  rewrite after repair, and a "repaired/invalid/ok/absent" status in `health()`.
  `node --check`-safe depth/cap behavior is regression-tested.
- **User-friendliness.** One-time first-split tip card (Alt+T, Alt+Shift+Arrow,
  drag-to-split, ✕ close, how to disable), a "?" button in the pane header
  opening the same shortcut/help card, a "split view could not start" chip when
  a saved layout cannot take the viewport, `health()`/README pointers in every
  degraded-mode console message, and localized (EN/ZH) strings for all of it.
  Everything lives in the plugin's own overlay/chip and respects reduced
  motion.

### Changed

- `MAX_PANES = 6` is now a hard limit for persisted trees, addPane/splitLeaf
  and drag drops (documented in README and `health().maxPanes`).
- `window.__dshSplitView.health()["active"]` means "the workspace is rendered
  and responsive", not "leaf count >= 2" (`panes` reports the tree).
- `tests/` now runs `smoke.mjs` and a new `safety.mjs` (`npm test`).

### Verified

- Artifact `lib/client.js` SHA256
  `8306116804f96c358b22a17dea01f44c353bac3da111d2d358a52ecac0d95ba8`
  (7,935 lines / 414,427 bytes): independently verified on an isolated, real
  `0.2.1-rc.2` desktop host (`docs/VERIFICATION-2026-10-19.md`), including the
  final in-pane ask/approval composer-chain inject-face fix (`QuestionFlow`
  `useQuestionCard`), with **16 smoke + 117 safety assertions green**
  (`npm test`) and the same commands run by CI (`.github/workflows/ci.yml`).
  `TESTED_RELEASES` lists `0.2.0-rc.2` and `0.2.1-rc.2`.

### Known limitations / future work

- The stock composer is still re-hosted (single Lexical editor per session
  contested with the hidden stock composer). 1.6.0 keeps the audited
  rate-limited breaker and fail-visible hand-off, but this class is
  architectural; a plugin-owned composer or per-pane iframe isolation is future
  work (audit M5).
- **`0.2.1-rc.2` is verified** on the isolated real 0.2.1 desktop host by the
  release verifier (`docs/VERIFICATION-2026-10-19.md`: geometry activation,
  pane rendering, factory-seat content, swap/Alt+T/close/resize/reload,
  safe-mode + corrupted-storage paths, flat heap, no page errors) and is listed
  in `TESTED_RELEASES` alongside `0.2.0-rc.2`, so `health().testedHost` reports
  `true` on the user's live host. The composer/editor contention above remains
  the residual risk; it is contained, not removed.
- Factory-slot rendering is a guarded reimplementation of the stock outlet on
  the public host face. Local factory sub-slots (`useFactorySlot`) render their
  declared fallback rather than a nested local entry; factory content that
  relies on renderer-private context degrades into the factory's own fallback.

## [1.5.1] - 2026-10-14

Desktop freeze fix, plus render-dispatcher parity for list-kind slots. Both
defects were found by instrumenting the running desktop app (beacons to a
local listener + a console relay) and catching the wedge in the act.

### Fixed

- **The root-standard harvest is grow-only.** The harvest seat
  (`shell.overlay`) is rendered through more than one path, and the desktop
  shell was measured re-rendering it with an EMPTY standard (harvested face
  count 6 → 0) while three panes were live. `offerRootStandard` adopted every
  extraction unconditionally and `publishRootStandard` then pushed the empty
  kit into the panes: the re-hosted stock components lost `useSessions` /
  `useSessionStatus` mid-flight and either threw outright (CatalogDropdown:
  "useSessionStatus is not a function") or desynced their hook list (React
  `areHookInputsEqual`: "Cannot read properties of undefined (reading
  'length')"). The resulting update storm — the shell's client-store logging
  one failed subscriber (React #185, maximum update depth) thousands of times
  per second — grew the renderer ~2.3 MB/s until the interface froze and the
  renderer died with "Desktop renderer exited: oom". A later render may now
  add or refresh a face, but can never remove one or blank it to undefined.
- **`renderList` hands entries `renderSlot` / `renderSlotChain`, like the
  other two dispatchers.** v1.5.0's list-kind support routed list slots
  through `renderList`, which did not attach the render dispatchers;
  Deliverables (`conversation.chat.turnTail`) calls `props.renderSlot` from
  inside its row map, so the deliverables row threw "renderSlot is not a
  function" on every render in panes and stayed hidden behind the boundary.

### Verified

- Live desktop, real profile, persisted 2–3-pane trees, CDP attached.
  Pre-fix boots reproduced the wedge: renderer pegged at ~3 cores and 1.9 GB,
  no CDP reply within ~60 s, console flooded with `[client-store] subscriber
  failed: React error #185`. Post-fix: three cold boots, five sidebar
  pane-swap clicks, a nested three-pane tree, page reloads and a six-step
  window-resize sweep — no pane component failures, no boundary fallbacks,
  responsive throughout, JS heap flat (≤100 MB).
- Harvest guard probed in the live app: `offerRootStandard({})` and a
  single-face shrink both leave the six harvested faces intact; a genuinely
  new face still lands.

## [1.5.0] - 2026-10-03

Agent Teams + agent-preset (mode selector) compatibility in panes. The
desktop's running-chat menu bar (the session header's action row: the
"智能体团队 / Agent Team" trigger at order -20, the agent-preset label at
order -10, cost-meter statistics, …) now works inside split-screen panes.
Details: `docs/REVIEW-2026-10-03.md` §6.

### Fixed

- **`renderSlot` now honors `kind: "list"` slots.** The stock SlotOutlet
  renders EVERY entry of a list-kind slot through renderSlot; the plugin's
  emulation picked only the first, so a pane's header actions row showed the
  agent-team trigger and silently dropped everything after it — including the
  agent-preset (mode) label and the cost-meter statistics. List slots
  (`conversation.session.header.actions`, `.utilities`) now render all
  entries in panes, single/keyed slots keep the previous behavior.
- **`openTeammate` is split-aware in panes.** The stock Agent-Teams action
  guards on `retainedBy.mainView > 0` and silently no-ops for pane sessions
  (retained by the split view). While the split workspace is active the
  wrapped action focuses the member's existing pane or splits its
  conversation in beside the focused one; inactive or list-unknown targets
  fall back to the stock main-view navigation.

### Added

- **Narrow panes re-host the header action row.** The slim header (panes
  under 560px wide) now renders `conversation.session.header.actions` between
  the title and the view tabs, inside a `container-type: inline-size` context
  so the entries' own `@container` label-collapse rules behave exactly as on
  the stock header. TUI mode still hides the header by design (Alt+T to
  return); with zero or one pane the plugin renders nothing and the stock
  menu bar is fully available.

## [1.4.1] - 2026-10-03

Follow-up fixes for three more reported symptoms (details in
`docs/REVIEW-2026-10-03.md` §5): the cost-meter dock row "fighting" the
composer, clicks sometimes unable to focus the input, and a focused input
that would not accept typing.

### Fixed

- **Dock-row drag no longer eats focus.** The pane's dock line (the stats /
  cost-meter row under the input) called `preventDefault()` on every mousedown
  once its content overflowed — which cancels the browser's focus move for the
  whole click, so clicking near the row left the composer unfocused. The drag
  now engages only after ≥3px of movement (selection is cleared then, not by
  preventDefault), and a plain click behaves like a plain click again.
- **Editor-root breaker fails VISIBLE.** When the Lexical root guard's circuit
  breaker trips (root contested between the pane and the covered stock
  composer), it now hands the root to the rendered pane host one final time
  before standing down. Previously it could leave the root parked on the
  hidden stock composer — the pane's input element then is not contenteditable
  at all, which is exactly "cannot click into the input / focused but cannot
  type". The give-back path (pane closed → hand the root to the stock
  composer) stays armed regardless of the breaker, so teardown can no longer
  strand the stock composer rootless.
- **`paneHost()` picks the first VISIBLE `[data-composer-input]`**, not the
  first in document order — a transient zero-rect seat (takeover card
  mid-transition, unmounting bar) no longer masks the live editor and
  mis-triggers a hand-back.
- **`data-slot` stamp parity with the stock outlet.** Pane renderers now
  stamp `data-slot="<key>"` alongside `data-slot-id`. Third-party global CSS
  keys on it (the cost meter lays out its dock entries via
  `div:has(>[data-slot="conversation.composer.dock"] …)`), so panes used to
  render the same dock row with different wrapping/gap rules than the stock
  page — the two plugins visually "fought" over the same strip.

## [1.4.0] - 2026-10-03

Robustness & resource hardening after a senior-engineer review of the desktop
reports (frequent bugs, machine-freezing stalls, and the stock workspace /
agent-preset choosers becoming unselectable whenever the plugin was enabled).
Full findings and rationale: `docs/REVIEW-2026-10-03.md`.

### Changed — the headline: the workspace is now SPLIT-ONLY

- **With zero or one pane the plugin renders nothing.** The old build was
  "always on": a full-height fixed overlay took the conversation column from
  the first render and re-hosted the whole conversation inside it. That is
  what physically covered the stock hero row (workspace chooser +
  agent-preset chooser) and, whenever the column geometry was guessed wrong
  on the desktop shell, could cover the sidebar too. The overlay now appears
  only with two or more panes and disappears again when the second-to-last
  pane closes. Single conversation = 100% stock view, fully interactive.
- **The auto-add-current-session effect is gone.** It used to flip the
  workspace on at boot, which is how "enabled the plugin and lost the
  workspace/preset pickers" happened. Splitting now always starts from an
  explicit gesture.
- **The overlay is constrained on all four edges and fails closed.** Left =
  sidebar right edge, right = details-panel left edge, top/bottom = the shell
  frame (desktop title bars stay clickable), each with element-rect sources
  and computed-style fallbacks. If the conversation column cannot be measured
  with confidence (width < 360px or height < 240px, unresolvable geometry),
  the workspace stays inactive with one console note instead of covering a
  guessed area.

### Added

- **Inactive-mode drag bridge.** With the overlay off, dragging a conversation
  from the stock sidebar onto the conversation column splits it: a ghost
  previews the target half, edge drops split in that direction, a center drop
  opens the second pane to the right. All bridge listeners are plugin-lifetime
  disposables.
- **Top-level fail-open boundary.** If the workspace component itself throws,
  it unmounts itself and logs once; it can no longer take the shell's overlay
  outlet (or the surrounding layout) down with it.

### Fixed — resource & robustness

- **DOM session-list scraping is bounded.** `innerText` → `textContent` (the
  old per-row innerText reads forced synchronous layout, and the observer
  fired on every streaming mutation — the reported whole-machine stalls),
  re-reads coalesce through requestAnimationFrame with a 200 ms minimum
  spacing plus one trailing catch-up, and the observer only exists while the
  workspace is actually split.
- **The Lexical editor-root guard is rate-limited with a circuit breaker.**
  Two owners contesting the shared per-session editor could ping-pong
  `setRootElement` forever, rebuilding the editor DOM in an infinite loop
  (interface freeze). Re-points are now spaced ≥250 ms, capped at 6 per 10 s
  rolling window; past the cap the guard disables itself for that session and
  logs once. Fail mode is an inert pane composer, never a frozen app.
- **Global chords no longer leak.** Alt+T and Alt+Shift+Arrow were registered
  at module scope and never removed — every plugin reload stacked another
  pair. They now ride `ctx.effect` disposables, are gated on the active
  split, and `apply()` is double-apply guarded.
- **Unload clears everything.** Retained session references, editor guards,
  intake hooks, typing subscriptions, scroll memory, entry-store cache,
  root-face listeners, composer-mode state, diagnostics maps — all released
  on plugin teardown (several survived before and leaked into the next
  load).
- **Measurement budget.** Composer-alignment settle loops dropped from a
  fixed 90 rAF ticks to ≤12 with early exit on stable geometry; pane-frame
  measurement mounts no observers in TUI mode and bails on a single cheap
  query when no composer card exists; the fallback transcript auto-scrolls
  only when the flow actually grew instead of on every streaming render.

### Design

- The focused pane's halo was slimmed from a four-layer shadow stack
  (36px blur + 30px glow) to a 1px brand rim plus a modest 16px drop — the
  old stack multiplied GPU compositing cost per pane and read heavier than
  "elevation" warrants. `prefers-reduced-motion` is still respected.

## [1.3.0] - 2026-10-02

Full dsh 0.2.0 support: the split view re-hosts the stock transcript, composer
and header on `dsh web` 0.2.0-rc.2 and on the desktop app again, instead of
standing down. 0.1.x behaviour is unchanged.

### Added

- **Root standard faces, harvested from the plugin's own root-scoped seat.**
  Stock components read global hooks (`useSessions`, `useSessionStatus`,
  `useSessionRetainInfo`, `useResource`, `useWorkspaces`, `usePanelInfo`). They
  live in the renderer's ROOT standard binding, which 0.2.0 no longer merges
  into a session binding, and no public client service hands it out. The
  renderer does hand it to every root-scoped slot entry it renders — and this
  plugin owns one, `shell.overlay` (`kind: list, scope: root`) — so the
  workspace component now harvests the kit it receives and republishes it to the
  panes. Third-party `slots.provideRoot()` contributions ride along for free;
  no renderer internals and no private service fields are touched.
- **Slot-level inject faces** (`children: { "<key>": { inject } }`): the `hooks`
  /`keyedHooks` half becomes bound `use<Name>` props, and the FUNCTION-valued
  half — 0.2.0's "slot hook factories" — is invoked per render occurrence with
  `(standard, hookContext)`.
- **`hookContext` support in the pane dispatchers.** ui-chat declares the Chat
  node seat's `turnData`/`disclosure` hooks exactly that way and passes the
  per-node context through `renderSlot(..., { hookContext })`; the pane now
  honors it, which is what restores every reasoning/tool row (`useDisclosure`)
  on 0.2.0. A position that declares contextual hooks without passing a context
  is reported once and its entry is skipped, matching the renderer's own
  fail-loud assembly check instead of throwing per row.
- Entry stores are minted with the renderer's own scope key (a Session
  binding's `key`, i.e. the session id, on 0.2.0; the legacy `session-<id>`
  spelling only where a 0.1.x binding carries no key), and a `store:` thunk
  declaration is resolved like the registry resolves it.
- The four runtime-provided peers (`react` and the three `dsh-client-*`
  packages this bundle imports from the shell's module table) are marked
  `optional` in `peerDependenciesMeta`. Their ranges stay `*` on purpose — the
  published client packages only exist as prereleases, so a pinned range would
  either exclude the running build or resolve to an ancient one — and optional
  keeps package managers from installing a second, incompatible copy into a
  profile that has `autoInstallPeers` enabled.

### Changed

- The 0.2.0 "inert" gate is gone. Panes no longer require a complete kit to be
  allowed on screen: they wait (bounded, 2.5 s) for the retained
  `SessionReference` to open and then render — with the stock components when
  the session faces are materialized, and with this plugin's own
  transcript/composer when they are not.
- Sidebar-follow, "Add current conversation" and the close-last-pane fallback
  only report the degraded path now; they never refuse to act.

### Fixed

- `useSessionStatus is not a function` and `useDisclosure is not a function` in
  re-hosted rows on 0.2.0 (see above).
- A pane whose session binding never opened sat on "Loading history…" forever;
  it now falls back after the grace period.

## [1.2.17] - 2026-10-01

### Added

- **dsh 0.2.0 groundwork (the plugin stays inert on 0.2.0 for now).** The 0.2.0
  runtime moved three things this plugin reads, and one of them cannot be
  worked around from a third-party bundle:
  - `sessions.list` is gone (the service retains/binds single sessions now), and
    the list store no longer carries `current`. Both are read from the rendered
    sidebar instead — `data-row-key="session:<id>"` rows plus `aria-selected` —
    through a store-shaped adapter that re-reads on sidebar mutations. 0.1.x
    keeps its native list store untouched.
  - The active session is resolved across generations (`current` →
    `retainedBy.mainView` → selected sidebar row), and the DOM path is reactive,
    so panes still follow the native selection.
  - Standard session faces: 0.1.5 published them through `uiSession.resolve(id)`.
    0.2.0 keeps the same binding shape but hands it out per retained
    `SessionReference` (`sessions.retain(id, { source })` +
    `uiSession.bindingSource(reference).value`), and that binding carries only
    the SESSION-scoped faces (`chat`, …). The ROOT-scoped faces the stock rows
    need (`disclosure`, `sessionStatus`, …) are merged in by the client renderer
    from the root binding, which no public client service exposes.

### Fixed

- The workspace no longer re-hosts a degraded conversation when those faces are
  missing: `paneKitTrustworthy()` gates the auto pane, the sidebar-follow swap,
  the "Add current conversation" action and the overlay itself, so on 0.2.0 the
  split view renders nothing at all (one explanatory console warning) and the
  native conversation keeps the viewport. On 0.1.x every path behaves as before.
- Panes added on 0.2.0 wait for their retained reference to open before the kit
  is built (a kit is built exactly once WITH its faces, so rebuilding would
  re-run per-call inject factories), and a pane whose kit is not ready shows a
  hint instead of crashing the stock components. Session references are released
  when a pane closes.

## [1.2.16] - 2026-09-21

### Fixed

- **The TUI line stays centred on the conversation instead of drifting to the
  left of the pane.** Reported as "switching conversations in TUI mode, the TUI
  chat line is not centred — sometimes it stays on the left side of the bottom
  screen". Two independent defects produced that geometry, both in the card-box
  measurement the TUI line is positioned from
  (`--dsv-card-w` / `--dsv-card-left` / `--dsv-card-right-inset`):
  - **The un-measured fallback was left-anchored.** `.dsv-tui-block` fell back
    to `margin: 0 16px 0 16px` with `width: calc(100% - 32px)` and
    `max-width: content-width + 32px`, so as soon as the 780px cap applied (a
    WIDE pane — the single-pane/flush case is exactly that) the line pinned to
    the left while the composer card above it stayed centred. The fallback now
    uses `auto` side margins and therefore centres at the card's own width; a
    measured box still wins, because both vars are published together and an
    explicit value beats `auto`.
  - **The measurement fed itself.** With no full-mode card to measure, `measure()`
    measured the TUI line ITSELF — a box laid out *by* the vars that same
    function publishes — and adopted it as the card box. Two consequences: a
    short pane (which mounts straight into TUI, below the 280px height
    threshold, and never sees a card) baked its own fallback box in as the card
    box on the first pass; and a box learned before a width change could never
    be corrected while the pane stayed in TUI, because the
    `learnedFull` early-return kept it. Resizing a 1600px-wide split to 1280px
    left both TUI lines at the old 611px width — overflowing their 485px panes
    by 144px, centre off by 81px. The self-measurement is gone and the learned
    box is now keyed to the frame width it was measured at: a box from another
    width is dropped (vars unpublished, CSS fallback takes over), and the next
    full-mode render re-learns the real box.

  Verified on a live instance (spare `dsh web` on :3099, same deployed build),
  measuring each TUI block against its pane box: two-pane split, both panes
  flipped to TUI — centre offset 1px (unchanged); the same panes after the
  1600→1280 resize — **was** block `[308,844,611,45]` with `rightGap −144`,
  centre offset 81, **now** `[307,844,451,45]` with gaps 17/17, centre offset 0;
  two SHORT panes (1600x420 window, vertical split, both mounting directly in
  TUI) — centre offset 1px and 0px, the 780px cap applied symmetrically
  (261/259 and 260/260). Console clean in every run.

### Notes

- The `.dsv-tui-block` comment that documents the centring rule contains no
  backticks on purpose: it lives inside the `DSV_CSS` template literal, where a
  backtick would terminate the string (the same hazard the composer-width
  comment above it already warns about).

## [1.2.15] - 2026-09-21

### Fixed

- **A pane can start a session in a non-default agent preset again — the
  "标准模式 / PTC 模式 / Creator 模式 / 极简模式" chooser is rendered in the
  pane.** Reported as "在 split screen 插件下不能调用的模式": the presets are
  literally named *模式*, and the only chooser for them is the seat ui-agent-preset
  registers on `conversation.hero.agentPreset`. That seat lives in
  **ConversationRoot's hero row** (`heroWorkspaceRow`, ui-conversation), and a
  pane never renders ConversationRoot: a pane hosts the chat VIEW
  (`dsh-client-ui-chat`'s `.EvIC1a_root` transcript), the composer bar
  (`conversation.composer.bar`) and the session header. Nothing forwarded the
  hero slots, so every pane silently lost the chooser — and it is the ONLY one
  that exists: the header entry (`conversation.session.header.actions`) is a
  read-only label whose own hint reads "本会话运行的 Agent 预设，开始时即固定",
  so split view could never start a session with a non-default preset.
  `ChatPane` now re-hosts the seat above the composer via the same slot
  dispatcher the rest of the pane uses
  (`renderers.renderSlot("conversation.hero.agentPreset", {})`), inside a new
  `.dsv-hero-row` that rides the composer's clearance/width vars so the chip
  lines up where the stock hero row puts it.

### Notes

- The row's visibility mirrors `conversationPhase()`'s blank state, computed
  from the session face: `(blank || awaitingFirstTurn) && !running &&
  !promptAttempted` — the same fields ui-conversation folds into
  `shellPhase === "blank"`, which is what gates the stock hero. The sessions
  LIST entry's own `blank` field is deliberately NOT used: measured live it
  also reads true for long-lived conversations, which put a preset chooser on
  panes whose stock page shows no hero at all.
- Verified on a live instance (spare `dsh web` on :3099, same deployed build):
  with the blank gate temporarily forced open, the seat renders inside the pane
  (`button.cubgiG_seat`, `aria-haspopup="menu"`, label "Standard mode", title
  "Agent preset for the session you are about to start") and clicking it opens
  the real preset menu — `Standard mode` (selected, with its description) and
  `PTC mode` — with a clean console. With the gate in place, a conversation
  that already has messages renders **no** hero row and no seat (matching the
  stock page), composer/transcript/header unchanged, console clean.

## [1.2.14] - 2026-09-21

### Fixed

- **The stock chatbox no longer goes dead when the split workspace is tucked
  away** (session-hotkeys' Alt+W, which hides the overlay with `display: none`
  and persists). A hidden element is still `isConnected`, and the root guard
  only tested that — so the invisible pane kept the session's shared Lexical
  editor rooted and the visible stock composer was left an orphan: typing
  painted characters into a plain contenteditable, the input machine never
  heard them, the send key stayed disabled and Enter did nothing. The chatbox
  looked completely unusable. Reproduced live, then fixed on three levels:
  - `paneHost()` now requires the pane's composer to be RENDERED
    (`getClientRects().length > 0`), so a tucked-away, hidden or zero-size pane
    can never hold the root hostage;
  - the guard seeds its "other host" from whatever the editor is rooted at
    when it is installed. The stock page mounts before any pane, so that
    element is this session's other composer — and only ever an element THIS
    editor occupied, which makes the hand-over session-safe by construction.
    Previously the hand-over target was only recorded when the guard displaced
    somebody, so on a normal boot it stayed `null` and there was nothing to
    hand the root back to;
  - when the pane has no rendered composer, the root is handed to that other
    host (skipping while an IME composition is live on the element being
    released), so the view the user is actually looking at keeps working.

  Verified both ways: with the workspace tucked, clicking the stock composer
  hands the root over and typing enables the send key (before: it stayed
  disabled); reloading with the tucked state persisted hands the root over at
  boot with no click needed; un-hiding and clicking back into the pane
  reclaims it. Console clean throughout.

## [1.2.13] - 2026-09-21

Hardening pass on the pane's re-hosted slot rendering, prompted by a report
that the composer stats row (`1 turns 67 steps · 248 tok/s  5.4M tok · Cache
hit 98%`, the core `dsh-client-ui-chat` `StatsPills` cell of
`conversation.composer.dock`) is not visible in split-screen panes while a
model is still running.

Measured on a live instance: the row renders in panes, sits below the card,
carries BOTH halves (`tok/s` and `Cache hit`) and 2 pills — structurally
identical to the covered stock page's copy — and growing the composer by 44px
or 90px (the To-dos / queue strips a running turn adds) does **not** clip it,
so this is not a layout bug. What the audit below did find were four ways the
pane's copy could silently degrade, all now closed.

### Fixed

- **The pane renders the slot WINNERS, not the raw ledger.** `renderList`/
  `renderSlotChain` read `slots.entries()`, which returns every registration,
  while a slot outlet renders `entriesOfSlot()` — winners only, skipping
  entries the slot core has ABDICATED (an entry that threw once is benched
  permanently) and deduping by cell id. A benched or crashed cell therefore
  stayed mounted in the pane forever, re-throwing into a boundary that
  rendered `null`: the cell silently vanished from the pane while the stock
  outlet kept rendering its neighbours. The winner view is used when the
  service offers it, with `entries()` as the fallback.
- **A failed pane cell is no longer silent.** `PaneBoundary` logged only the
  FIRST failure page-wide, so every later one — including a cell that threw on
  every render — disappeared without a trace. It now logs each distinct
  failure with its slot name and renders a `data-dsv-slot-error` marker, the
  way the stock outlet logs every crash and stamps `data-slot-error`.
- **`useProjection` no longer freezes an unresolved face.** The pane kit is
  built once per pane, and the per-name cache stored the hook even when the
  projection face could not be resolved yet — from then on
  `useProjection("sessionStats")` fell back to the window-scoped derive path
  (counts and the `tok/s` average lagging) and `useProjection("tokenUsage")`
  returned nothing, which drops the whole `5.4M tok · Cache hit 98%` half
  because `hasTokens` stays false. The miss is now retried on the next render
  (the stock renderer re-resolves its projection source every render too), and
  exactly one store hook is still called per render so the hook count can
  never change.
- **A kit that resolved no standard session faces says so.** `useChat` and
  friends are merged once from the session binding; a resolution miss used to
  be permanent and mute, leaving slot occupants that call `useChat`
  unconditionally to throw on every render into the silent boundary. It now
  warns once per session with the keys it did get.
- **The dock line's overflow flag follows its content, not just its cell
  count.** `DockLine` re-measured only when `entries.length` changed, so a cell
  whose text GREW (a rising token count, a `tok/s` that appears once a step
  completes) could stay clipped behind the row's `overflow: hidden` with no pan
  affordance.

### Notes

- The `tok/s` figure is a per-STEP average, not a live rate: the host
  projection folds `decodeMs` / `decodeTokens` only when an assistant message
  commits (and turns/steps at `step/end`). That is true of the stock page too —
  no prop or face the pane could forward changes it — so during a session's
  FIRST step the row is legitimately empty and fills in when that step ends.
- The visible row in a pane is rendered by the native composer bar itself; the
  plugin's own `.dsv-input-dock` line only ever carries the
  `conversation.input.dock` strips (plan / todo / queue), which render nothing
  when there is nothing to show.

## [1.2.12] - 2026-09-21

Interop pass over the pane/stock overlap, after a static audit of every
consumer of the composer DOM markers plus live clipboard and IME probes.

### Fixed

- **A live IME composition is no longer disturbed by the root guard.**
  Lexical binds `keydown`, `paste`, `copy`, `cut`, `drop`, `beforeinput` and
  BOTH composition events to the editor's root element, and re-pointing that
  root rebuilds its DOM. Doing that mid-composition is what leaves the
  browser's composition underline painted after the preedit is gone and can
  strand the editor's composing state (which makes every later Enter a silent
  no-op). The plugin now tracks compositions document-wide
  (`compositionstart`/`compositionupdate`/`compositionend`, retired on
  `focusout` with an age cap) and, while one is live in a pane, **declines to
  re-point its root** — the reclaim is flushed on `compositionend`, or on the
  next event if that never arrives. The dock-row width alignment stands down
  for the same span, so nothing re-lays-out the composer under the IME.
- **`Alt+Shift+Arrow` pane navigation and `Alt+T` put the caret in the chat
  box again.** `focusPaneInput`'s selector list asked for
  `[data-composer-card] textarea` and `textarea[data-phase]` — neither exists
  in a pane (the card marker is renamed, and the 0.1.5 composer is a Lexical
  contenteditable, not a textarea) — so it fell through to the bare `textarea`
  catch-all, never matched the real input, and parked focus on the
  **transcript** instead. Both callers' own comments describe the opposite
  intent. Verified live: navigation now lands on `[data-composer-input]` in
  the neighbouring pane.
- **The dock rows are pinned to the composer card again.**
  `visibleComposerRect` skipped any card without a `<textarea>`, so in full
  mode it returned `null` and `useComposerAlignedRow` silently did nothing —
  the queue and todo strips drifted off the card's width. It now accepts
  `[data-composer-input]`, the same predicate the geometry measurement already
  used.
- **The pane's composer card keeps the stock `data-composer-card` marker.**
  Dropping it was meant to opt panes out of the vision toolkit's document
  paste hijack, but that hijack also requires the target to be a
  `HTMLTextAreaElement` and the 0.1.5 composer is a contenteditable, so the
  opt-out protected nothing while the missing attribute silently broke every
  consumer that resolves the card from a node inside the pane — most visibly
  the input-trigger's keep-open guard, which made **any click inside a pane's
  own composer close its `/` or `@` menu**, plus the model-selector and
  message-feedback toast anchors. The renamed marker is still published
  alongside it. (A consumer doing a document-wide `querySelector` still picks
  the covered stock card — that one is core-side.)
- **A rich paste is no longer swallowed when its text cannot land.** The pane
  capture handler called `preventDefault()+stopPropagation()`, then routed the
  text through the *native* editor's paste. In TUI mode — which short panes
  switch to automatically — that editor is unmounted, and a paste fired with
  no editable focus has nowhere to go either, so a link copied from a web page
  (its `text/html` carries a favicon or preview `<img src>`, which is what
  triggers the branch) vanished with no trace. It now only takes the paste
  over when this pane's native editor actually holds the caret, and otherwise
  lets the browser's own paste happen.

### Changed

- `dsh-session-hotkeys` 1.9.4 (companion fix, same release): the composer
  popup and card lookups accept the renamed marker, so **Esc yields to a
  pane's `/` or `@` popup again** instead of being hijacked into a focus jump;
  and `findComposerInput` requires a VISIBLE composer, so `Alt+Enter` can no
  longer "focus" the covered stock page's hidden composer and report success.

### Notes

- Audited and deliberately NOT changed here (core/third-party, reported in
  `tmp_tasks/ime-paste/interop-audit.md`): `dsh-client-ui-input-trigger`'s and
  `agent-preset`'s document-wide card lookups, `dsh-client-ui-attachment`'s
  document-level file-drop handler (a drop outside a pane attaches the file to
  every session's draft), `dsh-context`'s pane scroll persistence, and the
  skin-center CSS keyed on the card marker.

## [1.2.11] - 2026-09-21

Measured on a live instance (Playwright, 1600x900, horizontal and vertical
splits): the toggle's corner anchor and the composer card it is measured
against were both correct, so both bugs are geometry/graph bugs rather than
styling accidents.

### Fixed

- **The TUI toggle can no longer land on the send key.** 1.2.10 reserved a
  22px band under the card, which holds while the pane is tall, but the band
  is `pane.bottom − card.bottom` and a shorter pane eats it: at 9px the
  26px toggle (clamped to `bottom: 2px`) rode up over the send button —
  a 273px² overlap, reproduced live. Placement is now decided from the
  measured card box instead of assumed:
  - band ≥ 30px → unchanged corner anchor (all measured real layouts sit at
    31-53px, so nothing moves in the normal case);
  - else, a ≥ 28px gutter right of the card → the toggle moves into it, so it
    is outside the card entirely;
  - else (card edge-to-edge AND flush with the pane bottom) → the toggle
    docks into the pane chrome row (⬎ / ⬏ / ✕), which cannot be overlapped
    by construction. A lone pane always keeps the stock stats band and has
    no chrome row, so that branch implies a split pane.

  Verified live in all three regimes: 0 overlap, exactly one toggle per pane,
  and the normal layouts keep their previous `bottom` values (3px / 14px).
- **Enter sends in a pane even when the Lexical keymap link is dead.** Enter
  is not a DOM handler: it is `KEY_ENTER_COMMAND`, dispatched from a keydown
  listener that Lexical attaches to the editor's ROOT element. The pane and
  the covered stock page share ONE editor per session, and
  `ComposerContentEditable`'s cleanup calls `editor.setRootElement(null)`
  unconditionally, so whenever the pane's div stops being that root the pane
  becomes a plain contenteditable: typing still paints, the placeholder
  sticks, and Enter is silently dead while the send button keeps working.
  1.2.9's guard only listened for ownership *changes*, which left four ways
  through — three of them now closed:
  - ownership is re-validated on every `focusin` / `pointerdown` /
    `beforeinput` / `keydown` that lands in the pane, so a pane orphaned
    before the listener existed (no further root event ever) is repaired on
    the first click or keystroke;
  - `LexicalEditor.registerRootListener` **replays** its listener with
    `(null, prevRoot)` when it is unregistered, so disposing the guard used to
    re-point the shared root at the pane div React was about to delete, and
    nothing repaired it afterwards. The guard now clears an `alive` flag
    *before* unregistering, and a superseded guard is disposed the same way;
  - closing a pane no longer disposes the guard synchronously. The pane's own
    unmount still has to clear the root, so the guard stays alive across that
    commit (one deferred pass) and then hands the root to the session's other
    composer — the covered stock page's div — before retiring;
  - ChatPane carries a last-resort Enter that runs only when nothing consumed
    the key. The stock keymap `preventDefault`s every Enter it handles, so
    `defaultPrevented === false` on a plain, non-IME Enter inside the pane's
    native editor means the keymap never ran; the pane then submits through
    its own input machine. It requires the editor's root to really be that
    div and a non-empty machine draft, so it can neither double-send nor ship
    a draft the machine has not seen yet.

  Verified live: with the root force-orphaned while the pane lookup was
  unresolvable (the exact "no further root event" race) the root is reclaimed
  on the next keydown; a normal Enter is `preventDefault`ed by the stock
  keymap and the fallback stays out of the way; no console errors.

### Notes

- `Alt+Enter` is `dsh-session-hotkeys`' *focus the input* binding, not a send:
  it is swallowed at capture, and focusing a div cannot re-attach Lexical's
  root listeners — so it can never rescue a dead Enter. `Alt+Shift+Enter`
  (send-alternate) is the useful probe: if it toasts "sent" but nothing sends,
  the root is dead.

## [1.2.10] - 2026-09-19

### Fixed

- **The pinned TUI toggle no longer overlaps the send key.** In full mode the
  toggle is centered in the band between the pane's bottom edge and the
  composer card's bottom edge — but that band is only the container's ~10px
  bottom padding unless a dock line (stats / queue) happens to render under
  the card, so the 26px toggle rode up into the card's corner, straight over
  the send button. The pane now reserves a stable 22px band under the card
  (`.dsv-pane [data-dsv-composer-card] { margin-bottom: 22px }`), so the
  toggle's position stops depending on whether the stats line is visible.
  (Superseded by 1.2.11 for panes too short to keep that band.)

## [1.2.9] - 2026-09-19

### Fixed

- **The grey "Message or run a task…" placeholder no longer sticks over typed
  text after a session switch.** The hidden stock page still mounts and
  unmounts its own composer for the current session; its unmount cleanup
  unconditionally calls `editor.setRootElement(null)`, stripping the shared
  Lexical editor's root from whichever pane hosts that session. The pane's
  contenteditable kept accepting characters as a plain orphan editor while
  the input machine never heard about them — the placeholder stayed, and
  Enter/attachments were dead for that input. Each pane now registers a
  Lexical root-listener guard that re-claims the editor root the moment
  anything takes or clears it (verified with a `__lexicalEditor` ownership
  trace across a sidebar session switch, before and after).

## [1.2.8] - 2026-09-19

### Fixed

- **Clipboard paste (images and text) works in panes again.** The pane-level
  intake was still written against the dsh 0.1.4 composer face:
  `face.addImages` / `shell.pasteBegin` / `input.attachmentIds`→`imageIds` /
  `face.draftImages` all vanished in the 0.1.5 split, so a paste carrying an
  image threw inside the intake and landed nowhere, and the text that rode
  along was dropped with it. The intake now rides the 0.1.5 APIs
  (`face.addFiles` = createDrafts + addAttachments, `shell.paste` Lexical
  insert, `resolveDraftAttachments`) with the 0.1.4 calls kept as fallbacks.
- Pastes that land in the native editor are no longer intercepted by the
  pane's capture handler — the stock Lexical keymap handles those end to end
  (upload pipeline, limits, toasts, text at the caret). The capture intake
  now serves only the TUI line and the fallback textarea.
- The TUI attachment strip reads 0.1.5 input state (`attachmentIds`, resolved
  through `resolveDraftAttachments`) so pasted/dropped images are actually
  visible in TUI mode, and forwards the 0.1.5 seat props
  (`onAddFiles` / `onRemoveAttachment`).
- `inputActions` gained the 0.1.5 action names (`addAttachments`,
  `removeAttachment`, `pruneAttachments`) — the stock bar's
  attachment-prune effect calls `pruneAttachments` and a missing member
  threw mid-render, collapsing the native composer to the fallback.
- The fallback composer's paste pipeline uses 0.1.5 `createDrafts` when the
  legacy `createDraftImages` is absent.

## [1.2.7] - 2026-09-19

### Fixed

- **Enter now queues while the pane's session is running** in the plugin's
  own composers (the plain-textarea fallback card and the fallback TUI line,
  used whenever the native composer capture is unavailable). Both submitted
  through `session.prompt(..., "queue")` — which the host resolves to a
  normal send when idle and a queued item when busy — but refused the submit
  outright while `running`, so Enter was silently dead in exactly the state
  where queueing matters. The running gate is gone; the empty-draft gate
  stays. The re-hosted native composer and the machine-wired TUI line were
  already correct (verified on a spare instance with a live run: full-mode
  Enter fills the native queue dock, TUI Enter fills the queued badge).
- The composers' primary button now follows the stock `primaryStops` rule:
  while running it is Stop only for an EMPTY draft; a non-empty draft keeps
  a send button that queues. Previously running turned the button into Stop
  unconditionally, leaving no clickable way to queue.

## [1.2.6] - 2026-09-16

### Fixed

- **macOS: Alt+T never fired.** The composer-mode toggle matched
  `event.key === "t"`, but on macOS Option+T produces a dead-key character, so
  the chord was unreachable on Mac keyboards. The handler now matches the
  physical `event.code` (`KeyT`) with the old key match kept as a fallback.
  Alt+Shift+Arrow pane navigation already used `event.key` values that are
  stable across platforms and needs no change.
- **DSH 0.1.5 compatibility (verified on `@deepseek-ai/dsh@0.1.5-rc.2`).**
  0.1.5 replaced the composer textarea with a Lexical `contenteditable`
  editor and provisions client services asynchronously; this release re-hosts
  the new composer and queues its boot behind the live services.
  - `exports.inject` now declares `slots`, `sessions`, `locale` and
    `uiSession`, so cordis defers `apply()` until the services captured at
    apply time are live (previously panes could boot with `undefined`
    services and render empty).
  - The package gate `dsh.client.inject` now declares
    `@deepseek-ai/dsh-client-ui-layout` — the module that owns the
    `shell.overlay` slot the workspace mounts into — instead of
    `@deepseek-ai/dsh-client-runtime`, which was removed in the 0.1.5 client
    split. The stale `dsh-client-runtime` peer dependency went with it.
  - The composer card geometry is measured from the live Lexical editor
    (`data-composer-input`), so the TUI line, queued-messages dock, todo
    strip and stats line keep the card's exact width and type scale
    (14px/24px) instead of the pane's inherited 16px.

### Added

- **Questions and approvals land in the pane** — `ask_user_question` cards
  and approval/plan prompts take over the pane's composer exactly like the
  stock view, read from the same `uiSession` pending-interaction source.
- **Every view tab works inside the pane** — Chat, Trajectory and plugin
  views switch in place, with the view's own detail slots routed into that
  pane; the roster is read from the slot ledger so views registered after a
  pane mounted still show up.
- `__dshSplitView.closeFocused()` bridge + queued badge — lets
  [dsh-session-hotkeys](https://github.com/YEYEYEYESHIFU/dsh-session-hotkeys)
  close or restore the focused pane/workspace with `Alt+W`.
- TUI line typography now matches the stock composer card (font size,
  line height, text inset and caret token are measured from the live card).

### Requires

- DSH 0.1.5 or newer (the pane interaction model reads the `uiSession`
  service introduced by the 0.1.5 client split). Older cores are not
  supported.

## [1.1.0] - 2026-09-06

### Added

- `__dshSplitView.closeFocused` bridge and a queued-messages badge on the
  TUI line.

### Fixed

- The TUI line's first row is now centered: `border-box` on `.dsv-tui-input`
  so the auto-grow height no longer adds dead space below the text.

## [1.0.0] - 2026-09-06

- Renamed from `dsh-split-view` to `dsh-split-screen`; README rewrite.
- **Alt+T** (toggle the focused pane's composer style) and
  **Alt+Shift+Arrows** (move focus between panes) built in.

## [0.1.0] - 2026-09-06

- Initial release: native split-screen workspace for the DSH web GUI —
  drag-to-split panes, fully interactive re-hosted stock conversation UI,
  persisted layout.
