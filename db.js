// db.js —— SQLite 数据层（初始化表结构 + 示例数据）
const sqlite3 = require('sqlite3');
const path = require('path');

const DB_PATH = path.join(__dirname, 'data.db');
const db = new sqlite3.Database(DB_PATH);

// 把回调式 API 包成 Promise，方便用 async/await
function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve(this);
    });
  });
}
function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
  });
}
function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

async function init() {
  await run(`CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    sort_order INTEGER DEFAULT 0
  )`);

  await run(`CREATE TABLE IF NOT EXISTS dishes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    price REAL NOT NULL DEFAULT 0,
    category_id INTEGER,
    image TEXT,
    available INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now','localtime')),
    FOREIGN KEY (category_id) REFERENCES categories(id)
  )`);

  await run(`CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_no TEXT DEFAULT '',
    status TEXT DEFAULT 'pending',
    total REAL DEFAULT 0,
    note TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now','localtime'))
  )`);

  await run(`CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER,
    dish_id INTEGER,
    name TEXT,
    price REAL,
    quantity INTEGER DEFAULT 1,
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
  )`);

  // 首次启动塞一点示例数据，方便直接看到效果
  const catCount = await get('SELECT COUNT(*) AS c FROM categories');
  if (catCount.c === 0) {
    const insCat = db.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)');
    ['热菜', '凉菜', '主食', '汤品', '酒水饮料'].forEach((n, i) =>
      insCat.run(n, i)
    );
    insCat.finalize();

    const hot = await get("SELECT id FROM categories WHERE name='热菜'");
    const staple = await get("SELECT id FROM categories WHERE name='主食'");
    const drink = await get("SELECT id FROM categories WHERE name='酒水饮料'");
    const insDish = db.prepare(
      'INSERT INTO dishes (name, description, price, category_id, available) VALUES (?,?,?,?,?)'
    );
    insDish.run('宫保鸡丁', '鸡丁花生干辣椒，微辣下饭', 38, hot.id, 1);
    insDish.run('红烧肉', '肥而不腻，入口即化', 48, hot.id, 1);
    insDish.run('米饭', '东北珍珠米，一碗', 2, staple.id, 1);
    insDish.run('可乐', '冰镇听装 330ml', 6, drink.id, 1);
    insDish.finalize();
  }
}

init()
  .then(() => console.log('✅ 数据库已就绪:', DB_PATH))
  .catch((e) => {
    console.error('❌ 数据库初始化失败:', e);
    process.exit(1);
  });

module.exports = { db, run, get, all };
