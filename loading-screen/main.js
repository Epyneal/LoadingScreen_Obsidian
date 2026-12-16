"use strict";
const { Plugin, normalizePath } = require("obsidian");
const PREFIX = "[Loading Screen]";
const TIMING_PREFIX = "loading-screen:";
const FADE_MS = 220;
const SAFETY_MS = 60000;

module.exports = class LoadingScreen extends Plugin {
  onload() {
    this.start = performance.now();
    const workspace = this.app.workspace;
    if (workspace.layoutReady) {
      this.log("Workspace already ready; no splash (restart to test).");
      return;
    }
    try {
      this.showScreen();
      workspace.onLayoutReady(() => this.dismiss("layout ready"));
    } catch (error) {
      console.warn(PREFIX, "Startup overlay failed", error);
      this.disposeScreen();
    }
  }

  log(message) {
    console.info(`${PREFIX} +${Math.round(performance.now() - this.start)}ms ${message}`);
  }

  showScreen() {
    const overlay = document.createElement("div");
    this.overlay = overlay;
    overlay.className = "loading-screen-overlay";
    overlay.setAttribute("role", "status");
    overlay.setAttribute("aria-label", "Obsidian is loading. Press Escape to dismiss.");
    Object.assign(overlay.style, {
      position: "fixed", inset: "0", zIndex: "2147483647",
      background: "#000", display: "grid", placeItems: "center",
      opacity: "1", transition: `opacity ${FADE_MS}ms ease-out`,
      overflow: "hidden"
    });
    const video = document.createElement("video");
    this.video = video;
    video.autoplay = true;
    video.loop = true;
    video.defaultMuted = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.setAttribute("aria-hidden", "true");
    Object.assign(video.style, {
      display: "block", width: "100%", height: "100%", objectFit: "contain",
      pointerEvents: "none"
    });
    const dir = this.manifest.dir || `${this.app.vault.configDir}/plugins/${this.manifest.id}`;
    video.src = this.app.vault.adapter.getResourcePath(normalizePath(`${dir}/animation.webm`));
    video.addEventListener("playing", () => {
      if (this.video === video) this.log("Video playing");
    }, { once: true });
    this.frameRequest = video.requestVideoFrameCallback?.(() => {
      if (this.video === video) performance.mark(TIMING_PREFIX + "first-frame");
      this.frameRequest = undefined;
    });
    video.addEventListener("error", () => {
      if (this.video !== video) return;
      this.log("Video unavailable; fail open.");
      this.disposeScreen();
    }, { once: true });
    overlay.appendChild(video);
    document.body.appendChild(overlay);
    performance.mark(TIMING_PREFIX + "inserted");
    this.log("Overlay inserted");
    this.escape = (event) => {
      if (event.key === "Escape") this.dismiss("Escape");
    };
    document.addEventListener("keydown", this.escape, true);
    this.watchdog = window.setTimeout(() => this.dismiss("safety timeout"), SAFETY_MS);
    // Never await playback or add an artificial startup delay.
    const playback = video.play();
    if (playback && typeof playback.catch === "function") {
      playback.catch(error => {
        if (this.video !== video || this.dismissing) return;
        console.warn(PREFIX, "Video playback failed", error);
        this.disposeScreen();
      });
    }
  }

  dismiss(reason) {
    if (!this.overlay || this.dismissing) return;
    this.dismissing = true;
    if (reason === "layout ready") performance.mark(TIMING_PREFIX + "layout-ready");
    this.log(`Dismissing: ${reason}`);
    window.clearTimeout(this.watchdog);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion) return this.disposeScreen();
    this.overlay.style.pointerEvents = "none";
    this.overlay.style.opacity = "0";
    this.fadeTimer = window.setTimeout(() => this.disposeScreen(), FADE_MS + 30);
  }

  disposeScreen() {
    window.clearTimeout(this.watchdog);
    window.clearTimeout(this.fadeTimer);
    if (this.escape) document.removeEventListener("keydown", this.escape, true);
    this.escape = null;
    const video = this.video;
    const overlay = this.overlay;
    this.video = null;
    this.overlay = null;
    if (overlay) overlay.remove();
    if (video) {
      if (this.frameRequest !== undefined) {
        video.cancelVideoFrameCallback(this.frameRequest);
        this.frameRequest = undefined;
      }
      video.pause();
      video.removeAttribute("src");
      video.load();
    }
    if (overlay) performance.mark(TIMING_PREFIX + "removed");
    this.dismissing = false;
  }

  onunload() { this.disposeScreen(); }
};
