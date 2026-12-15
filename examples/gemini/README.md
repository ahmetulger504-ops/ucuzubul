# Gemini Integration (Gemini CLI & Python SDK)

## Option A: Gemini CLI MCP Server

Build packages first (`npm run build:packages`), then add to `~/.gemini/settings.json`:

```json
{
  "mcpServers": {
    "ucuzubul": {
      "command": "node",
      "args": ["/ABS/PATH/TO/ucuzubul/packages/mcp/dist/cli.js"],
      "env": {
        "FIRECRAWL_API_KEY": "YOUR_FIRECRAWL_API_KEY"
      }
    }
  }
}
```

For offline testing without Firecrawl, set `"UCUZUBUL_CATALOG_FILE": "/ABS/PATH/TO/ucuzubul/examples/catalog/sample-catalog.json"`.

## Option B: Python SDK Tool Calling

```bash
pip install -e packages/sdk-py
UCUZUBUL_CATALOG_FILE=examples/catalog/sample-catalog.json npm run api:start
python examples/gemini/gemini_mcp_and_tools.py
```
