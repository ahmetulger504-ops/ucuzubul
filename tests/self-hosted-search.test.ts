import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { describe, expect, it } from "vitest";
import {
  SearXngSearchProvider,
  SelfHostedFirecrawlSearchProvider,
} from "../packages/core/src/providers/self-hosted-search.js";

const domains = ["example.com", "example.org"];
const search = { query: 'site:example.com "test model"', limit: 4, country: "DE" };

async function fixture(
  serve: (request: IncomingMessage, response: ServerResponse) => void,
  run: (endpoint: string) => Promise<void>,
) {
  const server = createServer(serve);
  const sockets = new Set<Socket>();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Missing fixture port");
    await run("http://127.0.0.1:" + addr.port);
  } finally {
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    server.closeAllConnections();
    for (const socket of sockets) socket.destroy();
    await closed;
  }
}

function send(response: ServerResponse, value: unknown) {
  response.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(value));
}

describe("operator-managed search providers", () => {
  it("uses the SearXNG JSON route and keeps only the requested approved marketplace", async () => {
    let url: URL | undefined;
    await fixture(
      (request, response) => {
        url = new URL(request.url!, "http://127.0.0.1");
        send(response, {
          results: [
            { url: "https://example.org/item/9", title: "Different market" },
            { url: "https://example.com/item/1#title", title: "Model", content: "Price" },
            { url: "https://example.com/item/1", title: "Duplicate" },
            { url: "https://shop.example.com/item/2", title: "Subdomain" },
          ],
        });
      },
      async (endpoint) => {
        const provider = new SearXngSearchProvider({ endpoint, allowedDomains: domains });
        expect(await provider.search(search)).toEqual([
          { url: "https://example.com/item/1", title: "Model", description: "Price" },
          { url: "https://shop.example.com/item/2", title: "Subdomain", description: undefined },
        ]);
        expect(url?.pathname).toBe("/search");
        expect(url?.searchParams.get("format")).toBe("json");
        expect(url?.searchParams.get("language")).toBe("de-DE");
        expect(url?.searchParams.get("q")).toBe(search.query);
        expect("scrape" in provider).toBe(false);
      },
    );
  });

  it("uses the self-hosted Firecrawl REST envelope without secret or scrape options", async () => {
    let requestInfo: Record<string, unknown> | undefined;
    await fixture(
      (request, response) => {
        let body = "";
        request
          .setEncoding("utf8")
          .on("data", (chunk: string) => {
            body += chunk;
          })
          .on("end", () => {
            requestInfo = {
              url: request.url,
              method: request.method,
              auth: request.headers.authorization,
              body: JSON.parse(body),
            };
            send(response, {
              success: true,
              data: {
                web: [{ url: "https://example.com/item/8", description: "An indexed result" }],
              },
            });
          });
      },
      async (endpoint) => {
        const provider = new SelfHostedFirecrawlSearchProvider({
          endpoint,
          allowedDomains: domains,
        });
        expect(await provider.search(search)).toHaveLength(1);
        expect(requestInfo).toEqual({
          url: "/v2/search",
          method: "POST",
          auth: undefined,
          body: {
            query: search.query,
            limit: 4,
            sources: [{ type: "web" }],
            includeDomains: ["example.com"],
          },
        });
      },
    );
  });

  it.each([
    "https://api.firecrawl.dev",
    "http://127.0.0.1:123/search",
    "http://127.0.0.1:123?format=json",
    "http://user:pass@localhost:123",
  ])("refuses a non-approved origin or route (%s)", (endpoint) => {
    expect(() => new SearXngSearchProvider({ endpoint, allowedDomains: domains })).toThrow(
      /approved local/,
    );
  });

  it("refuses another marketplace or arbitrary URL before connecting", async () => {
    const provider = new SearXngSearchProvider({
      endpoint: "http://127.0.0.1:123",
      allowedDomains: domains,
    });
    await expect(
      provider.search({ ...search, query: "site:outside.example item" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      provider.search({ ...search, query: "site:example.com https://example.com/item" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("does not follow redirects", async () => {
    let hits = 0;
    await fixture(
      (request, response) => {
        hits++;
        if (request.url?.startsWith("/search"))
          response.writeHead(302, { Location: "/not-a-search-route" }).end();
        else send(response, { results: [] });
      },
      async (endpoint) => {
        const provider = new SearXngSearchProvider({ endpoint, allowedDomains: domains });
        await expect(provider.search(search)).rejects.toMatchObject({
          code: "UPSTREAM_UNAVAILABLE",
        });
        expect(hits).toBe(1);
      },
    );
  });

  it("cancels oversized chunked results without parsing them", async () => {
    await fixture(
      (_request, response) => {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.write('{"results":[');
        response.end(" ".repeat(600 * 1024) + "]}");
      },
      async (endpoint) => {
        const provider = new SearXngSearchProvider({ endpoint, allowedDomains: domains });
        await expect(provider.search(search)).rejects.toThrow(/size limit/);
      },
    );
  });

  it("propagates a deadline during the response", async () => {
    await fixture(
      (_request, response) => {
        response.writeHead(200, { "Content-Type": "application/json" });
        response.write('{"results":[');
      },
      async (endpoint) => {
        const provider = new SearXngSearchProvider({
          endpoint,
          allowedDomains: domains,
          timeoutMs: 100,
        });
        const start = Date.now();
        await expect(provider.search(search)).rejects.toMatchObject({ code: "TIMEOUT" });
        expect(Date.now() - start).toBeLessThan(3000);
      },
    );
  });

  it("does not confuse unavailable engines with zero matching results", async () => {
    await fixture(
      (_request, response) => {
        send(response, { results: [], unresponsive_engines: [["local-index", "unavailable"]] });
      },
      async (endpoint) => {
        const provider = new SearXngSearchProvider({ endpoint, allowedDomains: domains });
        await expect(provider.search(search)).rejects.toMatchObject({
          code: "UPSTREAM_UNAVAILABLE",
        });
      },
    );
  });
});
