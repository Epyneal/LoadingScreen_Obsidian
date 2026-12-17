"use strict";

const assert = require("node:assert/strict");
const Module = require("node:module");
const { test } = require("node:test");
const load = Module._load;
Module._load = function (id, ...args) {
  if (id !== "obsidian") return load.call(this, id, ...args);
  return {
    Plugin: class {},
    PluginSettingTab: class {},
    Modal: class {},
    Notice: class {},
    Scope: class { register() {} },
    normalizePath: path => path.replace(/\\/g, "/")
  };
};
const LoadingScreen = require("./loading-screen/main.js");
const manifest = require("./loading-screen/manifest.json");
Module._load = load;

const GIF = "animation-12345678-9abc-4def-8123-456789abcdef.gif";
const IMAGE = "background-12345678-9abc-4def-8123-456789abcdef.png";

function setup(options = {}) {
  const timers = new Map();
  const frames = new Map();
  const events = new Map();
  const roots = [];
  const paths = [];
  const files = new Map();
  const writes = [];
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
      style: {},
      children: [],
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
    setTimeout(callback, ms) { timers.set(++nextTimer, { callback, ms }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(callback) { frames.set(++nextTimer, callback); return nextTimer; },
    cancelAnimationFrame(id) { frames.delete(id); },
    matchMedia() { return { matches: options.reduced ?? false }; },
    addEventListener(name, callback) { events.set(name, callback); },
    removeEventListener(name) { events.delete(name); }
  };
  global.document = {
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
    keymap: { pushScope() {}, popScope() {} },
    plugins: { enabledPlugins: enabled },
    vault: {
      configDir: options.config ?? ".obsidian",
      adapter: {
        getResourcePath(path) { paths.push(path); return "app://local/" + path; },
        read: async path => {
          assert.equal(path, plugin.app.vault.configDir + "/community-plugins.json");
          return "\uFEFF" + JSON.stringify(pluginOrder);
        },
        async process(path, update) { pluginOrder = JSON.parse(update(await this.read(path)).replace(/^\uFEFF/, "")); },
        exists: async path => files.has(path),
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

  plugin.onload();
  return {
    plugin, paths, files, writes, timers, events, roots, enabled, tab, frames,
    paint() {
      for (const [id, callback] of [...frames]) {
        frames.delete(id);
        callback();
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

test("defaults keep the fullscreen WebM, black background, loop, and 220 ms fade", async () => {
  const h = setup({ dir: ".custom/plugins/loading-screen" });
  assert.equal(h.roots.length, 0, "Settings read does not block Obsidian");
  await h.plugin.settingsReady;
  assert.equal(h.plugin.settings.displayMode, "minimal");
  assert.equal(h.frames.size, 0);
  assert.ok(h.tab);
  const { overlay, animation } = h.plugin.screen;
  assert.equal(overlay.style.background, "#000000");
  assert.equal(overlay.style.transition, "opacity 220ms ease-out");
  assert.equal(animation.style.width, "100%");
  assert.equal(animation.style.height, "100%");
  assert.equal(animation.style.objectFit, "contain");
  assert.equal(animation.style.transform, undefined);
  assert.deepEqual(overlay.children, [animation]);
  assert.equal(animation.loop, true);
  assert.equal(animation.muted, true);
  assert.equal(h.paths[0], ".custom/plugins/loading-screen/animation.webm");
  h.ready();
  assert.equal(overlay.style.pointerEvents, "none");
  assert.equal(overlay.style.opacity, "0");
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
  assert.equal(animation.style.width, "96%");
  assert.equal(overlay.children[0].style.inset, "0 0 10%");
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
    displayMode: "detailed", size: 75, horizontal: 20, vertical: 80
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
  assert.equal(h.paths[0], ".alternate/plugins/loading-screen/animation.webm");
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
  let h = setup();
  await h.plugin.settingsReady;
  h.plugin.screen.animation.listeners.get("error")();
  assert.equal(h.plugin.screen, null);
  assert.equal(h.timers.size, 0);
  h = setup({ playFails: true });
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
    backgroundMode: "gradient", gradientStart: "#112233", gradientEnd: "#445566", angle: 45,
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
  assert.deepEqual(preview.overlay.style, startup.overlay.style);
  assert.deepEqual(preview.animation.style, startup.animation.style);
  h.ready();
  assert.equal(h.plugin.screen, preview);
  preview.overlay.listeners.get("click")();
  h.runTimer(363);
  assert.equal(h.plugin.screen, null);
});

test("image fallback retains the animation and malformed settings are sanitized", async () => {
  const h = setup({ saved: {
    backgroundMode: "image", backgroundFile: IMAGE, animationFile: "../../unsafe.webm",
    color: "red; unsafe", fadeMs: Infinity, size: 900, horizontal: -1
  } });
  await h.plugin.settingsReady;
  const screen = h.plugin.screen;
  assert.equal(screen.overlay.style.background, "#000000");
  assert.equal(screen.background.style.objectFit, "cover");
  assert.equal(h.plugin.settings.horizontal, 0);
  assert.equal(h.plugin.settings.size, 100);
  assert.equal(h.plugin.settings.fadeMs, 220);
  assert.ok(screen.animation.source.endsWith("/loading-screen/animation.webm"));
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
