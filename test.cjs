// SPDX-License-Identifier: GPL-3.0-only
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const Module = require("node:module");
const { test } = require("node:test");
const load = Module._load;
Module._load = function (id, ...args) {
  if (id !== "obsidian") return load.call(this, id, ...args);
  return {
    Plugin: class {},
    PluginSettingTab: class {},
    Setting: class {
      constructor(container) { this.rows = container.rows; }
      setName(name) { this.rows.set(name, this); return this; }
      setHeading() { return this; }
      setDesc(text) { this.description = text; return this; }
      setLimits() { return this; }
      setDynamicTooltip() { return this; }
      setDisabled() { return this; }
      setButtonText() { return this; }
      addOptions() { return this; }
      setValue(value) { this.value = value; return this; }
      onChange(change) { this.change = change; return this; }
      onClick(click) { this.click = click; return this; }
      addToggle(fn) { return fn(this); }
      addSlider(fn) { return fn(this); }
      addDropdown(fn) { return fn(this); }
      addButton(fn) { fn(this); return this; }
      addColorPicker(fn) { return fn(this); }
    },
    Modal: class {},
    Notice: class {},
    Scope: class { register() {} },
    getAllTags: metadata => metadata.tags ?? null,
    normalizePath: path => path.replace(/\\/g, "/")
  };
};
const LoadingScreen = require("./dist/main.js");
const manifest = require("./dist/manifest.json");
Module._load = load;

const GIF = "animation-12345678-9abc-4def-8123-456789abcdef.gif";
const VIDEO = "animation-12345678-9abc-4def-8123-456789abcdef.webm";
const IMAGE = "background-12345678-9abc-4def-8123-456789abcdef.png";

function setup(options = {}) {
  const timers = new Map();
  const frames = new Map();
  const events = new Map();
  const roots = [];
  const paths = [];
  const files = new Map();
  const writes = [];
  let graph = options.graph;
  const graphWrites = [];
  const paceWrites = [];
  const vaultEvents = new Map();
  let resolved;
  let command;
  let reads = 0;
  const draws = [];
  let pluginOrder = options.order ?? ["a", "loading-screen", "b", "c"];
  let nextTimer = 0;
  let readyCallback;
  let tab;
  const enabled = new Set(pluginOrder);
  const workspace = {
    layoutReady: options.ready ?? false,
    onLayoutReady(callback) { readyCallback = callback; }
  };

  function node(tag) {
    const listeners = new Map();
    return {
      tagName: tag.toUpperCase(),
      style: {}, classList: new Set(),
      setCssProps(props) { Object.assign(this.style, props); },
      hide() { this.style.display = "none"; },
      children: [],
      clientWidth: 1200, clientHeight: 800, ownerDocument: global.document,
      getContext() {
        return options.noCanvas ? null : {
          setTransform() {}, clearRect() { draws.push({ dots: 0, lines: 0 }); },
          beginPath() {}, moveTo() {}, stroke() { options.stroke?.(this.strokeStyle, this.globalAlpha); },
          fillRect() {}, fill() { options.fill?.(this.fillStyle, this.radius); },
          arc(x, y, radius) { this.radius = radius; draws.at(-1).dots++; options.center?.(x, y); },
          lineTo() { draws.at(-1).lines++; },
          createRadialGradient() { return { addColorStop() {} }; }
        };
      },
      listeners,
      addEventListener(name, callback) { listeners.set(name, callback); },
      removeEventListener(name) { listeners.delete(name); },
      setAttribute() {},
      focus() {},
      animate(keyframes, timing) {
        const transition = { keyframes, timing, cancel() { this.canceled = true; } };
        this.transition = transition;
        return transition;
      },
      appendChild(child) { this.children.push(child); },
      remove() { this.removed = true; },
      set src(value) {
        this.source = value;
        if (value.startsWith("blob:")) {
          queueMicrotask(() => listeners.get(options.badMedia ? "error" : tag === "video" ? "loadeddata" : "load")?.());
        }
      },
      removeAttribute(name) { if (name === "src") this.source = ""; },
      play() { return options.playFails ? Promise.reject(new Error("Playback failed")) : Promise.resolve(); },
      pause() { this.paused = true; },
      load() {},
      requestVideoFrameCallback(callback) { this.frameCallback = callback; return 42; },
      cancelVideoFrameCallback(id) { this.canceledFrame = id; }
    };
  }
  global.window = {
    innerWidth: 1200, innerHeight: 800, devicePixelRatio: 1,
    setTimeout(callback, ms) { timers.set(++nextTimer, { callback, ms }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(callback) { frames.set(++nextTimer, callback); return nextTimer; },
    cancelAnimationFrame(id) { frames.delete(id); },
    matchMedia() { return { matches: options.reduced ?? false }; },
    addEventListener(name, callback) { events.set(name, callback); },
    removeEventListener(name) { events.delete(name); }
  };
  global.activeDocument = global.document = {
    defaultView: global.window,
    createElement: node,
    body: { appendChild(child) { roots.push(child); } },
    addEventListener(name, callback) { events.set(name, callback); },
    removeEventListener(name) { events.delete(name); }
  };

  const plugin = new LoadingScreen();
  plugin.manifest = { ...manifest, dir: options.dir };
  plugin.app = {
    workspace,
    loadLocalStorage: key => key === "loading-screen:pace-v1" ? options.pace : graph,
    saveLocalStorage(key, value) {
      if (key === "loading-screen:pace-v1") return paceWrites.push(value);
      graphWrites.push({ key, value });
      graph = value;
    },
    metadataCache: {
      resolvedLinks: options.links ?? {},
      unresolvedLinks: options.unresolved,
      getCachedFiles: options.files ? () => { reads++; return options.files; } : undefined,
      isUserIgnored: path => options.ignored?.includes(path),
      getCache: path => options.metadata?.[path],
      on(event, cb) { assert.equal(event, "resolved"); resolved = cb; }
    },
    keymap: { pushScope() {}, popScope() {} },
    plugins: { enabledPlugins: enabled },
    vault: {
      on(name, callback) { vaultEvents.set(name, callback); return { name }; },
      offref(ref) { vaultEvents.delete(ref.name); },
      getMarkdownFiles() { reads++; return (options.notes ?? []).map(path => ({ path })); },
      configDir: options.config ?? ".obsidian",
      adapter: {
        getResourcePath(path) { paths.push(path); return "app://local/" + path; },
        read: async path => {
          if (path === plugin.app.vault.configDir + "/graph.json") return JSON.stringify(options.filters);
          assert.equal(path, plugin.app.vault.configDir + "/community-plugins.json");
          return "\uFEFF" + JSON.stringify(pluginOrder);
        },
        async process(path, update) { pluginOrder = JSON.parse(update(await this.read(path)).replace(/^\uFEFF/, "")); },
        exists: async path => path === plugin.app.vault.configDir + "/graph.json"
          ? !!options.filters : files.has(path),
        mkdir: async path => { files.set(path, null); },
        writeBinary: async (path, data) => { files.set(path, data); },
        remove: async path => { files.delete(path); }
      }
    }
  };
  plugin.loadData = async () => options.saved;
  plugin.saveData = async value => {
    if (options.failSave) throw new Error("Save failed");
    writes.push(structuredClone(value));
  };
  plugin.addSettingTab = value => { tab = value; };
  plugin.registerEvent = () => {};
  plugin.addCommand = value => { command = value; };

  plugin.onload();
  return {
    plugin, paths, files, writes, timers, events, roots, enabled, tab, frames,
    draws, graphWrites, command, resolved, reads: () => reads, paceWrites, vaultEvents,
    paint(time = 0) {
      for (const [id, callback] of [...frames]) {
        frames.delete(id);
        callback(time);
      }
    },
    ready() { workspace.layoutReady = true; readyCallback?.(); },
    runTimer(ms) {
      const match = [...timers].find(([, timer]) => timer.ms === ms);
      assert.ok(match, "Timer " + ms + " ms");
      timers.delete(match[0]);
      match[1].callback();
    }
  };
}

test("the manifest matches the latest compatibility entry", () => {
  assert.deepEqual(fs.readdirSync("dist").sort(), ["main.js", "manifest.json", "styles.css"]);
  assert.deepEqual(manifest, require("./manifest.json"));
  assert.deepEqual(fs.readFileSync("dist/main.js"), fs.readFileSync("main.js"));
  const versions = require("./versions.json");
  assert.equal(manifest.version, Object.keys(versions).at(-1));
  assert.equal(versions[manifest.version], manifest.minAppVersion);
  assert.equal(manifest.isDesktopOnly, true);
});

test("the release contains only source, license, manifest and styles, without embedded media", () => {
  const read = name => fs.readFileSync(name, "utf8").replace(/\r\n/g, "\n");
  assert.equal(read("dist/main.js"), read("src/main.js") + "\n/* Plugin code license\n" + read("LICENSE") + "\n*/\n");
  for (const name of ["manifest.json", "styles.css"]) assert.equal(read("dist/" + name), read(name));
  for (const name of fs.readdirSync("dist")) {
    assert.doesNotMatch(read("dist/" + name), /data:(?:video|image)\/|;base64,|animation\.webm|[a-z0-9+/]{1024}/i);
  }
});

test("first startup defaults to Graph with dots and prepares the next startup after layout", async t => {
  fakeWorker(t);
  const h = setup({ notes, links });
  assert.equal(h.roots.length, 0, "Settings read does not block Obsidian");
  await h.plugin.settingsReady;
  assert.equal(h.plugin.settings.displayMode, "graph");
  const { overlay, animation, canvas, status } = h.plugin.screen;
  assert.equal(overlay.style.background, "#000000");
  assert.equal(overlay.style["--loading-screen-fade"], "220ms");
  assert.equal(overlay.children[0].className, "loading-screen-dots");
  assert.equal(overlay.children[0].children.length, 3);
  assert.deepEqual([animation, canvas, status], [undefined, undefined, undefined]);
  assert.deepEqual(h.paths, []);
  assert.equal(h.frames.size, 0);
  assert.equal(h.reads(), 0);
  h.ready();
  h.runTimer(250);
  assert.equal(overlay.removed, true);
  h.runTimer(5000);
  await h.plugin.graphJob;
  assert.deepEqual(h.writes, []);
  h.plugin.onunload();
  const restart = setup({ graph: h.graphWrites.at(-1).value });
  await restart.plugin.settingsReady;
  assert.equal(restart.plugin.screen.canvas.tagName, "CANVAS");
  assert.equal(restart.reads(), 0);
  restart.plugin.onunload();
});

test("saved Minimal plays only the imported fullscreen WebM and releases it on dismissal", async () => {
  const h = setup({ dir: ".custom/plugins/loading-screen", saved: { displayMode: "minimal", animationFile: VIDEO } });
  assert.equal(h.roots.length, 0, "Settings read does not block Obsidian");
  await h.plugin.settingsReady;
  assert.equal(h.plugin.settings.displayMode, "minimal");
  assert.equal(h.frames.size, 0);
  assert.ok(h.tab);
  const { overlay, animation } = h.plugin.screen;
  assert.equal(overlay.style.background, "#000000");
  assert.equal(overlay.style["--loading-screen-fade"], "220ms");
  assert.equal(animation.style.width, "100%");
  assert.equal(animation.style.height, "100%");
  assert.equal(animation.className, "loading-screen-media");
  assert.equal(animation.style.transform, undefined);
  assert.deepEqual(overlay.children, [animation]);
  assert.equal(animation.loop, true);
  assert.equal(animation.muted, true);
  assert.deepEqual(h.paths, [".custom/plugins/loading-screen/media/" + VIDEO]);
  assert.equal(animation.source, "app://local/" + h.paths[0]);
  h.ready();
  assert.ok(overlay.classList.has("is-dismissing"));
  h.runTimer(250);
  assert.equal(animation.paused, true);
  assert.equal(animation.canceledFrame, 42);
  assert.equal(overlay.removed, true);
  assert.equal(h.events.size, 0);
  assert.equal(h.timers.size, 0);
});

test("detailed mode follows the native in-flight ID, never the last plugin instance", async () => {
  const h = setup({ saved: { displayMode: "detailed" } });
  const manager = h.plugin.app.plugins;
  manager.manifests = { a: { name: "First plugin" }, b: { name: "Second plugin" } };
  manager.plugins = { a: { manifest: manager.manifests.a } };
  manager.loadingPluginId = "a";
  await h.plugin.settingsReady;
  const { status, animation, overlay } = h.plugin.screen;
  assert.equal(status.textContent, "Loading plugin: First plugin");
  assert.equal(animation, undefined);
  assert.equal(overlay.children[0].children[0].className, "loading-screen-dots");
  assert.equal(overlay.children[0].className, "loading-screen-layer");
  const firstTransition = status.transition;
  h.paint();
  assert.equal(status.transition, firstTransition);
  manager.loadingPluginId = null;
  h.paint();
  assert.equal(status.textContent, "Loading Obsidian…");
  assert.equal(firstTransition.canceled, true);
  manager.loadingPluginId = "b";
  h.paint();
  assert.equal(status.textContent, "Loading plugin: Second plugin");
  manager.loadingPluginId = "unknown";
  h.paint();
  assert.equal(status.textContent, "Loading Obsidian…");
  h.ready();
  assert.equal(status.textContent, "Workspace ready");
  assert.equal(h.frames.size, 0);
  h.runTimer(250);
  assert.equal(status.transition.canceled, true);
});

test("detailed preview shares placement and uses generic text with no startup observer", async () => {
  const h = setup({ ready: true, reduced: true, saved: {
    displayMode: "detailed", animationFile: VIDEO, size: 75, horizontal: 20, vertical: 80
  } });
  await h.plugin.settingsReady;
  h.plugin.app.plugins.loadingPluginId = "a";
  h.plugin.app.plugins.manifests = { a: { name: "First plugin" } };
  await h.plugin.preview();
  const { animation, status, overlay } = h.plugin.screen;
  assert.equal(status.textContent, "Loading Obsidian…");
  assert.equal(animation.style.width, "72%");
  assert.equal(animation.style.left, "20%");
  assert.equal(animation.style.top, "80%");
  assert.equal(h.frames.size, 0);
  overlay.listeners.get("click")();
  assert.equal(h.plugin.screen, null);
});

test("unknown native state is generic and reduced motion skips text transitions", async () => {
  const h = setup({ reduced: true, saved: { displayMode: "detailed" } });
  await h.plugin.settingsReady;
  const { status } = h.plugin.screen;
  assert.equal(status.textContent, "Loading Obsidian…");
  h.plugin.app.plugins.manifests = { a: { name: "First plugin" } };
  h.plugin.app.plugins.loadingPluginId = "a";
  h.paint();
  assert.equal(status.textContent, "Loading plugin: First plugin");
  assert.equal(status.transition, undefined);
  h.plugin.onunload();
  assert.equal(h.frames.size, 0);
});

test("no splash when ready, ready during settings read, or unloaded during settings read", async () => {
  for (const reason of ["already", "during", "unloaded"]) {
    const h = setup({ ready: reason === "already" });
    if (reason === "during") h.ready();
    if (reason === "unloaded") h.plugin.onunload();
    await h.plugin.settingsReady;
    assert.equal(h.roots.length, 0);
  }
});

test("Escape, reduced motion, zero fade, and the watchdog preserve fail-open behavior", async () => {
  let h = setup({ config: ".alternate", reduced: true });
  await h.plugin.settingsReady;
  assert.deepEqual(h.paths, []);
  h.events.get("keydown")({ key: "Escape" });
  assert.equal(h.plugin.screen, null);
  h = setup({ saved: { fadeMs: 0 } });
  await h.plugin.settingsReady;
  h.ready();
  assert.equal(h.plugin.screen, null);
  h = setup();
  await h.plugin.settingsReady;
  h.runTimer(60_000);
  h.runTimer(250);
  assert.equal(h.plugin.screen, null);
});

test("media error, rejected playback, and unload release the screen", async () => {
  const saved = { displayMode: "minimal", animationFile: VIDEO };
  let h = setup({ saved });
  await h.plugin.settingsReady;
  h.plugin.screen.animation.listeners.get("error")();
  assert.equal(h.plugin.screen, null);
  assert.equal(h.timers.size, 0);
  h = setup({ saved, playFails: true });
  await h.plugin.settingsReady;
  await Promise.resolve();
  assert.equal(h.plugin.screen, null);
  assert.equal(h.events.size, 0);
  h = setup();
  await h.plugin.settingsReady;
  h.plugin.onunload();
  h.ready();
  assert.equal(h.plugin.screen, null);
  assert.equal(h.timers.size, 0);
});

test("preview and startup share gradient, GIF, geometry, and fade rendering", async () => {
  const h = setup({ saved: {
    displayMode: "minimal", backgroundMode: "gradient", gradientStart: "#112233", gradientEnd: "#445566", angle: 45,
    animationFile: GIF, size: 60, horizontal: 100, vertical: 0, fadeMs: 333
  } });
  await h.plugin.settingsReady;
  const startup = h.plugin.screen;
  assert.equal(startup.overlay.style.background, "linear-gradient(45deg, #112233, #445566)");
  assert.equal(startup.animation.tagName, "IMG");
  assert.equal(startup.animation.style.width, "60%");
  assert.equal(startup.animation.style.left, "100%");
  assert.equal(startup.animation.style.top, "0%");
  await h.plugin.preview();
  const preview = h.plugin.screen;
  assert.deepEqual({ ...preview.overlay.style, display: "none" }, startup.overlay.style);
  assert.deepEqual(preview.animation.style, startup.animation.style);
  h.ready();
  assert.equal(h.plugin.screen, preview);
  preview.overlay.listeners.get("click")();
  h.runTimer(363);
  assert.equal(h.plugin.screen, null);
});

test("image fallback retains the dots and malformed settings are sanitized", async () => {
  const h = setup({ saved: {
    backgroundMode: "image", backgroundFile: IMAGE, animationFile: "../../unsafe.webm",
    color: "red; unsafe", fadeMs: Infinity, size: 900, horizontal: -1
  } });
  await h.plugin.settingsReady;
  const screen = h.plugin.screen;
  assert.equal(screen.overlay.style.background, "#000000");
  assert.equal(screen.background.className, "loading-screen-background");
  assert.equal(h.plugin.settings.horizontal, 0);
  assert.equal(h.plugin.settings.size, 100);
  assert.equal(h.plugin.settings.fadeMs, 220);
  assert.equal(screen.animation, undefined);
  assert.equal(screen.overlay.children.at(-1).className, "loading-screen-dots");
  assert.equal(h.paths.length, 1);
  screen.background.listeners.get("error")();
  assert.equal(screen.background.removed, true);
  assert.equal(h.plugin.screen, screen);
  h.plugin.onunload();
});

test("imports replace local media safely and reset restores defaults", async () => {
  const h = setup({ ready: true });
  await h.plugin.settingsReady;
  const file = (name, data = "test") => new File([data], name);
  await assert.rejects(h.plugin.importMedia("animation", file("invalid.svg")), /formats/);
  await assert.rejects(h.plugin.importMedia("background", file("empty.png", "")), /non-empty/);
  await assert.rejects(h.plugin.importMedia("animation", { name: "large.mp4", size: 51 * 1024 ** 2 }), /up to 50/);
  await h.plugin.importMedia("background", file("private original name.PNG"));
  const background = h.plugin.settings.backgroundFile;
  assert.match(background, /^background-[\da-f-]+\.png$/);
  assert.equal(h.plugin.settings.backgroundMode, "image");
  await h.plugin.importMedia("animation", file("test.webm"));
  const webm = h.plugin.settings.animationFile;
  await h.plugin.importMedia("animation", file("test.mp4"));
  assert.match(h.plugin.settings.animationFile, /^animation-[\da-f-]+\.mp4$/);
  assert.equal(h.files.has(h.plugin.mediaDirectory + "/" + webm), false);
  await h.plugin.removeMedia("background");
  assert.equal(h.files.has(h.plugin.mediaDirectory + "/" + background), false);
  await h.plugin.resetSettings();
  assert.equal(h.plugin.settings.backgroundMode, "solid");
  assert.equal(h.plugin.settings.animationFile, null);
  assert.equal([...h.files.values()].filter(Boolean).length, 0);
  assert.equal(h.writes.length, 5);
});

test("failed decoding or settings save leaves the former animation selected", async () => {
  const file = new File(["test"], "new.mp4");
  let h = setup({ ready: true, saved: { animationFile: GIF }, badMedia: true });
  await h.plugin.settingsReady;
  await assert.rejects(h.plugin.importMedia("animation", file), /could not decode/);
  assert.equal(h.plugin.settings.animationFile, GIF);
  assert.equal(h.files.size, 0);
  h = setup({ ready: true, saved: { animationFile: GIF }, failSave: true });
  await h.plugin.settingsReady;
  await assert.rejects(h.plugin.importMedia("animation", file), /Save failed/);
  assert.equal(h.plugin.settings.animationFile, GIF);
  assert.equal([...h.files.values()].filter(Boolean).length, 0);
});

test("ordering moves only Loading Screen and refuses a missing or stale entry", async () => {
  let h = setup({ ready: true, config: ".custom" });
  await h.plugin.moveToFirst();
  const expected = ["loading-screen", "a", "b", "c"];
  assert.deepEqual(await h.plugin.getOrder(), expected);
  assert.deepEqual([...h.enabled], expected);
  await h.plugin.moveToFirst();
  assert.deepEqual(await h.plugin.getOrder(), expected);
  h = setup({ ready: true, order: ["a", "b"] });
  await assert.rejects(h.plugin.moveToFirst(), /Enable Loading Screen/);
  h = setup({ ready: true });
  h.enabled.add("another");
  await assert.rejects(h.plugin.moveToFirst(), /order changed/);
  assert.deepEqual(await h.plugin.getOrder(), ["a", "loading-screen", "b", "c"]);
});

// Execute the actual Blob source with the browser's worker message contract.
function fakeWorker(t, hold = false) {
  const { resolveObjectURL } = require("node:buffer");
  const vm = require("node:vm");
  const previous = global.Worker;
  const workers = [];
  global.Worker = class {
    constructor(url) {
      this.source = resolveObjectURL(url).text();
      workers.push(this);
    }
    async postMessage(data) {
      this.input = structuredClone(data);
      if (hold) return;
      const context = { postMessage: value => this.onmessage({ data: structuredClone(value) }) };
      vm.runInNewContext(await this.source, context);
      context.onmessage({ data: this.input });
    }
    terminate() { this.stopped = true; }
  };
  t.after(() => { global.Worker = previous; });
  return workers;
}

const graphSettings = { displayMode: "graph", animationFile: GIF, backgroundFile: IMAGE,
  backgroundMode: "image", size: 77, horizontal: 65, vertical: 15 };
const tinyGraph = { points: [0, 0, 1, 0, 0.6, 0.4, 1, 0.7, -0.5, 0, 0, 0.3], edges: [0, 1] };
const notes = ["Private.md", "Sub/Topic.md", "Orphan.md"];
const links = {
  "Private.md": { "Sub/Topic.md": 4, "Private.md": 1, "image.png": 1, "Ghost.md": 1 },
  "Sub/Topic.md": { "Private.md": 1 }
};

for (const displayMode of ["minimal", "detailed"]) {
  test(displayMode + " keeps existing media and settings across a switch to Graph and a restart", async () => {
    const saved = { ...graphSettings, displayMode, size: 75, fadeMs: 125 };
    const h = setup({ saved, graph: tinyGraph });
    await h.plugin.settingsReady;
    assert.equal(h.writes.length, 0);
    assert.equal(h.plugin.settings.graphSize, 75);
    h.ready();
    await h.plugin.updateSettings({ displayMode: "graph", graphSize: 44, graphDetails: true });
    await h.plugin.updateSettings({ displayMode });
    h.resolved();
    assert.equal([...h.timers.values()].some(timer => timer.ms === 5000), false);
    assert.deepEqual(h.graphWrites, []);
    assert.deepEqual(h.paceWrites, []);
    h.plugin.onunload();

    const restart = setup({ saved: h.writes.at(-1), graph: tinyGraph });
    await restart.plugin.settingsReady;
    const { animation, background, status, canvas, fadeMs } = restart.plugin.screen;
    assert.equal(canvas, undefined);
    assert.equal(Boolean(status), displayMode === "detailed");
    assert.equal(animation.style.width, displayMode === "detailed" ? "72%" : "75%");
    assert.equal(animation.style.objectPosition, "65% 15%");
    assert.ok(animation.source.endsWith("/media/" + GIF));
    assert.ok(background.source.endsWith("/media/" + IMAGE));
    assert.equal(fadeMs, 125);
    assert.equal(restart.plugin.settings.graphSize, 44);
    restart.ready();
    restart.resolved();
    restart.runTimer(155);
    assert.equal(restart.timers.size, 0);
    assert.equal(restart.reads(), 0);
    assert.deepEqual(restart.writes, []);
    assert.deepEqual(restart.graphWrites, []);
    assert.deepEqual(restart.paceWrites, []);
    restart.plugin.onunload();
  });
}

test("Graph uses dots with optional details when storage fails or the layout is invalid", async () => {
  for (const graphDetails of [true, false]) {
    const h = setup({ saved: { graphDetails, horizontal: 12, vertical: 76 }, graph: { points: [], edges: [] } });
    if (graphDetails) h.plugin.app.loadLocalStorage = () => { throw new Error("Unavailable"); };
    await h.plugin.settingsReady;
    const { overlay, status } = h.plugin.screen;
    const dots = graphDetails ? overlay.children[0].children[0] : overlay.children[0];
    assert.equal(dots.className, "loading-screen-dots");
    assert.equal(dots.style.left, "12%");
    assert.equal(dots.style.top, "76%");
    assert.equal(Boolean(status), graphDetails);
    assert.equal(h.reads(), 0);
    assert.deepEqual(h.paths, []);
    assert.deepEqual(h.writes, []);
    h.plugin.onunload();
    assert.equal(h.frames.size + h.events.size + h.timers.size, 0);
  }
});

test("removing custom media restores dots in Minimal and Detailed previews", async () => {
  for (const displayMode of ["minimal", "detailed"]) {
    const h = setup({ ready: true, saved: { displayMode, animationFile: GIF, size: 60 } });
    await h.plugin.settingsReady;
    await h.plugin.removeMedia("animation");
    await h.plugin.preview();
    const { overlay, status, animation } = h.plugin.screen;
    const dots = status ? overlay.children[0].children[0] : overlay.children[0];
    assert.equal(dots.className, "loading-screen-dots");
    assert.equal(dots.style["--loading-screen-size"], "0.6");
    assert.equal(animation, undefined);
    assert.equal(Boolean(status), displayMode === "detailed");
    assert.deepEqual(h.paths, []);
    h.plugin.onunload();
  }
});

test("without vault storage Graph previews still work and startup respects the details toggle", async t => {
  fakeWorker(t);
  for (const graphDetails of [false, true]) {
    const h = setup({ saved: { ...graphSettings, graphDetails }, notes, links });
    delete h.plugin.app.loadLocalStorage;
    delete h.plugin.app.saveLocalStorage;
    await h.plugin.settingsReady;
    assert.ok(h.plugin.screen.animation.source.endsWith("/media/" + GIF));
    assert.equal(Boolean(h.plugin.screen.status), graphDetails);
    assert.equal(h.reads(), 0);
    h.ready();
    await h.plugin.preview();
    assert.equal(h.plugin.screen.canvas.tagName, "CANVAS");
    assert.deepEqual(h.writes, []);
    h.plugin.onunload();
  }
});

test("Graph startup uses numeric cache only, respects placement, and immediately stops when ready", async () => {
  const h = setup({ saved: graphSettings, graph: tinyGraph, notes, links });
  await h.plugin.settingsReady;
  const { canvas, overlay, background } = h.plugin.screen;
  assert.equal(canvas.tagName, "CANVAS");
  assert.equal(canvas.style.width, "77%");
  assert.equal(canvas.style.left, "65%");
  assert.equal(canvas.style.top, "15%");
  assert.equal(background.tagName, "IMG");
  assert.equal(h.paths.length, 1);
  h.resolved();
  h.paint();
  assert.equal(h.draws[0].dots, 1);
  h.paint(10);
  assert.equal(h.draws.length, 1);
  h.plugin.app.plugins.loadingPluginId = "c";
  h.paint(200);
  assert.ok(h.draws.at(-1).lines > 0);
  assert.equal(h.reads(), 0);
  h.ready();
  assert.equal(h.frames.size, 0);
  assert.ok(overlay.classList.has("is-dismissing"));
  assert.equal(h.events.has("resize"), false);
  assert.equal(h.reads(), 0);
  h.runTimer(250);
  assert.equal(h.plugin.screen, null);
  h.plugin.onunload();
  assert.equal(h.timers.size, 0);
});

test("Graph never waits for a frame, a missing cache, or corrupt data", async () => {
  for (const graph of [null, {}, { points: [NaN, 0, 1, 0], edges: [] },
    { ...tinyGraph, edges: [0, 99] }, { ...tinyGraph, edges: [1] }]) {
    const h = setup({ saved: graphSettings, graph });
    await h.plugin.settingsReady;
    assert.equal(h.plugin.screen.animation.tagName, "IMG");
    assert.equal(h.reads(), 0);
    h.plugin.onunload();
  }
  const h = setup({ saved: { ...graphSettings, fadeMs: 0 }, graph: tinyGraph });
  await h.plugin.settingsReady;
  h.ready();
  assert.equal(h.frames.size, 0);
  assert.equal(h.draws.length, 0);
  assert.equal(h.plugin.screen, null);
  h.plugin.onunload();
});

test("Graph handles reduced motion, unavailable Canvas, Escape and watchdog", async () => {
  for (const action of ["escape", "timeout", "error"]) {
    const h = setup({ saved: graphSettings, reduced: true, noCanvas: action === "error", graph: tinyGraph });
    await h.plugin.settingsReady;
    if (action !== "error") {
      h.paint();
      assert.deepEqual(h.draws, [{ dots: 3, lines: 1 }]);
      assert.equal(h.frames.size, 0);
      if (action === "escape") h.events.get("keydown")({ key: "Escape" });
      else h.runTimer(60000);
    }
    assert.equal(h.plugin.screen, null);
    assert.equal(h.events.size, 0);
    assert.equal(h.timers.size, 0);
  }
});

test("Graph preview command works from Detailed, preserves media and keeps paths out of worker and cache", async t => {
  const workers = fakeWorker(t);
  const h = setup({ saved: { ...graphSettings, displayMode: "detailed" }, ready: true, notes, links });
  await h.plugin.settingsReady;
  assert.equal(h.command.id, "preview-graph");
  h.command.callback();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(workers[0].input, { count: 3, edges: [1, 2] });
  assert.equal(workers[0].stopped, true);
  assert.equal(h.graphWrites.length, 1);
  assert.equal(JSON.stringify(h.graphWrites).includes(".md"), false);
  assert.equal(h.graphWrites[0].value.points.length, 12);
  assert.equal(h.plugin.settings.displayMode, "detailed");
  assert.equal(h.plugin.settings.animationFile, GIF);
  assert.equal(h.writes.length, 0);
  h.paint(0);
  h.paint(5500);
  assert.equal(h.frames.size, 0);
  assert.equal(h.draws[1].dots, 3);
  assert.equal(h.draws[1].lines, 1);
  h.plugin.screen.overlay.listeners.get("click")();
  h.runTimer(250);
  assert.equal(h.events.size, 0);
  await h.plugin.updateSettings({ displayMode: "graph" });
  await h.plugin.preview();
  assert.equal(workers.length, 1, "Reuse unchanged graph");
  assert.equal(h.plugin.screen.canvas.tagName, "CANVAS");
  h.plugin.onunload();
  assert.equal(h.frames.size + h.timers.size, 0);
});

test("Graph refresh follows layout and debounced resolution, including very fast startup", async t => {
  const workers = fakeWorker(t);
  const h = setup({ saved: graphSettings, notes, links: {} });
  h.ready();
  await h.plugin.settingsReady;
  assert.equal(h.roots.length, 0);
  assert.equal(h.reads(), 0);
  h.runTimer(5000);
  await h.plugin.graphJob;
  assert.deepEqual(h.graphWrites[0].value.edges, []);
  h.plugin.app.metadataCache.resolvedLinks = links;
  h.resolved();
  h.resolved();
  assert.equal(h.timers.size, 1);
  h.runTimer(5000);
  await h.plugin.graphJob;
  assert.equal(workers.length, 2);
  assert.equal(h.graphWrites[1].value, null, "Invalidate the outdated layout before rebuilding");
  assert.deepEqual(h.graphWrites[2].value.edges, [1, 2]);
  await h.plugin.resetSettings();
  assert.equal(h.graphWrites.at(-1).value, null);
  assert.equal(h.plugin.settings.displayMode, "graph");
  h.resolved();
  assert.equal(h.timers.size, 1);
  h.plugin.onunload();
  assert.equal(h.timers.size, 0);
});

test("Concurrent graph requests share a worker and unloading cancels pending work", async t => {
  const workers = fakeWorker(t, true);
  const h = setup({ ready: true, notes, links });
  await h.plugin.settingsReady;
  const jobs = [h.plugin.prepareGraph(), h.plugin.prepareGraph()];
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(workers.length, 1);
  h.plugin.onunload();
  await Promise.all(jobs.map(job => assert.rejects(job, /cancelled/)));
  assert.equal(workers[0].stopped, true);
  assert.equal(h.timers.size + h.graphWrites.length, 0);
});

test("OffscreenCanvas uses the worker renderer, skips stale frames and terminates on layout ready", async () => {
  const h = setup({ saved: graphSettings, graph: tinyGraph });
  const create = document.createElement;
  document.createElement = tag => {
    const element = create(tag);
    if (tag === "canvas") element.transferControlToOffscreen = () => element;
    return element;
  };
  let worker;
  const frames = [];
  window.Worker = class {
    constructor(url) {
      worker = this;
      this.source = require("node:buffer").resolveObjectURL(url).text();
    }
    postMessage(data) { frames.push(data); }
    terminate() { this.stopped = true; }
  };
  await h.plugin.settingsReady;
  h.paint(0);
  h.paint(150);
  h.paint(400);
  assert.equal(frames.length, 2, "one setup message and one frame while busy");
  const self = { postMessage: () => worker.onmessage() };
  require("node:vm").runInNewContext(await worker.source, { self });
  self.onmessage({ data: frames[0] });
  self.onmessage({ data: frames[1] });
  assert.equal(frames.length, 3);
  assert.ok(frames[2].progress > frames[1].progress);
  assert.equal(frames[2].w, 924);
  self.onmessage({ data: frames[2] });
  assert.equal(h.draws.length, 2);
  h.ready();
  assert.equal(worker.stopped, true);
  assert.equal(worker.onmessage, null);
  h.plugin.onunload();
});

test("Graph bounds the number of notes and links before starting the layout worker", async t => {
  const workers = fakeWorker(t, true);
  const notes = Array.from({ length: 4000 }, (_, i) => i + ".md");
  const destinations = Object.fromEntries(notes.map(path => [path, 1]));
  const links = Object.fromEntries(notes.slice(-4).map(path => [path, destinations]));
  const h = setup({ ready: true, notes, links });
  await h.plugin.settingsReady;
  const job = h.plugin.prepareGraph();
  await new Promise(resolve => setImmediate(resolve));
  const { count, edges } = workers[0].input;
  assert.equal(count, 3000);
  assert.equal(edges.length, 14000);
  assert.ok(edges.every(id => id >= 0 && id < count));
  h.runTimer(15000);
  await assert.rejects(job, /cancelled/);
  assert.equal(workers[0].stopped, true);
  assert.equal(h.graphWrites.length, 0);
});

test("Global filters include indexed attachments, tags, bases and canvases while respecting exclusions", async t => {
  const workers = fakeWorker(t);
  const filters = { showAttachments: true, showTags: true, showOrphans: true, hideUnresolved: true, search: "" };
  const h = setup({
    ready: true, config: ".alternate", filters,
    files: ["a.md", "b.md", "c.png", "d.canvas", "e.base", "ignored.md", "orphan.md"],
    ignored: ["ignored.md"],
    links: {
      "a.md": { "b.md": 3, "c.png": 1, "ignored.md": 1, "a.md": 1 },
      "b.md": { "a.md": 1 }, "d.canvas": { "a.md": 1 }, "e.base": { "b.md": 1 }
    },
    metadata: {
      "a.md": { tags: ["#Topic", "#topic"] }, "b.md": { tags: ["#TOPIC"] },
      "ignored.md": { tags: ["#unrelated"] }
    },
    unresolved: { "b.md": { Missing: 3 } }
  });
  await h.plugin.settingsReady;
  await h.plugin.prepareGraph();
  assert.deepEqual(workers[0].input, { count: 7, edges: [0,1, 0,2, 0,3, 0,6, 1,4, 1,6] });
  assert.equal(h.graphWrites[0].key, "loading-screen:graph-v2");
  assert.match(h.plugin.graphInfo, /6 files, 1 tags, 0 unresolved/);
  await h.plugin.prepareGraph();
  assert.equal(workers.length, 1);
  Object.assign(filters, { showTags: false, showAttachments: false, showOrphans: false, hideUnresolved: false });
  await h.plugin.prepareGraph();
  assert.deepEqual(workers[1].input, { count: 5, edges: [0,1, 0,2, 1,3, 1,4] });
  assert.match(h.plugin.graphInfo, /4 files, 0 tags, 1 unresolved/);
  filters.search = "path:folder";
  await assert.rejects(h.plugin.prepareGraph(), /native graph search/);
  assert.equal(h.plugin.readGraph(), null);
});

test("Canvas uses one scale for both axes in landscape and portrait", async () => {
  const centers = [];
  const h = setup({ saved: { displayMode: "graph" }, graph: tinyGraph, reduced: true,
    center: (x, y) => centers.push([x, y]) });
  await h.plugin.settingsReady;
  h.paint();
  const offsets = () => centers.map(([x, y]) => [Math.round(x - window.innerWidth / 2), Math.round(y - window.innerHeight / 2)]);
  const first = offsets();
  assert.deepEqual(first, [[0, 0], [226, 150], [-188, 0]]);
  centers.length = 0;
  window.innerWidth = 800;
  window.innerHeight = 1200;
  h.events.get("resize")();
  assert.deepEqual(offsets(), first);
  h.plugin.onunload();
});

test("A deterministic disk contains the connected core and isolated nodes without fake links", async t => {
  fakeWorker(t);
  const notes = Array.from({ length: 60 }, (_, i) => i + ".md");
  const links = { "0.md": Object.fromEntries(notes.slice(1, 32).map(path => [path, 1])) };
  const h = setup({ ready: true, notes, links });
  await h.plugin.settingsReady;
  const graph = await h.plugin.prepareGraph();
  assert.equal(graph.edges.length, 62);
  const radii = [];
  let hub;
  for (let k = 0; k < graph.points.length; k += 4) {
    const [x, y, degree] = graph.points.slice(k, k + 3);
    const r = Math.hypot(x, y);
    assert.ok(r < 0.981);
    if (!degree) radii.push(r);
    if (degree === 31) hub = r;
  }
  assert.equal(radii.length, 28);
  assert.ok(hub < Math.min(...radii));
  assert.ok(Math.max(...radii) - Math.min(...radii) > 0.15);
  h.plugin.clearGraph();
  assert.deepEqual(await h.plugin.prepareGraph(), graph);
});

test("Graph handles empty filters and unload during async graph.json read", async t => {
  const workers = fakeWorker(t);
  const h = setup({ ready: true, notes, filters: { showOrphans: false } });
  await h.plugin.settingsReady;
  await assert.rejects(h.plugin.prepareGraph(), /No nodes/);
  const job = h.plugin.prepareGraph();
  h.plugin.onunload();
  await assert.rejects(job, /cancelled/);
  assert.equal(workers.length, 0);
});

function graduatedGraph(count = 1000) {
  const points = [];
  for (let i = 0; i < count; i++) points.push(0, 0, 0, 0.88 * i / count);
  return { points, edges: [] };
}

test("A 28 second startup follows plugins, file discovery, metadata and workspace without an early plateau", async t => {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const h = setup({ saved: { ...graphSettings, graphDetails: true }, graph: graduatedGraph(),
    pace: { duration: 25000, files: 100, share: 0.55 } });
  const manager = h.plugin.app.plugins;
  manager.plugins = {};
  manager.manifests = { b: { name: "Slow plugin" } };
  manager.loadingPluginId = "b";
  await h.plugin.settingsReady;
  const { status, canvas, overlay } = h.plugin.screen;
  assert.equal(status.textContent, "Loading plugin: Slow plugin");
  assert.equal(overlay.children[1].children[0], canvas);
  const advance = ms => {
    now = ms;
    h.paint(ms);
    return h.draws.at(-1).dots;
  };
  const counts = [advance(0), advance(3000), advance(8000), advance(14000)];
  assert.ok(counts[3] < 400, "A slow first plugin must not reveal most of the graph");
  manager.loadingPluginId = null;
  manager.plugins.c = {};
  counts.push(advance(15000));
  assert.equal(status.textContent, "Loading Obsidian…");
  h.plugin.app.metadataCache.preloadPromise = Promise.resolve();
  counts.push(advance(16000));
  assert.equal(status.textContent, "Loading vault and metadata…");
  for (let i = 0; i < 80; i++) h.vaultEvents.get("create")({ path: "not retained.md" });
  counts.push(advance(19000));
  h.plugin.app.metadataCache.initialized = true;
  counts.push(advance(21000));
  assert.equal(status.textContent, "Restoring workspace…");
  h.resolved();
  counts.push(advance(23000));
  h.plugin.app.workspace.initialized = true;
  counts.push(advance(25000), advance(28000));
  assert.ok(counts.every((v, i) => v < 1000 && (!i || v > counts[i-1])), counts.join(", "));
  assert.ok(counts.at(-1) > 880);
  assert.equal(canvas.transition.timing.iterations, Infinity);
  h.ready();
  assert.equal(status.textContent, "Workspace ready");
  assert.equal(canvas.transition.canceled, true);
  assert.ok(overlay.classList.has("is-dismissing"));
  assert.equal(h.frames.size + h.vaultEvents.size, 0);
  assert.equal(h.paceWrites.length, 0);
  h.runTimer(0);
  assert.deepEqual(Object.keys(h.paceWrites[0]).sort(), ["duration", "files", "share"]);
  assert.equal(h.paceWrites[0].files, 80);
  assert.equal(h.paceWrites[0].duration, 26050);
  h.runTimer(250);
  h.plugin.onunload();
});

test("Time fallback learns from the vault, keeps revealing after 20s, and ignores corrupt samples", async () => {
  const traces = [];
  for (const pace of [{ duration: 20000 }, { duration: 2500 }, { duration: Infinity, files: -1 }, null]) {
    const h = setup({ graph: graduatedGraph(), saved: graphSettings, pace });
    delete h.plugin.app.plugins;
    await h.plugin.settingsReady;
    for (const ms of [0, 1000, 5000, 10000, 20000, 40000]) h.paint(ms);
    const trace = h.draws.map(d => d.dots);
    assert.ok(trace[5] > trace[4] && trace[4] > trace[3] && trace[5] < 1000);
    traces.push(trace);
    h.events.get("keydown")({ key: "Escape" });
    assert.equal(h.vaultEvents.size + h.frames.size, 0);
    h.runTimer(250);
    assert.equal(h.paceWrites.length + h.timers.size, 0);
  }
  assert.ok(traces[0][1] < traces[1][1]);
  assert.deepEqual(traces[2], traces[3]);
});

test("Graph overrides style all five degrees, scale nodes independently and hide all links at zero", async () => {
  const graph = graduatedGraph(40);
  graph.edges = [0, 1];
  [0,1,2,9,35].forEach((degree, i) => { graph.points[4*i+2] = degree; });
  const colors = ["#122334", "#235689", "#abc123", "#33beef", "#1122ef"];
  const saved = { ...graphSettings, graphSize: 60, graphNodeSize: 150, graphLinkOpacity: 55,
    graphIsolated: colors[0], graphLeaf: colors[1], graphBranch: colors[2], graphHub: colors[3],
    graphCore: colors[4], graphLink: "#012345" };
  const styles = [], strokes = [];
  const h = setup({ graph, saved, reduced: true, fill: (...args) => styles.push(args), stroke: (...args) => strokes.push(args) });
  await h.plugin.settingsReady;
  assert.equal(h.plugin.screen.canvas.style.width, "60%");
  assert.equal(h.plugin.settings.size, 77);
  h.paint();
  assert.deepEqual(styles.slice(0,5).map(s => s[0]), colors);
  assert.deepEqual(strokes[0], ["#012345", 0.55]);
  assert.equal(h.plugin.screen.canvas.transition, undefined);
  h.plugin.onunload();
  const normal = [];
  const k = setup({ graph, saved: { ...saved, graphNodeSize: 100, graphLinkOpacity: 0 },
    reduced: true, fill: (color, radius) => normal.push(radius) });
  await k.plugin.settingsReady;
  k.paint();
  assert.equal(k.draws[0].lines, 0);
  assert.equal(styles[1][1], normal[1] * 1.5);
  k.plugin.onunload();
});

test("Preview uses current Graph settings, generic details, no timing history, and leaves media size untouched", async t => {
  fakeWorker(t);
  const h = setup({ ready: true, notes, links, saved: graphSettings });
  await h.plugin.settingsReady;
  await h.plugin.updateSettings({ graphSize: 65, graphDetails: true, graphLinkOpacity: 0, graphHub: "#0033ff" });
  await h.plugin.preview();
  const { status, canvas } = h.plugin.screen;
  assert.equal(canvas.style.width, "65%");
  assert.equal(status.textContent, "Loading Obsidian…");
  assert.equal(h.vaultEvents.size, 0);
  h.paint(0);
  h.paint(5500);
  assert.equal(h.draws.at(-1).lines, 0);
  assert.equal(h.frames.size + h.paceWrites.length, 0);
  await h.plugin.updateSettings({ displayMode: "minimal" });
  await h.plugin.preview();
  assert.equal(h.plugin.screen.animation.style.width, "77%");
  assert.equal(h.plugin.screen.status, undefined);
  assert.equal(h.writes.at(-1).graphHub, "#0033ff");
  await h.plugin.resetSettings();
  assert.equal(h.plugin.settings.graphDetails, false);
  assert.equal(h.plugin.settings.graphNodeSize, 100);
  assert.equal(h.plugin.settings.graphHub, null);
  h.plugin.onunload();
});

test("Malformed Graph settings are bounded and automatic palette remains available", async () => {
  const h = setup({ ready: true, saved: { graphNodeSize: 999, graphSize: -5, graphDetails: "true",
    graphLinkOpacity: Infinity, graphLink: "red", graphCore: "#ff0000" } });
  await h.plugin.settingsReady;
  const s = h.plugin.settings;
  assert.equal(s.graphNodeSize, 200);
  assert.equal(s.graphSize, 10);
  assert.equal(s.graphDetails, false);
  assert.equal(s.graphLinkOpacity, 36);
  assert.equal(s.graphLink, null);
  assert.equal(s.graphCore, "#ff0000");
});

test("Settings tab wires Graph controls to the shared preview and restores only the palette", async t => {
  fakeWorker(t);
  const h = setup({ saved: graphSettings, ready: true, notes, links });
  await h.plugin.settingsReady;
  const rows = new Map();
  const refresh = async () => {
    h.tab.display();
    await new Promise(resolve => setImmediate(resolve));
  };
  h.tab.containerEl = { ownerDocument: document, rows, empty() { rows.clear(); } };
  await refresh();
  assert.equal(rows.has("Size"), false);
  assert.equal(rows.get("Graph size").value, 77);
  assert.equal(rows.get("Core · 35+ links").value, "#ffd9b3");
  await rows.get("Graph size").change(90);
  await rows.get("Node size").change(125);
  await rows.get("Connection opacity").change(45);
  await rows.get("Connections").change("#abff77");
  await rows.get("Show loading details").change(true);
  rows.get("Preview").click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(h.plugin.screen.canvas.style.width, "90%");
  assert.equal(h.plugin.screen.status.textContent, "Loading Obsidian…");
  h.plugin.screen.overlay.listeners.get("click")();
  h.runTimer(250);
  await rows.get("Automatic colors").click();
  assert.equal(h.plugin.settings.graphLink, null);
  assert.equal(h.plugin.settings.graphNodeSize, 125);
  assert.equal(h.plugin.settings.graphLinkOpacity, 45);
  await rows.get("Display mode").change("detailed");
  await refresh();
  assert.equal(rows.has("Graph size"), false);
  assert.equal(rows.get("Size").value, 77);
  h.plugin.onunload();
});

test("the overlay stays out of the layout until Obsidian attaches styles.css", async () => {
  const h = setup();
  await h.plugin.settingsReady;
  assert.equal(h.plugin.screen.overlay.style.display, "none");
  const css = fs.readFileSync("dist/styles.css", "utf8");
  assert.match(css, /\.loading-screen-overlay\s*\{[^}]*position: fixed;[^}]*display: grid !important;/);
  assert.match(css, /\.loading-screen-overlay\.is-dismissing\s*\{[^}]*pointer-events: none;/);
  h.plugin.onunload();
});

test("order changes reject duplicate IDs, unfamiliar lists and concurrent disk edits", async () => {
  const duplicate = setup({ ready: true, order: ["a", "loading-screen", "a"] });
  await assert.rejects(duplicate.plugin.moveToFirst(), /invalid/);
  const changed = setup({ ready: true });
  changed.plugin.app.plugins.enabledPlugins = ["loading-screen"];
  await assert.rejects(changed.plugin.moveToFirst(), /Unrecognized/);
  assert.deepEqual(await changed.plugin.getOrder(), [...changed.enabled]);
  const race = setup({ ready: true });
  race.plugin.adapter.process = async (path, edit) => {
    edit(await race.plugin.adapter.read(path));
    race.plugin.adapter.read = async () => '["loading-screen","other"]';
  };
  await assert.rejects(race.plugin.moveToFirst(), /changed/);
  assert.deepEqual([...race.enabled], ["a", "loading-screen", "b", "c"]);
});

test("throwing internal getters degrade to elapsed time and generic status", async () => {
  const h = setup({ graph: graduatedGraph(), saved: { ...graphSettings, graphDetails: true } });
  Object.defineProperty(h.plugin.app.plugins, "loadingPluginId", {
    get() { throw new Error("Unusable internal API"); }
  });
  await h.plugin.settingsReady;
  h.paint(0);
  h.paint(2000);
  assert.ok(h.draws[1].dots > h.draws[0].dots);
  assert.equal(h.plugin.screen.status.textContent, "Loading Obsidian…");
  h.ready();
  h.runTimer(250);
  assert.equal(h.plugin.screen, null);
});

test("unreadable or unfamiliar graph filters invalidate the saved layout", async () => {
  for (const raw of ["{", "null", "[]", '{"search":42}', '{"showTags":"false"}']) {
    const h = setup({ ready: true, graph: tinyGraph, notes, filters: {} });
    h.plugin.adapter.read = async () => raw;
    await assert.rejects(h.plugin.prepareGraph());
    assert.equal(h.plugin.readGraph(), null);
  }
});

test("the public inventory takes over if getCachedFiles changes shape", async t => {
  const workers = fakeWorker(t);
  const h = setup({ ready: true, notes, links });
  h.plugin.app.metadataCache.getCachedFiles = () => new Map();
  delete h.plugin.app.metadataCache.isUserIgnored;
  await h.plugin.prepareGraph();
  assert.equal(workers[0].input.count, notes.length);
  assert.equal(h.reads(), 1);
});

test("a failed layout rebuild after a filter change cannot restore stale nodes", async t => {
  const workers = fakeWorker(t, true);
  const h = setup({ ready: true, notes: ["One.md"], graph: tinyGraph });
  const job = h.plugin.prepareGraph();
  await new Promise(resolve => setImmediate(resolve));
  workers[0].onerror();
  await assert.rejects(job, /worker unavailable/);
  assert.equal(h.plugin.readGraph(), null);
  assert.ok(workers[0].stopped);
});
