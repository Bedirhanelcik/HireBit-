from __future__ import annotations

from pydantic import BaseModel, Field

from promptevals.config import LlmJudgeAssertion
from promptevals.models import AssertionResult

JUDGE_SYSTEM_PROMPT = (
    "You are a strict, consistent evaluator grading a single AI response "
    "against a rubric. Score from 1 (fails the rubric) to 5 (fully meets "
    "the rubric). Be decisive - avoid defaulting to a middle score. Base "
    "your reasoning only on the response text given, not on assumptions "
    "about intent."
)


class JudgeVerdict(BaseModel):
    score: int = Field(ge=1, le=5)
    reasoning: str


def _judge_prompt(assertion: LlmJudgeAssertion, output_text: str) -> str:
    return (
        f"Rubric:\n{assertion.rubric}\n\n"
        f"Response to grade:\n{output_text}\n\n"
        "Return your score and a one-sentence reasoning."
    )


def _verdict_to_result(assertion: LlmJudgeAssertion, verdict: JudgeVerdict) -> AssertionResult:
    passed = verdict.score >= assertion.threshold
    detail = f"score={verdict.score}/5 (threshold {assertion.threshold}): {verdict.reasoning}"
    return AssertionResult(type="llm_judge", passed=passed, detail=detail, score=float(verdict.score))


async def _run_anthropic_judge(client, assertion: LlmJudgeAssertion, output_text: str) -> AssertionResult:
    response = await client.messages.parse(
        model=assertion.judge_model,
        max_tokens=1024,
        system=JUDGE_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": _judge_prompt(assertion, output_text)}],
        output_format=JudgeVerdict,
    )
    return _verdict_to_result(assertion, response.parsed_output)


async def _run_gemini_judge(client, assertion: LlmJudgeAssertion, output_text: str) -> AssertionResult:
    if client is None:
        raise RuntimeError(
            "GEMINI_API_KEY is not set; cannot use judge_model "
            f"'{assertion.judge_model}'. Add it to your .env file."
        )
    from google.genai import types

    response = await client.aio.models.generate_content(
        model=assertion.judge_model,
        contents=_judge_prompt(assertion, output_text),
        config=types.GenerateContentConfig(
            system_instruction=JUDGE_SYSTEM_PROMPT,
            response_mime_type="application/json",
            response_schema=JudgeVerdict,
        ),
    )
    return _verdict_to_result(assertion, response.parsed)


async def run_llm_judge(
    anthropic_client, gemini_client, assertion: LlmJudgeAssertion, output_text: str
) -> AssertionResult:
    # judge_model's own namespace picks the backend, the same way a provider's
    # model string already identifies which API it belongs to (claude-* vs
    # gemini-*) -- no separate judge_provider field needed.
    if assertion.judge_model.startswith("gemini"):
        return await _run_gemini_judge(gemini_client, assertion, output_text)
    return await _run_anthropic_judge(anthropic_client, assertion, output_text)
