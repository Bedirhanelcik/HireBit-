import pytest
from pydantic import ValidationError

from promptevals.config import load_suite

VALID_YAML = """
providers:
  - id: p1
    type: anthropic
    model: claude-haiku-4-5
prompts:
  - id: pr1
    provider: p1
    template: "Hello {{input}}"
tests:
  - id: t1
    vars: {input: "world"}
    assertions:
      - type: contains
        value: "world"
"""


def test_load_valid_suite(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(VALID_YAML)
    suite = load_suite(path)
    assert suite.providers[0].id == "p1"
    assert suite.prompts[0].provider == "p1"
    assert suite.tests[0].assertions[0].type == "contains"


def test_load_suite_unknown_provider(tmp_path):
    bad_yaml = VALID_YAML.replace("provider: p1", "provider: missing")
    path = tmp_path / "suite.yaml"
    path.write_text(bad_yaml)
    with pytest.raises(ValueError, match="unknown provider"):
        load_suite(path)


def test_load_suite_invalid_assertion_type(tmp_path):
    bad_yaml = VALID_YAML.replace("type: contains", "type: not_a_real_type")
    path = tmp_path / "suite.yaml"
    path.write_text(bad_yaml)
    with pytest.raises(ValidationError):
        load_suite(path)


def test_http_provider_config():
    from promptevals.config import Suite

    suite = Suite.model_validate(
        {
            "providers": [
                {
                    "id": "rag",
                    "type": "http",
                    "url": "http://localhost:8000/query",
                    "body": {"question": "{{input}}"},
                    "response_field": "answer",
                }
            ],
            "prompts": [{"id": "p", "provider": "rag"}],
            "tests": [
                {
                    "id": "t",
                    "vars": {"input": "hi"},
                    "assertions": [{"type": "max_length", "value": 10}],
                }
            ],
        }
    )
    assert suite.providers[0].url == "http://localhost:8000/query"


def test_gemini_provider_config_defaults():
    from promptevals.config import Suite

    suite = Suite.model_validate(
        {
            "providers": [{"id": "g1", "type": "gemini"}],
            "prompts": [{"id": "p", "provider": "g1", "template": "{{input}}"}],
            "tests": [
                {
                    "id": "t",
                    "vars": {"input": "hi"},
                    "assertions": [{"type": "max_length", "value": 10}],
                }
            ],
        }
    )
    provider = suite.providers[0]
    assert provider.model == "gemini-2.5-flash"
    assert provider.temperature == 0.0
    assert provider.max_output_tokens == 1024
    assert provider.free_tier is True
