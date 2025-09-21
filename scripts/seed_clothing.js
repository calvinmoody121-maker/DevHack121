const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

const DB_FILE = path.join(__dirname, '..', 'data', 'app.db');
const db = new Database(DB_FILE);

function randomChoice(arr){ return arr[Math.floor(Math.random()*arr.length)]; }

const brands = ['Acme','Nord','UrbanCo','Atlas','Mira','Solace','Pioneer','Cascade','Vertex','Nimbus'];
const titles = ['T-Shirt','Hoodie','Jacket','Jeans','Skirt','Dress','Shorts','Blazer','Sweater','Coat','Leggings','Sneakers','Boots','Sandals','Hat','Scarf','Gloves','Socks','Belt','Backpack'];
const colors = ['cerulean','navy','scarlet','olive','charcoal','ivory','mustard','rose','taupe','teal'];
const tagsPool = ['casual','formal','athletic','summer','winter','sale','new','vintage','minimal','luxury','street','outdoor','work','party'];
const materials = ['woven','knitted','denim','leather','suede','nylon','polyester','cotton','linen','silk'];
const categories = ['hooded jacket','woven jacket','denim jeans','tailored blazer','knit sweater','running sneaker','leather boot','sun dress','cargo shorts','athletic leggings'];

function makeItem(i){
  const brand = randomChoice(brands);
  const title = `${randomChoice(colors).charAt(0).toUpperCase()+randomChoice(colors).slice(1)} ${randomChoice(titles)}`;
  const id = `item${i}`;
  const price = (Math.random()*120+10).toFixed(2);
  const tags = Array.from({length:3}, ()=> randomChoice(tagsPool)).join(',');
  const image = `https://picsum.photos/seed/${encodeURIComponent(id)}/720/720`;
  return { id, title, brand, price: Number(price), image, tags };
}

function seed(n=20000){
  db.exec('PRAGMA journal_mode=WAL;');
  const insert = db.prepare('INSERT OR REPLACE INTO items (id,title,brand,price,image,tags,material,category,storeUrl,description) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const txn = db.transaction((items)=>{ for(const it of items) insert.run(it.id,it.title,it.brand,it.price,it.image,it.tags,it.material,it.category,it.storeUrl,it.description)});
  const batch = [];
  for(let i=1;i<=n;i++){
    const brand = randomChoice(brands);
    const title = `${randomChoice(colors)} ${randomChoice(titles)}`;
    const id = `item${i}`;
    const price = (Math.random()*120+10).toFixed(2);
    const tags = Array.from({length:3}, ()=> randomChoice(tagsPool)).join(',');
    const material = randomChoice(materials);
    const category = randomChoice(categories);
    const image = `https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=720&q=60&crop=faces&sig=${i}`;
    const storeUrl = `https://example-store.com/products/${encodeURIComponent(id)}`;
    const description = `${material} ${title.toLowerCase()} by ${brand}.`;
    batch.push({ id, title, brand, price: Number(price), image, tags, material, category, storeUrl, description });
    if (batch.length>=500){ txn(batch); batch.length=0; }
  }
  if (batch.length) txn(batch);
  console.log(`Seeded ${n} items into ${DB_FILE}`);
}

seed(20000);
