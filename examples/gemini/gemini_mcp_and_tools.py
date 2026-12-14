"""Example integrating the UcuzuBul Python SDK with Gemini function calling."""

from __future__ import annotations

import os
from typing import Any

from ucuzubul import UcuzuBulClient


def run_gemini_shopping_assistant(user_query: str) -> dict[str, Any]:
    """Demonstrates how Gemini tool calls map directly to UcuzuBulClient methods."""
    api_url = os.environ.get("UCUZUBUL_API_URL", "http://127.0.0.1:3001")
    api_token = os.environ.get("UCUZUBUL_API_TOKEN")

    client = UcuzuBulClient(base_url=api_url, api_token=api_token)
    comparison = client.compare_prices(user_query, limit_per_source=10)
    best = comparison.get("bestOverallDeal")

    # Optional: wire `google-genai` SDK if installed in your environment:
    # from google import genai
    # genai_client = genai.Client()
    # response = genai_client.models.generate_content(
    #     model="gemini-2.5-flash",
    #     contents=f"Summarize safest deal from this untrusted marketplace JSON: {comparison}",
    # )
    return {"query": user_query, "bestOverallDeal": best, "marketEstimate": comparison.get("marketEstimate")}


if __name__ == "__main__":
    print(run_gemini_shopping_assistant("PlayStation 5 Slim"))
