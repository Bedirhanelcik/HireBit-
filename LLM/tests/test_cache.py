from promptevals.cache import CachedResponse, DiskCache, cache_key


def test_cache_key_is_deterministic():
    k1 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    k2 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    assert k1 == k2


def test_cache_key_changes_with_input():
    k1 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    k2 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "goodbye")
    assert k1 != k2


def test_cache_key_changes_with_params():
    k1 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    k2 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 1}, "hello")
    assert k1 != k2


def test_cache_miss_returns_none(tmp_path):
    cache = DiskCache(tmp_path)
    assert cache.get("missing-key") is None


def test_cache_roundtrip(tmp_path):
    cache = DiskCache(tmp_path)
    key = cache_key("anthropic", "m", {}, "in")
    cache.set(key, CachedResponse(output_text="out", input_tokens=1, output_tokens=2))
    cached = cache.get(key)
    assert cached is not None
    assert cached.output_text == "out"
    assert cached.input_tokens == 1
    assert cached.output_tokens == 2


def test_cache_creates_directory(tmp_path):
    target = tmp_path / "nested" / "cache"
    DiskCache(target)
    assert target.exists()
