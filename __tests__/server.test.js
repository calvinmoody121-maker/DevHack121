const request = require('supertest');
const fs = require('fs');
const path = require('path');

// use a fresh DB file for tests
const DB_FILE = path.join(__dirname, '..', 'data', 'app.db');
try { fs.unlinkSync(DB_FILE); } catch (e) {}

const app = require('../server');

describe('server', () => {
  test('GET /api/profiles returns seeded profiles', async () => {
    const res = await request(app).get('/api/profiles');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });

  test('GET /api/items returns items with expanded fields', async () => {
    const res = await request(app).get('/api/items');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('items');
    const items = res.body.items;
    expect(Array.isArray(items)).toBe(true);
    if (items.length>0) {
      const it = items[0];
      expect(it).toHaveProperty('material');
      expect(it).toHaveProperty('category');
      expect(it).toHaveProperty('storeUrl');
      expect(it).toHaveProperty('description');
    }
  });

  test('like creates match when mutual', async () => {
    // ensure fresh start
    const profiles = (await request(app).get('/api/profiles')).body;
    const [a, b] = profiles.slice(0,2).map(p => p.id);

  // a likes b
  await request(app).post('/api/actions').send({ fromId: a, toId: b, action: 'like' }).expect(200);
    // b likes a -> should create match
    const res = await request(app).post('/api/actions').send({ fromId: b, toId: a, action: 'like' }).expect(200);
    expect(res.body.match).toBe(true);

    // matches endpoint shows the match for a
    const m = await request(app).get(`/api/matches/${a}`).expect(200);
    expect(Array.isArray(m.body)).toBe(true);
    expect(m.body.some(x => x.with === b)).toBe(true);
  });

  test('heart records favorite and favorites endpoint returns it (items)', async () => {
    const items = (await request(app).get('/api/items')).body.items;
    const profiles = (await request(app).get('/api/profiles')).body;
    const [user] = profiles.slice(0,1).map(p => p.id);
    const item = items[0];
    // user hearts item
    await request(app).post('/api/actions').send({ fromId: user, toId: item.id, action: 'heart' }).expect(200);
    const favs = await request(app).get(`/api/favorites/${user}`).expect(200);
    expect(Array.isArray(favs.body)).toBe(true);
    expect(favs.body.some(x => x.id === item.id)).toBe(true);
  // ensure expanded fields are present
  const f = favs.body.find(x=>x.id===item.id);
  expect(f).toHaveProperty('material');
  expect(f).toHaveProperty('category');
  expect(f).toHaveProperty('storeUrl');
  expect(f).toHaveProperty('description');
  });

  test('recommendations endpoint returns results', async () => {
    const profiles = (await request(app).get('/api/profiles')).body;
    const [a] = profiles.slice(0,1).map(p => p.id);
    const res = await request(app).get(`/api/recommendations/${a}`).expect(200);
    expect(Array.isArray(res.body)).toBe(true);
    if (res.body.length>0) {
      const it = res.body[0];
      expect(it).toHaveProperty('material');
      expect(it).toHaveProperty('category');
      expect(it).toHaveProperty('storeUrl');
      expect(it).toHaveProperty('description');
    }
  });

  test('recommendations exclude already hearted items', async () => {
    const items = (await request(app).get('/api/items')).body.items;
    const profiles = (await request(app).get('/api/profiles')).body;
    const [user] = profiles.slice(0,1).map(p=>p.id);
    const item = items[0];
    // heart the item
    await request(app).post('/api/actions').send({ fromId: user, toId: item.id, action: 'heart' }).expect(200);
    const rec = await request(app).get(`/api/recommendations/${user}`).expect(200);
    expect(Array.isArray(rec.body)).toBe(true);
    expect(rec.body.some(x=>x.id===item.id)).toBe(false);
  });

  // favorites behavior tested above
});

afterAll(() => {
  try { app._teardown && app._teardown(); } catch(e){}
});
