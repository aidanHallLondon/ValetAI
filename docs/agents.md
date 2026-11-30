# Valet AI Agents and Classification Modules

Valet runs six prompt-driven AI agents plus three supporting classification modules.
Users configure agent prompts and models in the UI.

---

## 1. Agent Overview

| Agent | Purpose | Top-Level Settings Tab | `AiSection` Sub-Tab |
| :--- | :--- | :--- | :--- |
| **Scout** | Filters low-relevance articles fast | `ai-agent-scout` | `agent-scout` |
| **Reader** | Extracts or synthesizes structured analysis | `ai-agent-analyst` | `agent-analyst` |
| **Organiser** | Groups related articles into story threads | `ai-agent-clusterer` | `agent-clusterer` |
| **Curator** | Organizes the library into knowledge shelves | `ai-agent-curator` | `agent-curator` |
| **Assistant** | Combines user preferences into master directives | `ai-agent-assistant` | `agent-assistant` |
| **Supervisor** | Audits prompt quality and flags errors | `ai-agent-auditor` | `agent-auditor` |

*(Supporting top-level Settings and AI modules: `about-me` / `AboutMeTab.tsx` feeds Assistant notes; `classifier` runs `hierarchical_classifier.ts` behind the Feed **Categories** drawer; `source_tagger.ts` tags feed sources; `taste_profile.ts` scores articles with user votes.)*

---

## 2. Agent Details and Editable Prompts

### Scout (Fast Gatekeeper)
- **Role:** Checks incoming articles before full processing.
- **Model:** Uses fast model `chaoliangUNSW/jev-style-qwen3.5-2b-decision` when `scoutEnabled` is true.
- **Action:** Drops clickbait and blocked sports via deterministic URL filtering and LLM scoring.
- **Editable Prompts:** `scoutSystemPrompt`, `scoutPromptTemplate`.
- **Threshold:** Users configure the minimum relevance score (0-100, default 35).
- **Output:** JSON object with pass boolean, score, and reason.

### Reader (Intelligence Analyst)
- **Role:** Processes primary articles and related vector context.
- **Action:** Uses fast publisher extraction plus entity/category detection by default (`readerRewriteEnabled: false`), or runs the 14B LLM (`mlabonne_qwen3-14b-abliterated`) when rewrite mode is active.
- **Editable Prompts:** `systemPrompt`, `relevanceRubric`, `promptTemplate`.
- **Output:** Zod-validated JSON matching `ProcessedAnalysisSchema`.

### Organiser (Story Weaver)
- **Role:** Compares new articles against active stories.
- **Action:** Merges matching articles or creates new story threads.
- **Editable Prompts:** `clustererSystemPrompt`, `clustererPromptTemplate`.
- **Matching Logic:** Combines BGE-M3 cosine vector similarity and entity overlap.

### Curator (Library Sorter)
- **Role:** Scans completed articles in SQLite.
- **Action:** Groups articles into macro topic shelves (`categories`), complementing the IPTC tree in `HierarchicalClassifier`.
- **Editable Prompts:** `curatorSystemPrompt`.
- **Output:** Curated shelves with top entities and sample articles.

### Assistant (Executive Guidance)
- **Role:** Learns user reading habits, votes, and explicit `About me` notes (`userPreferencesNotes`).
- **Action:** Generates a unified master directive for Scout and Reader.
- **Editable Prompts:** `userPreferencesNotes` (in top-level `about-me` tab), `assistantSystemPrompt`, `assistantPromptTemplate`.
- **Output:** JSON containing master directive, focus areas, and excluded topics.

### Supervisor (Prompt Quality Guardian)
- **Role:** Inspects prompts and user preferences for errors.
- **Action:** Finds unfilled template tags and contradictions.
- **Editable Prompts:** `promptAuditorSystemPrompt`, `assistantSupervisorPrompt`.
- **Tooling:** Provides a live prompt sandbox editor for immediate testing.

### Hierarchical Classifier, Source Tagger, and Taste Profile
- **Hierarchical Classifier (`src/agent/hierarchical_classifier.ts`):** Builds and updates the multi-level IPTC category tree used by the Feed **Categories** drawer.
- **Source Tagger (`src/agent/source_tagger.ts`):** Assigns topic tags to RSS/web sources using `BGE-M3` embeddings and optional LLM labeling.
- **Taste Profile (`src/agent/taste_profile.ts`):** Computes personalized `tasteScores` per article from upvoted/downvoted vector memory.

---

## 3. Prompt Versioning and Storage

- **Database Storage:** Active prompts persist in the SQLite `settings` table.
- **Deterministic Hashing:** Valet hashes each prompt text with SHA-256.
- **Version Tracking:** The `prompt_versions` table stores incremental tags (`v1`, `v2`, `v3`).
- **Audit Trace:** Every content row records `last_prompt`, `last_response`, and stage timings.
- **Reset Safety:** Every prompt editor provides a reset button to restore default settings.
