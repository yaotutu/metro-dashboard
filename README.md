# Metro Dashboard

[简体中文](./README.zh-CN.md) | **English**

**A Metro UI dashboard for your real-time data.**

Metro Dashboard turns service health, model routing, quotas, and trends into tiles that update as data changes. It pairs a square tile grid, accent colors, and flip animations with data from your own systems.

![Metro Dashboard in English: scrolling across two screens of live tiles](./docs/media/showcase-en.gif)

## What the tiles can do

- **Follow a request.** The routing tile animates a bird along the path from an agent through Magpie to the selected model.
- **See status at a glance.** Small tiles show metrics such as latency or online counts. Quota tiles can flip to reveal reset information, and trend tiles open into a full chart and data table.
- **Make the wall yours.** Press and hold to move or resize tiles. Scroll sideways in landscape or vertically in portrait. Photo tiles fill their frames and cycle through an image set.
- **Bring your own data.** Connect a tile JSON feed or use a server-side plugin for authentication, aggregation, or data conversion. One service serves the dashboard, API, and collectors.

![English demo on an Android tablet: photo, live routing, and key metrics](./docs/media/showcase-en.jpg)

The demo uses simulated data. [Documentation and setup guides (Chinese)](./docs/index.md).
