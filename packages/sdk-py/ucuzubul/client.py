"""Zero-dependency HTTP client for the UcuzuBul REST API."""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

from .exceptions import UcuzuBulApiError, UcuzuBulTimeoutError
from .models import ListingInput, MarketplaceSource


def _normalize_listing(item: ListingInput | dict[str, Any]) -> dict[str, Any]:
    return item.to_dict() if isinstance(item, ListingInput) else item


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class UcuzuBulClient:
    """Synchronous typed client for the UcuzuBul REST API."""

    def __init__(
        self,
        base_url: str = "http://localhost:3001",
        api_token: str | None = None,
        timeout: float = 20.0,
        max_retries: int = 2,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.api_token = api_token
        self.timeout = timeout
        self.max_retries = min(5, max(0, max_retries))
        self._opener = urllib.request.build_opener(_NoRedirect())

    def __enter__(self) -> "UcuzuBulClient":
        return self

    def __exit__(self, *_args: object) -> None:
        return None

    def _request(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        url = f"{self.base_url}{path}"
        headers: dict[str, str] = {"Accept": "application/json"}
        data: bytes | None = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(payload).encode("utf-8")
        if self.api_token:
            headers["Authorization"] = f"Bearer {self.api_token}"

        retries = 0 if path.startswith("/v1/tracker") and method != "GET" else self.max_retries
        last_exc: Exception | None = None
        for attempt in range(retries + 1):
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            try:
                with self._opener.open(req, timeout=self.timeout) as resp:
                    raw = resp.read().decode("utf-8")
                    try:
                        parsed = json.loads(raw) if raw else {}
                        if not isinstance(parsed, dict):
                            raise ValueError("Expected JSON object")
                        return parsed
                    except ValueError as err:
                        raise UcuzuBulApiError("Invalid JSON response from API", status=resp.status, code="INVALID_RESPONSE") from err
            except urllib.error.HTTPError as err:
                raw_err = err.read().decode("utf-8", errors="replace")
                try:
                    err_json = json.loads(raw_err)
                    if not isinstance(err_json, dict):
                        err_json = {}
                except ValueError:
                    err_json = {}
                retryable = err.code in (429, 502, 503, 504)
                api_err = UcuzuBulApiError(
                    str(err_json.get("message") or f"HTTP {err.code}"),
                    status=err.code,
                    code=str(err_json.get("code") or "API_ERROR"),
                    retryable=retryable,
                )
                if retryable and attempt < retries:
                    last_exc = api_err
                    time.sleep(0.2 * (2**attempt))
                    continue
                raise api_err from err
            except (urllib.error.URLError, TimeoutError) as err:
                if isinstance(err, TimeoutError) or "timed out" in str(err).lower():
                    last_exc = UcuzuBulTimeoutError(str(err))
                else:
                    last_exc = UcuzuBulApiError(str(err), status=0, code="NETWORK_ERROR", retryable=True)
                if attempt < retries:
                    time.sleep(0.2 * (2**attempt))
                    continue
                raise last_exc from err

        if last_exc is not None:
            raise last_exc
        raise UcuzuBulApiError("Request failed", status=0, code="UNKNOWN")

    def health(self) -> dict[str, Any]:
        """Check REST API readiness and cache telemetry."""
        return self._request("GET", "/health")

    def openapi(self) -> dict[str, Any]:
        """Fetch the OpenAPI 3.1 specification."""
        return self._request("GET", "/openapi.json")

    def search_products(
        self,
        query: str,
        *,
        country: str | None = None,
        sources: list[MarketplaceSource] | None = None,
        mode: str = "safe",
        min_price_tl: float | None = None,
        max_price_tl: float | None = None,
        city: str | None = None,
        limit_per_source: int = 15,
        verify_freshness: bool = False,
        use_cache: bool = True,
        max_api_calls: int | None = None,
    ) -> dict[str, Any]:
        """Search second-hand marketplaces with defect filtering and market stats."""
        body: dict[str, Any] = {
            "query": query,
            "mode": mode,
            "limitPerSource": limit_per_source,
            "verifyFreshness": verify_freshness,
            "useCache": use_cache,
        }
        if max_api_calls is not None:
            body["maxApiCalls"] = max_api_calls
        if country is not None:
            body["country"] = country
        if sources is not None:
            body["sources"] = sources
        if min_price_tl is not None:
            body["minPriceTL"] = min_price_tl
        if max_price_tl is not None:
            body["maxPriceTL"] = max_price_tl
        if city is not None:
            body["city"] = city
        return self._request("POST", "/v1/search", body)

    def compare_prices(
        self,
        query: str,
        *,
        sources: list[MarketplaceSource] | None = None,
        limit_per_source: int = 15,
        use_cache: bool = True,
        max_api_calls: int | None = None,
    ) -> dict[str, Any]:
        """Compare lowest and median clean prices across marketplaces."""
        body: dict[str, Any] = {
            "query": query,
            "limitPerSource": limit_per_source,
            "useCache": use_cache,
        }
        if max_api_calls is not None:
            body["maxApiCalls"] = max_api_calls
        if sources is not None:
            body["sources"] = sources
        return self._request("POST", "/v1/compare", body)

    def analyze_listing(
        self,
        *,
        url: str | None = None,
        source: MarketplaceSource | None = None,
        title: str | None = None,
        description: str | None = None,
        price_tl: float | None = None,
        city: str | None = None,
        query: str | None = None,
        verify_availability: bool = False,
        compare_to_market: bool = False,
    ) -> dict[str, Any]:
        """Analyze a specific listing URL or raw text."""
        body: dict[str, Any] = {
            "verifyAvailability": verify_availability,
            "compareToMarket": compare_to_market,
        }
        for k, v in (
            ("url", url),
            ("source", source),
            ("title", title),
            ("description", description),
            ("priceTL", price_tl),
            ("city", city),
            ("query", query),
        ):
            if v is not None:
                body[k] = v
        return self._request("POST", "/v1/listings/analyze", body)

    def detect_defects(self, text: str) -> dict[str, Any]:
        """Run negation-aware Turkish defect and condition detection."""
        return self._request("POST", "/v1/defects/detect", {"text": text})

    def estimate_market_value(
        self,
        query: str,
        *,
        sources: list[MarketplaceSource] | None = None,
        listings: list[ListingInput | dict[str, Any]] | None = None,
        include_defective: bool = False,
        limit_per_source: int = 15,
    ) -> dict[str, Any]:
        """Estimate IQR-filtered fair market value in TRY."""
        body: dict[str, Any] = {
            "query": query,
            "includeDefective": include_defective,
            "limitPerSource": limit_per_source,
        }
        if sources is not None:
            body["sources"] = sources
        if listings is not None:
            body["listings"] = [_normalize_listing(item) for item in listings]
        return self._request("POST", "/v1/market-value", body)

    def calculate_deal_score(
        self,
        listing: ListingInput | dict[str, Any],
        *,
        query: str | None = None,
        benchmark_listings: list[ListingInput | dict[str, Any]] | None = None,
        sources: list[MarketplaceSource] | None = None,
    ) -> dict[str, Any]:
        """Score a listing (0-100) relative to fair market median and risk."""
        body: dict[str, Any] = {"listing": _normalize_listing(listing)}
        if query is not None:
            body["query"] = query
        if benchmark_listings is not None:
            body["benchmarkListings"] = [_normalize_listing(item) for item in benchmark_listings]
        if sources is not None:
            body["sources"] = sources
        return self._request("POST", "/v1/deal-score", body)

    def assess_listing_risk(
        self,
        listing: ListingInput | dict[str, Any],
        *,
        query: str | None = None,
        benchmark_listings: list[ListingInput | dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Assess listing fraud, defect, and anomaly risk."""
        body: dict[str, Any] = {"listing": _normalize_listing(listing)}
        if query is not None:
            body["query"] = query
        if benchmark_listings is not None:
            body["benchmarkListings"] = [_normalize_listing(item) for item in benchmark_listings]
        return self._request("POST", "/v1/risk/assess", body)

    def find_alternatives(
        self,
        query: str,
        *,
        sources: list[MarketplaceSource] | None = None,
        exclude_sources: list[MarketplaceSource] | None = None,
        target_url: str | None = None,
        max_price_tl: float | None = None,
        preferred_city: str | None = None,
        limit: int = 5,
        listings: list[ListingInput | dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Find ranked clean, low-risk alternative listings."""
        body: dict[str, Any] = {"query": query, "limit": limit}
        if sources is not None:
            body["sources"] = sources
        if exclude_sources is not None:
            body["excludeSources"] = exclude_sources
        if target_url is not None:
            body["targetUrl"] = target_url
        if max_price_tl is not None:
            body["maxPriceTL"] = max_price_tl
        if preferred_city is not None:
            body["preferredCity"] = preferred_city
        if listings is not None:
            body["listings"] = [_normalize_listing(item) for item in listings]
        return self._request("POST", "/v1/alternatives", body)

    def track_price(
        self,
        action: Literal["watch", "check", "list", "history", "remove"],
        *,
        id_or_query: str | None = None,
        query: str | None = None,
        sources: list[MarketplaceSource] | None = None,
        target_price_tl: float | None = None,
        city: str | None = None,
    ) -> dict[str, Any]:
        """Manage product price watches and snapshots."""
        body: dict[str, Any] = {"action": action}
        if id_or_query is not None:
            body["idOrQuery"] = id_or_query
        if query is not None:
            body["query"] = query
        if sources is not None:
            body["sources"] = sources
        if target_price_tl is not None:
            body["targetPriceTL"] = target_price_tl
        if city is not None:
            body["city"] = city
        return self._request("POST", "/v1/tracker", body)

    def list_watches(self) -> dict[str, Any]:
        """List all watched product price trackers."""
        return self._request("GET", "/v1/tracker")

    def remove_watch(self, watch_id: str) -> dict[str, Any]:
        """Delete a watched product price tracker by ID."""
        return self._request("DELETE", f"/v1/tracker/{urllib.parse.quote(watch_id, safe='')}")
