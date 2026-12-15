"""Unit tests for the UcuzuBul Python SDK."""

from __future__ import annotations

import json
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

SDK_ROOT = Path(__file__).resolve().parents[1]
if str(SDK_ROOT) not in sys.path:
    sys.path.insert(0, str(SDK_ROOT))

from ucuzubul import ListingInput, UcuzuBulApiError, UcuzuBulClient


class _MockState:
    calls: list[tuple[str, str, dict[str, Any] | None, str | None]] = []
    fail_once = False


class _Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return

    def _send(self, code: int, payload: dict[str, Any]) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:  # noqa: N802
        _MockState.calls.append(("GET", self.path, None, self.headers.get("Authorization")))
        if self.path == "/redirect/health":
            self.send_response(302)
            self.send_header("Location", "/health")
            self.end_headers()
            return
        if self.path == "/bad/health":
            self._send(200, ["not", "an", "object"])
            return
        if self.path == "/health":
            self._send(200, {"status": "ok"})
            return
        if self.path == "/v1/tracker":
            self._send(200, {"count": 1, "watches": [{"id": "ps5-all"}]})
            return
        self._send(404, {"error": True, "code": "NOT_FOUND", "message": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length).decode("utf-8")) if length else {}
        auth = self.headers.get("Authorization")
        _MockState.calls.append(("POST", self.path, body, auth))

        if auth != "Bearer test-secret":
            self._send(401, {"error": True, "code": "UNAUTHORIZED", "message": "Unauthorized"})
            return

        if _MockState.fail_once:
            _MockState.fail_once = False
            self._send(429, {"error": True, "code": "RATE_LIMITED", "message": "Slow down"})
            return

        if self.path == "/v1/search":
            self._send(200, {"query": body["query"], "totalCount": 1, "listings": []})
            return
        if self.path == "/v1/defects/detect":
            self._send(200, {"hasDefect": False, "conditionGrade": "mint"})
            return
        if self.path == "/v1/deal-score":
            self._send(200, {"deal": {"dealScore": 82, "tier": "exceptional"}})
            return
        self._send(200, {"ok": True, "path": self.path, "body": body})

    def do_DELETE(self) -> None:  # noqa: N802
        _MockState.calls.append(("DELETE", self.path, None, self.headers.get("Authorization")))
        self._send(200, {"removed": True, "id": self.path.split("/")[-1]})


class TestUcuzuBulClient(unittest.TestCase):
    server: ThreadingHTTPServer
    base_url: str

    @classmethod
    def setUpClass(cls) -> None:
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
        port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self) -> None:
        _MockState.calls.clear()
        _MockState.fail_once = False

    def test_all_primary_operations_and_retry(self) -> None:
        _MockState.fail_once = True
        with UcuzuBulClient(base_url=self.base_url, api_token="test-secret", max_retries=2) as client:
            self.assertEqual(client.health()["status"], "ok")
            search = client.search_products("iPhone 13", sources=["sahibinden"], max_price_tl=25000)
            self.assertEqual(search["query"], "iPhone 13")
            defects = client.detect_defects("çiziksiz arızasız")
            self.assertFalse(defects["hasDefect"])
            deal = client.calculate_deal_score(ListingInput(title="iPhone 13 22000 TL", priceTL=22000), query="iPhone 13")
            self.assertEqual(deal["deal"]["dealScore"], 82)
            self.assertEqual(client.list_watches()["count"], 1)
            self.assertTrue(client.remove_watch("ps5-all")["removed"])

    def test_redirect_not_followed_with_credentials(self) -> None:
        client = UcuzuBulClient(base_url=self.base_url + "/redirect", api_token="test-secret")
        with self.assertRaises(UcuzuBulApiError) as ctx:
            client.health()
        self.assertEqual(ctx.exception.status, 302)
        self.assertEqual(len(_MockState.calls), 1)

    def test_invalid_json_response_is_structured_error(self) -> None:
        client = UcuzuBulClient(base_url=self.base_url + "/bad")
        with self.assertRaises(UcuzuBulApiError) as ctx:
            client.health()
        self.assertEqual(ctx.exception.code, "INVALID_RESPONSE")

    def test_tracker_mutations_are_not_replayed(self) -> None:
        _MockState.fail_once = True
        client = UcuzuBulClient(base_url=self.base_url, api_token="test-secret", max_retries=2)
        with self.assertRaises(UcuzuBulApiError) as ctx:
            client.track_price("check", id_or_query="ps5-all")
        self.assertEqual(ctx.exception.status, 429)
        self.assertEqual(len(_MockState.calls), 1)

    def test_unauthorized_raises_non_retryable_api_error(self) -> None:
        client = UcuzuBulClient(base_url=self.base_url, api_token="wrong-token")
        with self.assertRaises(UcuzuBulApiError) as ctx:
            client.detect_defects("test text")
        self.assertEqual(ctx.exception.status, 401)
        self.assertFalse(ctx.exception.retryable)


if __name__ == "__main__":
    unittest.main()
