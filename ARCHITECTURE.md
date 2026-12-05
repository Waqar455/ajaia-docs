# Architecture note
**Prioritized:** a complete vertical slice (create → edit → save → share → reopen) over breadth. Few dependencies so reviewers can run it with `npm install && npm start`.

- **Backend:** single Express app (`index.js`) exported via `createApp(dbFile)` so tests run against an in-memory SQLite DB. Tables: `users`, `docs`, `shares(doc_id,user_id,role)`.
- **Access logic:** one `access()` helper returns `owner | edit | view | null`; every route uses it. Unshared docs return 404 (don't leak existence); view-only writes return 403; only owners can share.
- **Concurrency:** saves carry `base_updated_at`; a mismatch returns 409 so two editors can't silently overwrite each other (simple optimistic locking, chosen over a CRDT for scope).
- **Storage format:** sanitized HTML (`sanitize-html` allow-list) – simplest way to preserve rich text with a contenteditable editor, and safe against stored XSS.
- **Frontend:** one static HTML file, no build step. Debounced autosave (800 ms) plus save on switching docs/unload.
- **Auth:** mocked cookie login with seeded users – explicit scope cut to focus on document/sharing logic.
- **Import:** `.txt/.md` via a small converter; `.docx` via mammoth; all output passes through the sanitizer.

## Deprioritized / next 2–4 hours
Real auth (sessions/OAuth), a proper editor (TipTap/ProseMirror instead of deprecated `execCommand`), real-time collaboration (WebSocket + CRDT), version history, PDF export, live merge instead of 409 conflicts, more tests (UI/e2e).
