# Magpie 额度

展示 Magpie 管理的模型账号额度和重置时间。

## 按模型展示一张卡

```json
{
  "app": "my-model",
  "plugin": "magpie",
  "size": "square",
  "config": { "modelId": "codex/gpt-6.2-sol" }
}
```

`modelId` 填你自己的 Magpie 网关 `/v1/models` 返回的完整 `id`。要展示多个模型，为每个模型添加一条来源，并使用不同的 `app`。插件显示可明确关联的账号共享额度；找不到模型、没有候选账号或路由别名无法确认归属时，仍使用额度磁贴显示原因，不改成便签，也不猜测额度。

## 按账号展示一张卡

账号没有出现在模型目录里时，仍可直接展示账号额度：

```json
{ "app": "kimi-quota", "plugin": "magpie", "size": "square", "config": { "accountId": "你的账号 ID" } }
```

`accountId` 填 `/v1/magpie/accounts` 中的唯一 `id`。只填 `modelId` 时，所有候选账号在同一张额度磁贴内分开显示，不合计额度。停用或未关联到额度的账号会显示原因。只想显示其中一个时，才需要在 `config` 同时写 `modelId` 和 `accountId`。旧配置里的 `provider` 仅在它唯一对应一个账号时仍可用。插件校验模型提供方，并用网关报文中唯一的账号关联查额度；不会按列表顺序猜，也不会合计多个账号。模型目录只提供厂商归属，不保证账号有该模型的访问权限；额度仍是账号共享的。

## 使用条件

需要运行 Magpie 网关。默认连接同一台主机的 3425 端口；如部署在另一台主机，在服务端环境设置 `MAGPIE_URL`。每条插件配置只占一块磁贴，用 `size` 指定尺寸。
