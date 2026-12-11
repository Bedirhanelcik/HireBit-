from promptevals.templating import render_template, render_value


def test_render_template_substitutes_variable():
    assert render_template("Hello {{name}}", {"name": "world"}) == "Hello world"


def test_render_template_no_variables():
    assert render_template("Hello", {}) == "Hello"


def test_render_value_renders_nested_dict():
    value = {"question": "{{input}}", "meta": {"lang": "{{lang}}"}}
    rendered = render_value(value, {"input": "hi", "lang": "en"})
    assert rendered == {"question": "hi", "meta": {"lang": "en"}}


def test_render_value_renders_list():
    value = ["{{a}}", "{{b}}"]
    assert render_value(value, {"a": "1", "b": "2"}) == ["1", "2"]


def test_render_value_passes_through_non_strings():
    assert render_value(42, {}) == 42
