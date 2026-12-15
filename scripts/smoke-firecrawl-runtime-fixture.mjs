import { createServer } from "node:http";

const result = {
  url: "https://example.com/ucuzubul-runtime-fixture",
  title: "UcuzuBul Runtime Fixture",
  content: "Synthetic listing snippet. No marketplace was contacted.",
};

createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://searxng-fixture");
  if (
    request.method !== "GET" ||
    url.pathname !== "/search" ||
    url.searchParams.get("format") !== "json" ||
    !url.searchParams.get("q")?.toLowerCase().includes("ucuzubul runtime fixture")
  ) {
    response.writeHead(400).end();
    return;
  }
  response.writeHead(200, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ results: [result] }));
}).listen(8080, "0.0.0.0");
