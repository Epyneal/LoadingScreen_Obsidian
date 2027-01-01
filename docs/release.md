# Building a release

Use Node.js 22 or newer and npm in a clean checkout. No dependency download, transcoder, signing key or network connection is required to build.

```sh
npm run release
```

This runs the production build, syntax check and tests. `npm run build` alone produces the same files for build verification. Edit `src/main.js`. The build normalizes line endings, appends the code license to the generated `main.js` and prints SHA-256 hashes. It reads no media. Repeat the command in a clean export of the same commit and compare hashes.

Only these individual files belong in the release and the test installation.

- `dist/main.js`
- `dist/manifest.json`
- `dist/styles.css`

## Check the package

1. Check that the release contains exactly the three files above. The tests compare the JavaScript with the source plus license, check the manifest and CSS and reject embedded media. Inspect all README screenshots before shipping.
2. Use a disposable desktop profile and vault with linked notes and a slow test plugin. Copy the three files into the active configuration folder under `plugins/loading-screen/`. Enable Loading Screen before the test plugin. Restart before a layout is cached. Expect Graph by default, three dots and no media request. With reduced motion the dots should stay still.
3. Allow indexing and the automatic refresh to finish. Restart and check the cached graph. Test **Show loading details**, **Preview graph** and Escape. Save a global graph search and try preview again. The old layout should be invalidated. Restart to check the fallback.
4. Select Minimal, then Detailed. Check the background, dots, live plugin name in Detailed and dismissal when the workspace opens. Import a test animation and verify playback in both modes. Remove it and check that the dots return. Confirm that reordering requires confirmation and survives a restart.
5. In a separate test vault running 1.2.0, import a test video and background, customize settings, prepare Graph and save Minimal. Close the vault and record the contents of `data.json` and `media/`. Replace only the three release files. Check those bytes, the saved mode, playback and the cached layout.

## Publication checklist

The build never tags, publishes or submits anything. Review the [qualification results and remaining compatibility risks](./review.md) before publishing.

- For future versions, align `manifest.json`, `package.json`, the lockfile and `versions.json`. Keep earlier entries that have installable GitHub releases. Local prototypes had no release tags, so the community map starts at 1.2.1.
- Rebuild from the approved commit on the default branch and repeat the package checks.
- When authorized, create a GitHub release tagged exactly `1.2.1` for this candidate, without a leading `v`. Attach the three files individually and describe the changes. Verify downloaded hashes against the build.
- For the first listing, follow the [official submission guide](https://docs.obsidian.md/plugins/releasing/submit-plugin) on the Obsidian Community site. Check identifier availability again and resolve any reported errors before publishing the entry.
