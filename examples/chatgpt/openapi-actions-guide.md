# ChatGPT integration — planned deployment

UcuzuBul exposes REST/OpenAPI and Streamable HTTP MCP interfaces. Client-specific connection requirements vary. First verify the local implementation using the existing integration tests and a local MCP client. The included manifest is an illustrative template, not a registered or verified ChatGPT integration.

Do not expose the local service directly to the public internet. Remote integration requires a reviewed HTTPS deployment, supported authentication, client authorization, tenant separation and network/cost controls. The REST service uses `UCUZUBUL_API_TOKEN`; the MCP HTTP service uses a separate `UCUZUBUL_MCP_TOKEN`. Do not paste either token into a public repository.

See `docs/RELEASE-CHECKLIST.md` for the remaining acceptance gates.
