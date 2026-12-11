from __future__ import annotations

import json
import re
from typing import Any, Callable

import jsonschema

from promptevals.config import (
    ContainsAssertion,
    IsJsonAssertion,
    MaxLengthAssertion,
    NotContainsAssertion,
    RegexAssertion,
)
from promptevals.models import AssertionResult


def check_contains(assertion: ContainsAssertion, output: str) -> AssertionResult:
    passed = assertion.value in output
    return AssertionResult(
        type="contains", passed=passed, detail=f"expected output to contain {assertion.value!r}"
    )


def check_not_contains(assertion: NotContainsAssertion, output: str) -> AssertionResult:
    passed = assertion.value not in output
    return AssertionResult(
        type="not_contains",
        passed=passed,
        detail=f"expected output to NOT contain {assertion.value!r}",
    )


def check_regex(assertion: RegexAssertion, output: str) -> AssertionResult:
    passed = re.search(assertion.pattern, output) is not None
    return AssertionResult(
        type="regex", passed=passed, detail=f"expected output to match pattern {assertion.pattern!r}"
    )


def check_is_json(assertion: IsJsonAssertion, output: str) -> AssertionResult:
    try:
        parsed = json.loads(output)
    except json.JSONDecodeError as exc:
        return AssertionResult(type="is_json", passed=False, detail=f"invalid JSON: {exc}")
    if assertion.schema_ is not None:
        try:
            jsonschema.validate(instance=parsed, schema=assertion.schema_)
        except jsonschema.ValidationError as exc:
            return AssertionResult(
                type="is_json", passed=False, detail=f"schema mismatch: {exc.message}"
            )
    return AssertionResult(type="is_json", passed=True, detail="valid JSON")


def check_max_length(assertion: MaxLengthAssertion, output: str) -> AssertionResult:
    passed = len(output) <= assertion.value
    return AssertionResult(
        type="max_length",
        passed=passed,
        detail=f"expected length <= {assertion.value}, got {len(output)}",
    )


SYNC_CHECKERS: dict[str, Callable[[Any, str], AssertionResult]] = {
    "contains": check_contains,
    "not_contains": check_not_contains,
    "regex": check_regex,
    "is_json": check_is_json,
    "max_length": check_max_length,
}
