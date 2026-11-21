# Metro — Windows Phone 开始屏幕组件库

`src/components/metro/` 是一套可整体抽出去独立发版的 WP Start 屏幕组件。
它**只依赖 react 和 lucide-react**，不 import 任何 `@/lib`、`@/app` 或业务代码
（这是硬约束，抽包时整目录拷走即可）。样式在 `metro.css`，主题只通过 CSS 变量传入：
`--accent`、`--accent-secondary`、`--motion-out`、`--ink`、`--muted`（均有回退值）。

## 分层约定

- **库层（本目录）**：磁贴外壳、网格、动效、编辑模式、通知、进度——所有"Windows Phone 的东西"。
- **应用层（`src/components`、`src/lib/dashboard`）**：把业务数据映射成 `MetroEntry[]`，
  并用 render 函数决定每块磁贴里放什么内容。内容组件（额度卡、趋势图）留在应用层，
  通用数值磁贴直接用库里的 `MetroStat`。

## 公开 API（`src/components/metro/index.ts`）

| 导出 | 作用 |
| --- | --- |
| `MetroStart` | 开始屏幕编排器：视差背景、级联入场、长按/右键编辑模式、拖拽重排 + FLIP、尺寸选择器、底部"更多"箭头、回页重播。props：`entries` / `storageKey` / `packing` / `title` / `paused` / `status` / `empty` / `children(entry, order)` |
| `Tile`、`TileGrid`、`TileCluster` | 磁贴外壳与网格；`Tile` 接 `span`/`tone`/`order`/`id`（编辑模式按 `id` 寻址） |
| `MetroStat` | 通用数值磁贴内容（图标型或大数字型，可带第二翻面），传数据即显示 |
| `FlipFaces`、`SlideFaces` | 翻面 / 滚动双面动效，`pace` 控制各自节奏 |
| `TileGlyph`、`tileSizes`、`tileTones`、`isSameSpan` | 图标注册表、尺寸/色相预设、span 比较 |
| `EditAppBar`、`ToastStack`、`WpProgress`、`StartBackdrop` | 编辑应用栏、通知横幅、五点进度、视差背景（`MetroStart` 已内置后两者，也可单独用） |
| `useMetroLayout`、`applyLayout`、`moveId`、`loadSaved` | 排列持久化（顺序 + 尺寸，localStorage 按键隔离，尺寸覆盖必须是该磁贴 `sizeOptions` 里有的） |
| `ToastEvent` 等类型 | 通知/条目/尺寸的词汇表 |

## 尺寸与动效的适配（对齐 WP 开发文档的三套磁贴模板）

`tileSizes`：`small`(1×1)、`square`(2×2)、`tall`(2×4)、`wide`(4×2)、`large`(4×4)、`xl`(6×4)。
超出当前列数自动收窄。真机规则照搬：

| 场景 / 尺寸 | 动效 | 库内实现 |
| --- | --- | --- |
| 小砖（Iconic 模板） | 静态值 + 计数徽标；徽标变化时弹跳（真机 iconic 计数更新会弹） | `MetroStat variant="iconic"` + `.tile-badge` 的 `badge-pop`（内容方按值 re-key 触发） |
| 中 / 宽 / 高 / 大（Flip 模板） | 绕横轴 180° 翻到背面，各磁贴节奏错开 | `FlipFaces`（配 `pace`） |
| 宽 / 大的信息流（Cycle 模板） | 垂直滚动轮换两面（真机 cycle 的 peek 滑动） | `SlideFaces` |
| 任意尺寸改尺寸 | 弹性形变穿过新尺寸（squash & stretch + 回弹） | `MetroStart` 改尺寸时的 scale FLIP |
| 拖拽拿起 / 落位 | 拿起弹起、落位回弹 | `MetroStart` 的 pick-up pop / 落位 bounce |
| 入场 / 回页 | 级联旋转入场（按 `order` 错峰） | `Tile` 的 `--tile-delay` + `start-tile-in` |
| 底部"更多"箭头 | 呼吸浮动 | `more-bob` |
| 通知 / 应用栏 | 顶部滑入横幅、底部滑出应用栏 | `ToastStack` / `EditAppBar` |

全部动效尊重系统的减少动态设置。

## 最小用法

```tsx
import { MetroStart, MetroStat, Tile, tileSizes, tileTones, type MetroEntry } from '@/components/metro';

const entries: MetroEntry[] = data.map((item) => ({
  id: item.id,                                  // 跨刷新稳定
  span: tileSizes.wide,
  sizeOptions: [                                // 尺寸选择器只提供这些
    { id: 'square', label: '中', span: tileSizes.square },
    { id: 'wide', label: '宽', span: tileSizes.wide },
  ],
}));

<MetroStart entries={entries} title="仪表盘" storageKey="myapp.start.layout.v1">
  {(entry, order) => (
    <Tile key={entry.id} id={entry.id} order={order} tone={tileTones[order % tileTones.length]}>
      <MetroStat stat={{ title: entry.id, primary: { value: '42', unit: '次', icon: 'gauge' } }} />
    </Tile>
  )}
</MetroStart>
```

新数据源接入时：数据 → `entries`（id + 尺寸 + 可选尺寸档位），内容要么用 `MetroStat`
这类现成预设，要么像 `AccountCard`/`TrendPanel` 那样用 `Tile` + `FlipFaces` 组合——
不用再写任何网格、编辑模式或动效代码。

## 抽成独立包的路径

1. 本目录拷到新仓库，`package.json` 声明 peerDependencies：`react`、`react-dom`、`lucide-react`；
2. `metro.css` 作为包样式入口（无 Tailwind 依赖，`.sr-only` 已自带）；
3. 无需改任何 import——目录内不存在 `@/` 引用（可用 `grep -r "@/" src/components/metro` 验证）；
4. 中途的可配置项（应用栏文案等）到时候再参数化，DOM 结构保持不变。
