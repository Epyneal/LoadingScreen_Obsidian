# Community readiness · 1.2.1

Reviewed 1 January 2027 against Obsidian’s [developer policies](https://docs.obsidian.md/community-directory/developer-policies), [submission requirements](https://docs.obsidian.md/community-directory/submission-requirements-for-plugins) and [submission guide](https://docs.obsidian.md/plugins/releasing/submit-plugin).

## Distribution decision

Obsidian declined permission to distribute the animated logo. This candidate removes the artwork from the source tree, build, release files and screenshots. Earlier Git revisions remain unchanged. The README shows only a synthetic graph, CSS loading dots and a test plugin caption.

The root manifest, README and license accompany the source. The [release procedure](./release.md) produces only `main.js`, `manifest.json` and `styles.css`. The ID and settings format stay unchanged. New installations start in Graph. Existing installations retain their saved mode and imported files. Without a usable layout, Graph shows three dots or the user’s selected media and respects the loading details toggle.

No exact ID or name collision appeared in the [public list](https://github.com/obsidianmd/obsidian-releases/blob/master/community-plugins.json) at review time. Integration on the default branch, a matching public release and hosted directory review remain pending.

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

The plugin code and build scripts use [GPL-3.0-only](../LICENSE). The build includes the license text. There are no npm dependencies, bundled media or third-party libraries. Obsidian supplies the runtime module and browser APIs. The MIT-licensed [API declarations](https://github.com/obsidianmd/obsidian-api) were consulted for compatibility and are absent from the package. Node built-ins handle the build and tests.

## Qualification

- All 44 tests passed on Node.js 26.13.1. They cover the distribution contents, first startup and refresh, missing or corrupt storage, mode persistence, imports, graph limits, timing, filter changes and cleanup.
- On Windows with Obsidian Desktop 1.16.2, a disposable profile loaded 240 synthetic notes and 260 links. A test plugin took 2.4 seconds to load. With only the three release files installed and no cached layout, Graph showed dots. Automatic refresh prepared all 240 nodes and the next launch drew the cached graph.
- Separate launches showed Minimal with dots and Detailed with a live plugin name. Verified static dots with reduced motion, layout dismissal, graph preview and Escape. Checked load order on disk and in memory. A saved search invalidated the graph cache.
- A second disposable profile ran 1.2.0 with synthetic media. After replacing only the three distribution files, Minimal remained selected. The settings file, imported WebM and PNG matched byte for byte. Verified playback from the imported path, the background and availability of the prior layout.
- Older desktop runtimes, other operating systems and installation through the live catalog remain untested.
