# Community readiness · 1.2.1

Reviewed 26 December 2026 against Obsidian’s [developer policies](https://docs.obsidian.md/community-directory/developer-policies), [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins), [submission guide](https://docs.obsidian.md/plugins/releasing/submit-plugin) and [plugin guidelines](https://docs.obsidian.md/plugins/releasing/guidelines).

## Confirmed distribution issues

The 1.2.0 repository lacked a root manifest and license. Its separate WebM would be missing after a directory installation. The candidate adds both root files, embeds the unmodified WebM in the JavaScript build and ships the stylesheet as a standard asset. The ID and settings format stay unchanged. No exact ID or name collision appeared in the [public list](https://github.com/obsidianmd/obsidian-releases/blob/master/community-plugins.json) at review time.

**Before publication** confirm Diane’s distribution and reuse terms for the animation and screenshots. The animation assembles a recognizable version of the Obsidian mark. The [brand guidelines](https://obsidian.md/brand) ask creators to leave the logo unchanged and expressly discuss personal icon customization. Clarify permission for this animated interpretation with Obsidian before public distribution. No permission is inferred from repository visibility. No artwork was replaced.

The candidate still needs integration on the default branch and a matching public release before submission. No hosted directory review has run.

## Compatibility and maintenance risks

The published requirements do not categorically prohibit the internals below. They are outside the [public API contract](https://github.com/obsidianmd/obsidian-api/blob/master/obsidian.d.ts). Retest them when Obsidian changes.

| Feature | Dependency and mitigation |
| --- | --- |
| Load order | Only a confirmed action changes the enabled list. Uses the active config directory and adapter `process` for the hidden file. Rejects malformed or duplicate IDs and a conflicting in-memory order. Rereads the whole list before synchronizing a matching `enabledPlugins` Set. If that field is absent only disk changes. Later writes or a different loading policy can override the result. |
| Detailed | Reads `loadingPluginId` and `manifests` without intercepting plugin methods. Unknown IDs, missing names or failed reads use generic text. Very short loads can be missed. |
| Graph timing | Estimates from the enabled order, instantiated plugins, metadata preload and initialization flags, workspace initialization, public vault creation and metadata resolution events, and elapsed time. No stage holds the app open. Public `onLayoutReady` dismisses even if indexing continues. |
| Graph filters | Reads the saved `graph.json` schema. Internal `getCachedFiles` falls back to the public inventory. Without `isUserIgnored`, excluded items can enter the graph. Filtering or indexing can lag. Unknown filter types and unsupported searches invalidate the cache at refresh. Layout workers receive only numbers. |

**Recommendation** — The official [ESLint plugin](https://github.com/obsidianmd/eslint-plugin) 0.6.0 with its recommended configuration reported zero errors and one warning on the source, manifest, package and license. Settings remain accessible in the plugin tab. Consider declarative settings for search on 1.13+ while retaining the older UI for 1.7.2. This local check cannot predict every [hosted review](https://docs.obsidian.md/community-directory/faq) result.

## Code and assets

The plugin code and build scripts use [GPL-3.0-only](../LICENSE). The build includes the license text. There are no npm dependencies or bundled third-party libraries. Obsidian supplies the runtime module and browser APIs. The MIT-licensed [API declarations](https://github.com/obsidianmd/obsidian-api) were consulted for compatibility and are absent from the package. Node built-ins handle the build and tests. The WebM is separate media even when encoded in the build. Its reuse terms remain open.

## Qualification

- All 40 Node tests passed against the built files, including media byte equality, fallback paths, graph bounds, timing, filter changes and cleanup.
- On Windows with Obsidian Desktop 1.16.2, a disposable profile loaded a test vault with 240 synthetic notes and 260 links. A second test plugin deliberately took 2.4 seconds to load. After copying just the three release assets into an empty plugin folder, separate launches showed the embedded video, live plugin name and cached graph. Verified first-frame or canvas marks, layout dismissal, graph preview and Escape.
- An isolated 1.2.0 installation saved custom settings, an imported WebM and a graph. Updating only the distribution files preserved settings and imported bytes, reused the graph and played the import. The daily installation was outside this test.
- Confirmed load-order changes on disk and in memory. An early graph request saw incomplete metadata. After indexing the full graph appeared, and adding a saved search invalidated the cache.
- Checked declarations for 1.7.2 and 1.16.0. Older runtimes, other operating systems and installation through the live catalog remain untested.
