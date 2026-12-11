"""What the agents remember, by the five kinds the course names.

| Kind | Where |
|---|---|
| Short-term | `RunState.messages` and `summary`, per `thread_id` |
| Persistent | The checkpointer: a thread survives a restart |
| Long-term semantic | `semantic.py`, namespace ("memories", user_id) |
| Episodic | `episodes.py`, namespace ("episodes", agent) |
| Procedural | Prompt versions, `cvai.prompts` and `eval/prompt_gate.py` |
"""
