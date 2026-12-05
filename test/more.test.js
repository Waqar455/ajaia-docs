const test = require('node:test'), assert = require('node:assert');
const { createApp } = require('../index');

async function setup() {
  const srv = createApp().listen(0), base = `http://localhost:${srv.address().port}`;
  const login = async e => (await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e }) })).headers.get('set-cookie').split(';')[0];
  const call = (c, m, p, b) => fetch(base + p, { method: m, headers: { cookie: c, 'content-type': 'application/json' }, body: b && JSON.stringify(b) });
  return { srv, login, call };
}

test('validation, auth and conflict detection', async () => {
  const { srv, login, call } = await setup();
  try {
    assert.equal((await fetch(srv.address() && `http://localhost:${srv.address().port}/api/docs`)).status, 401);
    const a = await login('alice@demo.com'), b = await login('bob@demo.com');
    const { id } = await (await call(a, 'POST', '/api/docs', {})).json();
    assert.equal((await call(a, 'PUT', `/api/docs/${id}`, { title: '   ' })).status, 400);
    assert.equal((await call(a, 'POST', `/api/docs/${id}/share`, { email: 'nobody@x.com', role: 'view' })).status, 404);
    assert.equal((await call(a, 'POST', `/api/docs/${id}/share`, { email: 'bob@demo.com', role: 'admin' })).status, 400);
    await call(a, 'POST', `/api/docs/${id}/share`, { email: 'bob@demo.com', role: 'edit' });
    const base = (await (await call(a, 'GET', `/api/docs/${id}`)).json()).updated_at;
    await new Promise(r => setTimeout(r, 5));
    assert.equal((await call(a, 'PUT', `/api/docs/${id}`, { content: '<p>a</p>', base_updated_at: base })).status, 200);
    assert.equal((await call(b, 'PUT', `/api/docs/${id}`, { content: '<p>b</p>', base_updated_at: base })).status, 409); // stale write rejected
  } finally { srv.close(); }
});

test('export markdown and delete', async () => {
  const { srv, login, call } = await setup();
  try {
    const a = await login('alice@demo.com'), b = await login('bob@demo.com');
    const { id } = await (await call(a, 'POST', '/api/docs', { title: 'Report' })).json();
    await call(a, 'PUT', `/api/docs/${id}`, { content: '<h1>Head</h1><p><b>bold</b> text</p><ul><li>one</li></ul>' });
    const md = await (await call(a, 'GET', `/api/docs/${id}/export?format=md`)).text();
    assert.equal(md, '# Head\n\n**bold** text\n\n- one\n');
    assert.equal((await call(b, 'DELETE', `/api/docs/${id}`)).status, 404);
    await call(a, 'POST', `/api/docs/${id}/share`, { email: 'bob@demo.com', role: 'edit' });
    assert.equal((await call(b, 'DELETE', `/api/docs/${id}`)).status, 403);
    assert.equal((await call(a, 'DELETE', `/api/docs/${id}`)).status, 200);
    assert.equal((await call(a, 'GET', `/api/docs/${id}`)).status, 404);
  } finally { srv.close(); }
});
