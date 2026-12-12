# Metro Dashboard

[简体中文](./README.zh-CN.md) | **English**

**A Metro UI dashboard for your real-time data.**

Metro Dashboard turns service health, model routing, quotas, and trends into tiles that update as data changes. It pairs a square tile grid, accent colors, and flip animations with data from your own systems.

![Metro Dashboard in English: scrolling across two screens of live tiles](./docs/media/showcase-en.gif)

## Try it

Install Git, Node.js 26 or newer, and pnpm 12.10.1. Run these commands in a macOS, Linux, or WSL shell:

```sh
git clone https://github.com/yaotutu/metro-dashboard.git
cd metro-dashboard
pnpm install --frozen-lockfile
pnpm build
pnpm plugins:build
pnpm plugins:pack
pnpm plugins:seed
SHOWCASE_LANGUAGE=en DASHBOARD_CONFIG=examples/showcase/dashboard.json pnpm plugins:start
# In a separate terminal / 另开终端
pnpm start
```

On the same network, open the host machine's LAN IP on port `17342`. The demo uses simulated data and needs no credentials.

To set up your own wall, copy this into `dashboard.local.json` in the repository root:

```json
{
  "title": "My Dashboard",
  "sources": [
    { "plugin": "clock", "size": "square", "config": { "title": "London", "timeZone": "Europe/London" } },
    { "app": "nas", "url": "/examples/nas-app.json" }
  ]
}
```

Stop the demo plugin service with Ctrl+C and run `DASHBOARD_CONFIG=dashboard.local.json pnpm plugins:start`. The dashboard can keep running. Open the same page to see the clock and sample NAS readings. Add plugins or JSON feeds under `sources`, and put any credentials in the server environment or `.env.local`. [Setup guide](./docs/getting-started.md) · [Plugin catalog](./docs/index.md#插件目录) · [Data integration](./docs/data-sources.md) (Chinese)

## Connect data with an agent

Copy this line to a coding agent with workspace access. Replace the two placeholders. The source can be an API reference, a JSON URL, or a local data file.

```text
Use the Metro Dashboard metro-tiles skill to show [readings] from [data source]. If the repository is missing from the workspace, fetch https://github.com/yaotutu/metro-dashboard.git, then read .claude/skills/metro-tiles/SKILL.md from the repository root and use its bundled script. Reuse the built-in tiles, limit integration changes to the plugin and its configuration, and verify the feed and rendered dashboard.
```

The skill and its script ship with the repository. [Read the metro-tiles skill](./.claude/skills/metro-tiles/SKILL.md)

## What the tiles can do

- **Follow a request.** The routing tile animates a bird along the path from an agent through Magpie to the selected model.
- **See status at a glance.** Small tiles show metrics such as latency or online counts. Quota tiles can flip to reveal reset information, and trend tiles open into a full chart and data table.
- **Make the wall yours.** Use the management page to reorder or resize tiles. Scroll sideways in landscape or vertically in portrait. Photo tiles fill their frames and cycle through an image set.
- **Bring your own data.** Connect a tile JSON feed or use a server-side plugin for authentication, aggregation, or data conversion. The dashboard renders tiles while the plugin service runs the collectors.

![English demo on an Android tablet: photo, live routing, and key metrics](./docs/media/showcase-en.jpg)

The demo uses simulated data. [Documentation and setup guides (Chinese)](./docs/index.md).
