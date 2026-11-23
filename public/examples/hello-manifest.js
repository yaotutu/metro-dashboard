// An example external source for the Metro player.
//
// To try it, add { "app": "hello", "url": "/examples/hello-manifest.js" }
// to dashboard.config.json's sources and reload the dashboard. The dashboard
// server fetches the module and the browser imports it from the same origin.
// `tiles` may be a function that returns the current tile descriptions.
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
