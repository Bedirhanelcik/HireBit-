# AI Proje

Monorepo of AI projects. Each folder is an independent project with its own README, dependencies and `.env.example`.

| Folder | Description |
|---|---|
| `agent-lab-web/` | Agent Lab web app (Next.js) |
| `crux-web/` | Crux web app (Next.js + Supabase) |
| `CvMatch-app/CvMatch-app-main/` | CvMatch app (Next.js) |
| `LLM/` | promptevals — LLM prompt evaluation toolkit (Python) |
| `RAG/` | Turkish RAG service (Python, FastAPI + UI) |

The git history of `agent-lab-web`, `crux-web`, `LLM` and `RAG` is preserved under their folders.
Secrets are not committed — copy each project's `.env.example` to `.env` / `.env.local` and fill in your own values.
