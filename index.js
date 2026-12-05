const express = require('express'), Database = require('better-sqlite3'), multer = require('multer');
const mammoth = require('mammoth'), sanitizeHtml = require('sanitize-html'), path = require('path');

const ALLOWED = ['.txt', '.md', '.docx'];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const clean = h => sanitizeHtml(h, {
  allowedTags: ['p', 'br', 'b', 'i', 'u', 'strong', 'em', 'h1', 'h2', 'h3', 'ul', 'ol', 'li', 'div', 'span'],
  allowedAttributes: {}
});

function htmlToMd(h) {
  return h.replace(/<h1>(.*?)<\/h1>/gs, '\n# $1\n\n').replace(/<h2>(.*?)<\/h2>/gs, '\n## $1\n\n').replace(/<h3>(.*?)<\/h3>/gs, '\n### $1\n\n')
    .replace(/<(b|strong)>(.*?)<\/\1>/gs, '**$2**').replace(/<(i|em)>(.*?)<\/\1>/gs, '*$2*')
    .replace(/<\/?(ul|ol)>/g, '\n').replace(/<li>(.*?)<\/li>/gs, '- $1\n').replace(/<br\s*\/?>/g, '\n')
    .replace(/<\/(p|div)>/g, '\n\n').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

// Minimal markdown/plain-text -> HTML (headings, bullets, paragraphs)
function textToHtml(text) {
  let out = '', inList = false;
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const l = raw.trimEnd(), li = l.match(/^\s*[-*]\s+(.*)/);
    if (li) { if (!inList) { out += '<ul>'; inList = true; } out += `<li>${esc(li[1])}</li>`; continue; }
    if (inList) { out += '</ul>'; inList = false; }
    const h = l.match(/^(#{1,3})\s+(.*)/);
    if (h) out += `<h${h[1].length}>${esc(h[2])}</h${h[1].length}>`;
    else if (l.trim()) out += `<p>${esc(l)}</p>`;
  }
  return out + (inList ? '</ul>' : '');
}

function createApp(dbFile = ':memory:') {
  const db = new Database(dbFile);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT);
    CREATE TABLE IF NOT EXISTS docs(id INTEGER PRIMARY KEY, owner_id INTEGER, title TEXT, content TEXT DEFAULT '', updated_at TEXT);
    CREATE TABLE IF NOT EXISTS shares(doc_id INTEGER, user_id INTEGER, role TEXT CHECK(role IN ('edit','view')), PRIMARY KEY(doc_id,user_id));`);
  const ins = db.prepare('INSERT OR IGNORE INTO users(email,name) VALUES(?,?)');
  [['alice@demo.com', 'Alice'], ['bob@demo.com', 'Bob'], ['carol@demo.com', 'Carol']].forEach(u => ins.run(...u));

  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  const upload = multer({
    storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 },
    fileFilter: (req, f, cb) => ALLOWED.includes(path.extname(f.originalname).toLowerCase())
      ? cb(null, true) : cb(new Error('Unsupported file type. Allowed: .txt, .md, .docx'))
  });

  // Mocked auth: a cookie holding the user id (see README for the tradeoff)
  const auth = (req, res, next) => {
    const m = (req.headers.cookie || '').match(/uid=(\d+)/);
    const u = m && db.prepare('SELECT * FROM users WHERE id=?').get(+m[1]);
    if (!u) return res.status(401).json({ error: 'Not logged in' });
    req.user = u; next();
  };
  // Returns {doc, role} or null. role: owner | edit | view
  const access = (id, user) => {
    const doc = db.prepare('SELECT * FROM docs WHERE id=?').get(id);
    if (!doc) return null;
    if (doc.owner_id === user.id) return { doc, role: 'owner' };
    const s = db.prepare('SELECT role FROM shares WHERE doc_id=? AND user_id=?').get(id, user.id);
    return s ? { doc, role: s.role } : null;
  };
  const now = () => new Date().toISOString();
  const create = (uid, title, content) =>
    db.prepare('INSERT INTO docs(owner_id,title,content,updated_at) VALUES(?,?,?,?)').run(uid, title, content, now()).lastInsertRowid;

  app.post('/api/login', (req, res) => {
    const u = db.prepare('SELECT * FROM users WHERE email=?').get(String(req.body.email || '').toLowerCase());
    if (!u) return res.status(404).json({ error: 'Unknown user. Try alice@demo.com, bob@demo.com or carol@demo.com' });
    res.setHeader('Set-Cookie', `uid=${u.id}; Path=/; HttpOnly; SameSite=Lax`);
    res.json(u);
  });
  app.post('/api/logout', (req, res) => {
    res.setHeader('Set-Cookie', 'uid=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax');
    res.json({ ok: true });
  });
  app.get('/api/me', auth, (req, res) => res.json(req.user));
  app.get('/api/users', auth, (req, res) => res.json(db.prepare('SELECT email,name FROM users').all()));

  app.get('/api/docs', auth, (req, res) => {
    const owned = db.prepare('SELECT id,title,updated_at FROM docs WHERE owner_id=? ORDER BY updated_at DESC').all(req.user.id);
    const shared = db.prepare(`SELECT d.id,d.title,d.updated_at,s.role,u.name AS owner FROM shares s JOIN docs d ON d.id=s.doc_id
      JOIN users u ON u.id=d.owner_id WHERE s.user_id=? ORDER BY d.updated_at DESC`).all(req.user.id);
    res.json({ owned, shared });
  });
  app.post('/api/docs', auth, (req, res) => {
    const title = String(req.body.title || 'Untitled document').trim().slice(0, 200) || 'Untitled document';
    res.status(201).json({ id: create(req.user.id, title, '') });
  });
  app.get('/api/docs/:id', auth, (req, res) => {
    const a = access(+req.params.id, req.user);
    if (!a) return res.status(404).json({ error: 'Document not found' });
    const shares = a.role === 'owner'
      ? db.prepare('SELECT u.email,s.role FROM shares s JOIN users u ON u.id=s.user_id WHERE s.doc_id=?').all(a.doc.id) : [];
    res.json({ id: a.doc.id, title: a.doc.title, content: a.doc.content, updated_at: a.doc.updated_at, role: a.role, shares });
  });
  app.put('/api/docs/:id', auth, (req, res) => {
    const a = access(+req.params.id, req.user);
    if (!a) return res.status(404).json({ error: 'Document not found' });
    if (a.role === 'view') return res.status(403).json({ error: 'You have view-only access' });
    const { title, content, base_updated_at } = req.body;
    if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.length > 200))
      return res.status(400).json({ error: 'Title must be 1-200 characters' });
    if (content !== undefined && typeof content !== 'string') return res.status(400).json({ error: 'Invalid content' });
    if (base_updated_at && base_updated_at !== a.doc.updated_at)
      return res.status(409).json({ error: 'This document was changed by someone else. Reload to get the latest version.' });
    const ts = now();
    db.prepare('UPDATE docs SET title=?,content=?,updated_at=? WHERE id=?').run(
      title !== undefined ? title.trim() : a.doc.title, content !== undefined ? clean(content) : a.doc.content, ts, a.doc.id);
    res.json({ ok: true, updated_at: ts });
  });
  app.post('/api/docs/:id/share', auth, (req, res) => {
    const a = access(+req.params.id, req.user);
    if (!a) return res.status(404).json({ error: 'Document not found' });
    if (a.role !== 'owner') return res.status(403).json({ error: 'Only the owner can share' });
    const { email, role } = req.body;
    if (!['edit', 'view'].includes(role)) return res.status(400).json({ error: 'Role must be edit or view' });
    const target = db.prepare('SELECT * FROM users WHERE email=?').get(String(email || '').toLowerCase());
    if (!target) return res.status(404).json({ error: 'No user with that email' });
    if (target.id === req.user.id) return res.status(400).json({ error: 'You already own this document' });
    db.prepare('INSERT INTO shares(doc_id,user_id,role) VALUES(?,?,?) ON CONFLICT(doc_id,user_id) DO UPDATE SET role=excluded.role').run(a.doc.id, target.id, role);
    res.json({ ok: true });
  });
  app.delete('/api/docs/:id/share/:email', auth, (req, res) => {
    const a = access(+req.params.id, req.user);
    if (!a || a.role !== 'owner') return res.status(403).json({ error: 'Only the owner can change sharing' });
    db.prepare('DELETE FROM shares WHERE doc_id=? AND user_id=(SELECT id FROM users WHERE email=?)').run(a.doc.id, req.params.email);
    res.json({ ok: true });
  });
  app.delete('/api/docs/:id', auth, (req, res) => {
    const a = access(+req.params.id, req.user);
    if (!a) return res.status(404).json({ error: 'Document not found' });
    if (a.role !== 'owner') return res.status(403).json({ error: 'Only the owner can delete' });
    db.prepare('DELETE FROM shares WHERE doc_id=?').run(a.doc.id);
    db.prepare('DELETE FROM docs WHERE id=?').run(a.doc.id);
    res.json({ ok: true });
  });
  // Export as Markdown or HTML (any user with access)
  app.get('/api/docs/:id/export', auth, (req, res) => {
    const a = access(+req.params.id, req.user);
    if (!a) return res.status(404).json({ error: 'Document not found' });
    const fmt = req.query.format === 'html' ? 'html' : 'md';
    const name = a.doc.title.replace(/[^\w\- ]+/g, '').trim() || 'document';
    res.setHeader('Content-Disposition', `attachment; filename="${name}.${fmt}"`);
    res.type(fmt === 'html' ? 'text/html' : 'text/markdown').send(fmt === 'html' ? a.doc.content : htmlToMd(a.doc.content));
  });
  // Upload .txt/.md/.docx -> new editable document
  app.post('/api/import', auth, upload.single('file'), async (req, res, next) => {
    try {
      if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
      const ext = path.extname(req.file.originalname).toLowerCase();
      const html = ext === '.docx' ? (await mammoth.convertToHtml({ buffer: req.file.buffer })).value
        : textToHtml(req.file.buffer.toString('utf8'));
      res.status(201).json({ id: create(req.user.id, path.basename(req.file.originalname, ext).slice(0, 200), clean(html)) });
    } catch (e) { next(Object.assign(e, { status: 400, message: 'Could not read that file' })); }
  });
  app.use((err, req, res, next) => res.status(err.status || 400).json({ error: err.message }));
  return app;
}

module.exports = { createApp };
if (require.main === module) {
  const port = process.env.PORT || 3000;
  createApp(process.env.DB_FILE || 'data.db').listen(port, () => console.log(`http://localhost:${port}`));
}