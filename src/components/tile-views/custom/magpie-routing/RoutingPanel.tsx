'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { TileGlyph } from '@/components/metro';
import type { ContentBlock } from '@/lib/protocol/manifest';
import { agentGlyph } from './agentGlyphs';
import { AGENT_GLYPH_ICONS } from './agentGlyphIcons';
import { modelLabel } from './modelLabels';

type RoutingBlock = Extract<ContentBlock, { block: 'routing' }>;

type Box = { left: number; right: number; top: number; bottom: number; midY: number; cx: number; offsetLeft: number; offsetTop: number };
type Point = { x: number; y: number };
type Segment = { p0: Point; c1: Point; c2: Point; p3: Point };
type Boxes = { agents: Map<string, Box>; targets: Map<string, Box>; hub: Box | null };
type Node = { id: string; name: string; provider?: string };
type Retired = Node & { side: 'agent' | 'target' };

/** 每个 agent 一条色相：取磁贴色板里偏亮的一组，避开代表失败的红。 */
const HUES = ['#ffd166', '#ff9e9e', '#b6f06a', '#d6b8ff', '#ff9f5c', '#8ce0d6'] as const;

/** 一次请求飞过去多久，答案飞回来多久，中间留一点"模型正在思考"的空档。 */
const REQUEST_MS = 1_700;
const RESPONSE_MS = 1_300;
const RESPONSE_GAP = 280;
/** 同一时刻最多几只鸟在天上。 */
const MAX_FLIGHTS = 8;
/** 鸟不贴着节点飞，离节点留一点空隙。 */
const FLIGHT_GAP = 16;
/** 节点退场时的淡出时长：先淡出，再从墙上摘掉。 */
const RETIRE_MS = 620;

const hueFor = (id: string) => {
  let hash = 0;
  for (const char of id) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0;
  return HUES[hash % HUES.length];
};

const cubic = (segment: Segment, t: number): Point => {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return {
    x: a * segment.p0.x + b * segment.c1.x + c * segment.c2.x + d * segment.p3.x,
    y: a * segment.p0.y + b * segment.c1.y + c * segment.c2.y + d * segment.p3.y,
  };
};

const reverse = (segment: Segment): Segment => ({
  p0: segment.p3, c1: segment.c2, c2: segment.c1, p3: segment.p0,
});

/** Both static wires and moving birds follow the layout's flow axis. */
function routeSegment(from: Box, to: Box, vertical: boolean, inset = 0, fromCenter = false, toCenter = false): Segment {
  if (vertical) {
    const start = fromCenter ? from.midY : from.bottom + inset;
    const end = toCenter ? to.midY : to.top - inset;
    const mid = (start + end) / 2;
    return { p0: { x: from.cx, y: start }, c1: { x: from.cx, y: mid }, c2: { x: to.cx, y: mid }, p3: { x: to.cx, y: end } };
  }
  const start = fromCenter ? from.cx : from.right + inset;
  const end = toCenter ? to.cx : to.left - inset;
  const mid = (start + end) / 2;
  return { p0: { x: start, y: from.midY }, c1: { x: mid, y: from.midY }, c2: { x: mid, y: to.midY }, p3: { x: end, y: to.midY } };
}

function wirePath(from: Box, to: Box, vertical: boolean) {
  const { p0, c1, c2, p3 } = routeSegment(from, to, vertical);
  return `M ${p0.x} ${p0.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p3.x} ${p3.y}`;
}

const easeInOut = (t: number) => (t < .5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);

type Flight = {
  key: string;
  agent: string;
  target: string;
  kind: 'request' | 'response';
  start: number;
  duration: number;
};

const emptyBoxes: Boxes = { agents: new Map(), targets: new Map(), hub: null };

/**
 * The `routing` content block: a live stage where a bird flies from the agent
 * that asked, through the Magpie hub, to the model that answered — and back.
 *
 * 这块砖一直工作：不接受暂停，也没有暂停按钮。
 */
export default function RoutingPanel({ spec }: { spec: RoutingBlock }) {
  const { title, source, agents, targets, hops } = spec;
  const stageRef = useRef<HTMLDivElement>(null);
  const hubRef = useRef<HTMLDivElement>(null);
  const agentRefs = useRef(new Map<string, HTMLDivElement>());
  // 图标是电线落下的位置：线贴着图标飞，不贴着下面的名字。
  const agentAnchors = useRef(new Map<string, HTMLSpanElement>());
  const targetRefs = useRef(new Map<string, HTMLDivElement>());
  const birdRefs = useRef(new Map<string, HTMLDivElement>());
  const boxesRef = useRef<Boxes>(emptyBoxes);
  const sizeRef = useRef({ width: 0, height: 0 });
  const [boxes, setBoxes] = useState<Boxes>(emptyBoxes);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  // 磁贴太小就只留骨架：图标、磁线和标题。
  const vertical = stageSize.height > stageSize.width;
  const brief = stageSize.width > 0 && (stageSize.width < 460 || stageSize.height < 190);

  const clockRef = useRef(0);
  const flightsRef = useRef<Flight[]>([]);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [reduced, setReduced] = useState(false);
  // 退场的节点：数据里没有了，先留着淡出，再摘掉。
  const [retired, setRetired] = useState<Retired[]>([]);
  const prevNodesRef = useRef<{ agents: Node[]; targets: Node[] }>({ agents: [], targets: [] });
  const timersRef = useRef<number[]>([]);

  // 正在淡出的节点继续占位，等淡完再摘；又回来的节点不再算退场。
  const agentRows = useMemo<Node[]>(() => {
    const active = agents.map((agent) => ({ id: agent.id, name: agent.name }));
    const fading = retired.filter((node) => node.side === 'agent' && !active.some((item) => item.id === node.id));
    return [...active, ...fading];
  }, [agents, retired]);
  const targetRows = useMemo<Node[]>(() => {
    const active = targets.map((target) => ({ id: target.id, name: target.name, provider: target.provider }));
    const fading = retired.filter((node) => node.side === 'target' && !active.some((item) => item.id === node.id));
    return [...active, ...fading];
  }, [targets, retired]);
  const retiredIds = useMemo(() => new Set(retired.map((node) => node.id)), [retired]);

  /**
   * 名字太长就把它缩进列宽里：磁贴上不留省略号，路由了谁要一眼看清。
   * 先还原再量：磁贴变大后名字要能长回去。
   */
  const fitNames = useCallback(() => {
    const names: HTMLElement[] = [];
    for (const refs of [agentRefs.current, targetRefs.current]) {
      for (const element of refs.values()) {
        const name = element.querySelector<HTMLElement>('.routing-node-name');
        if (name) names.push(name);
      }
    }
    for (const name of names) name.style.fontSize = '';
    for (const name of names) {
      const available = name.clientWidth;
      const needed = name.scrollWidth;
      if (!available || needed <= available) continue;
      const current = Number.parseFloat(getComputedStyle(name).fontSize);
      if (!Number.isFinite(current)) continue;
      name.style.fontSize = `${Math.max(12, current * (available / needed) - .5)}px`;
    }
  }, []);

  // 测量各节点在舞台里的位置，电线和小鸟都按这些坐标走。
  // 用 offset 而不是 getBoundingClientRect：磁贴入场时带缩放变换，
  // 变换过的矩形会让电线短一大截。
  const measure = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const size = { width: stage.offsetWidth, height: stage.offsetHeight };
    sizeRef.current = size;
    setStageSize(size);
    // 先把名字收进列里，再量位置：字号变了盒子也会跟着变。
    fitNames();
    const read = (element: HTMLElement | null | undefined): Box | null => {
      if (!element) return null;
      let x = 0;
      let y = 0;
      let node: HTMLElement | null = element;
      while (node && node !== stage) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      if (!node) return null;
      const width = element.offsetWidth;
      const height = element.offsetHeight;
      return {
        left: x, right: x + width, top: y, bottom: y + height,
        midY: y + height / 2, cx: x + width / 2,
        offsetLeft: element.offsetLeft, offsetTop: element.offsetTop,
      };
    };
    const pick = (refs: Map<string, HTMLElement>) => {
      const found = new Map<string, Box>();
      for (const [id, element] of refs) {
        const box = read(element);
        if (box) found.set(id, box);
      }
      return found;
    };
    const next: Boxes = { agents: pick(agentAnchors.current), targets: pick(targetRefs.current), hub: read(hubRef.current) };
    boxesRef.current = next;
    setBoxes(next);
  }, [fitNames]);

  // 节点换了就重新量一次位置（退场淡出的节点也算，它们还在墙上占位）。
  const nodeKey = `${agentRows.map(({ id }) => id).join('|')}//${targetRows.map(({ id }) => id).join('|')}`;
  useLayoutEffect(() => { measure(); }, [measure, nodeKey, brief, vertical]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const observer = new ResizeObserver(() => measure());
    observer.observe(stage);
    window.addEventListener('orientationchange', measure);
    return () => { observer.disconnect(); window.removeEventListener('orientationchange', measure); };
  }, [measure]);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // 节点退场：数据里不再出现的 agent / 模型，先淡出，再从墙上摘掉。
  useEffect(() => {
    const gone: Retired[] = [];
    for (const node of prevNodesRef.current.agents) {
      if (!agents.some((agent) => agent.id === node.id)) gone.push({ ...node, side: 'agent' });
    }
    for (const node of prevNodesRef.current.targets) {
      if (!targets.some((target) => target.id === node.id)) gone.push({ ...node, side: 'target' });
    }
    prevNodesRef.current = {
      agents: agents.map((agent) => ({ id: agent.id, name: agent.name })),
      targets: targets.map((target) => ({ id: target.id, name: target.name, provider: target.provider })),
    };
    if (!gone.length) return;
    const enter = window.setTimeout(() => {
      setRetired((current) => [...current, ...gone.filter((node) => !current.some((kept) => kept.id === node.id && kept.side === node.side))]);
      const drop = window.setTimeout(() => {
        setRetired((current) => current.filter((kept) => !gone.some((node) => node.id === kept.id && node.side === kept.side)));
      }, RETIRE_MS);
      timersRef.current.push(drop);
    }, 0);
    timersRef.current.push(enter);
  }, [agents, targets]);

  useEffect(() => () => {
    for (const timer of timersRef.current) window.clearTimeout(timer);
  }, []);

  // 新的一次路由 = 一次新的飞行。第一批数据只用来铺线，不放鸟。
  const seenRef = useRef(new Set<string>());
  const maxSeqRef = useRef<number | null>(null);
  const primedRef = useRef(false);
  useEffect(() => {
    if (reduced) return;
    if (!primedRef.current) {
      if (!hops.length) return;
      primedRef.current = true;
      const seqs = hops.flatMap(({ seq }) => (typeof seq === 'number' ? [seq] : []));
      if (seqs.length) maxSeqRef.current = Math.max(...seqs);
      for (const hop of hops) seenRef.current.add(hop.id);
      return;
    }
    const fresh = hops.filter((hop) => (typeof hop.seq === 'number'
      ? hop.seq > (maxSeqRef.current ?? -Infinity)
      : !seenRef.current.has(hop.id)));
    if (!fresh.length) return;
    for (const hop of hops) seenRef.current.add(hop.id);
    const seqs = hops.flatMap(({ seq }) => (typeof seq === 'number' ? [seq] : []));
    if (seqs.length) maxSeqRef.current = Math.max(maxSeqRef.current ?? -Infinity, ...seqs);

    const known = new Set([...agents.map(({ id }) => id), ...targets.map(({ id }) => id)]);
    const queue = fresh.filter(({ agent, target }) => known.has(agent) && known.has(target)).slice(-3);
    if (!queue.length) return;
    const created = queue.flatMap((hop, index): Flight[] => {
      const start = clockRef.current + index * 240;
      return [
        { key: `${hop.id}-out`, agent: hop.agent, target: hop.target, kind: 'request', start, duration: REQUEST_MS },
        { key: `${hop.id}-back`, agent: hop.agent, target: hop.target, kind: 'response', start: start + REQUEST_MS + RESPONSE_GAP, duration: RESPONSE_MS },
      ];
    });
    const next = [...flightsRef.current, ...created].slice(-MAX_FLIGHTS);
    flightsRef.current = next;
    setFlights(next);
  }, [hops, agents, targets, reduced]);

  // 文字换行、字体加载、磁贴改尺寸都会让节点挪位；位置对不上就重新量一次。
  const geometryChanged = useCallback(() => {
    const stale = (refs: Map<string, HTMLElement>, boxes: Map<string, Box>) => {
      for (const [id, element] of refs) {
        const box = boxes.get(id);
        if (!box) return true;
        if (element.offsetWidth !== box.right - box.left || element.offsetHeight !== box.bottom - box.top) return true;
        if (element.offsetLeft !== box.offsetLeft || element.offsetTop !== box.offsetTop) return true;
      }
      return false;
    };
    return stale(agentAnchors.current, boxesRef.current.agents)
      || stale(targetRefs.current, boxesRef.current.targets)
      || (() => {
        const hub = hubRef.current;
        const box = boxesRef.current.hub;
        if (!hub || !box) return Boolean(hub) !== Boolean(box);
        return hub.offsetWidth !== box.right - box.left || hub.offsetHeight !== box.bottom - box.top;
      })();
  }, []);

  // 小鸟沿着电线飞：每一帧自己算位置。
  useEffect(() => {
    if (reduced) return;
    let raf = 0;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const delta = Math.min(120, now - last);
      last = now;
      // 舞台尺寸变了就重新量一次：磁贴入场、改尺寸、旋屏都会改布局。
      const stage = stageRef.current;
      if (stage && (stage.offsetWidth !== sizeRef.current.width || stage.offsetHeight !== sizeRef.current.height)) measure();
      else if (geometryChanged()) measure();
      clockRef.current += delta;
      const finished: string[] = [];
      for (const flight of flightsRef.current) {
        const element = birdRefs.current.get(flight.key);
        if (!element) continue;
        const elapsed = clockRef.current - flight.start;
        if (elapsed < 0) { element.style.opacity = '0'; continue; }
        if (elapsed > flight.duration) { element.style.opacity = '0'; finished.push(flight.key); continue; }
        const place = placeBird(boxesRef.current, flight, elapsed / flight.duration, vertical);
        if (!place) { element.style.opacity = '0'; continue; }
        element.style.opacity = '1';
        element.style.transform = `translate3d(${place.x}px, ${place.y}px, 0) rotate(${place.angle}deg) scaleX(${place.mirror}) translate(-50%, -50%)`;
      }
      if (finished.length) {
        const next = flightsRef.current.filter((flight) => !finished.includes(flight.key));
        flightsRef.current = next;
        setFlights(next);
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reduced, measure, geometryChanged, vertical]);

  const lastAgentFor = useMemo(() => {
    const map = new Map<string, string>();
    for (const hop of hops) map.set(hop.target, hop.agent);
    return map;
  }, [hops]);

  const wires = useMemo(() => {
    const hub = boxes.hub;
    if (!hub) return [];
    const inFlight = flights.filter((flight) => flight.kind === 'request').at(-1);
    const livePair = inFlight ? { agent: inFlight.agent, target: inFlight.target } : undefined;
    const list: { key: string; d: string; hue: string; live: boolean; retired: boolean }[] = [];
    for (const node of agentRows) {
      const box = boxes.agents.get(node.id);
      if (!box) continue;
      list.push({
        key: `agent-${node.id}`,
        d: wirePath(box, hub, vertical),
        hue: hueFor(node.id),
        live: livePair?.agent === node.id,
        retired: retiredIds.has(node.id),
      });
    }
    for (const node of targetRows) {
      const box = boxes.targets.get(node.id);
      if (!box) continue;
      const owner = lastAgentFor.get(node.id);
      const live = livePair?.target === node.id;
      list.push({
        key: `target-${node.id}`,
        d: wirePath(hub, box, vertical),
        // 飞起来的那条线跟着这只鸟的 agent 走。
        hue: live ? hueFor(livePair.agent) : owner ? hueFor(owner) : '#ffffff',
        live,
        retired: retiredIds.has(node.id),
      });
    }
    return list;
  }, [boxes, agentRows, targetRows, retiredIds, lastAgentFor, flights, vertical]);

  return (
    <section className="tile-view routing-content" aria-label={`${source} · ${title}`} data-brief={brief || undefined}>
      <div className="routing-stage" data-flow={vertical ? 'vertical' : 'horizontal'} ref={stageRef}>
        <svg className="routing-wires" aria-hidden="true" focusable="false">
          {wires.map((wire) => (
            <path key={wire.key} className="routing-wire" d={wire.d}
              style={{ '--wire-hue': wire.hue } as React.CSSProperties}
              data-live={wire.live || undefined} data-retired={wire.retired || undefined} />
          ))}
        </svg>
        <div className="routing-column routing-agents" data-many={agentRows.length > 2 || undefined}>
          {agentRows.map((node) => {
            const Glyph = AGENT_GLYPH_ICONS[agentGlyph(node.id, node.name)];
            return (
              <div key={node.id} className="routing-node routing-agent" ref={(element) => { if (element) agentRefs.current.set(node.id, element); else agentRefs.current.delete(node.id); }}
                data-retired={retiredIds.has(node.id) || undefined}
                style={{ '--routing-hue': hueFor(node.id) } as React.CSSProperties}>
                <span className="routing-agent-glyph" role="img" aria-label={node.name} title={node.name}
                  ref={(element) => { if (element) agentAnchors.current.set(node.id, element); else agentAnchors.current.delete(node.id); }}>
                  <Glyph aria-hidden="true" />
                </span>
                {!brief && <span className="routing-node-name routing-agent-name" title={node.name}>{node.name}</span>}
              </div>
            );
          })}
        </div>
        <div className="routing-hub" ref={hubRef}>
          <TileGlyph icon="bird" className="tile-glyph" />
          <span className="routing-hub-label">Magpie</span>
        </div>
        <div className="routing-column routing-targets">
          {targetRows.map((node) => (
            <div key={node.id} className="routing-node routing-target" ref={(element) => { if (element) targetRefs.current.set(node.id, element); else targetRefs.current.delete(node.id); }}
              data-retired={retiredIds.has(node.id) || undefined}
              style={{ '--routing-hue': hueFor(lastAgentFor.get(node.id) ?? node.id) } as React.CSSProperties}>
              <span className="routing-node-name" title={`${node.name} · ${node.provider ?? ''}`}>{modelLabel(node.name, node.provider)}</span>
              {node.provider && !brief && <span className="routing-node-meta">{node.provider}</span>}
            </div>
          ))}
        </div>
        <div className="routing-sky" aria-hidden="true">
          {flights.map((flight) => (
            <div key={flight.key} className="routing-bird" data-kind={flight.kind}
              ref={(element) => { if (element) birdRefs.current.set(flight.key, element); else birdRefs.current.delete(flight.key); }}
              style={{ '--routing-hue': hueFor(flight.agent), opacity: 0 } as React.CSSProperties}>
              <Bird />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Where the bird is at this moment, and which way it faces. */
function placeBird(boxes: Boxes, flight: Flight, progress: number, vertical: boolean) {
  const agent = boxes.agents.get(flight.agent);
  const target = boxes.targets.get(flight.target);
  const hub = boxes.hub;
  if (!agent || !target || !hub) return null;
  const segments = [routeSegment(agent, hub, vertical, FLIGHT_GAP, false, true), routeSegment(hub, target, vertical, FLIGHT_GAP, true)];
  const ordered = flight.kind === 'request' ? segments : [...segments].reverse().map(reverse);
  const lengths = ordered.map((segment) => Math.hypot(segment.p3.x - segment.p0.x, segment.p3.y - segment.p0.y));
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  let distance = easeInOut(Math.max(0, Math.min(1, progress))) * total;
  let segment = ordered[0];
  let local = 0;
  for (let index = 0; index < ordered.length; index += 1) {
    if (distance <= lengths[index] || index === ordered.length - 1) {
      segment = ordered[index];
      local = lengths[index] ? distance / lengths[index] : 0;
      break;
    }
    distance -= lengths[index];
  }
  const point = cubic(segment, local);
  const ahead = cubic(segment, Math.min(1, local + .02));
  const angle = Math.atan2(ahead.y - point.y, ahead.x - point.x) * 180 / Math.PI;
  // 鸟画成朝右飞；朝左时先镜像再转身，才不会倒着飞。
  const mirror = angle > 90 || angle < -90;
  return { x: point.x, y: point.y, angle: mirror ? angle + (angle > 0 ? -180 : 180) : angle, mirror: mirror ? -1 : 1 };
}

/** The bird: a small magpie with two wings that beat while it flies. */
function Bird() {
  return (
    <svg viewBox="0 0 40 24" className="routing-bird-art" aria-hidden="true" focusable="false">
      <path className="bird-tail" d="M12.5 11.4 2 6.4c.7 2.7 1.8 4.8 3.3 6.3L2 16.6c4.5-1.5 7.6-2.9 10.5-4.1Z" />
      <ellipse className="bird-body" cx="19" cy="13" rx="10" ry="5.4" />
      <circle className="bird-head" cx="28.4" cy="9.6" r="4.3" />
      <path className="bird-beak" d="M31.8 8.3 36.6 9.8l-4.6 1.5Z" />
      <circle className="bird-eye" cx="29.4" cy="8.5" r=".85" />
      <path className="bird-wing bird-wing-far" d="M12.6 11.4c3.8-4 10.4-4.6 14.6-.6-3.4 3.4-10.8 3.8-14.6.6Z" />
      <path className="bird-wing" d="M15.4 13.8c3.1-3 8.7-3.3 12.2-.8-2.8 2.7-8.9 3.1-12.2.8Z" />
    </svg>
  );
}
