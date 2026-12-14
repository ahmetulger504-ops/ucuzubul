# Claude Desktop / Claude Code Integration

1. Build the workspace packages:
   ```bash
   npm run build:packages
   ```
2. Merge `claude_desktop_config.json` into your Claude Desktop configuration (replace `/ABS/PATH/TO/ucuzubul` and `YOUR_FIRECRAWL_API_KEY`).
3. Alternatively, for **Claude Code**:
   ```bash
   claude mcp add ucuzubul -- node /ABS/PATH/TO/ucuzubul/packages/mcp/dist/cli.js
   ```
4. Try asking Claude:
   - *"Use UcuzuBul `compare_prices` for 'PlayStation 5 Slim' and explain the cleanest deal under 21.000 TL."*
   - *"Run `analyze_listing` and `assess_listing_risk` on this listing description before I message the seller."*
