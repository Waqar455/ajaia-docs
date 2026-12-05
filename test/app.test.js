const test = require('node:test'), assert = require('node:assert');
const { createApp } = require('../index');

test('sharing, permissions, sanitization and import', async () => {
  const srv = createApp().listen(0); const base = `http://localhost:${srv.address().port}`;
  const login = async e => (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e }) })).headers.get('set-cookie').split(';')[0];
  const call = (c, m, p, body) => fetch(base + p, { method: m, headers: { cookie: c, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  try {
    const [alice, bob, carol] = [await login('alice@demo.com'), await login('bob@demo.com'), await login('carol@demo.com')];
    const { id } = await (await call(alice, 'POST', '/api/docs', { title: 'Plan' })).json();

    assert.equal((await call(alice, 'PUT', `/api/docs/${id}`, { content: '<h1>Hi</h1><script>alert(1)</script><b>x</b>' })).status, 200);
    assert.equal((await (await call(alice, 'GET', `/api/docs/${id}`)).json()).content, '<h1>Hi</h1><b>x</b>'); // script stripped, formatting kept

    assert.equal((await call(bob, 'GET', `/api/docs/${id}`)).status, 404);          // not shared yet
    assert.equal((await call(alice, 'POST', `/api/docs/${id}/share`, { email: 'bob@demo.com', role: 'view' })).status, 200);
    assert.equal((await (await call(bob, 'GET', `/api/docs/${id}`)).json()).role, 'view');
    assert.equal((await call(bob, 'PUT', `/api/docs/${id}`, { content: 'x' })).status, 403); // view-only
    await call(alice, 'POST', `/api/docs/${id}/share`, { email: 'bob@demo.com', role: 'edit' });
    assert.equal((await call(bob, 'PUT', `/api/docs/${id}`, { content: '<p>bob</p>' })).status, 200);
    assert.equal((await call(carol, 'GET', `/api/docs/${id}`)).status, 404);
    assert.equal((await call(bob, 'POST', `/api/docs/${id}/share`, { email: 'carol@demo.com', role: 'view' })).status, 403);
    assert.equal((await (await call(bob, 'GET', '/api/docs')).json()).shared.length, 1);

    const fd = (name, text) => { const f = new FormData(); f.append('file', new Blob([text]), name); return f; };
    const imp = await fetch(base + '/api/import', { method: 'POST', headers: { cookie: alice }, body: fd('notes.md', '# Title\n- a\n- b') });
    assert.equal(imp.status, 201);
    const doc = await (await call(alice, 'GET', `/api/docs/${(await imp.json()).id}`)).json();
    assert.equal(doc.content, '<h1>Title</h1><ul><li>a</li><li>b</li></ul>');
    assert.equal((await fetch(base + '/api/import', { method: 'POST', headers: { cookie: alice }, body: fd('x.exe', 'hi') })).status, 400);
  } finally { srv.close(); }
});
