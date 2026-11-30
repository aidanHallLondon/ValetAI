# Valet UI Feedback Workflow

Valet stores user UI feedback in SQLite (`feedback_items` in `data/valet.db`) and screenshots in `data/feedback-images/`. This architecture prevents IDE dirty-buffer overwrites and supports concurrent multi-agent edits safely through SQLite WAL mode.

---

## 1. Check Open Feedback

Run the feedback CLI from the repository root to list open items (oldest first):

```bash
npm run feedback
```

Use optional filters when you inspect history or pipe output to tools:

- List open items: `npm run feedback list open`
- List resolved items: `npm run feedback list resolved`
- List all items: `npm run feedback list all`
- Output JSON: `npm run feedback list open -- --json`
- Show counts only: `npm run feedback count`

Inspect one item and its local screenshot paths:

```bash
npm run feedback show <id>
```

The CLI prints local workspace screenshot paths under `data/feedback-images/<filename>`. Read those image files directly when screenshots accompany the request.

---

## 2. Implement and Resolve Feedback

Follow this exact sequence for each open item:

1. Read the item details, tagged selectors, page context, and screenshots.
2. Implement the requested code or UI fix.
3. Run the required verification gates from `docs/rules.md`:
   - `npm run typecheck`
   - `npm test`
   - `npm run build:ui`
   - `npm run build-storybook`
4. Mark the item resolved in SQLite with a clear one-line summary:

```bash
npm run feedback resolve <id> "Short active-voice summary of the fix."
```

5. Restart the `ui` PM2 process if you modified UI code or routes (`pm2 restart ui`).

Resolving an item automatically syncs the `Valet Feedback` system source in the UI Feed.

---

## 3. Additional CLI and HTTP Operations

Manage item lifecycle directly through CLI commands:

- Reopen a resolved item: `npm run feedback reopen <id>`
- Delete an item and its screenshots: `npm run feedback delete <id>`
- Import legacy Markdown entries if present: `npm run feedback import-markdown`

The UI Express server (`http://localhost:3001`) exposes matching JSON routes:

- `GET /api/feedback?status=open|resolved|all&limit=N`
- `GET /api/feedback/:id`
- `GET /api/feedback/images/:filename`
- `POST /api/feedback`
- `PATCH /api/feedback/:id` with `{ "status": "resolved", "resolution": "..." }` or `{ "status": "open" }`
- `DELETE /api/feedback/:id`

---

## 4. Storage Rules for Agents

- Always read and update feedback through `npm run feedback` or `/api/feedback`.
- Never recreate `docs/feedback.md` or write feedback screenshots into `docs/feedback-images/`.
- Never edit `data/valet.db` manually with ad-hoc SQL when CLI commands cover the operation.
