"""Configuration for the HireBit AI service.

Separate from `cvai.knowledge.config.Settings` on purpose: the retrieval service has its
own settings and its own deployment story, and merging them would make either
one unable to start without the other's variables.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

from cvai.provider.keypool import (
    DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS,
    DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS,
    parse_keys,
)


class CvaiSettings(BaseSettings):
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
    cvai_model: str = "gemini-3.5-flash-lite"
    #: Routing and short classification. Points at the same model by default;
    #: a deployment can split them without a code change.
    cvai_fast_model: str = "gemini-3.5-flash-lite"
    #: Tried in order when a model's free daily quota is spent (comma-separated).
    cvai_fallback_models: str = "gemini-3.1-flash-lite"

    cvai_temperature: float = 0.0
    cvai_max_output_tokens: int = 2048
    #: Thinking tokens per call, granted ON TOP of the answer's token limit.
    #: Gemini 3.x thinks by default and counts it against max_output_tokens,
    #: which cut structured answers off mid-JSON. 0 leaves thinking unset.
    cvai_thinking_budget: int = 1024
    cvai_max_attempts: int = 3
    cvai_rate_limit_cooldown_seconds: float = DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS
    cvai_auth_failure_cooldown_seconds: float = DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS

    # --- Service boundary ---------------------------------------------------

    #: Shared secret the Next.js server presents on every call. The browser
    #: never holds it and never reaches this service directly. Unset means the
    #: service refuses every request rather than defaulting to open: an
    #: unconfigured deployment must not be a public Gemini proxy.
    cvai_service_token: str | None = None
    #: Daily AI request limits for a public deployment; 0 turns a limit off (local runs, demos).
    cvai_visitor_requests_per_day: int = 0
    cvai_total_requests_per_day: int = 0

    #: Postgres connection string for retrieval (pgvector + full-text search).
    #: Supabase exposes this as the pooled connection URI. Optional so the
    #: service still starts for routing-only work and local tests.
    #: `SUPABASE_DB_URL` is the name the web app and the migrations use.
    database_url: str | None = Field(
        default=None, validation_alias=AliasChoices("SUPABASE_DB_URL", "DATABASE_URL")
    )

    # --- Operations -----------------------------------------------------------

    #: Seconds between background passes of the log analyser; 0 turns it off.
    cvai_ops_interval_seconds: float = 600
    #: Directory for `service.jsonl`; empty keeps logs on the console only.
    cvai_log_dir: str = "logs"
    #: Whether checks may open a connection to Gemini's host (off in tests).
    cvai_ops_network_checks: bool = True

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
def get_settings() -> CvaiSettings:
    """Cached so the environment is read once per process.

    `lru_cache` also gives tests a documented way to reset it
    (`get_settings.cache_clear()`).
    """
    return CvaiSettings()
