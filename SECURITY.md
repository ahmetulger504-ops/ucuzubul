# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in UcuzuBul, please do **not** open a public issue with exploit details. Report it privately to the maintainers via GitHub Security Advisories on the repository.

## Security Architecture & Threat Model

UcuzuBul processes external second-hand marketplace content (`title`, `description`, `markdown`, `url`, `imageUrl`) retrieved through search providers. All external listing content is treated as **untrusted data**:

1. **Prompt Injection & XSS Sanitization (`packages/core/src/security/sanitizer.ts`)**
   - Strips ASCII control characters, zero-width/bidirectional Unicode spoofing characters, `<script>`/`<style>` blocks, and HTML tags.
   - Detects and neutralizes common prompt-injection delimiters/instructions (`<|im_start|>`, `[INST]`, `ignore previous instructions`, etc.) and sets `trust.injectionDetected` metadata.
   - Web UI links (`src/routes/search.tsx`) restrict `href` and `img src` values to `http:`/`https:` URLs.

2. **Anti-SSRF & URL Allowlisting (`packages/core/src/security/url-guard.ts`)**
   - URL-accepting operations (`analyze_listing`, live availability checks, scraper calls) enforce HTTPS for marketplace URLs and reject non-default ports, disallow credentials in URLs, block loopback/private/link-local/cloud-metadata IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`), and restrict hostnames to supported marketplace domains.

3. **Credential Protection (`packages/core/src/security/secrets.ts`)**
   - `FIRECRAWL_API_KEY` and `UCUZUBUL_API_TOKEN` are read strictly on the server side.
   - Provider error messages are intended to pass through `redactSecrets()` and `toSafeError()` to strip `fc-...`, `sk-...`, `Bearer ...`, and query credential parameters.

4. **API Authentication & Rate Limiting (`packages/api/src/router.ts`)**
   - Bearer token authentication (`UCUZUBUL_API_TOKEN`), mandatory for non-loopback CLI binding, verified with `crypto.timingSafeEqual`.
   - Shared per-process token-bucket rate limiting (untrusted forwarding headers are ignored), 512 KB request body cap, and security response headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`).

## Deployment limitations

HTTP listeners default to loopback; Compose publishes ports on loopback only. Do not expose the MCP server publicly: static Bearer authentication and an origin allowlist are implemented, but production OAuth, TLS termination, abuse protection and tenant isolation are not. The REST API is a local single-tenant service unless separately secured. Live HEAD checks do not follow redirects; redirects are reported as inconclusive. URL checks do not constitute full DNS or network-level SSRF protection. The tracker serializes mutations in one PriceTracker instance, writes by atomic replacement and rejects unreadable state. The JSON tracker is not safe for concurrent multi-process writers. Each CLI uses a separate default file; explicitly use distinct files per process.
