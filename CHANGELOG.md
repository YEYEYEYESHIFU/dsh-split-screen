# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
