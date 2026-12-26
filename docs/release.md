# Building a release

Use Node.js 22 or newer and npm in a clean checkout. No dependency download, transcoder, signing key or network connection is required to build.

```sh
npm run release
```

This runs the production build, syntax check and tests. `npm run build` alone produces the same files for build verification. Edit `src/main.js`, not the generated root `main.js`. The build normalizes line endings, embeds the original WebM as a data URL, appends the code license and prints SHA-256 hashes. Repeat the command to compare outputs.

Only these individual files belong in the release and the test installation.

- `dist/main.js`
- `dist/manifest.json`
- `dist/styles.css`

## Check the package

1. Use a disposable desktop vault. Copy the three files to its active configuration folder under `plugins/loading-screen/`. Enable it and restart. Confirm Minimal plays offline without a sidecar WebM.
2. Select Detailed, customize the background and restart with a slower plugin enabled after Loading Screen. Check the caption, Escape and layout dismissal. Confirm the order changes only after confirmation and survives a restart.
3. Link a few notes, wait for indexing and run **Loading Screen: Preview graph**. Enable Graph and restart. Check the cached drawing and optional status. Save a global graph search, try preview again and check the fallback on restart.
4. Separately install 1.2.0 in a test vault. Import media, customize settings, prepare Graph, close the vault and record the contents of `data.json` and `media/`. Replace only the three release files. Check those bytes, preview the import and restart in Graph.

## Publication checklist

The build never tags, publishes or submits anything. Resolve the [artwork and brand questions](./review.md) before publishing.

- For future versions, align `manifest.json`, `package.json`, the lockfile and `versions.json`. Keep earlier entries that have installable GitHub releases. Local prototypes had no release tags, so the community map starts at 1.2.1.
- Rebuild from the approved commit on the default branch and repeat the package checks.
- When authorized, create a GitHub release tagged exactly `1.2.1` for this candidate, without a leading `v`. Attach the three files individually and describe the changes. Verify downloaded hashes against the build.
- For the first listing, follow the [official submission guide](https://docs.obsidian.md/plugins/releasing/submit-plugin) on the Obsidian Community site. Check identifier availability again and resolve any reported errors before publishing the entry.
