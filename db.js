const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DB_FILE = path.join(__dirname, 'data', 'app.db');
const SEED_FILE = path.join(__dirname, 'data', 'profiles.json');

function init() {
  const db = new Database(DB_FILE);
  db.exec(`
  CREATE TABLE IF NOT EXISTS profiles (id TEXT PRIMARY KEY, name TEXT, age INTEGER, bio TEXT, avatar TEXT);
  CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, title TEXT, brand TEXT, price REAL, image TEXT, tags TEXT, material TEXT, category TEXT, storeUrl TEXT, description TEXT);
  CREATE TABLE IF NOT EXISTS actions (id INTEGER PRIMARY KEY AUTOINCREMENT, fromId TEXT, toId TEXT, action TEXT, ts INTEGER, meta TEXT);
  CREATE TABLE IF NOT EXISTS matches (id INTEGER PRIMARY KEY AUTOINCREMENT, a TEXT, b TEXT, ts INTEGER);
  CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, fromId TEXT, toId TEXT, text TEXT, ts INTEGER);
  `);

  // ensure actions.meta column exists (for older DBs)
  try {
    const info = db.prepare("PRAGMA table_info(actions)").all();
    const hasMeta = info.some(i => i.name === 'meta');
    if (!hasMeta) {
      db.prepare('ALTER TABLE actions ADD COLUMN meta TEXT').run();
    }
  } catch (e) {
    // ignore
  }

  // seed profiles if empty
  const row = db.prepare('SELECT COUNT(*) as c FROM profiles').get();
  if (row.c === 0) {
    const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'));
    const insert = db.prepare('INSERT INTO profiles (id,name,age,bio,avatar) VALUES (?,?,?,?,?)');
    const txn = db.transaction((items) => {
      for (const p of items) insert.run(p.id, p.name, p.age, p.bio, p.avatar);
    });
    txn(seed.profiles || []);
  }

  // seed a small set of items if empty (useful for tests/demo)
  const itemsCount = db.prepare('SELECT COUNT(*) as c FROM items').get().c;
  if (itemsCount === 0) {
    const brands = ['Acme','Nord','UrbanCo','Atlas','Mira','Solace','Pioneer','Cascade','Vertex','Nimbus'];
  const titles = ['T-Shirt','Hoodie','Jacket','Jeans','Skirt','Dress','Shorts','Blazer','Sweater','Coat','Leggings','Sneakers','Boots','Sandals'];
  const colors = ['cerulean','navy','scarlet','olive','charcoal','ivory','mustard','rose','taupe','teal'];
  const tagsPool = ['casual','formal','athletic','summer','winter','sale','new','vintage','minimal','luxury','street','outdoor','work','party'];
  const materials = ['woven','knitted','denim','leather','suede','nylon','polyester','cotton','linen','silk'];
  const categories = ['hooded jacket','woven jacket','denim jeans','tailored blazer','knit sweater','running sneaker','leather boot','sun dress','cargo shorts','athletic leggings'];
  const insertItem = db.prepare('INSERT INTO items (id,title,brand,price,image,tags,material,category,storeUrl,description) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const txnItems = db.transaction((arr)=>{ for(const it of arr) insertItem.run(it.id,it.title,it.brand,it.price,it.image,it.tags,it.material,it.category,it.storeUrl,it.description) });
    const batch = [];
    for (let i=1;i<=200;i++){
      const id = `item_demo_${i}`;
      const title = `${colors[i%colors.length]} ${titles[i%titles.length]}`;
      const brand = brands[i%brands.length];
      const price = ((i%50) + 10).toFixed(2);
  const tags = [tagsPool[i%tagsPool.length], tagsPool[(i+3)%tagsPool.length], tagsPool[(i+7)%tagsPool.length]].join(',');
  const material = materials[i%materials.length];
  const category = categories[i%categories.length];
  const image = `https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=720&q=60&crop=faces&sig=${i}`;
  const storeUrl = `https://example-store.com/products/${encodeURIComponent(id)}`;
  const description = `${material} dyed ${colors[i%colors.length]}, ${category} from ${brands[i%brands.length]}.`;
  batch.push({ id, title, brand, price: Number(price), image, tags, material, category, storeUrl, description });
      if (batch.length >= 50) { txnItems(batch); batch.length = 0 }
    }
    if (batch.length) txnItems(batch);
  }

  return db;
}

module.exports = { init };
