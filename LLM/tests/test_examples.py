from pathlib import Path

import pytest

from promptevals.config import load_suite

EXAMPLES_DIR = Path(__file__).parent.parent / "examples"
EXAMPLE_FILES = [
    "support_email_classification.yaml",
    "json_reliability.yaml",
    "rag_http_example.yaml",
    "gemini_quick_check.yaml",
]


@pytest.mark.parametrize("filename", EXAMPLE_FILES)
def test_example_suite_parses(filename):
    suite = load_suite(EXAMPLES_DIR / filename)
    assert len(suite.providers) >= 1
    assert len(suite.prompts) >= 1
    assert len(suite.tests) >= 1
