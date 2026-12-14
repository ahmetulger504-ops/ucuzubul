# OpenAI Codex CLI Integration

1. Build the workspace packages:
   ```bash
   npm run build:packages
   ```
2. Add the `[mcp_servers.ucuzubul]` section from `codex_mcp_config.toml` to `~/.codex/config.toml` (or run via Streamable HTTP at `http://127.0.0.1:3100/mcp` after `npm run mcp:http`).
3. Codex will discover all 9 UcuzuBul MCP tools (`search_products`, `compare_prices`, `analyze_listing`, `detect_defects`, `estimate_market_value`, `calculate_deal_score`, `assess_listing_risk`, `find_alternatives`, `track_price`).
