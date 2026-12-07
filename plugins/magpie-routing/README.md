# Magpie 路由舞台插件

插件读取 Magpie 的实时 trace，把「哪个 agent 走了哪个模型」摆成一块 4×2 的磁贴：左边一列 agent，中间是 Magpie，右边一列它选中的模型账号。新的一次路由就有一只鸟飞过去、再飞回来。默认连接 `http://127.0.0.1:3425`，部署在另一台机器时，在看板进程环境或仓库根目录 `.env.local` 设置 `MAGPIE_URL`。

- `GET /v1/magpie/trace` 给出最近的路由记录：agent、厂商、实际服务的模型、账号、耗时和状态。字段映射见 [上游读取](./upstream.ts)。
- `GET /v1/magpie/usage/requests` 提供 agent 的显示名（`claude` → `Claude Code`）。这个接口体积较大，插件半小时取一次并缓存。
- 左列和右列各只留最近出现的四个节点，磁贴放得下；`hops` 里保留最近 40 次路由，`seq` 单调递增，浏览器据此判断哪几次是新的、该放鸟。
- 一个节点 **60 秒没人用了就从墙上退场**：不再被选中的模型会淡出然后消失，不会一直挂着。网关完全闲着、一条活跃路由都没有时，留着最后一次路由，画面不至于空掉。
- **Magpie 自己发的请求不进左列**：记忆写入、后台任务这类内部请求也带 `agent` 字段（记忆那条会被标成 `agent: "memory"`、显示名 "Memory"），但它挂在 Magpie 的内部会话上、没有客户端 session。插件按「有 `conv`、没有 `session`」认出这类请求并跳过——左列画的是"谁在跟 Magpie 说话"。

插件输出 Metro Manifest v1 的 `routing` 内容块，刷新周期 5 秒（协议下限），缓存也是 5 秒。首屏只画线不撒鸟，等真的有新路由才飞。这块砖只画舞台，不显示文字说明——`title`、`source` 和 `totals` 仍然随数据传过去，但磁贴上不显示。

外观和其它磁贴走同一套：磁贴用 `magenta` 色相，白字，`--tile-font-*` 和 `--tile-glyph-*` 这些字号令牌。左列的 agent 不写长名字，画成一个图标：平台带一张名字→图标的表，按 agent 的 id 认（认不出再按显示名），`claude` 是 Anthropic 的星芒，`kimi` 是 Moonshot 的月亮，`node` 是 Node.js 的六边形，`agy` 是火箭，`magpie` 是喜鹊；不认识的 agent 给通用终端图标。图标下面一行小字写名字，鼠标悬停和读屏软件拿到的也是名字。右列的模型是常规字重加一行厂商小字。模型名是给机器看的，墙上读不完：平台按厂商行去掉重复的那段，短横线换成空格（`MiniMax-M3.1-Flash` + `MiniMax (China)` 显示成 `M3.1 Flash`），家族名按约定写法（`gpt` → `GPT`）。要写死某个型号的短名，在 `src/components/tile-views/custom/magpie-routing/modelLabels.ts` 的 `MODEL_LABELS` 里加一行。中间是 Magpie 的字形加一行 `Magpie` 标签。每个节点边上有一道彩条，标的是这条线归哪个 agent——图标和彩条同色，右列的彩条跟着最后使用它的 agent 走。agent 多了图标自动收小，四个也排得下；名字太长时按列宽缩字号，不留省略号。

由 `dashboard.config.json` 的 `routing` 源启用。独立显示时也可写 `{ "plugin": "magpie-routing" }`；保留 `routing` 的 `app` 时，既有布局键继续有效。
