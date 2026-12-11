from __future__ import annotations

from typing import Any

from jinja2 import Template


def render_template(template: str, vars: dict[str, str]) -> str:
    return Template(template).render(**vars)


def render_value(value: Any, vars: dict[str, str]) -> Any:
    if isinstance(value, str):
        return render_template(value, vars)
    if isinstance(value, dict):
        return {k: render_value(v, vars) for k, v in value.items()}
    if isinstance(value, list):
        return [render_value(v, vars) for v in value]
    return value
