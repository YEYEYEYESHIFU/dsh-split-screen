# dsh-split-screen

Split-screen workspace for the DeepSeek Harness web GUI — chat with several
agents side by side, in panes that look and behave exactly like the stock
DeepSeek conversation.

## Keyboard shortcuts

| Keys | Action |
|------|--------|
| **Alt+T** | Toggle the focused pane between the full composer and the compact TUI line |
| **Alt+Shift+← / → / ↑ / ↓** | Move keyboard focus to the neighboring pane |

Everything else is mouse-driven and works exactly like the stock DeepSeek UI.
On macOS the same chords run with **⌥ Option** in place of Alt (Option+T,
Option+Shift+Arrows).

## What it does

- **Split-only by design** — with a single conversation open you see the
  stock view, untouched: no overlay, no re-hosted composer, nothing covered,
  and every stock control (the workspace chooser, the agent-preset hero on a
  new session) stays clickable. The split workspace appears the moment there
  are two panes and steps aside again when the second-to-last pane closes.
- **Split any pane** — drag a conversation from the DeepSeek sidebar onto a
  pane edge (left / right / top / bottom) to split it there, or drop it in
  the center to swap that pane's conversation. With the split still off,
  dragging a conversation onto the conversation column starts the split: a
  ghost previews the target half, edge drops split in that direction.
- **Native look, light & dark** — panes render with the stock DeepSeek
  styles, theme variables and primitives: user bubbles, Think rows, tool
  rows, the streaming shimmer, the rounded composer card.
- **Fully interactive panes** — every pane is a live session: streaming
  responses, Enter to send, Shift+Enter for newline, /commands, Stop while
  running, queued messages, todos, and image paste & drag-drop attachments.
- **Questions and approvals land in the pane** — when an agent calls
  `ask_user_question` (or a plan review / approval prompt opens), the pane's
  composer is taken over by the native question card, exactly like the stock
  view: options, multi-select, free-text answers, Skip and Cancel all work in
  place. The pending interaction is read from the same `uiSession` source the
  stock conversation uses, so every pane answers its own session's request.
- **Every view tab works inside the pane** — Chat, Trajectory and any plugin
  view (for example the `dsh-context` Context dashboard) switch in place, with
  the view's own detail slots (`conversation.trajectory.images`, inspect
  panes) routed into that pane. The roster is read from the slot ledger, so a
  view registered after the pane mounted still shows up. On a **brand-new
  session** the stock header hides itself until the first message — the view
  tabs come back with it.
- **Two composer styles** — a full composer, or a compact terminal-style
  TUI line with the same width and button positions (Alt+T). The TUI line
  carries the composer card's **own type scale**: its font size and line height
  are measured from the live card (`--dsh-content-font-size` and the matching
  line height, 14px/24px by default) instead of inheriting the pane's 16px, its
  left inset matches the card's 14px text inset, and its caret uses the stock
  token — so Alt+T swaps the input without changing the reader's typography.
- **Neat by default** — queued messages keep the stock dock geometry: the
  queued-messages panel is `card − 48px` wide (minus its own 8px inset, as
  `QueueDock.module.css` defines it) and centered on the input card it merges
  into, so the queue, the todo strip and the stats line all share the exact
  width of the input box. The card geometry is measured from the live
  composer editor (dsh 0.1.5 renders it as a Lexical `contenteditable`).
- **Persists** — the split layout survives page reloads.

## Getting started

1. Install the plugin and restart `dsh web` — nothing changes until you
   actually split: one conversation looks and behaves exactly like stock.
2. Drag a conversation from the sidebar onto the conversation column to
   start a split (or drop it on a pane edge once you already have panes).
3. Click a conversation in the sidebar to load it into the focused pane.
4. Use the pane header's split buttons (⬎ / ⬏) for more panes, ✕ to close,
   and drag the dividers between panes to resize.
5. Press **Alt+T** to try the compact TUI composer.

## Robustness notes (1.4.0)

- The overlay is constrained to the measured conversation column on **all
  four edges** (sidebar left, details panel right, desktop chrome above and
  below). If the column cannot be measured with confidence on a given shell,
  the workspace **stays inactive** with one console note rather than
  covering a guessed area — the stock UI is never blocked.
- While the split is off, the plugin's steady-state cost is zero: no
  observers, no DOM scraping, no session staging.
- While the split is on, all observation paths are bounded (throttled DOM
  list adapter, settle-and-exit geometry loops, a rate-limited circuit
  breaker on the shared Lexical editor root) so a contested resource fails
  soft instead of freezing the app.
- If the workspace component itself ever throws, it unmounts itself and the
  stock view keeps the viewport.

## Agent Teams & mode selector in panes (1.5.0)

- The session header's action row re-hosts completely inside panes: the
  Agent Team trigger, the agent-preset (mode) label, cost-meter statistics
  and every other `conversation.session.header.actions` entry render in both
  the full header (wide panes) and the slim header (narrow panes). The team
  panel itself is portaled above the split overlay, so it is never clipped.
- Clicking a team member in a pane is split-aware: their pane gets focused,
  or their conversation splits in beside the current one (the stock action's
  main-view guard would have ignored the click for pane sessions).
- TUI composer mode keeps its header-less minimal design (Alt+T toggles
  back); with zero or one pane the plugin renders nothing and the stock
  menu bar is untouched.

## Recommended companions

- **[dsh-session-hotkeys](https://github.com/YEYEYEYESHIFU/dsh-session-hotkeys)** —
  keyboard-first control for the DeepSeek Harness: `Esc` returns focus to the
  conversation, `Alt+Enter` steers or queues while an agent runs, the model
  picker is keyboard-reachable, and every shortcut is rebindable in a visual
  panel. Works great inside split-screen panes.
- **[dsh-result-only-view](https://github.com/YEYEYEYESHIFU/dsh-result-only-view)** —
  a compact results-only reading mode for running sessions: less visual
  noise while several agents work side by side in your panes.

## Install

```bash
dsh plugin --profile web add dsh-split-screen
```

then restart `dsh web`.

## How it works

- Client-only plugin: the host half is an empty loader entry; everything
  runs in the browser on public service surfaces (`sessions`, `slots`,
  `conversation`), plus a small per-session staging bridge (`session.open()`).
- Panes stage real sessions through the sessions service (history window +
  live event stream), so every pane is a first-class conversation.
- Injects: `@deepseek-ai/dsh-client-ui-layout` (owner of the `shell.overlay`
  slot the workspace mounts into), `@deepseek-ai/dsh-client-locale`,
  `@deepseek-ai/dsh-client-ui-primitives`.
- The stock DeepSeek sidebar is deliberately untouched — it stays the single
  source of truth for conversations.
- Transcripts reuse the ui-conversation CSS module rules (copied verbatim
  under `dsv-` class names) so a harness upgrade cannot silently break
  the look.

## Compatibility

- Requires **DSH 0.1.5 or newer**. Verified end-to-end on Windows against
  `@deepseek-ai/dsh@0.1.5-rc.2`, on `@deepseek-ai/dsh@0.2.0-rc.2` under
  `dsh web`, and on the 0.2.0 desktop composition (same client, desktop profile
  bundles + patch layer).
- **0.2.0 support** (this release). The 0.2.0 client split the standard source
  kit in two, and the plugin now assembles both halves the way the renderer
  does:
  - session faces come from a retained `SessionReference`
    (`sessions.retain(id, { source })` + `uiSession.bindingSource(reference)`),
    which the plugin holds for each pane's lifetime;
  - the global/root faces (`useSessions`, `useSessionStatus`,
    `useSessionRetainInfo`, `useResource`, `useWorkspaces`, `usePanelInfo`)
    are harvested from the plugin's own root-scoped `shell.overlay` seat,
    where the renderer materializes them — including anything a third-party
    plugin contributed through `slots.provideRoot`;
  - the Chat node seat's contextual injected hooks (`useDisclosure`,
    `useTurnData`) are bound per render from the `hookContext` the stock
    ChatView passes through `renderSlot`.
  A pane therefore needs nothing private from the renderer, and it is never
  suppressed: if its session faces are not ready it renders its own built-in
  transcript and composer for that pane instead.
- The pane composer re-hosts the Lexical editor slot entries and reads the
  `uiSession` service (introduced by the 0.1.5 client split) for in-pane
  question / approval cards, so the plugin does not run on 0.1.1-rc.2 or
  earlier cores.

## License

MIT
