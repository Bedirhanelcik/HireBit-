"""Scanned PDFs and resume images are read by the model, not refused."""

import base64
from types import SimpleNamespace

import pytest

from cvai.orchestrator import specialists
from cvai.orchestrator.specialists import NotUsable, _read_document
from cvai.observability import RunRecorder

TEXT = "Ayşe Demir\nFrontend Developer at Acme. " + "Built React interfaces and design systems. " * 8


class FakeProvider:
    fast_model = "fast"

    def __init__(self, answer: str) -> None:
        self.answer = answer
        self.media = None

    def text(self, **kwargs):
        self.media = kwargs["media"]
        return self.answer


class FakeTools:
    def __init__(self, result):
        self.result = result
        self.calls = 0

    def call(self, tool, **kwargs):
        self.calls += 1
        return self.result


def _context(filename: str, provider, tools):
    file = SimpleNamespace(filename=filename, content_base64=base64.b64encode(b"bytes").decode())
    return SimpleNamespace(files={"resume": file}, team=SimpleNamespace(provider=provider, tools=tools), ledger=None)


def _read(context):
    return _read_document(
        "resume", specialists.Agent.RESUME, specialists.Capability.RESUME_ANALYSIS, context, RunRecorder()
    )


def test_a_scanned_pdf_is_transcribed():
    provider = FakeProvider(TEXT)
    tools = FakeTools({"error": {"code": "no_text_layer", "message": "Almost no text."}})
    document = _read(_context("cv.pdf", provider, tools))
    assert document["text"] == TEXT
    assert provider.media.mime_type == "application/pdf"


def test_an_image_goes_straight_to_the_model():
    provider = FakeProvider(TEXT)
    tools = FakeTools({})
    document = _read(_context("cv.JPG", provider, tools))
    assert document["text"] == TEXT
    assert provider.media.mime_type == "image/jpeg"
    assert tools.calls == 0


def test_too_little_text_is_still_refused():
    provider = FakeProvider("blurry")
    tools = FakeTools({"error": {"code": "no_text_layer", "message": "Almost no text."}})
    with pytest.raises(NotUsable):
        _read(_context("cv.pdf", provider, tools))
