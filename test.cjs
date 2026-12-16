"use strict";
const assert = require("node:assert/strict");
const Module = require("node:module");
const origLoad = Module._load;
Module._load = function(id, ...args) {
  if (id === "obsidian") return { Plugin: class {}, normalizePath: s => s.replace(/\\/g, "/") };
  return origLoad.call(this, id, ...args);
};
const LoadingScreen = require("./loading-screen/main.js");
const manifest = require("./loading-screen/manifest.json");
Module._load = origLoad;
let timers, docEvents, nodes, readyCallback, playFails, paths;
function makeNode(tag) {
  const listeners = new Map();
  return { tag, style: {}, listeners, attrs: {}, children: [], removed: false,
    setAttribute(k,v) { this.attrs[k]=v; }, removeAttribute(k) { delete this.attrs[k]; if(k==="src") this.src=""; },
    appendChild(n) { this.children.push(n); }, remove() { this.removed = true; },
    addEventListener(k,fn) { listeners.set(k,fn); },
    play() { return playFails ? Promise.reject(new Error("test playback failure")) : Promise.resolve(); },
    pause() { this.paused = true; }, load() {} };
}
function start({ready = false, dir, reduced = false, fail = false, config = ".obsidian-local"} = {}) {
  timers = new Map(); docEvents = new Map(); nodes=[]; paths=[]; readyCallback=undefined; playFails=fail;
  let i=0;
  global.window={setTimeout(fn,ms){timers.set(++i,{fn,ms});return i;},clearTimeout(id){timers.delete(id);},matchMedia(){return {matches:reduced};}};
  global.document={body:{appendChild(n){nodes.push(n);}},createElement:makeNode,addEventListener(k,fn){docEvents.set(k,fn);},removeEventListener(k){docEvents.delete(k);}};
  const p = new LoadingScreen();
  p.manifest={...manifest,dir};
  p.app={workspace:{layoutReady:ready,onLayoutReady(fn){readyCallback=fn;}},vault:{configDir:config,adapter:{getResourcePath(path){paths.push(path);return `app://local/${path}`;}}}};
  p.onload(); return p;
}
function runTimer(ms) {const entry=[...timers].find(([,v])=>v.ms===ms);assert.ok(entry);timers.delete(entry[0]);entry[1].fn();}
(async()=>{
  let p = start({dir:".custom-config/plugins/loading-screen"});
  assert.equal(nodes.length,1); assert.equal(paths[0],".custom-config/plugins/loading-screen/animation.webm");
  assert.equal(p.video.loop,true); assert.equal(p.video.muted,true); assert.equal(p.overlay.style.background,"#000");
  const video=p.video, overlay=p.overlay;
  readyCallback(); assert.equal(overlay.style.opacity,"0"); assert.equal(overlay.style.pointerEvents,"none");
  runTimer(250); assert.equal(video.paused,true); assert.equal(overlay.removed,true); assert.equal(docEvents.size,0); assert.equal(timers.size,0);
  console.log("PASS: startup, custom config path, loop, ready, fade, cleanup");
  p=start({ready:true}); assert.equal(nodes.length,0); p.onunload();
  console.log("PASS: no splash on activation after ready");
  p=start({config:".another-config",reduced:true}); assert.equal(paths[0],".another-config/plugins/loading-screen/animation.webm"); docEvents.get("keydown")({key:"Escape"}); assert.equal(p.overlay,null);
  console.log("PASS: config fallback, Escape, reduced fade");
  p=start(); runTimer(60000); runTimer(250); assert.equal(p.overlay,null);
  console.log("PASS: safety timeout");
  p=start(); p.video.listeners.get("error")(); assert.equal(p.overlay,null); assert.equal(timers.size,0);
  console.log("PASS: media error fail-open");
  p=start({fail:true}); await Promise.resolve(); assert.equal(p.overlay,null); assert.equal(docEvents.size,0);
  console.log("PASS: playback rejection fail-open");
  p=start(); p.onunload(); readyCallback(); assert.equal(p.overlay,null); assert.equal(timers.size,0);
  console.log("PASS: unload and late callback");
})().catch(err=>{console.error(err);process.exitCode=1;});
