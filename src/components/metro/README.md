# Metro — Windows Phone 开始屏幕组件库

`src/components/metro/` 是一套可整体抽出去独立发版的 WP Start 屏幕组件。
它**只依赖 react 和 lucide-react**，不 import 任何 `@/lib`、`@/app` 或业务代码
（这是硬约束，抽包时整目录拷走即可）。样式在 `metro.css`，主题只通过 CSS 变量传入：
`--accent`、`--accent-secondary`、`--motion-out`、`--ink`、`--muted`（均有回退值）。

`.metro-tile` 按网格单元尺寸提供统一字号。`--tile-font-title` 用于磁贴名称和详情标题，`--tile-font-label` 用于周期、单位和说明，`--tile-font-meta` 用于来源与辅助信息。数值按主读数、并列读数、次要读数和小砖读数使用 `--tile-font-hero`、`--tile-font-value`、`--tile-font-secondary-value` 和 `--tile-font-compact-value`。

`.tile-caption-line` 让名称和来源共用基线，空间不足时把来源排到名称上方。`.tile-glyph` 使用主图标尺寸，模板可通过 `--glyph-size` 选用辅助或小砖图标尺寸。主网格和磁贴组共用随视口宽度变化的 4–7px 间距。

## 分层约定

- **库层（本目录）**：磁贴外壳、网格、动效、编辑模式、通知、进度——所有"Windows Phone 的东西"。
- **应用层（`src/components`、`src/lib/dashboard`）**：把业务数据映射成 `MetroEntry[]`，
  并用 render 函数决定每块磁贴里放什么内容。内容组件（额度卡、趋势图）留在应用层，
  通用数值磁贴直接用库里的 `MetroStat`。

## 公开 API（`src/components/metro/index.ts`）

| 导出 | 作用 |
| --- | --- |
| `MetroStart` | 开始屏幕编排器：视差背景、级联入场、长按/右键编辑模式、拖拽重排 + FLIP、尺寸选择器、随屏幕方向变化的“更多”箭头、回页重播。props：`entries` / `storageKey` / `packing` / `title` / `paused` / `status` / `empty` / `children(entry, order)` |
| `Tile`、`TileGrid`、`TileCluster` | 磁贴外壳与网格；`Tile` 接 `span`/`tone`/`order`/`id`；`wallpaper` 可覆盖是否透出可选壁纸（默认主题色磁贴开启） |
| `MetroStat` | 通用数值磁贴内容（图标型或大数字型，可带第二翻面），传数据即显示 |
| `MetroPhoto` | 全幅照片内容，小砖静态封面，中砖和宽砖可轮播。应用层提供已解析的图片路径和实际 `span` |
| `LiveValue` | 为读数保留同一个元素，显示值变化时播放 220 毫秒的局部过渡 |
| `FlipFaces`、`SlideFaces` | 翻面 / 滚动双面动效；`FlipFaces fullTile` 由两张等大的面负责上色，`SlideFaces pace` 可配置滚动周期 |
| `TileGlyph`、`tileSizes`、`tileTones`、`isSameSpan` | 图标注册表、尺寸/色相预设、span 比较 |
| `EditAppBar`、`ToastStack`、`WpProgress`、`StartBackdrop` | 编辑应用栏、通知横幅、五点进度、仅显示在兼容磁贴内的可选壁纸（`MetroStart` 内置 `StartBackdrop`） |
| `useMetroLayout`、`applyLayout`、`moveId`、`loadSaved` | 排列持久化（顺序 + 尺寸，localStorage 按键隔离，尺寸覆盖必须是该磁贴 `sizeOptions` 里有的） |
| `ToastEvent` 等类型 | 通知/条目/尺寸的词汇表 |

## 尺寸与动效的适配（对齐 WP 开发文档的三套磁贴模板）

`tileSizes`：`small`(1×1)、`square`(2×2)、`tall`(2×4)、`wide`(4×2)、`large`(4×4)、`xl`(6×4)。
单元格始终是正方形：竖屏用可用宽度、横屏用可用高度，扣掉三条间距后四等分，只有另一轴可滚动。尺寸以「列 × 行」表示，固定轴最多四格；窄于 580px 的竖屏优先使用可选的 `span.compact`。统计组里的小砖也用同一个格长。

大数值砖在横向空间足够时把图标放到读数旁边，空间紧凑时改为上下排列。统计小砖给读数单独留一行，图标与标签放在下方，标签最多显示两行。

| 场景 / 尺寸 | 动效 | 库内实现 |
| --- | --- | --- |
| 小砖和计数徽标 | 读数或可见计数变化时做短过渡 | `MetroStat variant="iconic"` 和 `LiveValue` |
| 中 / 宽 / 高 / 大（Flip 模板） | 每轮 18 秒，绕横轴翻转两次，每次 360ms，背面停留 4.5 秒 | `FlipFaces`；`Tile` 按 ID 错开起始时间 |
| 趋势简览 | 最新值和区间峰值垂直轮换 | `SlideFaces` |
| 照片小砖 | 静态显示封面，默认使用首张可用图片 | `MetroPhoto` |
| 照片中砖和宽砖 | 单图静态。多图每张显示约 8 秒，在裁切方向缓慢移动，随后用 250ms 淡入下一张 | `MetroPhoto` |
| 任意尺寸改尺寸 | 从原尺寸和位置过渡到新网格 | `MetroStart` 改尺寸时的 FLIP |
| 拖拽拿起 / 落位 | 轻微抬起，松手归位，无投影 | `MetroStart` 的拖放动效 |
| 入场 / 回页 | 级联旋转入场（按 `order` 错峰） | `Tile` 的 `--tile-delay` + `start-tile-in` |
| “更多”箭头 | 竖屏时提示下方磁贴，横屏时提示右侧磁贴 | `MetroStart` 单轴滚动与溢出提示 |
| 通知 / 应用栏 | 顶部滑入横幅、底部滑出应用栏 | `ToastStack` / `EditAppBar` |

暂停或进入编辑模式时，翻面砖显示完整正面，趋势砖显示第一帧，照片砖保留当前照片。若正处于换图淡入阶段，照片砖显示完整的下一张。滚出可视区域或页面隐藏时也会暂停照片动效。恢复播放后，翻面按各砖的起始时间重新错峰。

全部动效尊重系统的减少动态设置。样式与动效参照微软的 [Windows Phone 8.1 Live Tiles 实录](https://blogs.windows.com/devices/2014/09/23/making-live-tiles/)和[开始屏幕壁纸实录](https://blogs.windows.com/devices/2014/04/29/deep-dive-windows-phone-8-1-start-screen-backgrounds/)。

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
