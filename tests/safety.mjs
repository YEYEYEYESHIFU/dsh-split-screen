// dsh-split-screen 1.8.0 safety-layer + geometry regression tests.
//
// Runs the client bundle in a sandboxed stub environment WITHOUT touching any
// dsh profile or the real desktop app. Covers the new surfaces that have no
// live-host equivalent under plain node:
//   * the PURE column selection / bounds decision for the 0.2.0 and 0.2.1
//     shell frame shapes (`shell.bottom` fourth child MUST be skipped, the
//     centre column supplies the vertical insets, grid tracks are a validated
//     fallback, and an unconfident measurement stays fail-closed),
//   * persistence validation (corrupt payload discarded, duplicate leaf ids
//     de-duped, pane cap enforced, unrecoverable payloads never activate),
//   * the kill switch, crash-loop guard / safe mode, reset + retry,
//   * the diagnostics API (health/help/setEnabled) contract,
//   * the document dragstart capture registration/teardown.
//
// Run: node tests/safety.mjs   (exit 0 = all scenarios pass)

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const bundle = readFileSync(join(root, "lib", "client.js"), "utf8");

const TREE_KEY = "dsh.split-view.tree.v1";
const ENABLED_KEY = "dsh.split-view.enabled.v1";
const HEALTH_KEY = "dsh.split-view.health.v1";
const PLUGIN_VERSION = "1.8.0";

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok    ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL  ${name}${detail === undefined ? "" : " — " + String(detail)}`);
  }
}

function rect(left, top, right, bottom) {
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

function makeElementStub() {
  const el = {
    style: {},
    dataset: {},
    className: "",
    textContent: "",
    firstChild: null,
    children: [],
    isConnected: true,
    appendChild(child) { el.children.push(child); if (el.firstChild === null) el.firstChild = child; return child; },
    remove() {},
    setAttribute() {},
    getAttribute() { return null; },
    addEventListener() {},
    removeEventListener() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    getBoundingClientRect() { return rect(0, 0, 0, 0); },
    getClientRects() { return []; },
    contains() { return false; },
    closest() { return null; },
  };
  return el;
}

/**
 * Fresh sandbox per scenario: fresh module state, fresh listener sets, a
 * localStorage map pre-seeded with arbitrary keys, optional __DSH_BOOT__, and
 * captured console output.
 */
function makeHarness(options) {
  const opts = options === undefined || options === null ? {} : options;
  const storage = new Map();
  if (opts.tree !== undefined) storage.set(TREE_KEY, JSON.stringify({ root: opts.tree }));
  if (opts.rawTree !== undefined) storage.set(TREE_KEY, opts.rawTree);
  if (opts.enabled !== undefined) storage.set(ENABLED_KEY, opts.enabled);
  if (opts.health !== undefined) storage.set(HEALTH_KEY, JSON.stringify(opts.health));
  if (opts.rawKeys !== undefined) for (const key of Object.keys(opts.rawKeys)) storage.set(key, opts.rawKeys[key]);

  const notes = [];
  const windowListeners = [];
  const documentListeners = [];
  const head = makeElementStub();
  const body = makeElementStub();

  const window = {
    innerWidth: 1600,
    innerHeight: 900,
    localStorage: {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: (key) => storage.delete(key),
    },
    addEventListener(type, fn, capture) { windowListeners.push({ type, fn, capture }); },
    removeEventListener(type, fn, capture) {
      const index = windowListeners.findIndex((entry) => entry.type === type && entry.fn === fn && entry.capture === capture);
      if (index >= 0) windowListeners.splice(index, 1);
    },
    requestAnimationFrame(fn) { return setTimeout(fn, 0); },
    cancelAnimationFrame(id) { clearTimeout(id); },
    setTimeout,
    clearTimeout,
    dispatchKey(event) {
      for (const entry of [...windowListeners]) {
        if (entry.type === "keydown" && entry.capture === true) entry.fn(event);
      }
    },
  };
  if (opts.boot !== undefined) window.__DSH_BOOT__ = opts.boot;

  const document = {
    querySelector: () => null,
    querySelectorAll: () => [],
    createElement: () => makeElementStub(),
    addEventListener(type, fn, capture) { documentListeners.push({ type, fn, capture }); },
    removeEventListener(type, fn, capture) {
      const index = documentListeners.findIndex((entry) => entry.type === type && entry.fn === fn && entry.capture === capture);
      if (index >= 0) documentListeners.splice(index, 1);
    },
    head,
    body,
  };

  let loaded = null;
  window.__ModuleLoader__ = { load(record) { loaded = record; } };

  const consoleShim = {
    log: (...args) => notes.push(["log", args.join(" ")]),
    info: (...args) => notes.push(["info", args.join(" ")]),
    warn: (...args) => notes.push(["warn", args.join(" ")]),
    error: (...args) => notes.push(["error", args.join(" ")]),
    debug: () => {},
  };

  const sandbox = { window, document, setTimeout, clearTimeout, console: consoleShim };
  sandbox.self = window;
  vm.createContext(sandbox);
  vm.runInContext(bundle, sandbox, { filename: "lib/client.js" });

  if (loaded === null) throw new Error("bundle never called __ModuleLoader__.load");

  class ComponentShim {
    constructor(props) { this.props = props; }
  }
  const reactShim = {
    Component: ComponentShim,
    createElement: () => null,
    memo: (component) => component,
    Fragment: "Fragment",
    useState: () => [undefined, () => {}],
    createContext: (value) => ({ value, Provider: "Provider", Consumer: "Consumer" }),
  };
  const moduleExports = loaded.factory((name) => {
    if (name === "react") return reactShim;
    if (name === "@deepseek-ai/dsh-client-ui-primitives") return {};
    return undefined;
  });

  const disposers = [];
  const registrations = [];
  const ctx = {
    get(name) {
      if (name === "slots") {
        return { inject: (key, register) => registrations.push({ key, register }) };
      }
      if (name === "sessions") return opts.sessions !== undefined ? opts.sessions : {};
      if (name === "uiWorkspace") return opts.uiWorkspace;
      return undefined;
    },
    effect(fn) {
      const dispose = fn();
      if (typeof dispose === "function") disposers.push(dispose);
    },
  };

  return {
    moduleExports,
    ctx,
    registrations,
    disposers,
    window,
    document,
    storage,
    notes,
    windowListeners,
    documentListeners,
    countType(list, type) { return list.filter((entry) => entry.type === type).length; },
    noteText() { return notes.map((entry) => entry[1]).join("\n"); },
    disposeAll() { for (const dispose of disposers.splice(0)) dispose(); },
  };
}

function keyEvent(fields) {
  const event = {
    altKey: false, shiftKey: false, ctrlKey: false, metaKey: false,
    key: "", code: "",
    preventDefault() { event.defaultPrevented = true; },
    stopPropagation() {},
    defaultPrevented: false,
    ...fields,
  };
  return event;
}

function altT(harness) {
  const event = keyEvent({ altKey: true, code: "KeyT", key: "t" });
  harness.window.dispatchKey(event);
  return event.defaultPrevented;
}

const SPLIT_TREE = {
  t: "split", sid: "sp1", dir: "h",
  kids: [{ t: "leaf", id: "s1" }, { t: "leaf", id: "s2" }],
  sizes: [0.5, 0.5],
};

function leafIdsOf(node, out) {
  if (node === null || node === undefined) return out;
  if (node.t === "leaf") { out.push(node.id); return out; }
  for (const kid of node.kids) leafIdsOf(kid, out);
  return out;
}

// ---------------------------------------------------------------- geometry

function scenarioGeometry021() {
  console.log("scenario: geometry — 0.2.1 frame shape (sidebar/center/rightbar/bottom/overlay/handle)");
  const harness = makeHarness();
  const test = harness.window.__dshSplitView.__test;
  check("__test seam is exposed and frozen", test !== undefined && Object.isFrozen(test));

  const shape = {
    viewportWidth: 1600,
    viewportHeight: 900,
    frameRect: rect(0, 0, 1600, 900),
    scrollRect: rect(300, 0, 1580, 900),
    children: [
      // sidebar | centre | rightbar(0) | bottomRow(0-height, full width) |
      // overlayLayer (absolute) | sidebar handle (absolute)
      { skip: false, position: "static", rect: rect(0, 0, 280, 900) },
      { skip: false, position: "static", rect: rect(280, 0, 1600, 900) },
      { skip: false, position: "static", rect: rect(1600, 0, 1600, 900) },
      { skip: true, position: "static", rect: rect(0, 900, 1600, 900) },
      { skip: true, position: "absolute", rect: rect(0, 0, 1600, 900) },
      { skip: false, position: "absolute", rect: rect(280, 0, 280, 900) },
    ],
    gridTracks: [280, 1320, 0],
  };
  const bounds = test.computeColumnBounds(shape);
  check("0.2.1: measurement is confident (activation possible)", bounds.ok === true, JSON.stringify(bounds));
  check("0.2.1: left inset = sidebar width", bounds.left === 280, `left=${bounds.left}`);
  check("0.2.1: right inset = 0 (rightbar collapsed)", bounds.right === 0, `right=${bounds.right}`);
  check("0.2.1: conversation width = 1320 (bottom row NOT treated as details)",
    bounds.left !== null && 1600 - bounds.left - bounds.right === 1320, JSON.stringify(bounds));
  check("0.2.1: vertical insets from the centre column", bounds.top === 0 && bounds.bottom === 0);

  const selection = test.selectFrameColumns(shape.children, shape.scrollRect);
  check("0.2.1: selectFrameColumns picks centre via the conversation scroller",
    selection.center !== null && selection.center.rect.left === 280 && selection.center.rect.right === 1600);
  check("0.2.1: selectFrameColumns picks the sidebar",
    selection.sidebar !== null && selection.sidebar.rect.right === 280);
  check("0.2.1: selectFrameColumns never picks the skipped bottom row",
    selection.columns.every((column) => column.skip !== true));

  // frameColumns DOM adapter must skip the same chrome children.
  const fakeFrame = {
    children: [
      { hasAttribute: (name) => name === "data-shell-bottom", getBoundingClientRect: () => rect(0, 900, 1600, 900) },
      { hasAttribute: () => false, getBoundingClientRect: () => rect(0, 0, 280, 900) },
      { hasAttribute: () => false, getBoundingClientRect: () => rect(280, 0, 1600, 900) },
      { hasAttribute: (name) => name === "data-shell-overlay", getBoundingClientRect: () => rect(0, 0, 1600, 900) },
      { hasAttribute: (name) => name === "data-side", getBoundingClientRect: () => rect(280, 0, 288, 900) },
    ],
  };
  const frameColumns = test.frameColumns(fakeFrame);
  check("frameColumns() skips data-shell-bottom + data-shell-overlay + data-side handles",
    frameColumns.length === 2 && frameColumns[0].getBoundingClientRect().left === 0
      && frameColumns[1].getBoundingClientRect().left === 280, `count=${frameColumns.length}`);

  // A populated shell.bottom row (full frame width, real height) is filtered as
  // a ROW even when a future shell forgets the data attribute / computed
  // position: it can never become the centre or the details column.
  const rowOnly = test.computeColumnBounds({
    viewportWidth: 1600,
    viewportHeight: 900,
    frameRect: rect(0, 0, 1600, 900),
    scrollRect: rect(300, 0, 1580, 860),
    children: [
      { skip: true, position: "static", rect: rect(0, 860, 1600, 900) },
      { skip: false, position: "static", rect: rect(0, 0, 280, 900) },
      { skip: false, position: "static", rect: rect(280, 0, 1600, 860) },
      { skip: false, position: "static", rect: rect(1600, 0, 1600, 900) },
      { skip: false, position: "static", rect: rect(0, 860, 1600, 900) },
    ],
    gridTracks: [280, 1320, 0],
  });
  check("full-width short rows can never be picked as a column",
    rowOnly.ok === true && rowOnly.left === 280, JSON.stringify(rowOnly));
}

function scenarioGeometry020() {
  console.log("scenario: geometry — 0.2.0 frame shape");
  const test = makeHarness().window.__dshSplitView.__test;
  const open = test.computeColumnBounds({
    viewportWidth: 1600,
    viewportHeight: 900,
    frameRect: rect(0, 0, 1600, 900),
    scrollRect: rect(300, 0, 1190, 900),
    children: [
      { skip: false, position: "static", rect: rect(0, 0, 280, 900) },
      { skip: false, position: "static", rect: rect(280, 0, 1200, 900) },
      { skip: false, position: "static", rect: rect(1200, 0, 1600, 900) },
      { skip: true, position: "absolute", rect: rect(0, 0, 1600, 900) },
    ],
    gridTracks: [280, 920, 400],
  });
  check("0.2.0 (details open): left 280 / right 400 / ok", open.ok === true && open.left === 280 && open.right === 400, JSON.stringify(open));

  const collapsed = test.computeColumnBounds({
    viewportWidth: 1600,
    viewportHeight: 900,
    frameRect: rect(0, 0, 1600, 900),
    scrollRect: rect(300, 0, 1590, 900),
    children: [
      { skip: false, position: "static", rect: rect(0, 0, 280, 900) },
      { skip: false, position: "static", rect: rect(280, 0, 1600, 900) },
      { skip: false, position: "static", rect: rect(1600, 0, 1600, 900) },
      { skip: true, position: "absolute", rect: rect(0, 0, 1600, 900) },
    ],
    gridTracks: [280, 1320, 0],
  });
  check("0.2.0 (details collapsed): right 0 / ok", collapsed.ok === true && collapsed.right === 0, JSON.stringify(collapsed));
}

function scenarioGeometryBottomRow() {
  console.log("scenario: geometry — populated shell.bottom row + grid fallback + fail-closed");
  const test = makeHarness().window.__dshSplitView.__test;
  // Bottom row becomes visible (another plugin populates shell.bottom): the
  // centre column shrinks; its rect supplies the bottom inset.
  const withBottom = test.computeColumnBounds({
    viewportWidth: 1600,
    viewportHeight: 900,
    frameRect: rect(0, 0, 1600, 900),
    scrollRect: rect(300, 34, 1580, 860),
    children: [
      { skip: false, position: "static", rect: rect(0, 0, 280, 900) },
      { skip: false, position: "static", rect: rect(280, 34, 1600, 860) },
      { skip: false, position: "static", rect: rect(1600, 0, 1600, 900) },
      { skip: true, position: "static", rect: rect(0, 860, 1600, 900) },
      { skip: true, position: "absolute", rect: rect(0, 0, 1600, 900) },
    ],
    gridTracks: [280, 1320, 0],
  });
  check("populated shell.bottom: overlay stays above it (bottom inset 40)",
    withBottom.ok === true && withBottom.bottom === 40 && withBottom.top === 34, JSON.stringify(withBottom));

  // Element-derived box is nonsense but the grid track is sane -> grid wins.
  const gridFallback = test.computeColumnBounds({
    viewportWidth: 1600,
    viewportHeight: 900,
    frameRect: rect(0, 0, 1600, 900),
    scrollRect: rect(300, 0, 590, 900),
    children: [
      { skip: false, position: "static", rect: rect(0, 0, 280, 900) },
      { skip: false, position: "static", rect: rect(280, 0, 600, 900) },
      { skip: false, position: "static", rect: rect(600, 0, 1600, 900) },
      { skip: true, position: "absolute", rect: rect(0, 0, 1600, 900) },
    ],
    gridTracks: [280, 1320, 0],
  });
  check("inconsistent element box falls back to sane grid tracks",
    gridFallback.ok === true && gridFallback.source === "grid" && gridFallback.left === 280, JSON.stringify(gridFallback));

  // Neither source confident -> fail-closed (stock view keeps the viewport).
  const failed = test.computeColumnBounds({
    viewportWidth: 1600,
    viewportHeight: 900,
    frameRect: rect(0, 0, 1600, 900),
    scrollRect: null,
    children: [],
    gridTracks: [],
  });
  check("unconfident measurement is fail-closed", failed.ok === false && failed.left === null, JSON.stringify(failed));
}

// -------------------------------------------------------------- persistence

function scenarioNormalizeTree() {
  console.log("scenario: persistence validation (pure normalizeTree)");
  const test = makeHarness().window.__dshSplitView.__test;
  check("MAX_PANES is 6 and MAX_TREE_DEPTH is 6", test.MAX_PANES === 6 && test.MAX_TREE_DEPTH === 6);

  const dup = test.normalizeTree({
    t: "split", dir: "h", sid: "sp1",
    kids: [{ t: "leaf", id: "a" }, { t: "leaf", id: "a" }],
    sizes: [0.5, 0.5],
  });
  check("duplicate leaf ids are de-duplicated (tree collapses to one pane)",
    leafIdsOf(dup, []).length === 1 && leafIdsOf(dup, [])[0] === "a", JSON.stringify(dup));

  const huge = test.normalizeTree({
    t: "split", dir: "h", sid: "sp1",
    kids: ["a", "b", "c", "d", "e", "f", "g", "h"].map((id) => ({ t: "leaf", id })),
  });
  check("pane cap enforced on load", leafIdsOf(huge, []).length === 6, JSON.stringify(leafIdsOf(huge, [])));

  check("invalid session ids are rejected", test.isValidSessionId("a b/c") === false && test.isValidSessionId("") === false);
  check("valid session ids are accepted", test.isValidSessionId("abc-123._:@+") === true);
  check("invalid-id leaves are dropped", test.normalizeTree({ t: "leaf", id: "../evil" }) === null);

  let deep = { t: "leaf", id: "deep0" };
  for (let i = 1; i <= 9; i += 1) {
    deep = { t: "split", dir: "h", sid: "sp" + i, kids: [{ t: "leaf", id: "deep" + i }, deep] };
  }
  let deepResult = null;
  try { deepResult = test.normalizeTree(deep); } catch { deepResult = "THREW"; }
  check("deeply nested payloads never throw", deepResult !== "THREW");
  check("deeply nested payloads stay capped", deepResult === null || leafIdsOf(deepResult, []).length <= 6);
}

function scenarioReplacePaneDrop() {
  console.log("scenario: centre drop replaces a pane's conversation (1.8.0)");
  const test = makeHarness().window.__dshSplitView.__test;

  // ---- PURE tree rewrite -------------------------------------------------
  const tree = {
    t: "split", sid: "sp1", dir: "h", sizes: [0.3, 0.7],
    kids: [
      { t: "leaf", id: "a" },
      { t: "split", sid: "sp2", dir: "v", sizes: [0.4, 0.6], kids: [{ t: "leaf", id: "b" }, { t: "leaf", id: "c" }] },
    ],
  };
  const frozen = JSON.stringify(tree);
  const replaced = test.replacePaneTree(tree, "b", "d");
  check("leaf id is swapped in place", JSON.stringify(leafIdsOf(replaced, [])) === JSON.stringify(["a", "d", "c"]), JSON.stringify(replaced));
  check("tree shape and sizes are kept (no new pane)",
    replaced.kids.length === 2 && replaced.kids[1].t === "split" && replaced.kids[1].dir === "v"
    && JSON.stringify(replaced.sizes) === JSON.stringify([0.3, 0.7])
    && JSON.stringify(replaced.kids[1].sizes) === JSON.stringify([0.4, 0.6]), JSON.stringify(replaced));
  check("replacePaneTree is pure (input not mutated)", JSON.stringify(tree) === frozen);
  check("untouched sibling keeps its object identity", replaced.kids[0] === tree.kids[0] && replaced.kids[1].kids[1] === tree.kids[1].kids[1]);

  const swapped = test.replacePaneTree(tree, "a", "c"); // c is already the third pane
  check("a conversation already shown by another pane TRADES panes",
    JSON.stringify(leafIdsOf(swapped, [])) === JSON.stringify(["c", "b", "a"]), JSON.stringify(swapped));
  check("the trade leaves no duplicate session", new Set(leafIdsOf(swapped, [])).size === 3);
  check("the traded tree survives load validation untouched", JSON.stringify(leafIdsOf(test.normalizeTree(swapped), [])) === JSON.stringify(["c", "b", "a"]));
  check("swap placeholder never survives inside the tree", JSON.stringify(swapped).indexOf("dsv-swap") === -1 && JSON.stringify(swapped).indexOf("\u0000") === -1);

  check("an unknown leaf returns the same root", test.replacePaneTree(tree, "zz", "d") === tree);
  check("replacing a pane with its own conversation is a no-op", test.replacePaneTree(tree, "b", "b") === tree);
  check("a null tree is tolerated", test.replacePaneTree(null, "a", "b") === null);

  // ---- the store (commit → persistence) -----------------------------------
  const harness = makeHarness();
  const st = harness.window.__dshSplitView.__test;
  st.storeAddPane("a");
  st.storeSplitLeaf("a", "h", "b", "after");
  st.storeSplitLeaf("b", "v", "c", "after");
  let state = st.storeState();
  check("store built [a | (b / c)]", JSON.stringify(leafIdsOf(state.root, [])) === JSON.stringify(["a", "b", "c"]), JSON.stringify(state.root));
  st.storeReplacePane("b", "d");
  state = st.storeState();
  check("store: centre drop replaced the pane without growing the tree",
    JSON.stringify(leafIdsOf(state.root, [])) === JSON.stringify(["a", "d", "c"]), JSON.stringify(state.root));
  check("store: the replaced pane keeps its nested position", state.root.kids[1].t === "split" && state.root.kids[1].kids[0].id === "d");
  check("store: focus follows the dropped conversation", state.focus === "d", String(state.focus));
  const persisted = JSON.parse(harness.window.localStorage.getItem(TREE_KEY));
  check("store: the replacement is persisted", JSON.stringify(leafIdsOf(persisted.root, [])) === JSON.stringify(["a", "d", "c"]));
  st.storeReplacePane("a", "d"); // d is already on screen: trade with a
  state = st.storeState();
  check("store: dropping a conversation that is already a pane trades panes",
    JSON.stringify(leafIdsOf(state.root, [])) === JSON.stringify(["d", "a", "c"]), JSON.stringify(state.root));
  check("store: no session is on screen twice after the trade", new Set(leafIdsOf(state.root, [])).size === 3);
  st.storeReplacePane("no-such-pane", "e");
  state = st.storeState();
  check("store: an unknown target leaf falls back to adding a pane", leafIdsOf(state.root, []).includes("e"));
  st.storeReplacePane("e", "not a valid id");
  check("store: an invalid session id changes nothing", leafIdsOf(st.storeState().root, []).includes("e"));

  // ---- drop zones + ghost label --------------------------------------------
  const rect = { left: 0, top: 0, width: 600, height: 400 };
  const centre = test.zoneFor(rect, 300, 200);
  check("zoneFor: the pane centre is the replace/move zone", centre.zone === null && centre.dir === null);
  check("zoneFor: left edge splits before", test.zoneFor(rect, 5, 200).zone.dir === "h" && test.zoneFor(rect, 5, 200).zone.side === "before");
  check("zoneFor: right edge splits after", test.zoneFor(rect, 595, 200).zone.dir === "h" && test.zoneFor(rect, 595, 200).zone.side === "after");
  check("zoneFor: top/bottom edges split vertically", test.zoneFor(rect, 300, 5).zone.dir === "v" && test.zoneFor(rect, 300, 395).zone.side === "after");
  check("dropZoneLabel: sidebar drag centre says replace", test.dropZoneLabel(null, false) === "dropReplace");
  check("dropZoneLabel: pane-header drag centre says move", test.dropZoneLabel(null, true) === "dropMove");
  check("dropZoneLabel: edge hits keep their direction label", test.dropZoneLabel(test.zoneFor(rect, 5, 200), false) === "dropSplitLeft");

  const en = makeHarness().window.__dshSplitView.help();
  check("help text documents replace-on-centre and the new-conversation entry",
    /centre of a pane to replace/i.test(JSON.stringify(en)) && /New conversation/i.test(JSON.stringify(en)));
}

function scenarioNewSessionBridge() {
  console.log("scenario: New Session bridge + 1.8.0 hot-path contracts");
  // A stock-like service: startSession lives on the PROTOTYPE.
  let stockCalls = 0;
  class FakeWorkspace {
    startSession() { stockCalls += 1; return "stock-result"; }
  }
  const service = new FakeWorkspace();
  const harness = makeHarness({ uiWorkspace: service });
  const ownBefore = Object.prototype.hasOwnProperty.call(service, "startSession");
  harness.moduleExports.apply(harness.ctx);
  const shadowed = Object.prototype.hasOwnProperty.call(service, "startSession");
  const first = service.startSession();
  const second = service.startSession("ws-1", { prompt: "x" });
  const stockCallsAfterTwo = stockCalls;
  harness.disposeAll();
  const ownAfterDispose = Object.prototype.hasOwnProperty.call(service, "startSession");
  const afterDispose = service.startSession();
  check("uiWorkspace.startSession starts on the prototype", ownBefore === false);
  check("apply() shadows uiWorkspace.startSession with an own property", shadowed === true);
  check("the shadow forwards to the stock method and returns its result", first === "stock-result" && second === "stock-result" && stockCallsAfterTwo === 2, String(stockCallsAfterTwo));
  check("plugin dispose removes the shadow (prototype method is back)", ownAfterDispose === false && afterDispose === "stock-result");
  check("a New Session action with no operational split is harmless (no tree, no throw)",
    JSON.parse(JSON.stringify(harness.window.localStorage.getItem(TREE_KEY))) === null);

  // A host without the service must not break apply().
  const bare = makeHarness();
  let applyThrew = false;
  try { bare.moduleExports.apply(bare.ctx); bare.disposeAll(); } catch { applyThrew = true; }
  check("apply() is fine without uiWorkspace", applyThrew === false);

  // ---- hot-path contracts (pins for the measured fixes) ---------------------
  check("chat nodes keep the host's per-key useTurnData (plugin selector is fallback-only)",
    bundle.indexOf('let useTurnData = props.useTurnData;') !== -1
    && bundle.indexOf('if (typeof useTurnData !== "function") {') !== -1
    && bundle.indexOf('props.useTurnData = useTurnData;') > bundle.indexOf('if (typeof useTurnData !== "function") {'));
  check("the covered stock column is hidden by stylesheet", bundle.indexOf("[data-dsv-covered] { content-visibility: hidden; }") !== -1);
  check("the covered-column stamp is released on deactivation and plugin unload",
    bundle.split("stampCoveredColumn(false);").length - 1 === 2);
  check("the compaction-notice scan is rate limited", bundle.indexOf("const COMPACTION_SCAN_MIN_MS = 150;") !== -1
    && bundle.indexOf("window.requestAnimationFrame(flush)") !== -1);
  check("a clean exit counts as healthy (pagehide + clean deactivation)",
    bundle.indexOf('window.addEventListener("pagehide", onPageHide);') !== -1
    && bundle.indexOf("treeStore.isActive() === false) markHealthy();") !== -1);
  check("the pane frame no longer subscribes to the whole session list",
    bundle.indexOf("const sessions = useSessionsList();\n      // pane geometry") === -1);
  check("the inactive drag bridge measures the column once per drag",
    bundle.indexOf("const rect = bridgeRect !== null ? bridgeRect : (bridgeRect = columnRect());") !== -1);
  check("closed panes evict their minted stores", bundle.indexOf('byScope.delete("session-" + sessionId);') !== -1);
  check("locale has the new drop / picker strings in EN and ZH",
    ["dropReplace", "dropOpenSide", "pickerNew", "pickerNewHint"].every((key) => bundle.split(key + ":").length - 1 === 2));
}

function scenarioCorruptTree() {
  console.log("scenario: corrupt persisted tree is discarded and cleared");
  const harness = makeHarness({ rawTree: "{this is not json" });
  const health = harness.window.__dshSplitView.health();
  check("corrupt payload does not activate the workspace", health.panes === 0 && health.active === false);
  check("corrupt payload reported as invalid", health.persistedTree === "invalid", JSON.stringify(health.persistedTree));
  check("corrupt payload removed from localStorage", harness.storage.get(TREE_KEY) === undefined);
  harness.moduleExports.apply(harness.ctx);
  check("hotkeys stay inert after a discarded payload", altT(harness) === false);
  check("a discard warning was logged", harness.noteText().indexOf("[dsh-split-screen]") !== -1);
}

function scenarioDuplicateTree() {
  console.log("scenario: duplicate pane ids in the persisted tree");
  const tree = {
    t: "split", sid: "sp1", dir: "h",
    kids: [{ t: "leaf", id: "sA" }, { t: "leaf", id: "sA" }],
    sizes: [0.5, 0.5],
  };
  const harness = makeHarness({ tree });
  const health = harness.window.__dshSplitView.health();
  check("duplicate panes repaired to a single pane", health.panes === 1, JSON.stringify(health.panes));
  check("repair reported as 'repaired'", health.persistedTree === "repaired");
  check("repaired payload re-persisted bounded", harness.storage.get(TREE_KEY) !== undefined);
  harness.moduleExports.apply(harness.ctx);
  check("single-pane repaired tree stays stock (Alt+T inert)", altT(harness) === false);
}

function scenarioOversizedTree() {
  console.log("scenario: oversized persisted tree is capped");
  const tree = {
    t: "split", sid: "sp1", dir: "h",
    kids: ["s1", "s2", "s3", "s4", "s5", "s6", "s7", "s8"].map((id) => ({ t: "leaf", id })),
    sizes: [0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125, 0.125],
  };
  const harness = makeHarness({ tree });
  const health = harness.window.__dshSplitView.health();
  check("pane count capped at MAX_PANES", health.panes === 6, JSON.stringify(health.panes));
  harness.moduleExports.apply(harness.ctx);
  check("capped tree still activates the workspace", altT(harness) === true);
}

// ------------------------------------------------------------ safety layer

function scenarioKillSwitch() {
  console.log("scenario: kill switch disables the workspace unconditionally");
  const harness = makeHarness({ tree: SPLIT_TREE, enabled: "0" });
  const health = harness.window.__dshSplitView.health();
  check("kill switch reported via health()", health.enabled === false);
  check("blockedReason = kill-switch", health.blockedReason === "kill-switch", JSON.stringify(health.blockedReason));
  harness.moduleExports.apply(harness.ctx);
  check("hotkeys inert while killed", altT(harness) === false);
  check("persisted tree is NOT destroyed by the kill switch", harness.storage.get(TREE_KEY) !== undefined);

  const enabled = harness.window.__dshSplitView.setEnabled(true);
  check("setEnabled(true) reports enabled", enabled === true);
  check("setEnabled(true) persists", harness.storage.get(ENABLED_KEY) === "1");
  check("enabled workspace activates again", altT(harness) === true);
  harness.window.__dshSplitView.setEnabled(false);
  check("setEnabled(false) persists the kill switch", harness.storage.get(ENABLED_KEY) === "0");
}

function scenarioCrashLoopSafeMode() {
  console.log("scenario: crash-loop guard -> safe mode");
  const now = Date.now();
  const harness = makeHarness({
    tree: SPLIT_TREE,
    health: { attempts: 1, lastAttemptAt: now, lastHealthyAt: 0, safeMode: false, release: PLUGIN_VERSION },
  });
  const health = harness.window.__dshSplitView.health();
  check("previous never-healthy activation -> safe mode", health.safeMode === true, JSON.stringify(health.crashGuard));
  check("safe mode keeps the persisted layout", health.panes === 2);
  check("safe mode keeps the tree stored", harness.storage.get(TREE_KEY) !== undefined);
  check("blockedReason = safe-mode", health.blockedReason === "safe-mode");
  check("safe-mode warning logged with a doc pointer", harness.noteText().indexOf("SAFE MODE") !== -1);
  harness.moduleExports.apply(harness.ctx);
  check("hotkeys inert in safe mode", altT(harness) === false);

  harness.window.__dshSplitView.retry();
  const retried = harness.window.__dshSplitView.health();
  check("retry clears safe mode", retried.safeMode === false);
  check("retry re-enables activation of the kept tree", retried.enabled === true && retried.panes === 2);
  check("workspace activates after retry", altT(harness) === true);

  harness.window.__dshSplitView.reset();
  const reset = harness.window.__dshSplitView.health();
  check("reset clears the tree", reset.panes === 0);
  check("reset clears the persisted tree", harness.storage.get(TREE_KEY) === undefined);
  check("reset leaves the stock view in charge", altT(harness) === false);
}

function scenarioHealthRecordEdges() {
  console.log("scenario: health record edges (attempts>=2, old release, healthy record)");
  const many = makeHarness({
    tree: SPLIT_TREE,
    health: { attempts: 2, lastAttemptAt: Date.now(), lastHealthyAt: Date.now(), safeMode: false, release: PLUGIN_VERSION },
  });
  check("attempts>=2 enters safe mode even when the last attempt looked healthy",
    many.window.__dshSplitView.health().safeMode === true);

  const oldRelease = makeHarness({
    tree: SPLIT_TREE,
    health: { attempts: 3, lastAttemptAt: 1, lastHealthyAt: 0, safeMode: true, release: "1.5.1" },
  });
  check("a different plugin release resets the crash guard", oldRelease.window.__dshSplitView.health().safeMode === false);

  const healthy = makeHarness({
    tree: SPLIT_TREE,
    health: { attempts: 0, lastAttemptAt: 1000, lastHealthyAt: 2000, safeMode: false, release: PLUGIN_VERSION },
  });
  check("a previously healthy activation does not enter safe mode",
    healthy.window.__dshSplitView.health().safeMode === false);
}

function scenarioDiagnostics() {
  console.log("scenario: diagnostics API contract");
  // Untested-host path: use a SYNTHETIC release so the assertion does not
  // depend on any real release being untested (0.2.1-rc.2 is now verified).
  const harness = makeHarness({
    tree: SPLIT_TREE,
    boot: { release: { version: "9.9.9-fake", commit: "abc" } },
  });
  harness.moduleExports.apply(harness.ctx);
  const api = harness.window.__dshSplitView;
  const health = api.health();
  check("health() reports the plugin version", health.pluginVersion === PLUGIN_VERSION);
  check("health() reports the host release", health.hostRelease === "9.9.9-fake");
  check("health() flags untested host releases (informational)", health.testedHost === false && health.testedReleases.length >= 1);
  check("untested-host note logged once", harness.noteText().indexOf("not in this build's tested list") !== -1);
  check("health() reports MAX_PANES", health.maxPanes === 6);
  check("health() is JSON-serializable", (() => { try { JSON.stringify(health); return true; } catch { return false; } })());

  const tested = makeHarness({ boot: { release: { version: "0.2.0-rc.2" } } });
  check("health() flags a tested host release", tested.window.__dshSplitView.health().testedHost === true);

  // The user's live host must now report testedHost:true, without the
  // informational untested note.
  const liveHost = makeHarness({ boot: { release: { version: "0.2.1-rc.2", commit: "332895e" } } });
  const liveHealth = liveHost.window.__dshSplitView.health();
  check("health() flags the verified live host 0.2.1-rc.2 as tested", liveHealth.testedHost === true, JSON.stringify(liveHealth.hostRelease));
  check("no untested-host note on the verified 0.2.1-rc.2", liveHost.noteText().indexOf("not in this build's tested list") === -1);
  check("TESTED_RELEASES contains the verified hosts (0.2.0, 0.2.1 and the 0.2.2-rc.5 desktop build)",
    JSON.stringify(liveHealth.testedReleases) === JSON.stringify(["0.2.0-rc.2", "0.2.1-rc.2", "0.2.2-rc.5"]),
    JSON.stringify(liveHealth.testedReleases));

  const help = api.help();
  check("help() lists the two global chords", help.shortcuts.length === 2
    && help.shortcuts.some((item) => item.keys === "Alt+T")
    && help.shortcuts.some((item) => item.keys.indexOf("Alt+Shift+") === 0));
  check("help() explains how to disable split view", String(help.disable).indexOf("setEnabled(false)") !== -1);
  check("reset()/retry()/setEnabled() never throw", (() => {
    try {
      api.reset();
      api.retry();
      api.setEnabled(false);
      api.setEnabled(true);
      return true;
    } catch {
      return false;
    }
  })());

  // document-level dragstart capture is registered with apply() and removed on
  // teardown (S6: this is how the plugin stamps MIME_SESSION onto stock drags).
  check("dragstart capture registered with apply()", harness.countType(harness.documentListeners, "dragstart") === 1,
    `count=${harness.countType(harness.documentListeners, "dragstart")}`);
  harness.disposeAll();
  check("dragstart capture removed on teardown", harness.countType(harness.documentListeners, "dragstart") === 0);
}

function scenarioTeardownIdempotent() {
  console.log("scenario: teardown + re-apply hygiene");
  const harness = makeHarness({ tree: SPLIT_TREE });
  harness.moduleExports.apply(harness.ctx);
  harness.disposeAll();
  harness.moduleExports.apply(harness.ctx);
  check("re-apply after teardown registers the overlay seat again", harness.registrations.length === 2);
  check("re-apply keeps hotkeys functional", altT(harness) === true);
  harness.disposeAll();
  check("second teardown clears all listeners", harness.windowListeners.length === 0 && harness.documentListeners.length === 0,
    `window=${harness.windowListeners.length} document=${harness.documentListeners.length}`);
}

function scenarioInvisibleActive() {
  console.log("scenario: B3 invisible-active — failing geometry must not swallow chords");
  const harness = makeHarness({ tree: SPLIT_TREE });
  harness.moduleExports.apply(harness.ctx);
  const api = harness.window.__dshSplitView;
  const test = harness.window.__dshSplitView.__test;
  check("baseline: a measurable split consumes Alt+T", altT(harness) === true);

  // Simulate the bounds effect reporting an unconfident measurement (the 0.2.1
  // frame shape before the geometry fix: width −280 => ok:false).
  test.noteGeometry({ ok: false, left: null, right: 1600, top: 0, bottom: 0 });
  const blockedHealth = api.health();
  check("geometryBlocked is reported by health()", blockedHealth.geometryBlocked === true, JSON.stringify(blockedHealth.geometry));
  check("the persisted tree is still reported from health()", blockedHealth.panes === 2);
  check("the plugin is not operational while nothing is rendered", test.operational() === false);
  check("Alt+T is NOT swallowed while the workspace renders nothing", altT(harness) === false);
  const nav = keyEvent({ altKey: true, shiftKey: true, key: "ArrowRight" });
  harness.window.dispatchKey(nav);
  check("Alt+Shift+Arrow is NOT swallowed while the workspace renders nothing", nav.defaultPrevented === false);
  check("blockedReason = geometry", blockedHealth.blockedReason === "geometry", JSON.stringify(blockedHealth.blockedReason));
  check("the persisted tree is left intact", harness.storage.get(TREE_KEY) !== undefined);

  test.noteGeometry({ ok: true, left: 280, right: 0, top: 0, bottom: 0 });
  check("recovering geometry re-enables the chords", altT(harness) === true);
  check("geometryBlocked cleared after a confident measurement", api.health().geometryBlocked === false);
}

// ---------------------------------------------------------------- retention

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 1.6.0 regression: the pane called `sessions.retain()` exactly once, at mount.
 * On the 0.2.1 desktop host that attempt races the session catalog: retain
 * returns undefined, the error was swallowed and the pane stayed on "Session
 * ended" forever. The resolver is the shared retry driver the pane hooks use;
 * drive it here with a fake sessions service and short backoff delays.
 */
async function scenarioRetainRetry() {
  console.log("scenario: retain retry driver (1.6.0 session-face regression)");

  // Fake 0.2.1 sessions service: the catalog is not ready for the first two
  // retain calls (returns undefined), then a live reference appears.
  const fakeFace = { getSnapshot: () => ({}), subscribe: () => () => {} };
  let retainCalls = 0;
  const raceSessions = {
    retain() {
      retainCalls += 1;
      if (retainCalls <= 2) return undefined;
      return { binding: { session: fakeFace }, ready: Promise.resolve(), release() {} };
    },
    binding() {
      return retainCalls > 2 ? { session: fakeFace } : undefined;
    },
  };
  const harness = makeHarness({ sessions: raceSessions });
  harness.moduleExports.apply(harness.ctx);
  const test = harness.window.__dshSplitView.__test;

  check("retry policy delays are 200/600/1500/3000/5000",
    JSON.stringify(test.RETAIN_RETRY_DELAYS_MS) === JSON.stringify([200, 600, 1500, 3000, 5000]),
    JSON.stringify(test.RETAIN_RETRY_DELAYS_MS));
  check("retry policy has a bounded number of attempts (6 total)",
    test.retainRetryDelay(0) === 200 && test.retainRetryDelay(4) === 5000 && test.retainRetryDelay(5) === null);
  check("retry policy rejects invalid attempt indexes", test.retainRetryDelay(-1) === null && test.retainRetryDelay(undefined) === null);

  const resolver = test.createSessionFaceResolver("race-session", [5, 5, 5]);
  let notifications = 0;
  const unsubscribe = resolver.subscribe(() => { notifications += 1; });
  await delay(120);
  check("a transient retain failure is retried until the catalog knows the session",
    resolver.getSnapshot().face === fakeFace, JSON.stringify(resolver.getSnapshot()));
  check("the retry driver made 3 retain calls (2 races + success)", retainCalls === 3, `calls=${retainCalls}`);
  check("the bound face clears loading/exhausted state",
    resolver.getSnapshot().loading === false && resolver.getSnapshot().exhausted === false && resolver.getSnapshot().lastError === null,
    JSON.stringify(resolver.getSnapshot()));
  check("subscribers are notified when the face binds", notifications > 0, `notifications=${notifications}`);
  check("a successful retain clears the failure record", test.retainRetryDelay !== undefined && harness.window.__dshSplitView.health().lastError === null,
    JSON.stringify(harness.window.__dshSplitView.health().lastError));
  unsubscribe();

  // Permanent failure: bounded retries, settle to the fallback, ONE warning
  // carrying the exact caught error (no silent failure, no loop).
  let failingCalls = 0;
  const failingSessions = {
    retain() {
      failingCalls += 1;
      throw new Error("session catalog offline");
    },
    binding() { return undefined; },
  };
  const failingHarness = makeHarness({ sessions: failingSessions });
  failingHarness.moduleExports.apply(failingHarness.ctx);
  const failingTest = failingHarness.window.__dshSplitView.__test;
  const failingResolver = failingTest.createSessionFaceResolver("dead-session", [5, 5, 5]);
  const stop = failingResolver.subscribe(() => {});
  await delay(150);
  const snapshot = failingResolver.getSnapshot();
  check("permanent retain failure exhausts after the bounded attempts",
    snapshot.exhausted === true && snapshot.loading === false, JSON.stringify(snapshot));
  check("permanent failure stops looping (1 initial + 3 configured retries = 4 calls)",
    failingCalls === 4, `calls=${failingCalls}`);
  check("permanent failure settles to the fallback (no face)", snapshot.face === undefined);
  check("permanent failure surfaces the caught retain error",
    String(snapshot.lastError).indexOf("session catalog offline") !== -1, JSON.stringify(snapshot.lastError));
  check("health().lastError carries the retain failure",
    String(failingHarness.window.__dshSplitView.health().lastError).indexOf("retain:dead-session") !== -1,
    JSON.stringify(failingHarness.window.__dshSplitView.health().lastError));
  const warnings = failingHarness.notes.filter((entry) => entry[0] === "warn" && entry[1].indexOf("could not retain session 'dead-session'") !== -1);
  check("permanent failure logs exactly ONE warning", warnings.length === 1, `warnings=${warnings.length}`);
  check("the warning includes the exact caught message",
    String(warnings[0] !== undefined ? warnings[0][1] : "").indexOf("session catalog offline") !== -1,
    String(warnings[0] !== undefined ? warnings[0][1] : ""));
  stop();
}

// ------------------------------------------------------- composer chain parity

/**
 * 1.6.0 release-blocker (verifier CHECK 2): ChatPane's own composer-chain
 * election rendered the elected entry WITHOUT its entry inject face. The
 * ui-user-questions entry declares `inject: { keyedHooks: { questionCard } }`
 * (=> `useQuestionCard`), so the elected QuestionFlow threw
 * "useQuestionCard is not a function" and the ask/approval card never rendered.
 * These are the SAME pure helpers production now uses.
 */
function scenarioComposerChainParity() {
  console.log("scenario: composer-chain inject-face parity (in-pane ask/approval cards)");
  const test = makeHarness().window.__dshSplitView.__test;
  check("__test exposes the composer-chain parity seam",
    typeof test.electComposerChain === "function"
      && typeof test.composerChainProps === "function"
      && typeof test.injectFaceProps === "function");

  const cardSource = () => ({ cards: new Map() });
  const fakeComponent = function QuestionComposer() { return null; };
  const matchedValue = { kind: "question", questionId: "q-1" };
  const questionEntry = {
    component: fakeComponent,
    options: { id: "user-questions", kind: "chain", order: 0 },
    select: (owner) => (owner !== null && owner.pendingInteraction !== null && owner.pendingInteraction !== undefined ? matchedValue : null),
    // ui-user-questions' declared shape: inject(sessionId) => ({ keyedHooks: { questionCard: (key) => source } })
    inject: () => ({ keyedHooks: { questionCard: () => cardSource } }),
  };
  const injectFace = test.injectFaceProps(questionEntry.inject());
  check("entry keyedHooks materialize the useQuestionCard prop", typeof injectFace.useQuestionCard === "function");

  const owner = { sessionId: "s1", session: { id: "s1" }, pendingInteraction: { kind: "question" } };
  const elected = test.electComposerChain([questionEntry], owner, {});
  check("the matching chain entry is elected",
    elected !== null && elected.matched === matchedValue && elected.parts.component === fakeComponent);
  const declined = test.electComposerChain([questionEntry],
    { sessionId: "s1", session: {}, pendingInteraction: null }, {});
  check("no pending interaction => nothing elected (composerBar fallback)", declined === null);

  const crashDebug = {};
  const crashingEntry = {
    component: fakeComponent,
    options: { id: "crashing-chain-entry" },
    select: () => { throw new Error("selector boom"); },
    inject: () => ({}),
  };
  const crashResult = test.electComposerChain([crashingEntry], owner, crashDebug);
  check("a crashing selector declines that entry instead of crashing the pane",
    crashResult === null && String(crashDebug.electionError).indexOf("selector boom") !== -1);

  const kit = { sessionId: "s1", useSession: () => null, useChat: () => null, t: (key) => key };
  const store = { useStore: () => null, actions: { select: () => {} } };
  const ownerProps = { sessionId: "s1", session: owner.session, pendingInteraction: owner.pendingInteraction };
  const tFn = (key) => "conv:" + key;
  const renderers = { renderSlot: () => null, renderSlotChain: () => null };
  const props = test.composerChainProps(kit, injectFace, null, store, ownerProps, elected.matched, tFn, renderers);
  check("elected entry receives useQuestionCard", typeof props.useQuestionCard === "function");
  check("elected entry receives the selector result as matched", props.matched === matchedValue);
  check("elected entry receives its declared store pair",
    typeof props.useStore === "function" && typeof props.actions.select === "function");
  check("owner props win over kit faces", props.pendingInteraction === owner.pendingInteraction);
  check("elected entry receives renderSlot + renderSlotChain (PlanReviewPanel)",
    typeof props.renderSlot === "function" && typeof props.renderSlotChain === "function");
  check("elected entry receives the stock data-slot outlet stamp",
    props["data-slot"] === "conversation.composer");
  check("locale t is applied last", typeof props.t === "function" && props.t("x") === "conv:x");
  check("kit faces survive the merge", props.useSession === kit.useSession && props.useChat === kit.useChat);

  const slotStatic = test.composerChainProps(kit, injectFace, { "data-highlight": "slot" }, undefined, ownerProps, null, undefined, null);
  check("slot-level static injected props merge into the elected props",
    slotStatic["data-highlight"] === "slot" && slotStatic.matched === null);
  check("no declared store => no useStore key", slotStatic.useStore === undefined);
  check("undefined t keeps the kit translator", slotStatic.t === kit.t);
}

// ---------------------------------------------------------------- run

scenarioGeometry021();
scenarioGeometry020();
scenarioGeometryBottomRow();
scenarioNormalizeTree();
scenarioReplacePaneDrop();
scenarioNewSessionBridge();
scenarioCorruptTree();
scenarioDuplicateTree();
scenarioOversizedTree();
scenarioKillSwitch();
scenarioCrashLoopSafeMode();
scenarioInvisibleActive();
scenarioHealthRecordEdges();
scenarioDiagnostics();
scenarioTeardownIdempotent();
scenarioComposerChainParity();
await scenarioRetainRetry();

if (failures > 0) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nall safety checks passed");
