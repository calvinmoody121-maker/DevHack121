// This test will only run if REDIS_URL is set in the environment.
// It performs an end-to-end check using a real Redis instance.

if (!process.env.REDIS_URL) {
  // skip by exporting a dummy test
  test('redis-e2e skipped (no REDIS_URL)', () => {
    expect(true).toBe(true);
  });
} else {
  const app = require('../server');

  let server;
  beforeAll(async () => { server = await app.start(0); });
  afterAll(async () => { try { await app.stop(); } catch (e) {} });

  test('redis e2e: enqueue views to redis and flush to DB', async () => {
    const addr = server.address();
    const port = addr.port;
    const base = `http://127.0.0.1:${port}`;

    // POST a view
    const res = await fetch(`${base}/api/view`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fromId: 'redis-e2e-u', toId: 'redis-e2e-i', durationMs: 800 }) });
    expect(res.status).toBe(200);

    // give it a moment and force flush via helper
    await app._flushViews();

    // verify persisted
    const h = await fetch(`${base}/api/history/redis-e2e-u`);
    const data = await h.json();
    const found = data.actions.find(a => a.action === 'view' && a.toId === 'redis-e2e-i');
    expect(found).toBeDefined();
  }, 20000);
}
