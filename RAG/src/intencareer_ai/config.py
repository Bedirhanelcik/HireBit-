"""Configuration for the IntenCareer AI service.

Separate from `rag_tr.config.Settings` on purpose: the retrieval service has its
own settings and its own deployment story, and merging them would make either
one unable to start without the other's variables.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict

from intencareer_ai.provider.keypool import (
    DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS,
    DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS,
    parse_keys,
)


class IntenCareerSettings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # --- Gemini -------------------------------------------------------------

    #: Comma-separated pool. Resilience and cooldown, NOT a quota multiplier:
    #: keys from one Google Cloud project share that project's limits. See the
    #: module docstring in provider/keypool.py.
    gemini_api_keys: str = ""
    #: The existing single-key variable. Used when the pool is unset so an
    #: existing deployment keeps working without an environment change.
    gemini_api_key: str | None = None

    #: Reasoning, synthesis and structured extraction.
    intencareer_model: str = "gemini-2.5-flash"
    #: Routing and short classification. Points at the same model by default;
    #: a deployment can split them without a code change.
    intencareer_fast_model: str = "gemini-2.5-flash"

    intencareer_temperature: float = 0.0
    intencareer_max_output_tokens: int = 2048
    intencareer_max_attempts: int = 3
    intencareer_rate_limit_cooldown_seconds: float = DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS
    intencareer_auth_failure_cooldown_seconds: float = DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS

    # --- Service boundary ---------------------------------------------------

    #: Shared secret the Next.js server presents on every call. The browser
    #: never holds it and never reaches this service directly. Unset means the
    #: service refuses every request rather than defaulting to open: an
    #: unconfigured deployment must not be a public Gemini proxy.
    intencareer_service_token: str | None = None

    #: Postgres connection string for retrieval (pgvector + full-text search).
    #: Supabase exposes this as the pooled connection URI. Optional so the
    #: service still starts for routing-only work and local tests.
    database_url: str | None = None

    #: Embeddings. Must match the dimension the migration declared (768).
    embedding_model_name: str = "gemini-embedding-001"
    embedding_dimensions: int = 768

    @property
    def key_list(self) -> list[str]:
        return parse_keys(self.gemini_api_keys, self.gemini_api_key)

    @property
    def configured(self) -> bool:
        return bool(self.key_list)


@lru_cache(maxsize=1)
def get_settings() -> IntenCareerSettings:
    """Cached so the environment is read once per process.

    `lru_cache` also gives tests a documented way to reset it
    (`get_settings.cache_clear()`).
    """
    return IntenCareerSettings()
