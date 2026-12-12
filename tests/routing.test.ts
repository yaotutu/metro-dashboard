import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import magpieRouting, { magpieRoutingManifest } from '../plugins/magpie-routing';
import { toRoutingTrace } from '../plugins/magpie-routing/upstream';
import { parseManifest } from '@metro-dashboard/plugin-sdk';
import { resolveDashboardConfig } from '../apps/plugins/src/dashboard-config';
import { agentGlyph, AGENT_GLYPHS } from '../src/components/tile-views/custom/magpie-routing/agentGlyphs';
import { modelLabel, MODEL_LABELS } from '../src/components/tile-views/custom/magpie-routing/modelLabels';

const route = (over: Record<string, unknown> = {}) => ({
  seq: 1, time: '2026-11-25T00:07:55.690177+08:00', agent: 'claude', provider: 'minimax-cn',
  served: 'MiniMax-M3.1-Flash', status: 200, ms: 6771, done: true,
  order: [{ name: 'MiniMax (China)', provider: 'minimax-cn' }], ...over,
});

/** 测试里的"现在"：固定住，节点的存活期才好断言。 */
const NOW = Date.parse('2026-11-25T00:08:10.000000+08:00');

test('Magpie trace becomes a routing stage with agents, models and hops', () => {
  const trace = toRoutingTrace([
    route({ seq: 1 }),
    route({ seq: 2, provider: 'siliconflow', served: 'deepseek-ai/DeepSeek-V4.1-Flash', order: [{ name: 'SiliconFlow', provider: 'siliconflow' }] }),
    route({ seq: 3, agent: 'codex', provider: 'codex', served: 'gpt-5.1-codex', order: [{ name: 'Codex', provider: 'codex' }] }),
  ], new Map([['claude', 'Claude Code'], ['codex', 'Codex']]), NOW);

  // 左列和右列都按"最近出现的排前面"。
  assert.deepEqual(trace.agents, [{ id: 'codex', name: 'Codex' }, { id: 'claude', name: 'Claude Code' }]);
  assert.deepEqual(trace.targets.map(({ name, provider }) => ({ name, provider })), [
    { name: 'gpt-5.1-codex', provider: 'Codex' },
    { name: 'DeepSeek-V4.1-Flash', provider: 'SiliconFlow' },
    { name: 'MiniMax-M3.1-Flash', provider: 'MiniMax (China)' },
  ]);
  assert.deepEqual(trace.hops.map(({ id, seq }) => ({ id, seq })), [
    { id: 'hop-1', seq: 1 }, { id: 'hop-2', seq: 2 }, { id: 'hop-3', seq: 3 },
  ]);
  // 每个 hop 的目标都必须能在右列找到。
  const targetIds = new Set(trace.targets.map(({ id }) => id));
  assert.ok(trace.hops.every(({ target }) => targetIds.has(target)));
});

test('the routing manifest ships one tile that refreshes every five seconds', () => {
  const trace = toRoutingTrace([route()], new Map([['claude', 'Claude Code']]), NOW);
  const manifest = magpieRoutingManifest(trace);
  assert.equal(manifest.refreshMs, 5_000);
  assert.deepEqual(manifest.tiles.map(({ id }) => id), ['magpie:routing']);
  const tile = manifest.tiles[0];
  assert.deepEqual(tile.span, { columns: 4, rows: 2 });
  assert.ok(tile.content.block === 'routing');
  assert.equal(tile.content.title, '实时路由');
  assert.equal(tile.content.agents[0].name, 'Claude Code');
  assert.equal(tile.content.hops.length, 1);
  assert.equal(magpieRouting.cacheMs, 0);
});

test('a model that stopped being used leaves the stage', () => {
  const stale = route({
    seq: 1, time: '2026-11-25T00:06:00.000000+08:00', provider: 'siliconflow',
    served: 'deepseek-ai/DeepSeek-V4.1-Flash', order: [{ name: 'SiliconFlow', provider: 'siliconflow' }],
  });
  const fresh = route({ seq: 2, time: '2026-11-25T00:08:08.000000+08:00' });
  const trace = toRoutingTrace([stale, fresh], new Map([['claude', 'Claude Code']]), NOW);
  // 过期模型不再占位，磁贴上只剩还在用的那个。
  assert.deepEqual(trace.targets.map(({ name }) => name), ['MiniMax-M3.1-Flash']);
  assert.equal(trace.hops.length, 1);
});

test('an idle gateway keeps the last routing on the stage', () => {
  const idle = route({ seq: 1, time: '2026-11-25T00:00:00.000000+08:00' });
  const trace = toRoutingTrace([idle], new Map([['claude', 'Claude Code']]), NOW);
  // 一条都不在活跃期里时，画面不至于空掉：留着最后一次路由。
  assert.equal(trace.agents.length, 1);
  assert.equal(trace.targets.length, 1);
  assert.equal(trace.hops.length, 1);
});

test('one request counts once, though the trace records it twice', () => {
  // 请求开始时一条（还在飞），结束时一条——磁砖上只该有一次路由。
  const started = route({
    seq: 10, time: '2026-11-25T00:08:05.000000+08:00', status: undefined, ms: undefined,
    done: false, served: undefined, model: 'minimax-cn/MiniMax-M3.1-Flash',
  });
  const finished = route({ seq: 11, time: '2026-11-25T00:08:05.000000+08:00' });
  const trace = toRoutingTrace([started, finished], new Map([['claude', 'Claude Code']]), NOW);
  assert.equal(trace.hops.length, 1);
  // 序号取开始那次的：鸟在请求发出的那一刻就飞；状态和耗时取结束那次的。
  assert.equal(trace.hops[0].seq, 10);
  assert.equal(trace.hops[0].status, 200);
  assert.equal(trace.hops[0].ms, 6771);
});

test('a request still in flight shows the model Magpie already picked', () => {
  // 请求还在飞：served 还没有，model 是"group"这种占位。
  // 账号那一行已经写着它选中的模型——磁砖上立刻就该是它。
  const inflight = route({
    seq: 5, time: '2026-11-25T00:08:09.000000+08:00', served: undefined, model: 'group',
    status: undefined, ms: undefined, done: false,
    order: [{ name: 'MiniMax (China)', provider: 'minimax-cn', model: 'MiniMax-M3.1-Flash' }],
  });
  const trace = toRoutingTrace([inflight], new Map([['claude', 'Claude Code']]), NOW);
  assert.deepEqual(trace.targets.map(({ id, name }) => ({ id, name })), [
    { id: 'minimax-cn:MiniMax-M3.1-Flash', name: 'MiniMax-M3.1-Flash' },
  ]);
  // 请求跑完之后节点还是同一个，不会先冒出"group"再换人。
  const finished = route({
    seq: 6, time: '2026-11-25T00:08:09.000000+08:00', served: 'MiniMax-M3.1-Flash', status: 200,
    order: [{ name: 'MiniMax (China)', provider: 'minimax-cn', model: 'MiniMax-M3.1-Flash' }],
  });
  const both = toRoutingTrace([inflight, finished], new Map([['claude', 'Claude Code']]), NOW);
  assert.deepEqual(both.targets.map(({ id }) => id), ['minimax-cn:MiniMax-M3.1-Flash']);
  // 还是那一次请求——合成一条，不是两条。
  assert.equal(both.hops.length, 1);
});

test('the manifest parser keeps well-formed routing blocks and drops broken ones', () => {
  const block = {
    block: 'routing', title: '实时路由', source: 'Magpie',
    agents: [{ id: 'claude', name: 'Claude Code' }],
    targets: [{ id: 'minimax-cn:MiniMax-M3.1-Flash', name: 'MiniMax-M3.1-Flash', provider: 'MiniMax (China)' }],
    hops: [{ id: 'hop-1', seq: 1, agent: 'claude', target: 'minimax-cn:MiniMax-M3.1-Flash', status: 200, ms: 1200, at: '2026-11-25T00:00:00Z' }],
    totals: { requests: 12, errors: 1, rerouted: 0 },
  };
  const parsed = parseManifest({ version: 1, tiles: [{ id: 'routing', span: { columns: 4, rows: 2 }, content: block }] });
  assert.equal(parsed?.tiles.length, 1);
  const content = parsed?.tiles[0].content;
  assert.ok(content?.block === 'routing');
  assert.deepEqual(content.totals, { requests: 12, errors: 1, rerouted: 0 });

  // 指向未知节点的 hop 会被丢掉；没有节点就没有舞台。
  const orphan = parseManifest({ version: 1, tiles: [{ id: 'routing', span: { columns: 4, rows: 2 }, content: { ...block, hops: [{ ...block.hops[0], target: 'nope' }] } }] });
  assert.deepEqual(orphan?.tiles[0].content.block === 'routing' ? orphan.tiles[0].content.hops : null, []);
  const empty = parseManifest({ version: 1, tiles: [{ id: 'routing', span: { columns: 4, rows: 2 }, content: { ...block, agents: [] } }] });
  assert.equal(empty?.tiles.length, 0);
});

test('Magpie 自己发的请求（记忆、后台任务）不进左列', () => {
  // 记忆服务挂着 Magpie 的内部会话，没有客户端 session。
  const internal = route({ seq: 2, agent: 'memory', conv: 'magpie-3e6e62f7df7e3702af38da17' });
  const client = route({ seq: 1, session: 'c4407166-04b8-4d92-b27c-cb82074c2a1a' });
  const trace = toRoutingTrace([internal, client], new Map([['claude', 'Claude Code']]), NOW);
  // 左列只留客户端：Magpie 的记忆作业不是"谁在跟 Magpie 说话"。
  assert.deepEqual(trace.agents.map(({ id }) => id), ['claude']);
  assert.ok(trace.hops.every((hop) => hop.agent !== 'memory'));
});

test('the shipped wall registers the routing stage as its own source', () => {
  const config = resolveDashboardConfig(JSON.parse(readFileSync(process.env.METRO_TEST_DASHBOARD_CONFIG ?? 'dashboard.config.json', 'utf8')));
  const source = config.sources.find(({ id }) => id === 'routing');
  assert.ok(source, 'the routing source is registered');
  assert.deepEqual(source.plugins, ['magpie-routing']);
  assert.equal(source.mode, 'page');
  // 路由舞台排在额度墙之前——它是实时的那一块，先让人看见。
  assert.deepEqual(config.sources.map(({ id }) => id), ['routing', 'codex-quota', 'quota', 'google-argon', 'kimi-quota', 'minimax-quota', 'clock', 'weather', 'github', 'photos-example']);
});

test('an agent name maps to an icon, unknown ones fall back to a terminal', () => {
  // 按 id 认：显示名随时会改，id 不会。
  assert.equal(agentGlyph('claude', 'Claude Code'), AGENT_GLYPHS.claude);
  assert.equal(agentGlyph('kimi', 'Kimi Code'), AGENT_GLYPHS.kimi);
  // 显示名也能认：有些来源只给名字。
  assert.equal(agentGlyph('agent-7', 'Claude Code'), AGENT_GLYPHS['claude code']);
  // 大小写和空格不算事。
  assert.equal(agentGlyph('Codex', 'Codex'), AGENT_GLYPHS.codex);
  // 认不出来的给通用图标，不能空着。
  assert.equal(agentGlyph('unknown-agent', 'Who Knows'), 'terminal');
});

test('a model name gets a short label, the vendor line stays', () => {
  // 厂商下面已经有一行了，模型名里重复的那段去掉。
  assert.equal(modelLabel('MiniMax-M3.1-Flash', 'MiniMax (China)'), MODEL_LABELS['minimax-m3.1-flash']);
  // 写死的短名优先。
  assert.equal(modelLabel('gpt-5.1-codex', 'Codex'), MODEL_LABELS['gpt-5.1-codex']);
  // 短横线换成空格，家族名按约定写法。
  assert.equal(modelLabel('gemini-4-neon', 'Local session'), 'Gemini 4 Neon');
  assert.equal(modelLabel('flash', 'QwenWork'), 'Flash');
  // 厂商名不是模型名的开头就什么都不动。
  assert.equal(modelLabel('DeepSeek-V4.1-Flash', 'SiliconFlow'), 'DeepSeek V4.1 Flash');
  // 去掉前缀后剩下的不像型号（没有数字），就整条留着。
  assert.equal(modelLabel('kimi-for-coding', 'Kimi Code (China)'), MODEL_LABELS['kimi-for-coding']);
  // 空名字不炸。
  assert.equal(modelLabel('', 'QwenWork'), '');
});
