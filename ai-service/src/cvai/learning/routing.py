"""Routing corrections: requests the router got wrong, with the right answer.

They come from the labelled evaluation set, never from users' messages, and
the router is shown the most similar few as examples.
"""

from __future__ import annotations

from langgraph.store.base import BaseStore

NAMESPACE = ("routing_examples",)


def add(store: BaseStore, key: str, question: str, capabilities: list[str]) -> None:
    store.put(NAMESPACE, key, {"content": question, "capabilities": sorted(capabilities)})


def similar(store: BaseStore, question: str, k: int = 3) -> list[tuple[str, list[str]]]:
    found = store.search(NAMESPACE, query=question, limit=k)
    return [(item.value["content"], item.value["capabilities"]) for item in found]
