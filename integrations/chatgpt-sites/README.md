# UcuzuBul Sites MCP bridge

Not deployed by this package. Read-only Worker: local marketplace registry, runtime scope, and a bounded Pricelists product query. Nothing runs on the user's computer. The Worker sends only a short product query and destination. Do not include account or personal information; it performs at most one short request per valid call with redirects disabled. Live candidate counts never become verified listings, availability, or price claims. No keys, subscriptions, purchases, or marketplace scraping.

The 10-tool profile supports the normal MCP initialization handshake, stateless
discovery, the `ikinci_el_arastir` prompt and a sandboxed comparison resource.
For `search_products` the optional `mode: "archive"` searches three historical
observations from 16 December 2026 locally. Use `model` and `country` for this
tool. The 14-tool desktop server accepts `query` and an optional local catalog.
The Worker has no access to desktop files, history, or Ollama.

From repo root with workspace dependencies available:

```sh
node integrations/chatgpt-sites/build.mjs --preview
node --test integrations/chatgpt-sites/worker.test.mjs
```

For an authorized private native Sites deployment only, create the actual `.openai/hosting.json` under this folder using `hosting.example.json`, fill its project ID using the registration response, and run `node integrations/chatgpt-sites/build.mjs`. The bundle is `dist/server/index.js`; `dist/.openai/hosting.json` contains the MCP capability. Follow the native Sites source and deployment workflow; verify deployed MCP separately. Build from the workspace: a standalone source folder lacks the core import. The preview build generates no hosting metadata. Do not publish to GitHub Pages or add private or mutable operations.
