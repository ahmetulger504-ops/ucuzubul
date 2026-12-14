# Gemini Integration (Gemini CLI & Python SDK)

## Option A: Gemini CLI MCP Server
Add to `~/.gemini/settings.json`:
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

## Option B: Python SDK Tool Calling
Install the local Python SDK and run the REST API (`npm run api:start`):
```bash
pip install -e packages/sdk-py
python examples/gemini/gemini_mcp_and_tools.py
```
