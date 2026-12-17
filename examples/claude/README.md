# Claude Desktop / Claude Code Integration

For the **14-tool read-only assistant** run `npm run build:mcp` from the repository
root and print your settings with `node dist/mcp/ucuzubul.mjs --config claude`.
See [the setup guide](../../integrations/mcp/KURULUM.md).

## Legacy profile with price tracker writes

1. Install and build the workspace packages:
   ```bash
   npm install --legacy-peer-deps
   npm run build:packages
   ```
2. **Offline smoke test** (without a Firecrawl key): set `UCUZUBUL_CATALOG_FILE` in `env` to `/ABS/PATH/TO/ucuzubul/examples/catalog/sample-catalog.json`.
3. Merge `claude_desktop_config.json` into your Claude Desktop configuration (replace `/ABS/PATH/TO/ucuzubul` and your key/catalog path).
4. Alternatively, for **Claude Code**:
   ```bash
   claude mcp add ucuzubul -- node /ABS/PATH/TO/ucuzubul/packages/mcp/dist/cli.js
   ```
5. Try asking Claude:
   - _"Use UcuzuBul `compare_prices` for 'PlayStation 5 Slim' and explain the cleanest deal under 21.000 TL."_
   - _"Run `analyze_listing` and `assess_listing_risk` on this listing description before I message the seller."_
