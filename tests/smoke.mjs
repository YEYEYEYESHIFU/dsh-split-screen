// dsh-split-screen smoke test — runs the client bundle in a sandboxed stub
// environment WITHOUT touching any dsh profile or the real desktop app.
//
// What it covers (the v1.4.0 hardening surface):
//   1. the bundle evaluates cleanly under a minimal DOM shim
//   2. apply() registers the shell.overlay seat exactly once, is
//      double-apply guarded, and re-applies after full disposal
//   3. global keydown chords + the drag bridge are registered with the
//      plugin lifetime and fully removed on teardown (no listener leaks)
//   4. the ACTIVATION GATE: hotkeys only consume keys when the persisted
//      tree actually holds >= 2 panes (empty / single-leaf trees are inert)
//
// Run: node tests/smoke.mjs   (exit 0 = all scenarios pass)

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const bundle = readFileSync(join(root, "lib", "client.js"), "utf8");

const TREE_KEY = "dsh.split-view.tree.v1";

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log(`  ok    ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL  ${name}${detail === undefined ? "" : " — " + String(detail)}`);
  }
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
    getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; },
    getClientRects() { return []; },
    contains() { return false; },
    closest() { return null; },
  };
  return el;
}

/** A full sandbox per scenario: fresh module state, fresh listener sets. */
function makeHarness(seedTree) {
  const storage = new Map();
  if (seedTree !== undefined) storage.set(TREE_KEY, JSON.stringify({ root: seedTree }));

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
  window.__ModuleLoader__ = {
    load(record) { loaded = record; },
  };

  const sandbox = {
    window,
    document,
    setTimeout,
    clearTimeout,
    console,
  };
  sandbox.self = window;
  vm.createContext(sandbox);
  vm.runInContext(bundle, sandbox, { filename: "lib/client.js" });

  if (loaded === null) throw new Error("bundle never called __ModuleLoader__.load");

  // A React shim sufficient for MODULE EVALUATION: the bundle defines error
  // boundaries (`class X extends React.Component`) and memo comparators at
  // factory time; hook implementations are only needed if components render,
  // which these tests deliberately do not do.
  class ComponentShim {
    constructor(props) { this.props = props; }
  }
  const reactShim = {
    Component: ComponentShim,
    createElement: () => null,
    memo: (component) => component,
    Fragment: "Fragment",
    useState: () => [undefined, () => {}],
  };
  const moduleExports = loaded.factory((name) => {
    if (name === "react") return reactShim;
    if (name === "@deepseek-ai/dsh-client-ui-primitives") return {};
    return undefined;
  });

  // fake host context: records effects and their disposers
  const disposers = [];
  const registrations = [];
  const ctx = {
    get(name) {
      if (name === "slots") return {
        inject: (key, register) => registrations.push({ key, register }),
      };
      if (name === "sessions") return {};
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
    windowListeners,
    documentListeners,
    countType(list, type) { return list.filter((entry) => entry.type === type).length; },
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

// ---------------------------------------------------------------- scenarios

function scenarioFresh() {
  console.log("scenario: fresh install (no persisted tree)");
  const one = makeHarness(undefined);

  check("bundle evaluates and exports apply/inject",
    typeof one.moduleExports.apply === "function" && Array.isArray(one.moduleExports.inject));
  check("injects the documented services",
    JSON.stringify(one.moduleExports.inject) === JSON.stringify(["slots", "sessions", "locale", "uiSession"]));

  one.moduleExports.apply(one.ctx);
  check("registers exactly one shell.overlay seat", one.registrations.length === 1 && one.registrations[0].key === "shell.overlay");

  const keydowns = one.countType(one.windowListeners, "keydown");
  check("registers the two global chords", keydowns === 2, `got ${keydowns}`);
  check("registers the drag bridge", one.countType(one.documentListeners, "dragover") === 1 && one.countType(one.documentListeners, "drop") === 1);
  check("registers the IME composition tracker", one.countType(one.documentListeners, "compositionstart") === 1);

  // double-apply guard: a second apply must be a no-op
  const two = one.moduleExports.apply(one.ctx);
  check("second apply() is a no-op", one.registrations.length === 1);

  // INACTIVE tree: chords must not consume keys
  const altT = keyEvent({ altKey: true, code: "KeyT", key: "t" });
  one.window.dispatchKey(altT);
  check("Alt+T inert with no panes", altT.defaultPrevented === false);
  const nav = keyEvent({ altKey: true, shiftKey: true, key: "ArrowRight" });
  one.window.dispatchKey(nav);
  check("Alt+Shift+Arrow inert with no panes", nav.defaultPrevented === false);

  // teardown: every listener removed
  one.disposeAll();
  check("all window keydown listeners removed on teardown", one.countType(one.windowListeners, "keydown") === 0);
  check("drag bridge listeners removed on teardown", one.countType(one.documentListeners, "dragover") === 0 && one.countType(one.documentListeners, "drop") === 0);
  check("IME tracker removed on teardown", one.countType(one.documentListeners, "compositionstart") === 0);

  // re-apply after full disposal works (appliedOnce reset)
  one.moduleExports.apply(one.ctx);
  check("re-apply after disposal registers again", one.registrations.length === 2);
}

function scenarioSingleLeaf() {
  console.log("scenario: persisted SINGLE-pane tree");
  const one = makeHarness({ t: "leaf", id: "sA" });
  one.moduleExports.apply(one.ctx);

  const altT = keyEvent({ altKey: true, code: "KeyT", key: "t" });
  one.window.dispatchKey(altT);
  check("single pane keeps the workspace inactive (Alt+T inert)", altT.defaultPrevented === false);
}

function scenarioSplit() {
  console.log("scenario: persisted SPLIT tree (two panes)");
  const tree = { t: "split", sid: "sp1", dir: "h", kids: [{ t: "leaf", id: "sA" }, { t: "leaf", id: "sB" }], sizes: [0.5, 0.5] };
  const one = makeHarness(tree);
  one.moduleExports.apply(one.ctx);

  const altT = keyEvent({ altKey: true, code: "KeyT", key: "t" });
  one.window.dispatchKey(altT);
  check("two panes activate the workspace (Alt+T consumed)", altT.defaultPrevented === true);

  const nav = keyEvent({ altKey: true, shiftKey: true, key: "ArrowLeft" });
  one.window.dispatchKey(nav);
  check("Alt+Shift+Arrow consumed while split (no pane elements, no crash)", nav.defaultPrevented === true);
}

// ---------------------------------------------------------------- run

scenarioFresh();
scenarioSingleLeaf();
scenarioSplit();

if (failures > 0) {
  console.error(`\n${failures} check(s) FAILED`);
  process.exit(1);
}
console.log("\nall smoke checks passed");
