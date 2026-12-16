"use strict";

const { Modal, Notice, Plugin, PluginSettingTab, Scope, Setting, normalizePath } = require("obsidian");

const PREFIX = "[Loading Screen]";
const TIMING_PREFIX = "loading-screen:";
const SAFETY_MS = 60_000;
const MIB = 1024 * 1024;
const GENERIC_STATUS = "Loading Obsidian…";
const DEFAULTS = Object.freeze({
  displayMode: "minimal",
  backgroundMode: "solid",
  color: "#000000",
  gradientStart: "#000000",
  gradientEnd: "#3d2952",
  angle: 135,
  backgroundFile: null,
  animationFile: null,
  size: 100,
  horizontal: 50,
  vertical: 50,
  fadeMs: 220
});
const MEDIA = {
  background: {
    key: "backgroundFile",
    limit: 20,
    types: { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", bmp: "image/bmp" }
  },
  animation: {
    key: "animationFile",
    limit: 50,
    types: { webm: "video/webm", mp4: "video/mp4", gif: "image/gif" }
  }
};

function mediaName(kind, name) {
  if (typeof name !== "string" || !/^(?:background|animation)-[a-f0-9-]{36}\.[a-z]+$/.test(name)) return null;
  const extension = name.split(".").pop();
  return name.startsWith(kind + "-") && Object.hasOwn(MEDIA[kind].types, extension) ? name : null;
}

function readSettings(saved) {
  const values = { ...DEFAULTS };
  if (!saved || typeof saved !== "object") return values;
  if (saved.displayMode === "detailed") values.displayMode = "detailed";
  if (["solid", "gradient", "image"].includes(saved.backgroundMode)) values.backgroundMode = saved.backgroundMode;

  for (const key of ["color", "gradientStart", "gradientEnd"]) {
    if (typeof saved[key] === "string" && /^#[\da-f]{6}$/i.test(saved[key])) values[key] = saved[key];
  }

  const ranges = { angle: [0, 360], size: [10, 100], horizontal: [0, 100], vertical: [0, 100], fadeMs: [0, 2000] };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (Number.isFinite(saved[key])) values[key] = Math.min(max, Math.max(min, Math.round(saved[key])));
  }

  values.backgroundFile = mediaName("background", saved.backgroundFile);
  values.animationFile = mediaName("animation", saved.animationFile);
  return values;
}

function readOrder(raw) {
  const order = JSON.parse(raw.replace(/^\uFEFF/, ""));
  if (!Array.isArray(order) || order.some(id => typeof id !== "string")) {
    throw new Error("Obsidian’s enabled plugin list is invalid.");
  }
  return order;
}

function sameOrder(left, right) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function stopMedia(element) {
  if (element.tagName === "VIDEO") {
    element.pause();
    element.removeAttribute("src");
    element.load();
  } else {
    element.removeAttribute("src");
  }
}

async function validateMedia(file, type) {
  const video = type.startsWith("video/");
  const element = document.createElement(video ? "video" : "img");
  const url = URL.createObjectURL(new Blob([file], { type }));

  try {
    await new Promise((resolve, reject) => {
      const loaded = video ? "loadeddata" : "load";
      const timer = window.setTimeout(() => finish("The media did not load in time."), 10_000);
      const onLoad = () => finish();
      const onError = () => finish("Obsidian could not decode this media.");
      function finish(error) {
        window.clearTimeout(timer);
        element.removeEventListener(loaded, onLoad);
        element.removeEventListener("error", onError);
        if (error) reject(new Error(error));
        else resolve();
      }
      element.addEventListener(loaded, onLoad);
      element.addEventListener("error", onError);
      if (video) {
        element.muted = true;
        element.preload = "auto";
      }
      element.src = url;
    });
  } finally {
    stopMedia(element);
    URL.revokeObjectURL(url);
  }
}

class ConfirmModal extends Modal {
  constructor(app, title, description, label, action) {
    super(app);
    this.heading = title;
    this.description = description;
    this.label = label;
    this.action = action;
  }

  onOpen() {
    this.setTitle(this.heading);
    this.contentEl.createEl("p", { text: this.description });
    new Setting(this.contentEl)
      .addButton(button => button.setButtonText("Cancel").onClick(() => this.close()))
      .addButton(button => button.setButtonText(this.label).setCta().onClick(() => {
        this.close();
        void this.action();
      }));
  }
}

class LoadingScreenSettings extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
    this.view = null;
  }

  display() {
    const view = {};
    this.view = view;
    this.containerEl.empty();
    void this.plugin.settingsReady.then(() => {
      if (this.view === view) this.draw(view);
    });
  }

  hide() {
    this.view = null;
  }

  async perform(action, refresh = false) {
    const view = this.view;
    try {
      await action();
    } catch (error) {
      new Notice(error instanceof Error ? error.message : "Loading Screen could not save the change.");
      refresh = true;
    }
    if (refresh && view && this.view === view) this.display();
  }

  draw(view) {
    const { plugin, containerEl } = this;
    const values = plugin.settings;
    const control = (name, description) => new Setting(containerEl).setName(name).setDesc(description);
    const heading = name => new Setting(containerEl).setName(name).setHeading();
    const update = (key, value, refresh = false) => this.perform(() => plugin.updateSettings({ [key]: value }), refresh);
    const color = (name, key) => new Setting(containerEl).setName(name)
      .addColorPicker(picker => picker.setValue(values[key]).onChange(value => update(key, value)));
    const slider = (name, key, min, max, step, unit) => {
      const setting = control(name, values[key] + unit);
      setting.addSlider(input => input.setLimits(min, max, step).setValue(values[key]).setDynamicTooltip()
        .onChange(async value => {
          await update(key, value);
          setting.setDesc(plugin.settings[key] + unit);
        }));
    };

    control("Display mode", "Detailed leaves room for the current startup status.")
      .addDropdown(dropdown => dropdown.addOptions({ minimal: "Minimal", detailed: "Detailed" })
        .setValue(values.displayMode).onChange(value => update("displayMode", value)));

    heading("Background");
    new Setting(containerEl).setName("Background type").addDropdown(dropdown => dropdown
      .addOptions({ solid: "Solid color", gradient: "Gradient", image: "Image" })
      .setValue(values.backgroundMode).onChange(value => update("backgroundMode", value, true)));
    if (values.backgroundMode === "gradient") {
      color("Start color", "gradientStart");
      color("End color", "gradientEnd");
      slider("Gradient angle", "angle", 0, 360, 1, "°");
    } else {
      color(values.backgroundMode === "image" ? "Fallback color" : "Background color", "color");
    }
    if (values.backgroundMode === "image") this.mediaControl("background", "Background image");

    heading("Animation");
    this.mediaControl("animation", "Animation file");
    slider("Size", "size", 10, 100, 1, "%");
    slider("Horizontal position", "horizontal", 0, 100, 1, "%");
    slider("Vertical position", "vertical", 0, 100, 1, "%");
    slider("Fade-out duration", "fadeMs", 0, 2000, 1, " ms");

    control("Preview", "Shows the full-screen result. Click or press Escape to test the fade-out.")
      .addButton(button => button.setButtonText("Open preview").onClick(() => {
        void this.perform(() => plugin.preview(containerEl.ownerDocument));
      }));
    control("Reset settings", "Restores the original look and removes imported files from Loading Screen.")
      .addButton(button => button.setButtonText("Reset…").onClick(() => {
        new ConfirmModal(this.app, "Reset Loading Screen?", "The copies of imported media kept by Loading Screen will be removed.",
          "Reset settings", () => this.perform(() => plugin.resetSettings(), true)).open();
      }));

    heading("Load order");
    const orderRow = control("Community plugin position", "Reading the saved load order…");
    orderRow.addButton(button => {
      button.setButtonText("Move to first…").setDisabled(true).onClick(() => {
        new ConfirmModal(this.app, "Move Loading Screen to first?",
          "Only Loading Screen will move in the enabled community plugin list. Restart Obsidian to apply the new load order.",
          "Move to first", () => this.perform(async () => {
            await plugin.moveToFirst();
            new Notice("Loading Screen is first in the saved list. Restart Obsidian to apply the order.");
          }, true)).open();
      });
      void plugin.getOrder().then(order => {
        if (this.view !== view) return;
        const index = order.indexOf(plugin.manifest.id);
        orderRow.setDesc(index < 0 ? "Loading Screen is absent from the saved list."
          : (index + 1) + " of " + order.length + " enabled community plugins (saved order).");
        button.setDisabled(index <= 0);
      }).catch(() => {
        if (this.view === view) orderRow.setDesc("The saved load order is unavailable.");
      });
    });
  }

  mediaControl(kind, title) {
    const { plugin } = this;
    const info = MEDIA[kind];
    const current = plugin.settings[info.key];
    const extensions = Object.keys(info.types);
    const format = current ? current.split(".").pop().toUpperCase() + " imported"
      : kind === "animation" ? "Default animation" : "No image imported";
    const row = new Setting(this.containerEl).setName(title)
      .setDesc(format + ". " + extensions.map(ext => ext.toUpperCase()).join(", ") + " · up to " + info.limit + " MiB.");
    row.addButton(button => button.setButtonText("Import…").onClick(() => {
      const input = this.containerEl.ownerDocument.createElement("input");
      input.type = "file";
      input.accept = extensions.map(ext => "." + ext).join(",");
      input.addEventListener("change", () => {
        if (input.files[0]) void this.perform(() => plugin.importMedia(kind, input.files[0]), true);
      }, { once: true });
      input.click();
    }));
    if (current) row.addButton(button => button.setButtonText("Remove").onClick(() => {
      void this.perform(() => plugin.removeMedia(kind), true);
    }));
  }
}

module.exports = class LoadingScreen extends Plugin {
  onload() {
    this.start = performance.now();
    this.active = true;
    this.settings = { ...DEFAULTS };
    this.writes = Promise.resolve();
    this.settingsReady = this.loadData().then(data => {
      this.settings = readSettings(data);
    }).catch(error => {
      console.warn(PREFIX, "Using default settings after a read error", error);
    });

    const workspace = this.app.workspace;
    if (!workspace.layoutReady) {
      let ready = false;
      workspace.onLayoutReady(() => {
        ready = true;
        if (this.screen?.mode === "startup") this.dismiss(this.screen, "layout ready");
      });
      void this.settingsReady.then(() => {
        if (this.active && !ready && !workspace.layoutReady) this.openScreen("startup");
      });
    }
    this.addSettingTab(new LoadingScreenSettings(this.app, this));
  }

  get directory() {
    return this.manifest.dir || this.app.vault.configDir + "/plugins/" + this.manifest.id;
  }

  get mediaDirectory() {
    return normalizePath(this.directory + "/media");
  }

  get orderPath() {
    return normalizePath(this.app.vault.configDir + "/community-plugins.json");
  }

  get adapter() {
    return this.app.vault.adapter;
  }

  log(message) {
    console.info(PREFIX + " +" + Math.round(performance.now() - this.start) + "ms " + message);
  }

  async getOrder() {
    return readOrder(await this.adapter.read(this.orderPath));
  }

  async moveToFirst() {
    const id = this.manifest.id;
    // Keep Obsidian's in-memory order aligned when this implementation exposes a matching Set.
    const enabled = this.app.plugins?.enabledPlugins;
    let previous;
    let next;
    await this.adapter.process(this.orderPath, raw => {
      previous = readOrder(raw);
      if (!previous.includes(id)) throw new Error("Enable Loading Screen before moving it.");
      if (previous[0] === id) return raw;
      if (enabled instanceof Set && !sameOrder([...enabled], previous)) {
        throw new Error("The current plugin order changed. Restart Obsidian and try again.");
      }
      next = [id, ...previous.filter(pluginId => pluginId !== id)];
      return JSON.stringify(next, null, 2) + "\n";
    });
    if (next && enabled instanceof Set && sameOrder([...enabled], previous)) {
      enabled.clear();
      for (const pluginId of next) enabled.add(pluginId);
    }
    if ((await this.getOrder())[0] !== id) {
      throw new Error("Obsidian changed the enabled plugin list. Check the order and try again.");
    }
  }

  edit(action) {
    const pending = this.writes.then(action);
    this.writes = pending.catch(() => {});
    return pending;
  }

  async commit(values) {
    if (!this.active) throw new Error("Loading Screen is disabled.");
    await this.saveData(values);
    this.settings = values;
  }

  updateSettings(patch) {
    return this.edit(() => this.commit(readSettings({ ...this.settings, ...patch })));
  }

  async deleteMedia(name) {
    if (!name) return;
    try {
      await this.adapter.remove(normalizePath(this.mediaDirectory + "/" + name));
    } catch (error) {
      console.warn(PREFIX, "Could not remove an unused media copy", error);
    }
  }

  importMedia(kind, file) {
    return this.edit(async () => {
      const { key, limit, types } = MEDIA[kind];
      const extension = file.name.split(".").pop().toLowerCase();
      if (!file.name.includes(".") || !Object.hasOwn(types, extension)) {
        throw new Error("Choose one of the media formats listed in the settings.");
      }
      if (!file.size || file.size > limit * MIB) throw new Error("Choose a non-empty file of up to " + limit + " MiB.");
      await validateMedia(file, types[extension]);

      const name = kind + "-" + crypto.randomUUID() + "." + extension;
      const path = normalizePath(this.mediaDirectory + "/" + name);
      if (!(await this.adapter.exists(this.mediaDirectory))) await this.adapter.mkdir(this.mediaDirectory);
      const previous = this.settings[key];
      try {
        await this.adapter.writeBinary(path, await file.arrayBuffer());
        const values = { ...this.settings, [key]: name };
        if (kind === "background") values.backgroundMode = "image";
        await this.commit(values);
      } catch (error) {
        await this.deleteMedia(name);
        throw error;
      }
      await this.deleteMedia(previous);
    });
  }

  removeMedia(kind) {
    return this.edit(async () => {
      const key = MEDIA[kind].key;
      const previous = this.settings[key];
      await this.commit({ ...this.settings, [key]: null });
      await this.deleteMedia(previous);
    });
  }

  resetSettings() {
    return this.edit(async () => {
      const { backgroundFile, animationFile } = this.settings;
      await this.commit({ ...DEFAULTS });
      await this.deleteMedia(backgroundFile);
      await this.deleteMedia(animationFile);
    });
  }

  async preview(target = document) {
    await this.writes;
    if (this.active && target.defaultView && !target.defaultView.closed) this.openScreen("preview", target);
  }

  openScreen(mode, target = document) {
    if (this.screen) this.dispose(this.screen);
    const screen = { mode, fadeMs: this.settings.fadeMs, document: target, window: target.defaultView };
    this.screen = screen;
    try {
      this.showScreen(screen, this.settings);
    } catch (error) {
      this.mediaFailed(screen, error);
    }
  }

  showScreen(screen, settings) {
    const overlay = screen.document.createElement("div");
    screen.overlay = overlay;
    overlay.className = "loading-screen-overlay";
    overlay.setAttribute("role", screen.mode === "preview" ? "dialog" : "status");
    overlay.setAttribute("aria-label", screen.mode === "preview"
      ? "Loading Screen preview. Click or press Escape to close."
      : "Obsidian is loading. Press Escape to dismiss.");

    const background = settings.backgroundMode === "gradient"
      ? "linear-gradient(" + settings.angle + "deg, " + settings.gradientStart + ", " + settings.gradientEnd + ")"
      : settings.color;
    Object.assign(overlay.style, {
      position: "fixed", inset: "0", zIndex: "2147483647",
      background, display: "grid", placeItems: "center",
      opacity: "1", transition: "opacity " + screen.fadeMs + "ms ease-out",
      overflow: "hidden"
    });

    if (settings.backgroundMode === "image" && settings.backgroundFile) {
      const image = screen.document.createElement("img");
      screen.background = image;
      image.alt = "";
      Object.assign(image.style, {
        position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none"
      });
      image.addEventListener("error", () => {
        if (this.screen !== screen) return;
        image.remove();
        if (screen.mode === "preview") new Notice("The background image is unavailable. Showing the fallback color.");
      }, { once: true });
      image.src = this.resource(this.mediaDirectory + "/" + settings.backgroundFile);
      overlay.appendChild(image);
    }

    const gif = settings.animationFile?.endsWith(".gif");
    const detailed = settings.displayMode === "detailed";
    const size = detailed ? settings.size * 0.96 : settings.size;
    const animation = screen.document.createElement(gif ? "img" : "video");
    screen.animation = animation;
    animation.setAttribute("aria-hidden", "true");
    Object.assign(animation.style, {
      display: "block", width: size + "%", height: size + "%", objectFit: "contain",
      pointerEvents: "none"
    });
    if (settings.horizontal !== 50 || settings.vertical !== 50) {
      animation.style.objectPosition = settings.horizontal + "% " + settings.vertical + "%";
    }
    if (size !== 100 || screen.background) {
      Object.assign(animation.style, {
        position: "absolute", left: settings.horizontal + "%", top: settings.vertical + "%",
        transform: "translate(-" + settings.horizontal + "%, -" + settings.vertical + "%)"
      });
    }
    if (gif) {
      animation.alt = "";
    } else {
      Object.assign(animation, {
        autoplay: true, loop: true, defaultMuted: true, muted: true, playsInline: true, preload: "auto"
      });
      if (screen.mode === "startup") {
        animation.addEventListener("playing", () => this.log("Video playing"), { once: true });
        screen.frameRequest = animation.requestVideoFrameCallback?.(() => {
          if (this.screen === screen) performance.mark(TIMING_PREFIX + "first-frame");
          screen.frameRequest = undefined;
        });
      }
    }
    animation.addEventListener("error", () => this.mediaFailed(screen, "Animation unavailable"), { once: true });
    animation.src = this.resource(settings.animationFile
      ? this.mediaDirectory + "/" + settings.animationFile : this.directory + "/animation.webm");
    if (detailed) this.addStatusLayout(screen, animation);
    else overlay.appendChild(animation);
    screen.document.body.appendChild(overlay);

    if (screen.mode === "startup") {
      performance.mark(TIMING_PREFIX + "inserted");
      this.log("Overlay inserted");
      if (screen.status) this.watchStatus(screen);
    } else {
      screen.previousFocus = screen.document.activeElement;
      overlay.tabIndex = -1;
      overlay.setAttribute("aria-modal", "true");
      overlay.focus({ preventScroll: true });
      overlay.addEventListener("click", () => this.dismiss(screen, "preview click"));
      screen.scope = new Scope();
      screen.scope.register([], "Escape", () => {
        this.dismiss(screen, "Escape");
        return false;
      });
      this.app.keymap.pushScope(screen.scope);
      screen.close = () => this.dispose(screen);
      screen.window.addEventListener("pagehide", screen.close, { once: true });
    }
    screen.escape = event => {
      if (screen.mode === "preview" && event.key === "Tab") {
        event.preventDefault();
        return;
      }
      if (event.key !== "Escape") return;
      if (screen.mode === "preview") {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
      this.dismiss(screen, "Escape");
    };
    screen.keyboardTarget = screen.mode === "preview" ? screen.window : screen.document;
    screen.keyboardTarget.addEventListener("keydown", screen.escape, true);
    screen.watchdog = screen.window.setTimeout(() => this.dismiss(screen, "safety timeout"), SAFETY_MS);
    if (!gif) animation.play()?.catch(error => this.mediaFailed(screen, error));
  }

  addStatusLayout(screen, animation) {
    const layer = screen.document.createElement("div");
    Object.assign(layer.style, { position: "absolute", inset: "0 0 10%", pointerEvents: "none" });
    layer.appendChild(animation);
    screen.overlay.appendChild(layer);

    const caption = screen.document.createElement("div");
    caption.className = "loading-screen-status";
    Object.assign(caption.style, {
      position: "absolute", insetInline: "0", bottom: "3%", textAlign: "center",
      paddingInline: "1rem", pointerEvents: "none"
    });
    const status = screen.document.createElement("span");
    status.textContent = GENERIC_STATUS;
    Object.assign(status.style, {
      display: "inline-block", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis",
      whiteSpace: "nowrap", padding: "0.35em 0.85em", borderRadius: "0.5em",
      background: "rgba(0, 0, 0, 0.8)", color: "#fff",
      font: "500 14px/1.4 var(--font-interface, system-ui)"
    });
    caption.appendChild(status);
    screen.overlay.appendChild(caption);
    screen.status = status;
    screen.animateStatus = !screen.window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  watchStatus(screen) {
    const update = () => {
      if (this.screen !== screen || screen.dismissing) return;
      const manager = this.app.plugins;
      // Obsidian sets this field immediately before loading and clears it on success or failure.
      // The enabled list and instantiated plugins cannot indicate work still in progress.
      const id = manager?.loadingPluginId;
      const name = typeof id === "string" && Object.hasOwn(manager.manifests ?? {}, id)
        ? manager.manifests[id]?.name : null;
      const message = typeof name === "string" && name.trim()
        ? "Loading plugin: " + name.trim() : GENERIC_STATUS;
      this.setStatus(screen, message);
      screen.statusFrame = screen.window.requestAnimationFrame(update);
    };
    update();
  }

  setStatus(screen, message) {
    if (screen.status.textContent === message) return;
    screen.statusTransition?.cancel();
    // Replace the name first so an outgoing caption never lingers over the next plugin.
    screen.status.textContent = message;
    if (screen.animateStatus) {
      screen.statusTransition = screen.status.animate?.([{ opacity: 0.55 }, { opacity: 1 }],
        { duration: 150, easing: "ease-out" });
    }
  }

  resource(path) {
    return this.adapter.getResourcePath(normalizePath(path));
  }

  mediaFailed(screen, error) {
    if (this.screen !== screen) return;
    console.warn(PREFIX, "Screen media failed", error);
    this.dispose(screen);
    if (screen.mode === "preview") new Notice("Loading Screen could not play the animation.");
  }

  dismiss(screen, reason) {
    if (this.screen !== screen || screen.dismissing) return;
    screen.dismissing = true;
    if (screen.mode === "startup") {
      if (reason === "layout ready") performance.mark(TIMING_PREFIX + "layout-ready");
      this.log("Dismissing: " + reason);
    }
    if (screen.statusFrame !== undefined) {
      screen.window.cancelAnimationFrame(screen.statusFrame);
      screen.statusFrame = undefined;
      this.setStatus(screen, reason === "layout ready" ? "Workspace ready" : GENERIC_STATUS);
    }
    screen.window.clearTimeout(screen.watchdog);
    if (!screen.fadeMs || screen.window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.dispose(screen);
      return;
    }
    screen.overlay.style.pointerEvents = "none";
    screen.overlay.style.opacity = "0";
    screen.fadeTimer = screen.window.setTimeout(() => this.dispose(screen), screen.fadeMs + 30);
  }

  dispose(screen) {
    if (this.screen !== screen) return;
    this.screen = null;
    screen.window.clearTimeout(screen.watchdog);
    screen.window.clearTimeout(screen.fadeTimer);
    if (screen.statusFrame !== undefined) screen.window.cancelAnimationFrame(screen.statusFrame);
    screen.statusTransition?.cancel();
    if (screen.escape) screen.keyboardTarget.removeEventListener("keydown", screen.escape, true);
    if (screen.close) screen.window.removeEventListener("pagehide", screen.close);
    if (screen.scope) this.app.keymap.popScope(screen.scope);
    screen.overlay?.remove();
    if (screen.animation) {
      if (screen.frameRequest !== undefined) screen.animation.cancelVideoFrameCallback(screen.frameRequest);
      stopMedia(screen.animation);
    }
    if (screen.background) stopMedia(screen.background);
    if (screen.previousFocus?.isConnected) screen.previousFocus.focus({ preventScroll: true });
    if (screen.overlay && screen.mode === "startup") performance.mark(TIMING_PREFIX + "removed");
  }

  onunload() {
    this.active = false;
    if (this.screen) this.dispose(this.screen);
  }
};
