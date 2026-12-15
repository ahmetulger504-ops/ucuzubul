"""Reproducible Python SDK quick-start against a running UcuzuBul REST API.

Start the API with the synthetic sample catalog (no Firecrawl key required):
    UCUZUBUL_CATALOG_FILE=examples/catalog/sample-catalog.json npm run api:start
Then run:
    python examples/quickstart.py
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

SDK_ROOT = Path(__file__).resolve().parents[1] / "packages" / "sdk-py"
if str(SDK_ROOT) not in sys.path:
    sys.path.insert(0, str(SDK_ROOT))

from ucuzubul import UcuzuBulClient  # noqa: E402


def main() -> None:
    base_url = os.environ.get("UCUZUBUL_API_URL", "http://127.0.0.1:3001")
    token = os.environ.get("UCUZUBUL_API_TOKEN")

    with UcuzuBulClient(base_url=base_url, api_token=token) as client:
        print("API Health:", client.health()["status"])
        comparison = client.compare_prices("iPhone 13 128 GB")
        print("Market Estimate:", comparison.get("marketEstimate"))
        defects = client.detect_defects("Scratch-free, tamir görmemiş, no box")
        print("Defect Check:", defects)


if __name__ == "__main__":
    main()
