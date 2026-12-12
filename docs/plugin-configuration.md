# 插件配置契约

插件包同时提供运行代码和配置声明。运行代码通过 collectTile 采集数据，并返回系统支持的磁贴内容。管理页根据公开声明生成表单，用真实的采集入口试跑。磁贴外壳、布局和渲染由看板负责。

## 每块磁贴的字段

在 defineCollectionPlugin 的 metadata.config 里声明字段。字段键对应运行代码在 context.config 里读取的名称，每块磁贴独立保存。没有配置的插件可以省略 config。

| 属性 | 用法 |
| --- | --- |
| label、description | 表单标签与填写说明。 |
| required、default、example | 是否必填、新建时预填的默认值、输入框提示示例。示例不会自动保存。插件目录还可以提供新建时使用的预填值。 |
| type 为 text | 普通文本输入，适合仓库地址、时区和名称。 |
| type 为 number，附 min 和 max | 数字输入及可选范围限制。传给插件的值仍为字符串。 |
| type 为 select，附 choices | 固定选项，每项包含 value 和 label。 |
| discoverable 为 true | 自动读取选项。插件实现 discoverChoices，接收 field 和 signal，返回 value 和 label 列表。 |
| chooseOne、modeLabel | 在元数据中声明一组互斥字段。用字段的 modeLabel 设置「按模型」这样的选择方式。 |

GitHub 插件声明了仓库地址和显示名称。时钟声明了默认时区。Magpie 声明了互斥的模型和账号字段，并实现动态读取。天气使用数字字段和范围限制。

管理服务在试跑和保存时检查字段声明、必填值、数字范围和固定选项。仓库地址格式和上游账号是否存在由插件检查。动态选项的标签和值会进入浏览器，请勿返回凭证。

## 插件共用凭证

在 metadata.credentials 声明凭证键、label、description 和 environment。键以小写字母开头，后续可用字母或数字。environment 指定注入工作进程的环境变量名。包必须在 package.json 的 metro.permissions.environment 声明对应变量，安装或更新时由管理员授权。

例如 GitHub 的 token 声明通过 environment 指定 GITHUB_TOKEN。用户在管理页填写或替换凭证，同一个插件包的 GitHub 磁贴共用这份凭证。插件服务按包名、插件 ID 和字段隔离保存，管理页只读取配置状态。运行代码通过进程环境读取保存的值。插件目录、磁贴配置和公开响应不包含凭证值，插件代码也不要把它写进日志或错误。

## 验证流程

用管理页确认新建表单按声明生成，填完必填项会自动预览，保存后展示屏能读取同样的数据。动态选项还需检查无结果和上游失败。共享凭证需验证保存、替换和移除。打包前运行 pnpm verify。
