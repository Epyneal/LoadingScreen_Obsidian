// SPDX-License-Identifier: GPL-3.0-only
// Loading Screen © 2026 Troublante Acide. Distributed without warranty.
"use strict";

const { Modal, Notice, Plugin, PluginSettingTab, Scope, Setting, getAllTags, normalizePath } = require("obsidian");

const PREFIX = "[Loading Screen]";
const TIMING_PREFIX = "loading-screen:";
const SAFETY_MS = 60_000;
const MIB = 1024 * 1024;
const GENERIC_STATUS = "Loading Obsidian…";
const GRAPH_COLORS = {
  graphIsolated: "Isolated nodes",
  graphLeaf: "Leaves · 1 link",
  graphBranch: "Branches · 2–8 links",
  graphHub: "Hubs · 9–34 links",
  graphCore: "Core · 35+ links",
  graphLink: "Connections"
};
const AUTO_COLORS = Object.fromEntries(Object.keys(GRAPH_COLORS).map(key => [key, null]));
const DEFAULTS = Object.freeze({
  displayMode: "graph",
  backgroundMode: "solid",
  color: "#000000",
  gradientStart: "#000000",
  gradientEnd: "#3d2952",
  angle: 135,
  backgroundFile: null,
  animationFile: null,
  size: 100,
  graphSize: 100,
  graphNodeSize: 100,
  graphLinkOpacity: 36,
  graphDetails: false,
  ...AUTO_COLORS,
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
  if (["minimal", "detailed", "graph"].includes(saved.displayMode)) values.displayMode = saved.displayMode;
  if (["solid", "gradient", "image"].includes(saved.backgroundMode)) values.backgroundMode = saved.backgroundMode;

  for (const key of ["color", "gradientStart", "gradientEnd", ...Object.keys(GRAPH_COLORS)]) {
    if (typeof saved[key] === "string" && /^#[\da-f]{6}$/i.test(saved[key])) values[key] = saved[key];
  }

  const ranges = { angle: [0, 360], size: [10, 100], horizontal: [0, 100], vertical: [0, 100], fadeMs: [0, 2000],
    graphSize: [10, 100], graphNodeSize: [25, 200], graphLinkOpacity: [0, 100] };
  for (const [key, [min, max]] of Object.entries(ranges)) {
    if (Number.isFinite(saved[key])) values[key] = Math.min(max, Math.max(min, Math.round(saved[key])));
  }

  // Older settings used a single size for both graph and media.
  if (!Number.isFinite(saved.graphSize)) values.graphSize = values.size;
  values.graphDetails = saved.graphDetails === true;
  values.backgroundFile = mediaName("background", saved.backgroundFile);
  values.animationFile = mediaName("animation", saved.animationFile);
  return values;
}

function readOrder(raw) {
  const order = JSON.parse(raw.replace(/^\uFEFF/, ""));
  if (!Array.isArray(order) || order.some(id => typeof id !== "string" || !id.trim()) ||
      new Set(order).size !== order.length) {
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
  const element = activeDocument.createElement(video ? "video" : "img");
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

// Graph cache is scoped to this vault by Obsidian, outside the vault's files.
const GRAPH_KEY = "loading-screen:graph-v2";
const MAX_NODES = 3000;
const MAX_LINKS = 7000;

async function graphOptions(app) {
  const { adapter, configDir } = app.vault;
  const path = normalizePath(configDir + "/graph.json");
  if (!await adapter.exists(path)) return {};
  const raw = await adapter.read(path);
  const options = JSON.parse(raw.replace(/^\uFEFF/, ""));
  const flags = ["showAttachments", "showTags", "showOrphans", "hideUnresolved"];
  if (!options || typeof options !== "object" || Array.isArray(options) ||
      ("search" in options && typeof options.search !== "string") ||
      flags.some(key => key in options && typeof options[key] !== "boolean")) {
    throw new Error("Unrecognized global graph settings. Check the saved graph filters.");
  }
  return options;
}

function graphInput(app, options) {
  const cache = app.metadataCache;
  const links = cache.resolvedLinks;
  if (!links) throw new Error("No indexed notes available yet.");
  if (options.search?.trim()) throw new Error("Clear the native graph search before preparing Graph.");
  // Use the same indexed paths as the global graph, including Canvas and Bases.
  // Some Obsidian versions do not expose the internal file or exclusion helpers.
  let indexed;
  try { indexed = cache.getCachedFiles?.(); } catch { /* use the public vault inventory */ }
  const paths = Array.isArray(indexed) && indexed.every(path => typeof path === "string")
    ? indexed : (app.vault.getFiles?.() ?? app.vault.getMarkdownFiles()).map(file => file.path);
  const ignored = path => typeof cache.isUserIgnored === "function" && cache.isUserIgnored(path);
  const files = paths.filter(path => (options.showAttachments || /\.(md|canvas|base)$/i.test(path)) &&
    !ignored(path)).sort();
  const ids = new Map(files.map((path, i) => [path, i]));
  const tags = new Map(), missing = new Map();
  const neighbors = files.map(() => new Set());
  function extraNode(map, name) {
    if (!map.has(name)) {
      map.set(name, neighbors.length);
      neighbors.push(new Set());
    }
    return map.get(name);
  }
  for (const [path, i] of ids) {
    const connect = j => {
      if (j === undefined || i === j) return;
      neighbors[i].add(j);
      neighbors[j].add(i);
    };
    for (const dest of Object.keys(links[path] ?? {})) {
      if (links[path][dest] > 0) connect(ids.get(dest));
    }
    if (options.showTags) {
      const metadata = cache.getCache(path);
      for (const tag of metadata ? getAllTags(metadata) ?? [] : []) {
        connect(extraNode(tags, tag.toLowerCase()));
      }
    }
    if (!options.hideUnresolved) {
      for (const name of Object.keys(cache.unresolvedLinks?.[path] ?? {})) {
        if (!ignored(name)) connect(extraNode(missing, name));
      }
    }
  }

  const visible = neighbors.map((_, i) => i).filter(i => options.showOrphans !== false || neighbors[i].size);
  if (!visible.length) throw new Error("No nodes match the native graph filters.");
  // Above the safety limit retain hubs and their busiest neighbours first.
  if (visible.length > MAX_NODES) visible.sort((a, b) => neighbors[b].size - neighbors[a].size);
  const selected = visible.slice(0, MAX_NODES);
  const index = new Map(selected.map((id, i) => [id, i]));
  const edges = [];
  for (const [id, i] of index) {
    const targets = [];
    for (const dest of neighbors[id]) {
      const j = index.get(dest);
      if (j > i) targets.push(j);
    }
    for (const j of targets.sort((a, b) => a - b)) {
      edges.push(i, j);
      if (edges.length === MAX_LINKS * 2) break;
    }
    if (edges.length === MAX_LINKS * 2) break;
  }
  const totalLinks = neighbors.reduce((sum, row) => sum + row.size, 0) / 2;
  const info = {
    files: visible.length - tags.size - missing.size, tags: tags.size, unresolved: missing.size,
    nodes: visible.length, links: totalLinks, shown: selected.length, drawn: edges.length / 2
  };
  return { input: { count: selected.length, edges }, info };
}

function validGraph(graph) {
  // Flat [x, y, degree, birth] tuples, with coordinates in [-1, 1].
  const { points, edges } = graph ?? {};
  if (!Array.isArray(points) || !points.length || points.length % 4 || points.length > MAX_NODES * 4 ||
      !Array.isArray(edges) || edges.length % 2 || edges.length > MAX_LINKS * 2) return false;
  const n = points.length / 4;
  for (let i = 0; i < points.length; i += 4) {
    if (!(Number.isFinite(points[i]) && Math.abs(points[i]) <= 1 &&
          Number.isFinite(points[i+1]) && Math.abs(points[i+1]) <= 1 &&
          Number.isInteger(points[i+2]) && points[i+2] >= 0 && points[i+2] < n &&
          Number.isFinite(points[i+3]) && points[i+3] >= 0 && points[i+3] <= 1)) return false;
  }
  return edges.every(id => Number.isInteger(id) && id >= 0 && id < n);
}

// Self-contained so that the desktop plugin can ship as a single JS file.
// Only anonymous indices cross the worker boundary.
function layoutGraph({ count, edges }) {
  const adjacent = Array.from({ length: count }, () => []);
  for (let i = 0; i < edges.length; i += 2) {
    const a = edges[i], b = edges[i+1];
    adjacent[a].push(b);
    adjacent[b].push(a);
  }
  let seed = 41;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  const order = adjacent.map((_, i) => i).sort((a, b) => adjacent[b].length - adjacent[a].length);
  const linked = order.filter(i => adjacent[i].length);
  const x = new Float64Array(count), y = new Float64Array(count);
  const dx = new Float64Array(count), dy = new Float64Array(count);
  const birth = new Float64Array(count).fill(-1);
  // Seed each component at its largest hub. The same breadth-first traversal
  // determines the order in which the branches light up.
  let component = 0;
  for (const root of linked) {
    if (birth[root] !== -1) continue;
    const queue = [root];
    const radius = Math.sqrt(linked.length) * (component ? 0.6 : 0);
    x[root] = radius * Math.cos(component * 2.4);
    y[root] = radius * Math.sin(component * 2.4);
    birth[root] = component++ ? 1 + 3 * random() : 0;
    for (let k = 0; k < queue.length; k++) {
      const i = queue[k];
      const phase = random() * Math.PI * 2;
      for (const j of adjacent[i]) {
        if (birth[j] !== -1) continue;
        const angle = phase + 2.4 * queue.length;
        x[j] = x[i] + Math.cos(angle) * 2;
        y[j] = y[i] + Math.sin(angle) * 2;
        birth[j] = birth[i] + 0.35 + random() / Math.sqrt(adjacent[j].length);
        queue.push(j);
      }
    }
  }

  // Start all components in the same disk. Isolates participate in repulsion
  // and centering, so they settle in gaps instead of forming a separate ring.
  const n = linked.length;
  const isolates = order.slice(n);
  const reach = 1.65 * Math.sqrt(count);
  isolates.forEach((i, k) => {
    const radius = reach * Math.sqrt((n + k) / count);
    x[i] = Math.cos(2.4 * k) * radius;
    y[i] = Math.sin(2.4 * k) * radius;
    birth[i] = !n && !k ? 0 : random() * 0.85;
  });
  const degree = adjacent.map(row => row.length);
  const mass = degree.map(d => 1 + Math.sqrt(d) * 0.55);
  const vx = new Float64Array(count), vy = new Float64Array(count);
  const gravity = degree.map(d => 0.115 * (1 + (d ? 0.32 * Math.sqrt(d) : random() * 0.52)));
  // Bound the work on a large graph while allowing small components to settle.
  const steps = Math.max(60, Math.min(130, Math.round(6400000 / (count ** 1.5))));
  for (let step = 0; step < steps; step++) {
    const cool = (1 - step / steps) ** 1.3;
    for (let i = 0; i < count; i++) {
      const pull = gravity[i];
      dx[i] = -x[i] * pull;
      dy[i] = -y[i] * pull;
    }
    // Symmetric pair forces avoid both directional sampling bias and drift.
    for (let i = 0; i < count; i++) {
      let fx = 0, fy = 0;
      for (let j = 0; j < i; j++) {
        const u = x[i] - x[j], v = y[i] - y[j];
        const f = 0.31 / (0.05 + u*u + v*v);
        fx += u*f; fy += v*f;
        dx[j] -= u*f; dy[j] -= v*f;
      }
      dx[i] += fx; dy[i] += fy;
    }
    // Keep leaves near their parent and soften springs between busy hubs.
    for (let k = 0; k < edges.length; k += 2) {
      const i = edges[k], j = edges[k+1];
      const u = x[j] - x[i], v = y[j] - y[i];
      const rest = 2.4 + 0.35 * (mass[i] + mass[j]);
      const f = 1.25 * (1 - rest / Math.sqrt(0.01 + u*u + v*v)) /
        Math.sqrt(Math.min(degree[i], degree[j]));
      dx[i] += u*f; dy[i] += v*f;
      dx[j] -= u*f; dy[j] -= v*f;
    }
    for (let i = 0; i < count; i++) {
      const speed = cool * Math.min(0.28 / mass[i], 1.8 / (Math.hypot(dx[i], dy[i]) + 0.001));
      vx[i] = 0.68 * vx[i] + dx[i] * speed;
      vy[i] = 0.68 * vy[i] + dy[i] * speed;
      x[i] += vx[i];
      y[i] += vy[i];
    }
  }

  linked.sort((a, b) => birth[a] - birth[b]);
  linked.forEach((i, k) => { birth[i] = 0.88 * k / n; });
  function fitDisk() {
    let radius = 0.01;
    for (let i = 0; i < count; i++) radius = Math.max(radius, Math.hypot(x[i], y[i]));
    for (let i = 0; i < count; i++) {
      x[i] *= 0.98 / radius;
      y[i] *= 0.98 / radius;
    }
  }
  fitDisk();
  // Relax collisions at a reference radius of 400 pixels. The two axes
  // use the same scale here and in the painter, regardless of window shape.
  const radii = degree.map(d => (2.1 + Math.min(8, Math.sqrt(d) * 0.79)) *
    Math.min(1.6, Math.max(0.75, Math.sqrt(900 / count))));
  const next = new Int32Array(count);
  const grid = new Map();
  for (let pass = 0; pass < 28; pass++) {
    grid.clear();
    for (const i of order) {
      const cell = Math.floor(x[i] * 400 / 34) + 128 * Math.floor(y[i] * 400 / 34);
      for (let r = -1; r <= 1; r++) {
        for (let c = -1; c <= 1; c++) {
          let j = grid.get(cell + 128*r + c);
          while (j >= 0) {
            const u = x[i] - x[j], v = y[i] - y[j];
            const d = 400 * Math.sqrt(u*u + v*v);
            if (d > 0 && d < radii[i] + radii[j]) {
              const shift = 0.5 * ((radii[i] + radii[j]) / d - 1);
              x[i] += u*shift; y[i] += v*shift;
              x[j] -= u*shift; y[j] -= v*shift;
            }
            j = next[j];
          }
        }
      }
      next[i] = grid.get(cell) ?? -1;
      grid.set(cell, i);
    }
  }
  fitDisk();
  const points = [];
  const round = value => Math.round(value * 10000) / 10000;
  for (let i = 0; i < count; i++) {
    points.push(round(x[i]), round(y[i]), degree[i], round(birth[i]));
  }
  return { points, edges };
}

function graphPalette(settings) {
  const brightness = color => {
    const rgb = parseInt(color.slice(1), 16);
    return 0.299 * (rgb >> 16) + 0.587 * ((rgb >> 8) & 255) + 0.114 * (rgb & 255);
  };
  const light = settings.backgroundMode === "gradient"
    ? brightness(settings.gradientStart) + brightness(settings.gradientEnd) > 310
    : settings.backgroundMode === "solid" && brightness(settings.color) > 155;
  const defaults = light ? ["#5d4a90", "#5d4a90", "#44369f", "#095477", "#922458", "#3a247c"]
    : ["#baa1f6", "#baa1f6", "#d4c6ff", "#83eaf4", "#ffd9b3", "#ae99fc"];
  const colors = Object.keys(GRAPH_COLORS).map((key, i) => settings[key] ?? defaults[i]);
  return { colors, light, pulse: light ? "#6536ac" : "#b7f4ff" };
}

// Reveal edges towards the next note, with a short luminous pulse on arrival.
function graphPainter(canvas, graph, settings) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable.");
  const { points, edges } = graph;
  const px = new Float32Array(points.length / 4);
  const py = new Float32Array(px.length);
  const appeared = new Float64Array(px.length).fill(-1);
  const { colors, light, pulse } = settings.palette;
  const opacity = settings.graphLinkOpacity / 100;
  const size = Math.min(1.6, Math.max(0.75, Math.sqrt(900 / px.length)));
  let width, height, unit;

  function resize(w, h, dpr) {
    width = w;
    height = h;
    const ratio = Math.min(dpr, 2, Math.sqrt(2600000 / (width * height)));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    unit = size * Math.min(1.6, Math.max(0.45, Math.min(width, height) / 850));
    const scale = 0.47 * Math.min(width, height);
    for (let i = 0; i < px.length; i++) {
      px[i] = width / 2 + points[i*4] * scale;
      py[i] = height / 2 + points[i*4+1] * scale;
    }
  }

  return ({ progress, elapsed, w, h, dpr }) => {
    if (w !== width || h !== height) resize(w, h, dpr);
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = Math.max(0.78, unit * 0.95);
    for (let pass = 0; opacity && pass <= 1; pass++) {
      ctx.beginPath();
      ctx.strokeStyle = pass ? pulse : colors[5];
      ctx.globalAlpha = pass ? Math.min(1, opacity * 2.25) : opacity;
      for (let k = 0; k < edges.length; k += 2) {
        let a = edges[k], b = edges[k+1];
        if (points[4*a+3] > points[4*b+3]) [a, b] = [b, a];
        const from = points[4*a+3], to = points[4*b+3];
        const start = Math.max(from, to - 0.11);
        if (progress <= start) continue;
        const t = Math.min(1, (progress - start) / (to + 0.025 - start));
        if (pass && t === 1) continue;
        const x = px[b] - px[a], y = py[b] - py[a];
        const tail = pass ? Math.max(0, t - 0.19) : 0;
        ctx.moveTo(px[a] + x * tail, py[a] + y * tail);
        ctx.lineTo(px[a] + x * t, py[a] + y * t);
      }
      ctx.stroke();
    }

    for (let i = 0; i < px.length; i++) {
      const birth = points[i*4+3];
      if (progress <= birth) continue;
      if (appeared[i] < 0) appeared[i] = elapsed;
      // Let the arrival flash decay even if the current phase stalls.
      const age = Math.max(progress - birth, (elapsed - appeared[i]) / 5200);
      const degree = points[i*4+2];
      const flash = Math.max(0, 1 - age / 0.12);
      const alpha = Math.min(1, age * 32);
      const radius = (degree ? 1.6 + Math.min(8, Math.sqrt(degree) * 0.79) : 1.75) * unit * settings.graphNodeSize / 100;
      const r = radius * (1 + 0.52 * flash) * alpha;
      const x = px[i], y = py[i];
      const color = colors[degree >= 35 ? 4 : degree >= 9 ? 3 : degree >= 2 ? 2 : degree];
      if (degree >= 9 || (degree && flash > 0)) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4.5);
        glow.addColorStop(0, color);
        glow.addColorStop(1, color + "00");
        ctx.globalAlpha = (0.23 + flash * 0.44) * alpha;
        ctx.fillStyle = glow;
        ctx.fillRect(x - r*5, y - r*5, r*10, r*10);
      }
      if (degree >= 9 && flash > 0) {
        ctx.globalAlpha = flash * alpha;
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, radius * (4 - flash * 3), 0, 2 * Math.PI);
        ctx.stroke();
      }
      ctx.globalAlpha = alpha * (degree ? 1 : 0.64);
      ctx.fillStyle = flash > 0.55 && !light ? "#fff" : color;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
}

function paintWorker(createPainter) {
  let draw;
  self.onmessage = ({ data }) => {
    if (data.canvas) {
      draw = createPainter(data.canvas, data.graph, data.settings);
      return;
    }
    draw(data);
    self.postMessage(null);
  };
}

const PACE_KEY = "loading-screen:pace-v1";

// These fields aren't public API. A changed or throwing getter must never
// prevent the startup overlay from being dismissed or stop a frame loop.
function startupSignals(app) {
  try {
    const manager = app.plugins;
    const current = manager?.loadingPluginId;
    const name = typeof current === "string" && Object.hasOwn(manager.manifests ?? {}, current)
      ? manager.manifests[current]?.name : null;
    return {
      current, name: typeof name === "string" ? name.trim() : "",
      loaded: manager?.plugins,
      enabled: manager?.enabledPlugins,
      preload: Boolean(app.metadataCache.preloadPromise),
      indexed: app.metadataCache.initialized === true,
      restoring: app.workspace.initialized === true
    };
  } catch {
    return {};
  }
}

// Obsidian can load community plugins sequentially, then discover files,
// initialize metadata and restore the workspace. These are milestones,
// not a completion percentage. Never scan the vault or wait for a milestone.
function startupPace(app, pluginId, nodeCount) {
  const { vault } = app;
  const { enabled } = startupSignals(app);
  const ids = enabled instanceof Set ? [...enabled] : [];
  const order = ids.includes(pluginId) ? ids.slice(ids.indexOf(pluginId) + 1) : [];
  let history;
  try { history = app.loadLocalStorage?.(PACE_KEY); } catch { /* use initial estimates */ }
  const valid = Number.isFinite(history?.duration) && history.duration >= 100 && history.duration <= SAFETY_MS;
  const expected = valid ? history.duration : 6000;
  const share = valid && Number.isFinite(history.share) ? Math.min(0.78, Math.max(0.25, history.share)) : 0.58;
  const total = valid && Number.isSafeInteger(history.files) && history.files > 0 ? history.files : nodeCount;
  const start = performance.now();
  let rank = 0, files = 0, vaultAt, stage = 0, resolved = false;
  const enterVault = () => {
    if (vaultAt === undefined) vaultAt = performance.now() - start;
  };
  // The vault emits create for existing entries during the initial scan.
  // No paths or plugin identifiers are retained after this screen closes.
  const ref = vault.on?.("create", () => { enterVault(); files++; });
  return {
    resolved() { resolved = true; },
    status(signals) {
      if (signals.restoring || signals.indexed) return "Restoring workspace…";
      if (files || signals.preload) return "Loading vault and metadata…";
      return GENERIC_STATUS;
    },
    target(elapsed) {
      const { current, loaded, preload, indexed, restoring } = startupSignals(app);
      if (vaultAt === undefined) {
        if (preload || indexed || resolved || restoring) {
          enterVault();
        } else {
          // Also catch plugins instantiated between two animation frames.
          rank = Math.max(rank, order.indexOf(current) + 1);
          for (let i = order.length - 1; loaded && i >= rank; i--) {
            if (Object.hasOwn(loaded, order[i])) { rank = i + 1; break; }
          }
          if (rank) stage = share * (rank - 0.5) / order.length;
        }
      }
      if (vaultAt !== undefined) {
        let fraction = 0.46 * Math.min(1, files / Math.max(1, total));
        if (indexed) fraction = 0.63;
        if (resolved) fraction = 0.76;
        if (restoring) fraction = 0.91;
        stage = Math.max(stage, share + (1 - share) * fraction);
      }
      // Smoothly approach the next milestone on long waits. The final nodes
      // have birth times near 0.88, so keep some in reserve until dismissal.
      const time = elapsed / (elapsed + 0.38 * expected);
      const trackingPlugins = order.length && (loaded || current);
      const estimate = stage || trackingPlugins ? 0.83 * stage + 0.17 * time : time;
      return 0.045 + 0.83 * estimate;
    },
    close(ready) {
      if (ref) vault.offref?.(ref);
      const elapsed = performance.now() - start;
      if (!ready || elapsed < 100 || elapsed > SAFETY_MS) return;
      const duration = valid ? expected * 0.65 + Math.min(expected * 2, elapsed) * 0.35 : elapsed;
      const measured = vaultAt === undefined ? share : vaultAt / elapsed;
      return { duration: Math.round(duration), share: share * 0.6 + measured * 0.4, files };
    }
  };
}

function animateGraph(screen, graph, settings, fail) {
  const win = screen.window;
  const canvas = screen.canvas;
  const preview = screen.mode === "preview";
  const reduced = win.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const style = { palette: graphPalette(settings), graphNodeSize: settings.graphNodeSize,
    graphLinkOpacity: settings.graphLinkOpacity };
  // A compositor animation can continue across a long task on the UI thread.
  const pulse = preview || reduced ? null : canvas.animate?.(
    [{ opacity: 1 }, { opacity: 0.86 }, { opacity: 1 }],
    { duration: 2800, iterations: Infinity, easing: "ease-in-out" });
  let progress = reduced ? 1 : 0.045;
  let frame, first, last, elapsed = 0, interval = 1000 / 32;
  let worker, url, fallback, pending, busy = false, drawn = false;

  function draw() {
    // Avoid a synchronous layout read after inserting the full-window overlay.
    const w = Math.max(1, Math.round(win.innerWidth * settings.graphSize / 100));
    const h = Math.max(1, Math.round(win.innerHeight * (screen.status ? 0.9 : 1) * settings.graphSize / 100));
    const data = { progress, elapsed, w, h, dpr: win.devicePixelRatio || 1 };
    if (worker) {
      // Keep at most one frame in flight, dropping obsolete intermediate frames.
      if (busy) pending = true;
      else {
        busy = true;
        worker.postMessage(data);
      }
    } else {
      fallback(data);
      painted();
    }
  }

  function painted() {
    if (screen.dismissing) return;
    if (!preview && !drawn) performance.mark(TIMING_PREFIX + "graph-drawn");
    drawn = true;
    busy = false;
    if (pending) {
      pending = false;
      draw();
    }
  }

  function paint(now) {
    if (screen.dismissing) return;
    try {
      first ??= now;
      if (last === undefined || now - last >= interval) {
        elapsed = now - first;
        if (!reduced) {
          if (preview) progress = Math.min(1, 0.045 + elapsed / 5200);
          else {
            const gap = Math.max(0, screen.pace.target(elapsed) - progress);
            progress += gap * (1 - Math.exp(-(now - (last ?? now)) / 95));
            interval = gap < 0.003 ? 100 : 1000 / 32;
          }
        }
        draw();
        last = now;
      }
      if (progress < 1) frame = win.requestAnimationFrame(paint);
    } catch (error) {
      fail(error);
    }
  }
  const resize = () => {
    if (progress === 1 && !screen.dismissing) {
      try { draw(); } catch (error) { fail(error); }
    }
  };
  screen.stopGraph = () => {
    pulse?.cancel();
    win.cancelAnimationFrame(frame);
    win.removeEventListener("resize", resize);
    if (worker) {
      worker.onmessage = worker.onerror = null;
      worker.terminate();
    }
    if (url) URL.revokeObjectURL(url);
  };
  if (canvas.transferControlToOffscreen && win.Worker) {
    const source = "(" + paintWorker.toString() + ")(" + graphPainter.toString() + ")";
    url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    worker = new win.Worker(url);
    worker.onmessage = painted;
    worker.onerror = () => fail(new Error("Graph renderer unavailable."));
    const surface = canvas.transferControlToOffscreen();
    worker.postMessage({ canvas: surface, graph, settings: style }, [surface]);
  } else {
    fallback = graphPainter(canvas, graph, style);
  }
  win.addEventListener("resize", resize);
  frame = win.requestAnimationFrame(paint);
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
    const color = (name, key, initial = values[key]) => new Setting(containerEl).setName(name)
      .addColorPicker(picker => picker.setValue(initial).onChange(value => update(key, value)));
    const slider = (name, key, min, max, step, unit) => {
      const setting = control(name, values[key] + unit);
      setting.addSlider(input => input.setLimits(min, max, step).setValue(values[key]).setDynamicTooltip()
        .onChange(async value => {
          await update(key, value);
          setting.setDesc(plugin.settings[key] + unit);
        }));
    };

    control("Display mode", "Graph shows your linked notes by default. Minimal shows loading dots or your own media. Detailed adds startup status.")
      .addDropdown(dropdown => dropdown.addOptions({ graph: "Graph", minimal: "Minimal", detailed: "Detailed" })
        .setValue(values.displayMode).onChange(value => update("displayMode", value, true)));
    if (values.displayMode === "graph") {
      control("Vault graph", "Uses saved global graph filters. Open preview to prepare the next startup. Until a layout is available, you’ll see three dots or the animation you imported in Minimal or Detailed.");
    }
    if (plugin.graphInfo) control("Last graph preview or refresh", plugin.graphInfo);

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

    if (values.displayMode === "graph") {
      heading("Graph");
      slider("Graph size", "graphSize", 10, 100, 1, "%");
      slider("Node size", "graphNodeSize", 25, 200, 1, "%");
      control("Show loading details", "Show the current plugin below the graph, as in Detailed.")
        .addToggle(toggle => toggle.setValue(values.graphDetails).onChange(value => update("graphDetails", value)));
      const { colors } = graphPalette(values);
      Object.entries(GRAPH_COLORS).forEach(([key, name], i) => color(name, key, colors[i]));
      slider("Connection opacity", "graphLinkOpacity", 0, 100, 1, "%");
      control("Automatic colors", "Restore the original colors for light and dark backgrounds.")
        .addButton(button => button.setButtonText("Restore colors").onClick(() =>
          this.perform(() => plugin.updateSettings(AUTO_COLORS), true)));
      heading("Placement and fade");
    } else {
      heading("Animation");
      this.mediaControl("animation", "Animation file");
      slider("Size", "size", 10, 100, 1, "%");
    }
    slider("Horizontal position", "horizontal", 0, 100, 1, "%");
    slider("Vertical position", "vertical", 0, 100, 1, "%");
    slider("Fade-out duration", "fadeMs", 0, 2000, 1, " ms");

    const preview = control("Preview", "Shows the full-screen result. Click or press Escape to test the fade-out.")
      .addButton(button => button.setButtonText("Open preview").onClick(() => {
        void this.perform(async () => {
          if (values.displayMode === "graph") preview.setDesc("Preparing the local graph…");
          await plugin.preview(containerEl.ownerDocument);
          if (values.displayMode === "graph" && plugin.graphInfo) preview.setDesc(plugin.graphInfo);
        });
      }));
    control("Reset settings", "Restores the original look and clears imported media, the graph layout and startup timing history.")
      .addButton(button => button.setButtonText("Reset…").onClick(() => {
        new ConfirmModal(this.app, "Reset Loading Screen?", "Loading Screen will remove its copies of imported media, the saved graph layout and startup timing history.",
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
      : kind === "animation" ? "Three dots until you import a file" : "No image imported";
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
        if (this.active) this.scheduleGraph();
      });
      void this.settingsReady.then(() => {
        if (this.active && !ready && !workspace.layoutReady) this.openScreen("startup");
      });
    }
    void this.settingsReady.then(() => this.scheduleGraph());
    this.registerEvent(this.app.metadataCache.on("resolved", () => {
      this.screen?.pace?.resolved();
      this.scheduleGraph();
    }));
    this.addCommand({
      id: "preview-graph",
      name: "Preview graph",
      callback: () => {
        void this.preview(activeDocument, true).catch(error => {
          if (this.active) new Notice(error.message);
        });
      }
    });
    this.addSettingTab(new LoadingScreenSettings(this.app, this));
  }

  readGraph() {
    try {
      const graph = this.app.loadLocalStorage?.(GRAPH_KEY);
      return validGraph(graph) ? graph : null;
    } catch {
      return null;
    }
  }

  scheduleGraph() {
    window.clearTimeout(this.graphTimer);
    if (!this.active || !this.app.workspace.layoutReady || this.settings.displayMode !== "graph") return;
    this.graphTimer = window.setTimeout(() => {
      if (this.graphJob) return this.scheduleGraph();
      void this.prepareGraph().catch(error => {
        if (this.active) console.warn(PREFIX, "Could not refresh Graph", error);
      });
    }, 5000);
  }

  async prepareGraph() {
    if (!this.active || !this.app.workspace.layoutReady) throw new Error("Wait until the workspace is ready.");
    if (this.graphJob) return this.graphJob;
    const job = {};
    this.cancelGraph = () => { job.cancelled = true; };
    this.graphJob = this.refreshGraph(job);
    try {
      return await this.graphJob;
    } finally {
      this.graphJob = null;
      this.cancelGraph = null;
    }
  }

  async refreshGraph(job) {
    let data;
    try {
      const options = await graphOptions(this.app);
      if (!this.active || job.cancelled) throw new Error("Graph calculation cancelled.");
      data = graphInput(this.app, options);
    } catch (error) {
      // Do not display a previous, less restrictive graph after a filter change.
      if (this.active && !job.cancelled) this.clearGraph();
      throw error;
    }
    const { input, info } = data;
    const cached = this.readGraph();
    const reusable = cached && input.count * 4 === cached.points.length && sameOrder(input.edges, cached.edges);
    // A worker failure must not leave the previous topology active after a filter change.
    if (cached && !reusable) this.clearGraph();
    this.graphInfo = info.files + " files, " + info.tags + " tags, " + info.unresolved + " unresolved. " +
      info.shown + "/" + info.nodes + " nodes and " + info.drawn + "/" + info.links + " links shown.";
    if (reusable) return cached;

    const source = "onmessage = event => postMessage((" + layoutGraph.toString() + ")(event.data))";
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    let worker, timer;
    try {
      worker = new Worker(url);
      const graph = await new Promise((resolve, reject) => {
        this.cancelGraph = () => reject(new Error("Graph calculation cancelled."));
        timer = window.setTimeout(this.cancelGraph, 15000);
        worker.onerror = () => reject(new Error("Graph worker unavailable."));
        worker.onmessage = event => {
          if (!this.active || !validGraph(event.data)) {
            reject(new Error("Graph layout unavailable."));
            return;
          }
          try {
            if (!this.app.saveLocalStorage) throw new Error("Vault storage unavailable.");
            this.app.saveLocalStorage(GRAPH_KEY, event.data);
          } catch {
            console.warn(PREFIX, "Graph preview only. Could not store layout.");
          }
          resolve(event.data);
        };
        worker.postMessage(input);
      });
      return graph;
    } finally {
      worker?.terminate();
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
    }
  }

  clearGraph() {
    this.graphInfo = null;
    try { this.app.saveLocalStorage?.(GRAPH_KEY, null); } catch { console.warn(PREFIX, "Graph cache unavailable."); }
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

  async getOrder() {
    return readOrder(await this.adapter.read(this.orderPath));
  }

  async moveToFirst() {
    const id = this.manifest.id;
    // Keep Obsidian's in-memory order aligned when this implementation exposes a matching Set.
    const enabled = this.app.plugins?.enabledPlugins;
    if (enabled != null && !(enabled instanceof Set)) {
      throw new Error("Unrecognized plugin order. The saved list was left unchanged.");
    }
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
    const saved = await this.getOrder();
    if (!sameOrder(saved, next ?? previous)) {
      throw new Error("Obsidian changed the enabled plugin list. Check the order and try again.");
    }
    if (next && enabled instanceof Set && enabled === this.app.plugins?.enabledPlugins && sameOrder([...enabled], previous)) {
      enabled.clear();
      for (const pluginId of next) enabled.add(pluginId);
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
    const changedMode = this.settings.displayMode !== values.displayMode;
    this.settings = values;
    if (changedMode) this.scheduleGraph();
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
      this.cancelGraph?.();
      window.clearTimeout(this.paceTimer);
      try { this.app.saveLocalStorage?.(PACE_KEY, null); } catch { /* optional timing history */ }
      this.clearGraph();
      await this.deleteMedia(backgroundFile);
      await this.deleteMedia(animationFile);
    });
  }

  async preview(target = activeDocument, forceGraph = false) {
    await this.settingsReady;
    await this.writes;
    const token = this.previewToken = {};
    const graph = forceGraph || this.settings.displayMode === "graph" ? await this.prepareGraph() : null;
    if (this.active && token === this.previewToken && target.defaultView && !target.defaultView.closed) {
      this.openScreen("preview", target, graph);
    }
  }

  openScreen(mode, target = activeDocument, graph = null) {
    if (this.screen) this.dispose(this.screen);
    const screen = { mode, fadeMs: this.settings.fadeMs, document: target, window: target.defaultView };
    this.screen = screen;
    try {
      if (mode === "startup" && this.settings.displayMode === "graph") graph = this.readGraph();
      this.showScreen(screen, this.settings, graph);
    } catch (error) {
      this.mediaFailed(screen, error);
    }
  }

  showScreen(screen, settings, graph) {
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
    // Obsidian can attach styles.css just after onload. Keep the unstyled
    // element out of the workspace layout until its positioning rules exist.
    if (screen.mode === "startup") overlay.hide();
    overlay.setCssProps({ background, "--loading-screen-fade": screen.fadeMs + "ms" });

    if (settings.backgroundMode === "image" && settings.backgroundFile) {
      const image = screen.document.createElement("img");
      screen.background = image;
      image.alt = "";
      image.className = "loading-screen-background";
      image.addEventListener("error", () => {
        if (this.screen !== screen) return;
        image.remove();
        if (screen.mode === "preview") new Notice("The background image is unavailable. Showing the fallback color.");
      }, { once: true });
      image.src = this.resource(this.mediaDirectory + "/" + settings.backgroundFile);
      overlay.appendChild(image);
    }

    const detailed = graph || settings.displayMode === "graph" ? settings.graphDetails : settings.displayMode === "detailed";
    let content;
    if (graph) {
      if (screen.mode === "startup") screen.pace = startupPace(this.app, this.manifest.id, graph.points.length / 4);
      const canvas = screen.canvas = screen.document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      this.position(canvas, settings, settings.graphSize);
      content = canvas;
    } else if (settings.animationFile) {
      content = this.createAnimation(screen, settings, detailed);
    } else {
      content = screen.document.createElement("div");
      content.className = "loading-screen-dots";
      content.setAttribute("aria-hidden", "true");
      content.setCssProps({ "--loading-screen-size": String(settings.size / 100) });
      this.position(content, settings);
      for (let i = 0; i < 3; i++) content.appendChild(screen.document.createElement("span"));
    }
    if (detailed) this.addStatusLayout(screen, content);
    else overlay.appendChild(content);
    screen.document.body.appendChild(overlay);

    if (screen.mode === "startup") {
      performance.mark(TIMING_PREFIX + "inserted");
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
    if (graph) animateGraph(screen, graph, settings, error => this.mediaFailed(screen, error));
    else if (screen.animation?.tagName === "VIDEO") screen.animation.play()?.catch(error => this.mediaFailed(screen, error));
  }

  position(element, settings, size) {
    element.classList.add("loading-screen-positioned");
    if (size !== undefined) element.style.width = element.style.height = size + "%";
    element.style.left = settings.horizontal + "%";
    element.style.top = settings.vertical + "%";
    element.style.transform = "translate(-" + settings.horizontal + "%, -" + settings.vertical + "%)";
  }

  createAnimation(screen, settings, detailed) {
    const gif = settings.animationFile.endsWith(".gif");
    const size = detailed ? settings.size * 0.96 : settings.size;
    const animation = screen.document.createElement(gif ? "img" : "video");
    screen.animation = animation;
    animation.setAttribute("aria-hidden", "true");
    animation.className = "loading-screen-media";
    if (settings.horizontal !== 50 || settings.vertical !== 50) {
      animation.style.objectPosition = settings.horizontal + "% " + settings.vertical + "%";
    }
    if (size !== 100 || screen.background) this.position(animation, settings, size);
    else animation.style.width = animation.style.height = size + "%";
    if (gif) {
      animation.alt = "";
    } else {
      Object.assign(animation, {
        autoplay: true, loop: true, defaultMuted: true, muted: true, playsInline: true, preload: "auto"
      });
      if (screen.mode === "startup") {
        screen.frameRequest = animation.requestVideoFrameCallback?.(() => {
          if (this.screen === screen) performance.mark(TIMING_PREFIX + "first-frame");
          screen.frameRequest = undefined;
        });
      }
    }
    animation.addEventListener("error", () => this.mediaFailed(screen, "Animation unavailable"), { once: true });
    animation.src = this.resource(this.mediaDirectory + "/" + settings.animationFile);
    return animation;
  }

  addStatusLayout(screen, content) {
    const layer = screen.document.createElement("div");
    layer.className = "loading-screen-layer";
    layer.appendChild(content);
    screen.overlay.appendChild(layer);

    const caption = screen.document.createElement("div");
    caption.className = "loading-screen-status";
    const status = screen.document.createElement("span");
    status.textContent = GENERIC_STATUS;
    caption.appendChild(status);
    screen.overlay.appendChild(caption);
    screen.status = status;
    screen.animateStatus = !screen.window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  watchStatus(screen) {
    const update = () => {
      if (this.screen !== screen || screen.dismissing) return;
      const signals = startupSignals(this.app);
      const message = signals.name
        ? "Loading plugin: " + signals.name : screen.pace?.status(signals) ?? GENERIC_STATUS;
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
    screen.overlay.classList.add("is-dismissing");
    const sample = screen.pace?.close(reason === "layout ready");
    screen.pace = null;
    if (sample) {
      this.paceTimer = window.setTimeout(() => {
        try { this.app.saveLocalStorage?.(PACE_KEY, sample); } catch { /* optional timing history */ }
      }, 0);
    }
    screen.stopGraph?.();
    screen.stopGraph = null;
    if (screen.mode === "startup") {
      if (reason === "layout ready") performance.mark(TIMING_PREFIX + "layout-ready");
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
    screen.fadeTimer = screen.window.setTimeout(() => this.dispose(screen), screen.fadeMs + 30);
  }

  dispose(screen) {
    if (this.screen !== screen) return;
    this.screen = null;
    screen.pace?.close(false);
    screen.stopGraph?.();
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
    window.clearTimeout(this.paceTimer);
    window.clearTimeout(this.graphTimer);
    this.cancelGraph?.();
    if (this.screen) this.dispose(this.screen);
  }
};
