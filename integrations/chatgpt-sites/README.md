# UcuzuBul Sites MCP bridge

Not deployed by this package. Read-only Worker: local marketplace registry, runtime scope, and a bounded authorized Pricelists exact-product check. Nothing runs on the user's computer. The Worker sends canonical model and destination only, never account info or arbitrary text; it performs at most one short request per valid call with redirects disabled. Live candidate counts never become verified listings, availability, or price claims. No keys, subscriptions, purchases, or marketplace scraping.

From repo root with workspace dependencies available:

```sh
node integrations/chatgpt-sites/build.mjs --preview
node --test integrations/chatgpt-sites/worker.test.mjs
```

For an authorized private native Sites deployment only, create the actual `.openai/hosting.json` under this folder using `hosting.example.json`, fill its project ID using the registration response, and run `node integrations/chatgpt-sites/build.mjs`. The bundle is `dist/server/index.js`; `dist/.openai/hosting.json` contains the MCP capability. Follow the native Sites source and deployment workflow; verify deployed MCP separately. Build from the workspace: a standalone source folder lacks the core import. The preview build generates no hosting metadata. Do not publish to GitHub Pages or add private or mutable operations.
