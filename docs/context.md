# Project Context

Valet is a local intelligence hub for unified-memory hardware. It separates vector retrieval (`text-embedding-bge-m3`), fast triage (`chaoliangUNSW/jev-style-qwen3.5-2b-decision`), and deep reasoning (`mlabonne_qwen3-14b-abliterated`) through a shared SQLite WAL database.

## Technology Stack

- **Runtime:** Node.js and TypeScript run all backend code.
- **Database:** SQLite with Write-Ahead Logging (WAL) and FTS5 stores and searches all text.
- **Vector Search:** The `sqlite-vec` extension stores and queries embeddings.
- **Inference:** LM Studio serves local models at `http://localhost:1234/v1` via Vercel AI SDK.
- **Validation:** Zod validates configurations, database records, and LLM JSON outputs.
- **Frontend:** React 19, Vite, and Express provide the user interface and `/storybook` workbench.
- **Testing & Docs:** Vitest runs automated tests, and Storybook 8 documents the UI design system.
- **Process Manager:** PM2 manages and monitors all system processes.

## Three-Process Architecture

PM2 manages three separate processes that share the SQLite database.

1. **Gatherer Process (`src/gatherer`):**
   - A PM2 cron job runs this one-shot process every 15 minutes.
   - It fetches RSS/web feeds, preserves article paragraphs, and filters old items.
   - It inserts new items with `pending` status into SQLite and exits.

2. **Agent Process (`src/agent`):**
   - This continuous process polls SQLite for `pending` items in batches.
   - Scout filters clickbait and muted topics fast.
   - Embeddings map articles into `sqlite-vec` for vector search.
   - Reader extracts intelligence (with optional `readerRewriteEnabled` 14B LLM rewrite; disabled by default).
   - Organiser links related articles into stories, and Hierarchical Classifier assigns IPTC taxonomy categories.

3. **UI Process (`src/ui`):**
   - This continuous process serves the Express API, `/storybook` static build, and React dashboard.
   - The top bar switches between **Feed** (with a collapsible **Categories** drawer and modal `<dialog>` **Reader**) and **Settings**.
   - It triggers immediate gatherer runs when users add new sources.
