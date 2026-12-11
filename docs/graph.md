# Çalışma grafı

Bu dosya koddan üretilir, elle değiştirme:
`cd ai-service && uv run --no-editable python scripts/export_graph.py`

- Düz ok her zaman, kesikli ok koşula göre izlenir.
- `orchestrate` isteğe göre planı çıkarır. `dispatch` planın sıradaki aşamasındaki
  ajanları aynı anda başlatır, `collect` hepsini bekler.
- `writer` ve `critic` kendi alt grafında çalışır, en fazla 2 tur.
- `memory_load` kullanıcı hafızasını getirir; `memory_write` yeni bilgiyi hafıza araçlarıyla yazar;
  `reflection` Writer epizodunu kaydeder; `summarize` uzayan konuşmayı özetler.

```mermaid
---
config:
  flowchart:
    curve: linear
---
graph TD;
	__start__([<p>__start__</p>]):::first
	memory_load(memory_load)
	orchestrate(orchestrate)
	dispatch(dispatch)
	collect(collect)
	finalize(finalize)
	memory_write(memory_write)
	reflection(reflection)
	summarize(summarize)
	interview(interview)
	resume(resume)
	job(job)
	matching(matching)
	knowledge(knowledge)
	advisor(advisor)
	__end__([<p>__end__</p>]):::last
	__start__ --> memory_load;
	advisor --> collect;
	collect --> dispatch;
	dispatch -.-> advisor;
	dispatch -.-> finalize;
	dispatch -.-> interview;
	dispatch -.-> job;
	dispatch -.-> knowledge;
	dispatch -.-> matching;
	dispatch -.-> resume;
	dispatch -.-> writer\3a__start__;
	finalize --> memory_write;
	interview --> collect;
	job --> collect;
	knowledge --> collect;
	matching --> collect;
	memory_load --> orchestrate;
	memory_write --> reflection;
	orchestrate --> dispatch;
	reflection --> summarize;
	resume --> collect;
	writer\3a__end__ --> collect;
	summarize --> __end__;
	subgraph writer
	writer\3a__start__(<p>__start__</p>)
	writer\3awriter(writer)
	writer\3acritic(critic)
	writer\3afinish(finish)
	writer\3a__end__(<p>__end__</p>)
	writer\3a__start__ --> writer\3awriter;
	writer\3acritic -.-> writer\3afinish;
	writer\3acritic -.-> writer\3awriter;
	writer\3awriter -.-> writer\3a__end__;
	writer\3awriter -.-> writer\3acritic;
	writer\3awriter -.-> writer\3afinish;
	writer\3afinish --> writer\3a__end__;
	end
	classDef default fill:#f2f0ff,line-height:1.2
	classDef first fill-opacity:0
	classDef last fill:#bfb6fc
```
