import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import Firecrawl, { type SearchRequest } from "@mendable/firecrawl-js";
import { expect, it } from "vitest";

it("the installed Firecrawl SDK sends v2 country-targeted web search without scraping", async () => {
  let seen: { path?: string; body: Record<string, unknown> } | undefined;
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    seen = { path: req.url, body: JSON.parse(Buffer.concat(chunks).toString()) };
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({ success: true, data: { web: [{ url: "https://example.com/item" }] } }),
    );
  });
  await new Promise<void>((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  try {
    const client = new Firecrawl({
      apiKey: "local-test-placeholder",
      apiUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      timeoutMs: 1000,
      // The SDK uses this value as total attempts; zero sends nothing.
      maxRetries: 1,
    });
    const options: Omit<SearchRequest, "query"> = {
      sources: [{ type: "web" }],
      country: "DE",
      limit: 5,
      timeout: 1000,
      highlights: false,
      enrichment: false,
      domainTools: false,
    };
    const result = await client.search("synthetic listing", options);
    expect(seen?.path).toBe("/v2/search");
    expect(seen?.body).toMatchObject({ country: "DE", limit: 5, sources: [{ type: "web" }] });
    expect(seen?.body).not.toHaveProperty("scrapeOptions");
    expect(result.web).toHaveLength(1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
