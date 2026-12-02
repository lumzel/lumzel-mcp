# @lumzel/1password-mcp

Local 1Password MCP server powered by the official `@1password/sdk` with **Desktop App biometric confirmation** (`DesktopAuth` — Touch ID, Windows Hello, or system authentication).

- No `op` CLI installation required.
- No long-lived `OP_SERVICE_ACCOUNT_TOKEN` required — every session is explicitly approved in the 1Password desktop app.
- Exposes `list_vaults`, `list_items`, `get_item`, `create_item`, and `resolve_secret`.

## Setup

1. Open the **1Password desktop app** and enable **Settings → Developer → Integrate with 1Password SDKs**.
2. Set `OP_ACCOUNT_NAME` to the exact account name displayed at the top-left of the 1Password desktop app.

## Verify connection

```bash
OP_ACCOUNT_NAME="My Account" npx -y @lumzel/1password-mcp --check
```

## MCP configuration

```json
{
  "command": "npx",
  "args": ["-y", "@lumzel/1password-mcp"],
  "env": {
    "OP_ACCOUNT_NAME": "My Account"
  }
}
```
