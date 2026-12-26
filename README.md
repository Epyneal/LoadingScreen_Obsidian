# Loading Screen

Watch a silent animation, see which plugin is starting, or watch your notes form a graph as your vault opens. Loading Screen runs offline on **Obsidian Desktop 1.7.2 or newer**. Graph at startup needs **1.8.7 or newer** for vault-local storage.

| Minimal | Detailed | Graph |
| --- | --- | --- |
| ![Purple shapes coming together on a black background](./docs/minimal.png) | ![The animation on a gradient with the name of the plugin currently loading](./docs/detailed.png) | ![A preview of 240 sample notes connected by 260 links](./docs/graph.png) |
| Just the animation | Animation and live status | Your vault’s connections, with optional status |

## Try it

1. Enable Loading Screen under **Settings → Community plugins**. Open **Settings → Loading Screen** and choose a **Display mode**.
2. Select **Open preview**. Click anywhere or press **Escape** to close the preview. Preview captions use *Loading Obsidian…* because the vault is already open.
3. Restart Obsidian to see the actual startup. A fast vault may open before the screen appears. Loading Screen never adds a minimum wait.

**Installing the 1.2.1 candidate manually** — Build with `npm run release` using Node.js 22 or newer. No packages need to be installed. Close the test vault and copy `main.js`, `manifest.json` and `styles.css` from `dist/` into `<config folder>/plugins/loading-screen/`. The usual config folder is `.obsidian`. Reopen the vault and enable the plugin. The original transparent WebM is embedded in `main.js`.

**Updating from 1.2.0** — Back up the plugin folder. Replace only the three distribution files. Keep `data.json`, `media/` and Obsidian’s local storage intact. The old `animation.webm` can stay in place. The new version ignores it.

## Minimal and Detailed

**Minimal** starts with the built-in animation on black. **Detailed** scales it down slightly and leaves room below for the name of the plugin currently loading. A plugin that loads between frames can pass unseen. If Obsidian exposes no usable name, the caption reads *Loading Obsidian…*.

- **Animation file** accepts WebM, MP4 and GIF up to 50 MiB. Videos loop silently. MP4 support depends on the codecs available in your desktop app. GIFs follow their own playback settings. **Remove** restores the built-in animation.
- **Size** adjusts the animation from 10 to 100%. Change media settings in either mode. Graph keeps these settings for its fallback.

## Graph

Run **Loading Screen: Preview graph** from the command palette after indexing finishes. This prepares a layout without switching modes. Choose **Graph** for the next startup. **Open preview** in Graph replays the drawing over about five seconds. Reopen settings to see node and link counts under **Last graph preview or refresh**.

**What appears** — Notes, Canvas files and Bases are eligible. The saved [global graph filters](https://obsidian.md/help/plugins/graph) control attachments, tags, orphans and unresolved links. Tags from note bodies and properties are matched without regard to case. Reciprocal links count once and self-links are skipped. The layout uses its own forces and colors.

**If the graph looks incomplete** — Clear the global graph search, let Obsidian save the filters and finish indexing, then preview again. A nonempty search, unreadable settings or an empty result invalidates the previous layout on refresh. Some internal file and exclusion filters can differ across app versions. At most 3,000 nodes and 7,000 links are drawn. The most connected nodes take priority, so some groups can disappear.

| Control | Effect |
| --- | --- |
| Graph size / Node size | Scale the graph from 10 to 100% and the dots from 25 to 200%. Large dots can overlap. |
| Show loading details | Add the current plugin and observable vault stages. Off by default. |
| Isolated nodes / Leaves / Branches / Hubs / Core | Pick colors for nodes with 0, 1, 2–8, 9–34 or 35+ neighbors. |
| Connections / Connection opacity | Choose link color and opacity. The default is 36%. Zero hides links and pulses. |
| Restore colors | Use the automatic palette again. Size and opacity stay unchanged. |

**At startup** the plugin draws the last cached layout without scanning notes. The reveal estimates progress from plugin activity, file discovery, metadata events, workspace state and elapsed time. It can finish early or skip stages. Without a usable cache, Graph plays your animation, with the caption if details are enabled. Preview still works without vault-local storage.

**After startup** Graph checks for changes five seconds after the workspace opens or the latest metadata resolution event. It reuses matching node counts and link pairs. A local worker calculates new positions. Changes made just before closing the vault may first appear after the next refresh.

## Shared controls and startup behavior

- **Background type** offers a solid color, a two-color gradient (0–360°) or a cover image. Import PNG, JPEG, WebP, AVIF or BMP up to 20 MiB. If the image fails, the fallback color remains.
- **Horizontal position** and **Vertical position** run from 0 to 100%. Set both to 50% to center the content.
- **Fade-out duration** runs from 0 to 2,000 ms and defaults to 220 ms. Reduced motion skips the fade and caption transitions and shows a static graph. Videos and GIFs still play.
- **Load order** shows the saved position. If the screen appears too late, **Move to first…** asks for confirmation before reordering `community-plugins.json` in the active config folder. It moves only Loading Screen, preserving the relative order of other enabled plugins. Restart to apply. This relies on Obsidian internals and cannot guarantee which plugin starts first.
- **Reset settings** asks before removing imported copies, the layout and timing history. It restores the defaults and leaves original files and plugin order alone.

The plugin can only appear once Obsidian starts loading community plugins. It reads settings asynchronously and skips the screen if the workspace is already ready. When Obsidian signals layout readiness, the overlay stops intercepting clicks immediately, even during the fade. Indexing can continue afterward. **Escape** dismisses the screen. Playback errors remove it and a 60-second timeout provides a fallback when the UI thread can respond.

## Privacy and storage

No telemetry, network requests, ads, accounts or payments. Loading Screen reads a file outside the vault only when you choose it in the import picker. It validates playback locally and copies the file into the plugin folder. Your own vault sync or backup tools may copy those files.

| Location | Contents |
| --- | --- |
| Plugin folder | `data.json` holds settings. `media/` holds imported copies. |
| Active config folder | Reads `graph.json` and the enabled plugin list. Only the confirmed load-order action writes that list. |
| Vault-local storage, `loading-screen:graph-v2` | Numeric positions, degrees, reveal times and link indices. The structure can reveal relationships. No note names, paths, tags or text are stored here. |
| Vault-local storage, `loading-screen:pace-v1` | Smoothed duration, estimated plugin phase share and observed entry count from successful Graph startups. Previews, Escape and timeouts do not train it. |

Plugin IDs and names are used transiently for status. Local performance marks beginning with `loading-screen:` record rendering and dismissal milestones.

## Source and rights

[Build, test and release](./docs/release.md) · [Compatibility review](./docs/review.md)

The plugin code is licensed under the [GNU General Public License version 3 only](./LICENSE). The [original animation](./assets/animation.webm) by Diane and its appearance in screenshots are separate artwork. Reuse terms are pending confirmation. The code license grants no rights to the artwork or to Obsidian trademarks.

Loading Screen is an independent community project by Troublante Acide. It is not affiliated with or endorsed by Obsidian.
