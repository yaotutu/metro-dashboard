# GitHub Stars

支持的基准版式（列 × 行）：`2×2`、`4×2`。

Add this entry to `sources` in `dashboard.config.json`:

```json
{
  "plugin": "github",
  "size": "wide",
  "config": { "repo": "owner/repository", "alias": "My Project" }
}
```

`repo` identifies the repository. The optional `alias` is used on the tile and in notifications; without it, only the repository name is shown.

The plugin reads a public repository's star count about once per minute. The first successful read establishes a baseline; subsequent increases produce a toast with the net increase since the previous successful read. It does not replay historical stars, and a service restart establishes a new baseline.

For authenticated requests, add `"tokenEnv": "GITHUB_TOKEN"` to `config` and define `GITHUB_TOKEN` in the service environment or `.env.local`. Do not put the token itself in the dashboard JSON. To monitor multiple repositories, give each entry a distinct `app` ID.
