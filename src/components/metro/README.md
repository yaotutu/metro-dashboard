# Metro — Windows Phone 开始屏幕组件库

`src/components/metro/` 是一套可整体抽出去独立发版的 WP Start 屏幕组件。
它使用 React 和 lucide-react 渲染组件，通过 `@metro-dashboard/plugin-sdk` 共用尺寸和内容词汇。组件目录独立于应用层与业务插件。样式在 `metro.css`，主题只通过 CSS 变量传入：
`--accent`、`--accent-secondary`、`--motion-out`、`--ink`、`--muted`（均有回退值）。

`.metro-tile` 按网格单元尺寸提供统一字号。`--tile-font-title` 用于磁贴名称和详情标题，`--tile-font-label` 用于周期、单位和说明，`--tile-font-meta` 用于来源与辅助信息。数值按主读数、并列读数、次要读数和小砖读数使用 `--tile-font-hero`、`--tile-font-value`、`--tile-font-secondary-value` 和 `--tile-font-compact-value`。

`.tile-caption-line` 让名称和来源共用基线，空间不足时把来源排到名称上方。`.tile-glyph` 使用主图标尺寸，模板可通过 `--glyph-size` 选用辅助或小砖图标尺寸。横屏用可用高度决定格边长，竖屏用可用宽度。主网格和磁贴组的格缝都是格边长的 5%。磁贴内部用 `--tile-px` 表示格边长的百分之一，字号、间距、图标和控件按该单位取值。同一规格随屏幕整体缩放。

## 分层约定

磁砖是层层嵌套的，每一层只管自己那件事：

```text
墙 MetroStart          网格、排列、编辑模式、动效、背景
  └── 磁砖 Tile        同一个方块：底色、内缩、字号令牌、入场、按压、拖拽
        └── 视图 .tile-view   面板自己的区域：填满内容盒，内部自己排版
```

- **库层（本目录）**：墙、磁砖外壳、字号与图标令牌、动效、编辑模式、通知、进度——所有"Windows Phone 的东西"。
- **视图层（`src/components/tile-views/`）**：每种磁贴自己的视图：额度卡、趋势图、照片、路由舞台。
- **应用层（`src/lib/dashboard`）**：把业务数据映射成 `MetroEntry[]`，
  并用 render 函数决定每块磁贴里放什么内容。通用数值磁贴直接用库里的 `MetroStat`。

底层能力只有一处，新加磁贴类型不要重写：

- **内缩**：磁砖只声明一次 `padding: var(--tile-inset, var(--tile-pad))`。磁贴类型要改内缩就写
  `--tile-inset`（照片和整面翻面写 `0`，数值小砖写更紧的值），不要再写 `padding`。
- **视图**：面板的根节点都带 `.tile-view`——填满磁贴内容盒、不撑破、不溢出；面板只管自己的排版。
- **字号与图标**：只用 `--tile-font-*` 和 `--tile-glyph-*`，不要自己造一套字号。

## 公开 API（`src/components/metro/index.ts`）

| 导出 | 作用 |
| --- | --- |
| `MetroStart` | 开始屏幕编排器：视差背景、级联入场、长按/右键编辑模式、拖拽重排 + FLIP、尺寸选择器、随屏幕方向变化的“更多”箭头、回页重播。props：`entries` / `storageKey` / `packing` / `title` / `paused` / `status` / `empty` / `children(entry, order)` |
| `Tile`、`TileGrid`、`TileCluster` | 磁贴外壳与网格；`Tile` 接 `span`/`tone`/`order`/`id`；`wallpaper` 可覆盖是否透出可选壁纸（默认主题色磁贴开启）；`className` 是磁贴类型的钩子（如 `stat-tile`、`photo-tile`），类型差异写在这里而不是改磁贴外壳 |
| `MetroStat` | 通用数值磁贴内容（图标型或大数字型，可带第二翻面），传数据即显示 |
| `MetroPhoto` | 全幅照片内容，1×1 静态封面，多格磁贴可轮播。应用层提供已解析的图片路径和实际 `span` |
| `LiveValue` | 为读数保留同一个元素，显示值变化时播放 220 毫秒的局部过渡 |
| `FlipFaces`、`SlideFaces` | 翻面 / 滚动双面动效；`FlipFaces fullTile` 由两张等大的面负责上色，`SlideFaces pace` 可配置滚动周期 |
| `TileGlyph`、`tileSizes`、`tileTones`、`isSameSpan` | 图标注册表、尺寸/色相预设、span 比较 |
| `EditAppBar`、`ToastStack`、`WpProgress`、`StartBackdrop` | 编辑应用栏、通知横幅、五点进度、仅显示在兼容磁贴内的可选壁纸（`MetroStart` 内置 `StartBackdrop`） |
| `useMetroLayout`、`applyLayout`、`moveId`、`loadSaved` | 持久化磁贴顺序、尺寸和横竖屏坐标。localStorage 按键隔离，尺寸覆盖须在磁贴的 `sizeOptions` 中声明 |
| `ToastEvent` 等类型 | 通知/条目/尺寸的词汇表 |

## 尺寸与动效的适配（对齐 WP 开发文档的三套磁贴模板）

`tileSizes`：`small`(1×1)、`square`(2×2)、`tall`(2×4)、`wide`(4×2)、`large`(4×4)、`xl`(6×4)。
单元格始终是正方形：竖屏用可用宽度、横屏用可用高度，扣掉三条间距后四等分，只有另一轴可滚动。尺寸以「列 × 行」表示，固定轴最多四格；窄于 580px 的竖屏优先使用可选的 `span.compact`。统计组里的小砖也用同一个格长。

大数值砖在横向空间足够时把图标放到读数旁边，空间紧凑时改为上下排列。`TileCluster` 按子砖顺序填入当前行列，空间不足时保留前面的子砖。可选 `columns` 和 `compactColumns` 上限仍会生效。每块统计小砖给读数单独留一行，图标与标签放在下方，标签最多显示两行。编辑菜单显示实际「列 × 行」和宽高比例。内置模板都有 1 到 4 列与 1 到 4 行的全部组合，滚动轴还可以选 6 格的长规格。方向变更时，碰巧变成相同外形的规格合为一个入口。

| 场景 / 尺寸 | 动效 | 库内实现 |
| --- | --- | --- |
| 小砖和计数徽标 | 读数或可见计数变化时做短过渡 | `MetroStat variant="iconic"` 和 `LiveValue` |
| 中 / 宽 / 高 / 大（Flip 模板） | 每轮 18 秒，绕横轴翻转两次，每次 270ms，背面停留 4.5 秒 | `FlipFaces`；`Tile` 按 ID 错开起始时间 |
| 趋势简览 | 最新值和区间峰值垂直轮换 | `SlideFaces` |
| 照片小砖 | 静态显示封面，默认使用首张可用图片 | `MetroPhoto` |
| 多格照片砖 | 单图静态。多图在裁切方向平移约 6.2 秒，停留至第 8 秒，再用 250ms 淡入下一张 | `MetroPhoto` |
| 磁贴按压 | 中央轻微下沉，边缘和角落随触点向一轴或两轴倾斜，松手回正 | `Tile` |
| 任意尺寸改尺寸 | 从原尺寸和位置过渡到新网格 | `MetroStart` 改尺寸时的 FLIP |
| 长按 / 拖拽 | 按住 450ms 进入编辑并拿起磁贴。拖动时相邻磁贴让位，靠近屏幕边缘沿当前滚动轴滚动，松手落位 | `useTileReorder` 和 `MetroStart` 的 FLIP |
| 入场 / 回页 | 可见磁贴沿滚动轴由末端依次旋转入场，竖屏由下往上，横屏由右往左。首次打开节奏更短 | `useStartEntrance` |
| “更多”箭头 | 竖屏时提示下方磁贴，横屏时提示右侧磁贴 | `MetroStart` 单轴滚动与溢出提示 |
| 通知 / 应用栏 | 顶部滑入横幅、底部滑出应用栏 | `ToastStack` / `EditAppBar` |

编辑时，选中的磁贴保持明亮，其余磁贴变暗。拿起时保留原触点，靠近屏幕边缘时滚动逐步加速。落点短暂停稳后显示虚线预览，与落点重叠的磁贴就近让位，同尺寸邻砖可以交换位置。拖动、缩放或恢复已保存的网格时，同行右侧磁贴在整个高度都能放下的情况下向左补齐空格。松手保存落位后的排列，横屏与竖屏分别保存。鼠标也可以右键进入编辑模式，轻点选中的磁贴、点击空白处、点击完成或按 Esc 退出。系统取消触摸、页面失焦或按 Esc 时撤销正在进行的拖动。

墙上多出一块新磁贴时，旧的手工排布已经对不上新墙，保存的坐标会被丢弃，磁贴回到配置里的顺序和尺寸；用户重新拖一次即可再次保存。顺序和尺寸覆盖不受影响。

触屏编辑和边缘滚动参考 Lumia 实机录像。Windows Phone 8.1 录像可见长按突出选中砖、其余磁贴变暗。较早的 Windows Phone 8 录像还展示了持砖向上滚动，以及移到空格后放下。 [Lumia Icon 编辑录像](https://www.youtube.com/watch?v=ayRUCyujc9Q&t=42s) · [Lumia 移动磁贴录像](https://www.youtube.com/watch?v=dofISTNp6_Q&t=32s)

暂停或进入编辑模式时，翻面砖显示完整正面，趋势砖显示第一帧，照片砖保留当前照片。若正处于换图淡入阶段，照片砖显示完整的下一张。滚出可视区域或页面隐藏时也会暂停照片动效。恢复播放后，翻面按各砖的起始时间重新错峰。

全部动效尊重系统的减少动态设置。Lumia 820 录像中，约 47.50–48.60 秒可见回页时由下往上展开。看板用同一顺序，并按可见磁贴的位置计算延迟。 [Lumia 820 回页录像](https://www.youtube.com/watch?v=RNSggiWpmxM&t=47s)

翻面时长参考 2011 年 Windows Phone 开发者演示中约 24.13–24.40 秒和 32.27–32.53 秒的两次翻面。按压位移参考微软的应用内控件示例，实际角度和时长按看板尺寸与交互节奏选定。 [翻面演示](https://www.youtube.com/watch?v=zeL_HcqWajk&t=24s) · [微软按压示例](https://devblogs.microsoft.com/vbteam/visual-basic-windows-phone-7-series-5-how-to-create-a-control-tilt-effect-application-for-windows-phone-7/)

照片参考片段可见平移、停留和固定标题，当前换图时长是看板参数。 [Photos 平移片段](https://stackoverflow.com/questions/29916808/tile-image-animation-on-windows-phone-8-1)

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

1. 本目录拷到新仓库，`package.json` 声明 React、React DOM 和 lucide-react 的 peer dependencies，并安装 `@metro-dashboard/plugin-sdk`；
2. `metro.css` 作为包样式入口（无 Tailwind 依赖，`.sr-only` 已自带）；
3. 无需改任何 import——目录内不存在 `@/` 引用（可用 `grep -r "@/" src/components/metro` 验证）；
4. 中途的可配置项（应用栏文案等）到时候再参数化，DOM 结构保持不变。
