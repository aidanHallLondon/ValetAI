# Valet Documentation Index

Valet is a local intelligence hub for unified-memory hardware. It separates vector retrieval (`text-embedding-bge-m3`), fast triage (`chaoliangUNSW/jev-style-qwen3.5-2b-decision`), and deep reasoning (`mlabonne_qwen3-14b-abliterated`) through a shared SQLite WAL database.

## Architecture Summary

PM2 runs three isolated processes on a shared SQLite database:

- **`gatherer` (`src/gatherer`):** One-shot cron job runs every 15 minutes. It fetches feeds and writes `pending` rows.
- **`agent` (`src/agent`):** Continuous worker polls SQLite. It runs Scout triage, embeds text, searches vectors, and runs AI analysis.
- **`ui` (`src/ui`):** Continuous Express API and React 19 dashboard. It displays the Feed, Categories drawer, Reader modal, and Settings.

## Documentation Map

Keep all documentation files, including `docs/todo.md` and `docs/completed.md`, current at all times.
Read these documents only when you work on the target subsystem:

| Document | Topic | When to Read |
| :--- | :--- | :--- |
| [`docs/rules.md`](docs/rules.md) | ASD-STE100 writing, engineering, UX design, and Atomic 5-layer naming parity rules | Read before writing code, docstrings, or UI components. |
| [`docs/iconography.md`](docs/iconography.md) | Canonical icon sizing, typography mapping, vector grid, stroke specs, and semantic rules | Read before creating, modifying, or documenting UI icons. |
| [`docs/todo.md`](docs/todo.md) | Active outstanding tasks and backlog | Read before starting new work or picking tasks. |
| [`docs/completed.md`](docs/completed.md) | Archive of finished project tasks | Read when reviewing completed milestones. |
| [`docs/agents.md`](docs/agents.md) | Six AI agents, classifier modules, prompt config, and versioning | Read when tuning agent prompts or modifying bot behaviors. |
| [`docs/feedback-workflow.md`](docs/feedback-workflow.md) | SQLite UI feedback workflow, `npm run feedback` CLI, and screenshot paths for AI agents | Read when checking, implementing, or resolving user UI feedback. |
| [`docs/context.md`](docs/context.md) | Full project context and tech stack | Read when learning system components and project goals. |
| [`docs/architecture.md`](docs/architecture.md) | PM2 process boundaries, SQLite WAL, FTS5, and RAG bridge | Read when modifying processes, concurrency, or data pipeline. |
