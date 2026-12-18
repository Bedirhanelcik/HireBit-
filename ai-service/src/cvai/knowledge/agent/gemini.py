"""AgentLLM'in Gemini (Google AI Studio free tier) implementasyonu.

ResearchAgent bu modulu tanimaz: yalnizca dort metotluk AgentLLM yuzeyini
cagirir. Saglayici degistirmek icin dongude tek satir degismesi gerekmez.

Kararlar structured output (response_schema) ile alinir, serbest metin
ayristirilmaz; sicaklik 0 ve ayristirma hatalarinda guvenli tarafa dusen
varsayilanlar sayesinde davranis olabildigince deterministiktir.
"""

import time

from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, Field

from cvai.knowledge.agent.config import AgentSettings
from cvai.knowledge.agent.contracts import PassageAssessment, RetrievalDecision
from cvai.knowledge.contracts import Passage
from cvai.knowledge.i18n import (
    CORPUS_LANGUAGE_NAME,
    DEFAULT_LANGUAGE,
    LanguagePack,
    get_language_pack,
)
from cvai.prompts import load_prompt

DEFAULT_MAX_OUTPUT_TOKENS = 1024
# Free tier dakikada 5 istekle sinirli; kisa bir bekleyisle yeniden denemek
# tum kosuyu bir kota hatasina kurban etmekten iyidir.
DEFAULT_MAX_RETRIES = 3
DEFAULT_RETRY_DELAY_SECONDS = 20.0


class RetrievalDecisionOut(BaseModel):
    """Gemini'den beklenen karar semasi: arama gerekli mi?"""

    needs_retrieval: bool
    search_query: str | None = None
    reason: str = Field(default="", max_length=200)


class PassageAssessmentOut(BaseModel):
    """Gemini'den beklenen karar semasi: pasajlar yeterli mi, yeni sorgu ne?"""

    sufficient: bool
    refined_query: str | None = None
    reason: str = Field(default="", max_length=200)


class SynthesisOut(BaseModel):
    answer: str


# System prompt'lar kasitli olarak Ingilizce ve dil-notr yazildi: ayni prompt
# yedi arayuz dili icin kullaniliyor ve sonuna o dilin direktifi ekleniyor.
# Onceki surum "Bir Turkce soru-cevap asistanisin" diyordu; modele Turkce
# asistan oldugunu soyleyip Fransizca cevap istemek celisikti.
#
# Arama sorgusu ile cevap dili AYRILIR. Sorgu korpusun dilinde (Turkce)
# uretilir -- BM25 tam token esleymesi yaptigi icin baska bir dilde yazilmis
# bir sorgu anahtar kelime tarafini tamamen kor birakir. Cevap ve kullaniciya
# gorunen gerekceler ise kullanicinin sectigi dilde uretilir.

# Read on every call, not at import: the active version can change (the
# learning gate promotes one, an experiment pins one with `prompts.using`).
def _decide_system() -> str:
    return load_prompt("knowledge", "decide", corpus_language=CORPUS_LANGUAGE_NAME)


def _assess_system() -> str:
    return load_prompt("knowledge", "assess", corpus_language=CORPUS_LANGUAGE_NAME)


def _synthesize_system() -> str:
    return load_prompt("knowledge", "synthesize")


def _direct_system() -> str:
    return load_prompt("knowledge", "direct")


def _with_language(system: str, pack: LanguagePack) -> str:
    """Dil direktifini system prompt'un sonuna ekler.

    Sonda duruyor cunku modeller son talimati daha guclu takip ediyor. Tek bir
    cumle oldugu icin token maliyeti ihmal edilebilir ve ek bir API cagrisi
    gerektirmez: dil destegi cagri sayisini degistirmez."""
    return system + "\n\n" + pack.directive


def _format_passages(passages: list[Passage]) -> str:
    lines = []
    for passage in passages:
        page = f", page {passage.page_number}" if passage.page_number is not None else ""
        lines.append(f"[{passage.chunk_id}] ({passage.source_file}{page}): {passage.text}")
    return "\n\n".join(lines)


THINKING_BUDGET = 1024


def _daily_quota_spent(exc: genai_errors.APIError) -> bool:
    """A 429 for the free tier's requests-per-day limit, not a per-minute one."""
    return getattr(exc, "code", None) == 429 and "PerDay" in str(exc)


class GeminiAgentLLM:
    """AgentLLM'in dort islemini Gemini uzerinden karsilar."""

    def __init__(
        self,
        client,
        model: str = "gemini-3.5-flash",
        *,
        temperature: float = 0.0,
        max_output_tokens: int = DEFAULT_MAX_OUTPUT_TOKENS,
        max_retries: int = DEFAULT_MAX_RETRIES,
        retry_delay_seconds: float = DEFAULT_RETRY_DELAY_SECONDS,
        sleep=time.sleep,
        language: str = DEFAULT_LANGUAGE,
        fallback_models: tuple[str, ...] = (),
    ) -> None:
        self._client = client
        self.model = model
        #: Used in order once a model's free daily quota is spent, like the
        #: other agents' provider does.
        self._fallback_models = tuple(m for m in fallback_models if m != model)
        self._pack = get_language_pack(language)
        self._temperature = temperature
        self._max_output_tokens = max_output_tokens
        self._max_retries = max_retries
        self._retry_delay_seconds = retry_delay_seconds
        self._sleep = sleep
        self.retry_count = 0
        self.call_count = 0
        self.input_tokens = 0
        self.output_tokens = 0

    @property
    def language(self) -> str:
        return self._pack.code

    def for_language(self, language: str) -> "GeminiAgentLLM":
        """Ayni client'i paylasan, baska dilde cevap veren bir kopya dondurur.

        Istek basina yeni bir Gemini client kurulmaz; yalnizca system prompt'a
        eklenen direktif degisir. Sayaclar paylasilmaz: her kopya kendi cagri
        sayisini tutar."""
        if get_language_pack(language).code == self._pack.code:
            return self
        return GeminiAgentLLM(
            self._client,
            self.model,
            temperature=self._temperature,
            max_output_tokens=self._max_output_tokens,
            max_retries=self._max_retries,
            retry_delay_seconds=self._retry_delay_seconds,
            sleep=self._sleep,
            language=language,
            fallback_models=self._fallback_models,
        )

    @classmethod
    def from_env(cls, settings: AgentSettings | None = None) -> "GeminiAgentLLM":
        """GEMINI_API_KEY ve GEMINI_AGENT_MODEL'i .env'den okuyarak kurar."""
        settings = settings or AgentSettings()
        if not settings.gemini_api_key:
            raise RuntimeError(
                "GEMINI_API_KEY tanimli degil; Gemini agent LLM'i kurulamaz. "
                ".env dosyasina ekleyin."
            )
        from google import genai

        fallbacks = tuple(m.strip() for m in settings.cvai_fallback_models.split(",") if m.strip())
        return cls(
            genai.Client(api_key=settings.gemini_api_key),
            model=settings.gemini_agent_model,
            fallback_models=fallbacks,
        )

    def _is_retryable(self, exc: genai_errors.APIError) -> bool:
        code = getattr(exc, "code", None)
        if code is None:
            return False
        # promptevals'taki ayni mantik: Gemini'nin 4xx/5xx ayrimi
        # yeniden-denenebilirlige gore degil, bu yuzden kod dogrudan bakilir.
        return code == 429 or code >= 500

    def _call_with_retry(self, prompt: str, config):
        delay = self._retry_delay_seconds
        for attempt in range(self._max_retries + 1):
            try:
                return self._client.models.generate_content(
                    model=self.model, contents=prompt, config=config
                )
            except genai_errors.APIError as exc:
                if _daily_quota_spent(exc) and self._fallback_models:
                    # Waiting cannot help until tomorrow: move to the next model
                    # for this and every later call of this agent.
                    self.model, *rest = self._fallback_models
                    self._fallback_models = tuple(rest)
                    return self._call_with_retry(prompt, config)
                if not self._is_retryable(exc) or attempt == self._max_retries:
                    raise
                self.retry_count += 1
                self._sleep(delay)
                delay = min(delay * 2, 60.0)

    def _generate(self, system: str, prompt: str, schema: type[BaseModel] | None):
        self.call_count += 1
        config_kwargs = {
            "system_instruction": system,
            "temperature": self._temperature,
            # Gemini 3.x counts thinking against this limit; a capped thinking
            # budget on top keeps answers from being cut off mid-JSON.
            "max_output_tokens": self._max_output_tokens + THINKING_BUDGET,
            "thinking_config": types.ThinkingConfig(thinking_budget=THINKING_BUDGET),
            # Pydantic semasi verildiginde SDK otomatik fonksiyon cagrisi (AFC)
            # tespiti yapip her istekte uyari basiyor; burada tool cagrisi
            # kullanmadigimiz icin kapatiliyor.
            "automatic_function_calling": types.AutomaticFunctionCallingConfig(disable=True),
        }
        if schema is not None:
            config_kwargs["response_mime_type"] = "application/json"
            config_kwargs["response_schema"] = schema
        config = types.GenerateContentConfig(**config_kwargs)
        response = self._call_with_retry(prompt, config)
        usage = getattr(response, "usage_metadata", None)
        if usage is not None:
            self.input_tokens += getattr(usage, "prompt_token_count", 0) or 0
            self.output_tokens += getattr(usage, "candidates_token_count", 0) or 0
        return response

    def needs_retrieval(self, question: str) -> RetrievalDecision:
        response = self._generate(
            _with_language(_decide_system(), self._pack),
            f"Question: {question}",
            RetrievalDecisionOut,
        )
        parsed = getattr(response, "parsed", None)
        if not isinstance(parsed, RetrievalDecisionOut):
            # Ayristirma basarisiz: aramayi denemek, cevabi uydurmaktan guvenli.
            return RetrievalDecision(
                needs_retrieval=True,
                search_query=None,
                reason=self._pack.decision_unparsed,
            )
        return RetrievalDecision(
            needs_retrieval=parsed.needs_retrieval,
            search_query=(parsed.search_query or "").strip() or None,
            reason=parsed.reason,
        )

    def assess_passages(self, question: str, passages: list[Passage]) -> PassageAssessment:
        if not passages:
            # Degerlendirilecek metin yok; API cagrisi harcamadan karar verilir.
            return PassageAssessment(
                sufficient=False, refined_query=None, reason=self._pack.no_passages_found
            )

        prompt = f"Question: {question}\n\nPassages:\n{_format_passages(passages)}"
        response = self._generate(
            _with_language(_assess_system(), self._pack), prompt, PassageAssessmentOut
        )
        parsed = getattr(response, "parsed", None)
        if not isinstance(parsed, PassageAssessmentOut):
            return PassageAssessment(
                sufficient=False,
                refined_query=None,
                reason=self._pack.assessment_unparsed,
            )
        return PassageAssessment(
            sufficient=parsed.sufficient,
            refined_query=(parsed.refined_query or "").strip() or None,
            reason=parsed.reason,
        )

    def synthesize(self, question: str, passages: list[Passage]) -> str:
        prompt = (
            f"Question: {question}\n\n"
            f"Passages you may use (cite only these identifiers):\n"
            f"{_format_passages(passages)}"
        )
        response = self._generate(
            _with_language(_synthesize_system(), self._pack), prompt, SynthesisOut
        )
        parsed = getattr(response, "parsed", None)
        if isinstance(parsed, SynthesisOut):
            return parsed.answer
        # Sema ayristirilamadiysa duz metne dus: cevabi kaybetmek yerine
        # modelin dondurdugu metni kullan. Kaynak listesi zaten agent tarafinda
        # retrieve edilen pasajlardan uretiliyor, modelin metninden degil.
        return (getattr(response, "text", "") or "").strip()

    def answer_directly(self, question: str) -> str:
        response = self._generate(
            _with_language(_direct_system(), self._pack), f"Question: {question}", None
        )
        return (getattr(response, "text", "") or "").strip()
