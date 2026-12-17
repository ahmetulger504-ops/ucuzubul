# OpenAI Codex CLI Integration

For the **14-tool read-only assistant** run `npm run build:mcp` from the repository
root and print your settings with `node dist/mcp/ucuzubul.mjs --config codex`.
See [the setup guide](../../integrations/mcp/KURULUM.md).

## Legacy profile with price tracker writes

1. Install and build the workspace packages:
   ```bash
   npm install --legacy-peer-deps
   npm run build:packages
   ```
2. Add the `[mcp_servers.ucuzubul]` section from `codex_mcp_config.toml` to `~/.codex/config.toml` (for offline testing, set `UCUZUBUL_CATALOG_FILE = "/ABS/PATH/TO/ucuzubul/examples/catalog/sample-catalog.json"`).
3. Or use Streamable HTTP mode (`UCUZUBUL_MCP_TOKEN=secret npm run mcp:http`) on `http://127.0.0.1:3100/mcp`.
4. Codex will discover all 9 UcuzuBul MCP tools (`search_products`, `compare_prices`, `analyze_listing`, `detect_defects`, `estimate_market_value`, `calculate_deal_score`, `assess_listing_risk`, `find_alternatives`, `track_price`).
