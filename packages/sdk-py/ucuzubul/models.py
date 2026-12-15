"""Typed request helpers for the UcuzuBul Python SDK."""

from dataclasses import dataclass, asdict
from typing import Any, Literal

MarketplaceSource = Literal["sahibinden", "dolap", "letgo", "gardrops", "kleinanzeigen", "leboncoin", "wallapop", "subito", "marktplaats", "ebay_uk", "gumtree", "ebay_us", "mercari_us"]


@dataclass
class ListingInput:
    """Input payload describing a marketplace listing."""

    title: str
    source: MarketplaceSource = "sahibinden"
    description: str = ""
    priceTL: float | None = None
    city: str | None = None
    url: str | None = None
    id: str | None = None

    def to_dict(self) -> dict[str, Any]:
        """Serialize non-None fields to JSON-compatible dict."""
        return {k: v for k, v in asdict(self).items() if v is not None}
