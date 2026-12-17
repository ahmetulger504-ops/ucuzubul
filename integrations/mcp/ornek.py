"""MCP Python SDK (1.x) ve Node.js ile çevrimdışı kullanım örneği."""
import asyncio
import json
from pathlib import Path

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


async def main():
    entry = Path(__file__).resolve().with_name("ucuzubul.mjs")
    config = StdioServerParameters(command="node", args=[str(entry)])
    async with stdio_client(config) as (read, write):
        async with ClientSession(read, write) as client:
            await client.initialize()
            tools = await client.list_tools()
            print(f"{len(tools.tools)} araç bağlı")
            result = await client.call_tool(
                "search_products",
                arguments={
                    "query": "iPhone 13 Pro 128 GB",
                    "country": "TR",
                    "mode": "archive",
                },
            )
            if result.isError:
                raise RuntimeError(result.content[0].text)
            print("Arşiv gözlemi. Güncel fiyat veya stok doğrulanmadı.")
            print(json.dumps(result.structuredContent, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    asyncio.run(main())
