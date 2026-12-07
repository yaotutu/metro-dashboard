// Run against a local dashboard and an isolated Chromium with remote debugging enabled.
import assert from 'node:assert/strict';

const url = process.env.DASHBOARD_URL ?? 'http://127.0.0.1:17342';
const debug = `http://127.0.0.1:${process.env.CHROME_DEBUG_PORT ?? 19443}`;
const target = await (await fetch(`${debug}/json/new?about:blank`, { method: 'PUT' })).json();
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
const pending = new Map();
let id = 0;
let responses = {};
socket.onmessage = ({ data }) => {
  const message = JSON.parse(data);
  if (message.method === 'Fetch.requestPaused') {
    const { requestId, request } = message.params;
    const body = responses[new URL(request.url).pathname];
    void send('Fetch.fulfillRequest', {
      requestId, responseCode: body ? 200 : 404,
      responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
      body: Buffer.from(JSON.stringify(body ?? {})).toString('base64'),
    }).catch(error => {
      // A viewport navigation may cancel requests before DevTools fulfills them.
      if (error.message !== 'Fetch.fulfillRequest: Invalid InterceptionId.') throw error;
    });
  }
  pending.get(message.id)?.(message);
  pending.delete(message.id);
};
async function send(method, params = {}) {
  const key = ++id;
  const response = await new Promise(resolve => {
    pending.set(key, resolve);
    socket.send(JSON.stringify({ id: key, method, params }));
  });
  if (response.error) throw new Error(`${method}: ${response.error.message}`);
  return response.result;
}
async function evaluate(expression) {
  const response = await send('Runtime.evaluate', { expression, returnByValue: true });
  if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? expression);
  return response.result.value;
}

const fixture = [
  ['clock', { block: 'clock', title: '北京时间', timeZone: 'Asia/Shanghai' }],
  ['gauge', { block: 'meters', title: 'Remaining quota', source: 'Fixture', balance: '320 USD', items: Array.from({ length: 4 }, (_, index) => ({ id: `window${index}`, label: `Window ${index + 1}`, value: .32 + index * .1, resetsAt: '2099-01-01T00:00:00Z' })) }],
  ['stat', { block: 'value', value: '92', unit: 'ms', label: 'Latency', flip: { value: '132', label: 'Peak' } }],
  ['stats', { block: 'cluster', label: 'Resources', items: Array.from({ length: 4 }, (_, index) => ({ id: `resource${index}`, title: `Resource ${index + 1}`, value: String(index + 1) })) }],
  ['chart', { block: 'chart', title: 'Traffic', source: 'Fixture', points: Array.from({ length: 8 }, (_, index) => ({ id: `day${index}`, label: `Day ${index + 1}`, value: index * 2 + 1 })) }],
  ['note', { block: 'text', title: 'Maintenance', text: 'Long notice text for checking tight rectangles and line wrapping. '.repeat(5), source: 'Fixture' }],
  ['photo', { block: 'photo', title: 'Landscapes', images: [{ src: '/photos/example/creek.jpg', alt: 'Creek' }, { src: '/photos/example/lake.jpg', alt: 'Lake' }] }],
  ['routing', { block: 'routing', title: 'Routing', source: 'Fixture', agents: [{ id: 'agent', name: 'Agent' }], targets: [{ id: 'target', name: 'Model', provider: 'Provider' }], hops: [] }],
];
const squareGrid = Array.from({ length: 16 }, (_, index) => [index % 4 + 1, Math.floor(index / 4) + 1]);
const failures = [];
let checked = 0;
try {
  await send('Fetch.enable', { patterns: [{ urlPattern: `${url}/api/*` }] });
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const [width, height] of [[390, 844], [1280, 800], [1600, 2000], [2560, 1440]]) {
    const horizontal = width > height;
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    const shapes = [...squareGrid, ...(horizontal ? [[6, 2], [6, 4]] : [[2, 6], [4, 6]])];
    const tiles = fixture.flatMap(([name, content]) => shapes.map(([columns, rows]) => ({ id: `${name}-${columns}x${rows}`, span: { columns, rows }, content,
      ...(name === 'gauge' && columns === rows && [1, 2, 4].includes(columns) ? { supportedSizes: [{ columns: 2, rows: 2 }] } : {}),
    })));
    // Split the fixture to respect the protocol's per-source tile cap.
    const feeds = Object.fromEntries(fixture.map(([name]) => [name, { version: 1, refreshMs: 3_600_000, tiles: tiles.filter(tile => tile.id.startsWith(`${name}-`)) }]));
    responses = {
      '/api/sources': { sources: Object.keys(feeds).map(id => ({ id, format: 'json' })) },
      ...Object.fromEntries(Object.entries(feeds).map(([id, payload]) => [`/api/feed/${id}`, { payload }])),
    };
    await send('Page.navigate', { url });
    let results;
    for (let retry = 0; retry < 60; retry++) {
      results = await evaluate(`Array.from(document.querySelectorAll('.start-mosaic > [data-widget-id]'), tile => {
        const box = tile.getBoundingClientRect();
        const view = tile.querySelector('.tile-view');
        const visibleControl = [...tile.querySelectorAll('button')].every(button => {
          const r = button.getBoundingClientRect();
          return !r.width || (r.left >= box.left - 1 && r.right <= box.right + 1 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1);
        });
        const stage = tile.querySelector('.routing-stage');
        const nodeBoxes = stage && [...stage.querySelectorAll('.routing-node, .routing-hub')].map(node => node.getBoundingClientRect());
        const stageBox = stage?.getBoundingClientRect();
        const nodesFit = nodeBoxes?.every(r => r.left >= stageBox.left - 1 && r.right <= stageBox.right + 1 && r.top >= stageBox.top - 1 && r.bottom <= stageBox.bottom + 1) ?? true;
        return { id: tile.dataset.widgetId, width: box.width, height: box.height, visibleControl, nodesFit, hasContent: Boolean(view) };
      })`);
      if (results?.length === tiles.length && results.every(tile => tile.hasContent)) break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    const scale = await evaluate(`(() => {
      const grid = document.querySelector('.start-mosaic');
      const tile = document.querySelector('[data-widget-id="stat:stat-2x2"]');
      const reading = tile.querySelector('.metric-reading strong');
      const face = tile.querySelector('.flip-face');
      const gridStyle = getComputedStyle(grid);
      const screen = grid.closest('.metro-screen');
      return {
        cell: parseFloat(gridStyle.gridAutoRows),
        gutter: parseFloat(gridStyle.gap),
        font: parseFloat(getComputedStyle(reading).fontSize),
        pad: parseFloat(getComputedStyle(face).paddingTop),
        scrollX: screen.scrollWidth - screen.clientWidth,
        scrollY: screen.scrollHeight - screen.clientHeight,
      };
    })()`);
    assert.ok(horizontal ? scale.scrollX > 0 && scale.scrollY <= 1 : scale.scrollY > 0 && scale.scrollX <= 1,
      `${width}×${height}: the wall should scroll only along its main axis`);
    for (const [value, ratio] of [[scale.gutter, .05], [scale.font, .49], [scale.pad, .12]]) {
      assert.ok(Math.abs(value / scale.cell - ratio) < .001, `${width}×${height}: ${JSON.stringify(scale)}`);
    }
    assert.equal(results?.length, tiles.length, `${width}×${height}: all fixture tiles must mount; got ${results?.map(tile => tile.id).join(', ')}`);
    const unsupported = await evaluate(`(() => {
      const tile = document.querySelector('[data-widget-id="gauge:gauge-1x1"]');
      return {
        message: tile.querySelector('.tile-unsupported-size')?.textContent,
        renderedContent: Boolean(tile.querySelector('.account-content')),
      };
    })()`);
    assert.match(unsupported.message, /支持 2×2/);
    assert.equal(unsupported.renderedContent, false);
    const gauge = await evaluate(`[2, 4].map(size => {
      const tile = document.querySelector('[data-widget-id="gauge:gauge-' + size + 'x' + size + '"]');
      return {
        font: parseFloat(getComputedStyle(tile.querySelector('.remaining-value')).fontSize),
        readings: tile.querySelectorAll('.remaining-value').length,
      };
    })`);
    assert.equal(gauge[1].readings, gauge[0].readings);
    assert.ok(Math.abs(gauge[1].font / gauge[0].font - 2) < .001);

    for (const [columns, rows] of shapes) {
      const noteSelector = JSON.stringify(`.start-mosaic > [data-widget-id="note:note-${columns}x${rows}"]`);
      const note = await evaluate(`(() => {
        const tile = document.querySelector(${noteSelector});
        tile.querySelector('.notice-open').click();
        const dialog = tile.querySelector('dialog');
        return { open: dialog.matches(':modal'), text: dialog.querySelector('p').textContent };
      })()`);
      assert.equal(note.open, true, `${width}×${height} / note ${columns}×${rows}: opens as modal`);
      assert.equal(note.text, fixture.find(([name]) => name === 'note')[1].text, `${columns}×${rows}: shows full text`);
      await evaluate(`document.querySelector(${noteSelector}).querySelector('dialog button').click()`);
      for (let retry = 0; retry < 20; retry++) {
        if (await evaluate(`!document.querySelector(${noteSelector}).querySelector('dialog').open`)) break;
        await new Promise(resolve => setTimeout(resolve, 30));
      }
      assert.equal(await evaluate(`document.querySelector(${noteSelector}).querySelector('dialog').open`), false, `${columns}×${rows}: closes modal`);
      const selector = `.start-mosaic > [data-widget-id="chart:chart-${columns}x${rows}"]`;
      for (const [button, expected] of [['展开趋势', 'chart'], ['查看数据', 'table'], ['收起趋势', 'glance']]) {
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).querySelector(${JSON.stringify(`[aria-label="${button}"]`)}).click()`);
        let view;
        for (let retry = 0; retry < 20; retry++) {
          view = await evaluate(`document.querySelector(${JSON.stringify(selector)}).querySelector('.trend-content').dataset.view`);
          if (view === expected) break;
          await new Promise(resolve => setTimeout(resolve, 30));
        }
        assert.equal(view, expected, `${width}×${height} / chart ${columns}×${rows}: ${button}`);
      }
    }
    for (const item of results) {
      checked++;
      const [, columns, rows] = item.id.match(/-(\d+)x(\d+)$/);
      const expectedWidth = Number(columns) * scale.cell + (Number(columns) - 1) * scale.gutter;
      const expectedHeight = Number(rows) * scale.cell + (Number(rows) - 1) * scale.gutter;
      if (Math.abs(item.width - expectedWidth) > 1 || Math.abs(item.height - expectedHeight) > 1 || !item.hasContent || !item.visibleControl || !item.nodesFit) failures.push({ viewport: `${width}×${height}`, ...item });
    }
  }
  console.log(`Checked ${checked} tile shapes; ${failures.length} geometry/content failures.`);
  if (failures.length) { console.table(failures); process.exitCode = 1; }
} finally {
  socket.close();
  await fetch(`${debug}/json/close/${target.id}`);
}
