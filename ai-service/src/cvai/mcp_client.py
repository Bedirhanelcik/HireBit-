"""How the agents reach their tools: an MCP client behind a plain function call.

The agents are synchronous and the MCP SDK is not, so one background thread
owns the connection and everyone else hands it work. The server process starts
with the first call and is started again if it dies.
"""

from __future__ import annotations

import asyncio
import atexit
import logging
import os
import sys
import threading
from concurrent.futures import Future
from pathlib import Path
from typing import Any, Protocol

from mcp import Client, StdioServerParameters

import cvai

logger = logging.getLogger(__name__)

CALL_TIMEOUT_SECONDS = 90.0
START_TIMEOUT_SECONDS = 60.0


class ToolFailed(RuntimeError):
    """The tool answered with an error, or could not be reached."""


class Tools(Protocol):
    def call(self, tool: str, **arguments: Any) -> dict[str, Any]: ...


def server_parameters() -> StdioServerParameters:
    """The project's own server, run by this interpreter from this source."""
    source = str(Path(cvai.__file__).resolve().parents[1])
    return StdioServerParameters(
        command=sys.executable,
        args=["-m", "cvai.mcp_server"],
        env={**os.environ, "PYTHONPATH": source, "PYTHONIOENCODING": "utf-8"},
    )


class McpTools:
    def __init__(self, server: Any | None = None) -> None:
        """`server` is anything the SDK's client accepts. Tests pass a server
        object and stay in one process; the protocol is the same."""
        self._server = server
        self._lock = threading.Lock()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._client: Client | None = None
        self._stop: asyncio.Event | None = None
        self._thread: threading.Thread | None = None

    def call(self, tool: str, **arguments: Any) -> dict[str, Any]:
        for last_try in (False, True):
            client, loop = self._connected()
            try:
                result = asyncio.run_coroutine_threadsafe(
                    client.call_tool(tool, arguments), loop
                ).result(CALL_TIMEOUT_SECONDS)
            except Exception as exc:  # noqa: BLE001 - any transport failure
                logger.warning("MCP connection lost during %s: %s", tool, type(exc).__name__)
                self.close()
                if last_try:
                    raise ToolFailed(f"The {tool} tool could not be reached.") from exc
                continue
            if result.is_error:
                raise ToolFailed(f"The {tool} tool failed.")
            return result.structured_content or {}
        raise AssertionError("unreachable")

    def tool_names(self) -> list[str]:
        client, loop = self._connected()
        listed = asyncio.run_coroutine_threadsafe(client.list_tools(), loop)
        return [tool.name for tool in listed.result(CALL_TIMEOUT_SECONDS).tools]

    def close(self) -> None:
        with self._lock:
            loop, stop, thread = self._loop, self._stop, self._thread
            self._loop = self._client = self._stop = self._thread = None
        if loop and stop and thread:
            try:
                loop.call_soon_threadsafe(stop.set)
            except RuntimeError:
                return  # already stopped
            thread.join(timeout=10)

    def _connected(self) -> tuple[Client, asyncio.AbstractEventLoop]:
        with self._lock:
            if self._client is None or self._loop is None:
                ready: Future[None] = Future()
                thread = threading.Thread(
                    target=lambda: asyncio.run(self._hold_open(ready)),
                    name="mcp-client",
                    daemon=True,
                )
                thread.start()
                try:
                    ready.result(START_TIMEOUT_SECONDS)
                except Exception as exc:
                    raise ToolFailed("The tool server could not be started.") from exc
                self._thread = thread
                atexit.register(self.close)
            assert self._client is not None and self._loop is not None
            return self._client, self._loop

    async def _hold_open(self, ready: "Future[None]") -> None:
        # One task opens and closes the connection; the SDK requires that.
        try:
            async with Client(self._server or server_parameters()) as client:
                stop = asyncio.Event()
                self._client, self._loop, self._stop = client, asyncio.get_running_loop(), stop
                ready.set_result(None)
                await stop.wait()
        except BaseException as exc:  # noqa: BLE001 - handed to the waiting caller
            if not ready.done():
                ready.set_exception(exc)
            else:
                logger.warning("MCP connection closed: %s", type(exc).__name__)
