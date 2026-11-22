// An example external source for the Metro player.
//
// Serve this file over HTTP (with CORS if cross-origin) and open the dashboard
// with ?src=http://<host>/examples/hello-manifest.js — the page becomes a pure
// player for what this module describes. `tiles` may be a function: the code
// computes the data, the contract stays data-only.
const clock = () => new Date().toISOString().slice(11, 19);

const manifest = {
  version: 1,
  title: '外部源示例',
  refreshMs: 15_000,
  tiles: () => [
    {
      id: 'clock',
      span: 'square',
      tone: 'violet',
      content: { block: 'value', value: clock(), caption: '当前时间', label: 'UTC · 外部 JS 模块', icon: 'info' },
    },
    {
      id: 'hello',
      span: 'wide',
      tone: 'petrol',
      content: {
        block: 'text',
        title: '来自外部服务',
        text: '这块磁贴由一个独立的 .js 模块描述。\n客户端从未为它改过一行代码——服务端推送什么，开始屏幕就画什么。',
        source: 'examples/hello-manifest.js',
        icon: 'sparkles',
      },
    },
  ],
};

export default manifest;
