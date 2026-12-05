# AI workflow note
**Tools used:** Claude (scaffolding the API, schema, frontend and tests). <!-- EDIT: add any others (Copilot, Cursor, etc.) -->

**Where AI sped me up:** boilerplate (Express routes, SQLite schema, multer/mammoth wiring), the first draft of the editor UI, and test scaffolding.

**What I changed/rejected:** <!-- EDIT with your own real examples, e.g. -->
- Kept a no-build vanilla frontend instead of a heavy framework to keep setup simple.
- Added HTML sanitization after reviewing that contenteditable output is untrusted.
- Switched the test script to target the file explicitly after Node 22 failed to resolve a directory.

**Verification:** automated API test (permissions, sharing, sanitization, import validation); manual run-through of the Alice→Bob sharing flow in two browser sessions; checked refresh persistence and error messages. <!-- EDIT: add what you personally verified -->
