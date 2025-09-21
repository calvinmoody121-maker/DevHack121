const app = require('../server');

let server;
const TEST_USER = 'test-user-1';
const TEST_ITEM = 'item-1';

beforeAll(async () => {
  server = await app.start(0);
});

afterAll(async () => {
  try { await app.stop(); } catch (e) {}
});

test('view posted is flushed and appears in /api/history/:id', async () => {
  if (!server) throw new Error('server not started');
  const addr = server.address();
  const port = addr && addr.port;
  const base = `http://127.0.0.1:${port}`;

  // post a view event
  const res = await fetch(`${base}/api/view`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fromId: TEST_USER, toId: TEST_ITEM, durationMs: 1200 })
  });
  expect(res.status).toBe(200);

  // force a flush via exported helper
  if (typeof app._flushViews === 'function') {
    await app._flushViews();
  } else {
    // fallback: wait a bit for periodic flush
    await new Promise(r => setTimeout(r, 6000));
  }

  // fetch history and ensure the view is present
  const h = await fetch(`${base}/api/history/${TEST_USER}`);
  expect(h.status).toBe(200);
  const data = await h.json();
  const actions = data.actions || [];
  const found = actions.find(a => a.action === 'view' && a.toId === TEST_ITEM);
  expect(found).toBeDefined();
  if (found && found.meta) {
    const meta = typeof found.meta === 'string' ? JSON.parse(found.meta) : found.meta;
    expect(Number(meta.durationMs)).toBeGreaterThanOrEqual(1200);
  }
});
