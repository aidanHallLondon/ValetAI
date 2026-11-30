# Valet Architecture

## 1. Intelligence Pipeline

Valet runs on unified-memory hardware.
It connects to LM Studio at `http://localhost:1234/v1` (with optional separate endpoints for Fast, Thinking, and Embedding roles).
The system separates retrieval, fast triage, and deep reasoning models:

- **Retrieval Model (`text-embedding-bge-m3`):** Generates 1024-dimension vector embeddings.
- **Fast Triage Model (`chaoliangUNSW/jev-style-qwen3.5-2b-decision`):** Filters noise before heavy analysis.
- **Reasoning Model (`mlabonne_qwen3-14b-abliterated`):** Generates structured text answers when enabled (`readerRewriteEnabled`, prompt auditing, and curation).
- **Context Bridge:** The models use different vector spaces. The Agent converts vector matches to plain text before calling the LLM.

```mermaid
flowchart LR
    Sources["External Sources"] --> Gatherer["Gatherer Process (src/gatherer)"]
    Gatherer -->|"INSERT pending"| DB[("SQLite + sqlite-vec + FTS5\n(WAL Mode)")]
    DB -->|"Poll pending"| Agent["Agent Process (src/agent)"]
    Agent -->|"Fast filter"| Scout["Scout: qwen3.5-2b-decision"]
    Agent -->|"Embed text"| Embed["LM Studio: text-embedding-bge-m3"]
    Embed -->|"Store vectors"| DB
    DB -->|"Resolve text"| Agent
    Agent -->|"Send context"| LLM["LM Studio: mlabonne_qwen3-14b-abliterated"]
    LLM -->|"JSON output"| Agent
    Agent -->|"UPDATE completed"| DB
    DB -->|"Read data"| UI["UI Process (src/ui)"]
    UI -->|"pm2 restart gatherer"| Gatherer
```

---

## 2. Process Boundaries

PM2 runs three isolated processes.
The target architecture forbids shared memory and communicates only through SQLite (`data/valet.db`).

*(Note: `src/ui/routes/*` and `src/ui/index.ts` still invoke several `src/agent/` and `src/gatherer/` modules directly. See `docs/todo.md` for the async queue decoupling task.)*

| Process | File | Mode | Role and Boundaries |
| :--- | :--- | :--- | :--- |
| **`gatherer`** | `src/gatherer/index.ts` | One-shot (`cron_restart`, `watch: ["src/gatherer"]`) | Runs every 15 minutes. Reads active sources. Fetches external data. Writes `pending` rows to SQLite. Exits immediately after work. |
| **`agent`** | `src/agent/index.ts` | Continuous (`autorestart`) | Polls `pending` rows. Runs Scout triage, generates embeddings, searches vectors, runs Reader/Organiser/Classifier, and writes `completed` status to SQLite. |
| **`ui`** | `src/ui/index.ts` | Continuous (`autorestart`) | Serves Express API, static Storybook, and React dashboard (Feed with Categories drawer + Reader modal + Settings). Restarts gatherer on demand with PM2. |

### Process Isolation Rules

- **No Shared Memory:** Each process runs in its own Node.js runtime.
- **Database Boundary:** All data exchange happens through SQLite tables.
- **Trigger Boundary:** The UI triggers the gatherer through PM2 command line calls.

---

## 3. SQLite WAL Concurrency, Vectors, and FTS5

Each process opens an independent `better-sqlite3` connection in `src/db/index.ts`.
Four settings manage concurrent database access and search:

1. **WAL Mode (`PRAGMA journal_mode = WAL;`):**
   - Readers do not block writers, and writers do not block readers.

2. **Busy Timeout (`PRAGMA busy_timeout = 5000;`):**
   - Connections wait up to 5000 milliseconds for write locks to prevent `SQLITE_BUSY` errors.

3. **Vector Extension (`sqlite-vec`):**
   - Every process loads `sqlite-vec` at startup into `content_embeddings` (`float[1024]`).

4. **Full-Text Search (`content_fts`):**
   - Virtual FTS5 table with Porter stemming indexes article titles, summaries, tags, and bodies via SQLite triggers.

---

## 4. File Structure

Valet uses a single root `package.json` file.
It does not use monorepo workspaces.

```text
ValetAI/
├── docs.md                 # Root documentation index
├── docs/                   # Project docs, rules, backlog, and changelog
├── .storybook/             # Storybook 8 configuration and theme
├── data/                   # SQLite database (valet.db) and compressed backups
├── src/config.ts           # Shared configuration constants and default prompts
├── src/utils/              # Pure shared text, age, and narrative utilities
├── src/db/                 # SQLite connection, migrations, deduplication, and Zod schemas
├── src/gatherer/           # One-shot RSS and web ingestion worker
├── src/agent/              # AI triage, embedding, reader, clustering, and classifier
├── src/ui/                 # Express API, React 19 UI, tokens, and stories
├── tests/                  # Vitest automated unit and integration suites
├── ecosystem.config.js     # PM2 process configuration
└── package.json            # Single dependency manifest
```
