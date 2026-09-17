# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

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
