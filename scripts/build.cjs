// SPDX-License-Identifier: GPL-3.0-only
"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

process.chdir(path.join(__dirname, ".."));
const read = file => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const manifest = JSON.parse(read("manifest.json"));
const versions = JSON.parse(read("versions.json"));
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
assert.equal(manifest.id, "loading-screen");
assert.equal(manifest.version, require("../package.json").version);
assert.equal(versions[manifest.version], manifest.minAppVersion);

const source = read("src/main.js");
const marker = "__LOADING_SCREEN_WEBM__";
assert.equal(source.split(marker).length, 2, "Expected a single media placeholder");
const webm = fs.readFileSync("assets/animation.webm");
const main = source.replace(marker, webm.toString("base64")) +
  "\n/* Plugin code license\n" + read("LICENSE") + "\n*/\n";

// Leave main.js at the root for build verification and stage only installable assets.
fs.writeFileSync("main.js", main);
fs.mkdirSync("dist", { recursive: true });
const assets = ["main.js", "manifest.json", "styles.css"];
for (const name of assets) {
  const contents = read(name);
  fs.writeFileSync(path.join("dist", name), contents);
  console.log(createHash("sha256").update(contents).digest("hex"), name);
}
assert.deepEqual(fs.readdirSync("dist").sort(), assets, "Unexpected files in dist. Inspect before releasing.");
console.log("Prepared Loading Screen " + manifest.version);
