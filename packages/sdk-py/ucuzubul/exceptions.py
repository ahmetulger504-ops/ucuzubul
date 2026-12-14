"""Custom exceptions for the UcuzuBul Python SDK."""


class UcuzuBulError(Exception):
    """Base exception for UcuzuBul SDK errors."""


class UcuzuBulApiError(UcuzuBulError):
    """Raised when the REST API returns an error status."""

    def __init__(self, message: str, status: int, code: str = "API_ERROR", retryable: bool = False):
        super().__init__(message)
        self.status = status
        self.code = code
        self.retryable = retryable


class UcuzuBulTimeoutError(UcuzuBulError):
    """Raised when a request times out."""
