# @shieldedsol/mcp

> Not published to npm yet. Use this package from the repo, or call the public REST API at https://www.shieldedsol.com/api/v1/protocols.

MCP server exposing [Shielded Sol](https://www.shieldedsol.com) privacy TVL tools to agents (Claude, Cursor, Hermes, etc.).

## Install / run

```bash
# From the repo root (not on the npm registry):
npx tsx packages/mcp/src/index.ts
```

## Tools

| Tool | Description |
|------|-------------|
| `list_protocols` | Live TVL for all protocols (+ public flows where measured) |
| `get_protocol` | One protocol by slug/name, e.g. `helius-rings` (TVL, pools, `flows`: deposit/withdraw volume + tx counts) |
| `tvl_history` | Aggregate history (`range`) |
| `protocol_history` | Per-protocol history |
| `health` | API + Turso status |

## Claude Desktop / Cursor config

```json
{
  "mcpServers": {
    "shieldedsol": {
      "command": "npx",
      "args": ["tsx", "packages/mcp/src/index.ts"]
    }
  }
}
```

Optional env:

```bash
SHIELDEDSOL_API_URL=https://www.shieldedsol.com
```

## Hermes Agent

```yaml
mcp_servers:
  shieldedsol:
    command: "npx"
    args: ["tsx", "packages/mcp/src/index.ts"]
```
