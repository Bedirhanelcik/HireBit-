from promptevals.assertions import (
    check_contains,
    check_is_json,
    check_max_length,
    check_not_contains,
    check_regex,
)
from promptevals.config import (
    ContainsAssertion,
    IsJsonAssertion,
    MaxLengthAssertion,
    NotContainsAssertion,
    RegexAssertion,
)


def test_check_contains_pass():
    result = check_contains(ContainsAssertion(type="contains", value="hello"), "hello world")
    assert result.passed


def test_check_contains_fail():
    result = check_contains(ContainsAssertion(type="contains", value="bye"), "hello world")
    assert not result.passed


def test_check_not_contains_pass():
    assertion = NotContainsAssertion(type="not_contains", value="bye")
    assert check_not_contains(assertion, "hello world").passed


def test_check_not_contains_fail():
    assertion = NotContainsAssertion(type="not_contains", value="hello")
    assert not check_not_contains(assertion, "hello world").passed


def test_check_regex_match():
    assertion = RegexAssertion(type="regex", pattern=r"^\d+$")
    assert check_regex(assertion, "12345").passed


def test_check_regex_no_match():
    assertion = RegexAssertion(type="regex", pattern=r"^\d+$")
    assert not check_regex(assertion, "abc").passed


def test_check_is_json_valid():
    assertion = IsJsonAssertion(type="is_json")
    assert check_is_json(assertion, '{"a": 1}').passed


def test_check_is_json_invalid():
    assertion = IsJsonAssertion(type="is_json")
    assert not check_is_json(assertion, "not json").passed


def test_check_is_json_with_schema_pass():
    schema = {"type": "object", "required": ["a"], "properties": {"a": {"type": "number"}}}
    assertion = IsJsonAssertion(type="is_json", schema=schema)
    assert check_is_json(assertion, '{"a": 1}').passed


def test_check_is_json_with_schema_fail():
    schema = {"type": "object", "required": ["a"], "properties": {"a": {"type": "number"}}}
    assertion = IsJsonAssertion(type="is_json", schema=schema)
    assert not check_is_json(assertion, '{"b": 1}').passed


def test_check_max_length_pass():
    assertion = MaxLengthAssertion(type="max_length", value=10)
    assert check_max_length(assertion, "short").passed


def test_check_max_length_fail():
    assertion = MaxLengthAssertion(type="max_length", value=3)
    assert not check_max_length(assertion, "too long").passed
