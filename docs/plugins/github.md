# GitHub Stars

在磁贴管理选择 GitHub Stars 后，填写仓库地址即可预览。显示名称选填，共享 Token 在同一页配置。

支持的基准版式（列 × 行）：`2×2`、`4×2`。

Add this entry to `sources` in `dashboard.config.json`:

```json
{
  "plugin": "github",
  "size": "wide",
  "config": { "repo": "owner/repository", "alias": "My Project" }
}
```

`repo` accepts `owner/repository` or a complete repository URL such as `https://github.com/owner/repository`. The optional `alias` is used on the tile and in notifications; without it, only the repository name is shown.

The plugin reads a public repository's star count about once per minute. The first successful read establishes a baseline; subsequent increases produce a toast with the net increase since the previous successful read. It does not replay historical stars, and a service restart establishes a new baseline.

For authenticated requests, open a GitHub tile in tile management, expand **GitHub Token**, and save your token. All GitHub tiles on that plugin service share it. The value is stored by the plugin service and is never returned to the form. Without it, requests for public repositories use GitHub’s unauthenticated quota. To monitor multiple repositories, give each entry a distinct `app` ID.
