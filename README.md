# dsh-split-view

Native split-screen workspace for the DeepSeek Harness web GUI — the stock
DeepSeek conversation UI, divided into rounded sub-screens, with the **stock
left sidebar kept exactly as-is**.

## What it does

- **Fully built-in, zero chrome**: there is no split-view button, no top bar,
  and no enter/exit mode — the split canvas simply *is* the conversation area.
  A single pane renders without any card chrome, so one conversation looks
  exactly like the stock view; drag a conversation onto it to split.
- **Real sidebar stays exactly the same**: the plugin ships **no sidebar of
  its own**. The original DeepSeek sidebar (New Session, search, the grouped
  conversation list) remains fully visible, interactive, and resizable.
  Clicking a conversation there swaps it into the **focused pane**; the
  sidebar is the single source of truth.
- **Drag from the sidebar to split**: drag a conversation from the real
  sidebar onto a pane edge — a translucent ghost previews the split position
  live (left / right / top / bottom edges split; the center moves the pane).
  Releasing performs the split exactly where previewed.
- **Native look**: each pane renders the conversation with the same CSS rules,
  primitives (`MarkdownText`, `DisclosureRow`), and theme variables as the
  main DeepSeek conversation — user bubbles, Think rows, tool rows, the
  "Deep diving…" shimmer, and the rounded composer card all match the stock
  UI in both light and dark mode.
- **Horizontal + vertical splits**: panes live in a recursive split tree.
  Split any pane right (⟎) or down (⟏) from its header, producing nested
  mixes of side-by-side and stacked panes.
- **Rounded panes + dividers**: every pane is a rounded rectangle
  (`14px` radius, hairline border, soft shadow, focus ring in DeepSeek blue).
  Thin dividers between siblings are draggable and clamp to pane minimums.
- **Live conversations**: panes stage real sessions through the sessions
  service (history window + live event stream), so you can read, stream,
  and send messages (Enter to send, Shift+Enter for newline, `/commands`,
  Stop while running) in every pane simultaneously.
- **Persistence**: the split tree survives reloads via `localStorage`
  (`dsh.split-view.tree.v1`).

## Using it

1. The split workspace is open by default — no button to enter.
2. Snapshot the single view with the **Exit** button in the split header
   (`Esc` also works); the native conversation shows.
3. Reopen it with the split button in the sidebar foot.
4. Click a conversation in the ordinary DeepSeek sidebar to load it into the
   focused pane.
5. Drag a conversation from the sidebar (or a pane header):
   - drop near a pane **edge** → split that pane in that direction;
   - drop in the **center** → move/replace focus;
   - drop on the empty canvas → first pane.
6. Use a pane header's ⟎ / ⟏ buttons to split, or ✕ to close a pane.

## Install

```bash
dsh plugin --profile web add file:D:/Hermes/dsh-split-view
# or list "dsh-split-view": "file:D:/Hermes/dsh-split-view" in the profile
# package.json dependencies and dsh.profile.bundles, then restart dsh web.
```

## Architecture notes

- Client-only plugin (`lib/client.js`, module-loader bundle, plain JS +
  `React.createElement`); the host half is an empty loader entry.
- Injects: `@deepseek-ai/dsh-client-runtime`, `@deepseek-ai/dsh-client-locale`,
  `@deepseek-ai/dsh-client-ui-primitives`.
- Slot used: `shell.overlay` (the split canvas, constrained to the
  conversation column via the `data-conversation-scroll` anchor). The stock
  `sidebar` column is deliberately left untouched (no custom rail), so New
  Session, search, and the real session list stay native; the only addition is
  a small reopen button in `sidebar.footer.action`.
- The focused pane follows the native sidebar's active session
  (`ctx.sessions.list` → `current`), which is how click-to-swap works. Drop
  targets read the native sidebar rows' `text/plain` session id to split.
- `session.open()` on non-current sessions is the documented v1 internal
  bridge (see multiple-chat-panels' FUTURE_UPSTREAM.md for the upstream
  proposal); everything else rides public service surfaces.
- Transcripts reuse the ui-conversation CSS module rules (copied verbatim
  under `dsv-` class names) so an upgrade of the harness cannot silently
  break the look — the plugin ships its own copy of the needed rules.

## License

MIT

