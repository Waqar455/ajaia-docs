# Ajaia Docs – lightweight collaborative document editor

Rich-text editor with file import and owner/shared document model.
**Stack:** Node 18+, Express, SQLite (better-sqlite3), vanilla JS frontend (contenteditable), mammoth (.docx import).

## Run locally
```bash
npm install
npm start        # http://localhost:3000  (creates data.db)
npm test         # automated API tests
```
## Demo accounts (mocked login, no password)
`alice@demo.com`, `bob@demo.com`, `carol@demo.com`

**Sharing demo:** sign in as Alice → New document → write something → Share with `bob@demo.com` (edit or view) → "Switch user" → Bob sees it under "Shared with me" with the access level. Carol sees nothing.

## Features
- Create / rename / edit / auto-save / reopen documents; Bold, Italic, Underline, H1, H2, bullet and numbered lists
- Import **.txt, .md, .docx** (max 2 MB) → becomes a new editable document (limits shown in the UI)
- Sharing: owner, view/edit roles, "Owned" vs "Shared" labels, owner can change/remove access
- Export to Markdown / HTML, delete document (owner only)
- Optimistic concurrency: stale saves are rejected with a 409 and a clear message instead of silently overwriting someone's edit
- SQLite persistence; content stored as sanitized HTML so formatting survives reloads
- Validation + error messages (401/403/404/400), HTML sanitization (XSS), upload type/size checks

## Deploy (free)
Render/Railway/Fly: use the included `Dockerfile` (or Render "Node" service: build `npm install`, start `npm start`).
Note: free tiers may have ephemeral disks – data resets on redeploy; mount a disk at `/data` (set `DB_FILE=/data/data.db`) for persistence.

## Known limitations
No real auth, no real-time co-editing, last-write-wins on concurrent edits, `.docx` import keeps basic structure only (no images/tables).
