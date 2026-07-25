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

  // 菜品-分类 多对多关联表（一个菜可属于多个分类）
  await run(`CREATE TABLE IF NOT EXISTS dish_categories (
    dish_id INTEGER,
    category_id INTEGER,
    PRIMARY KEY (dish_id, category_id),
    FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE,
    FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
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

  // 字段迁移：菜品「分量」（兼容老库，无则新增）
  const dishCols = await all("PRAGMA table_info(dishes)");
  if (!dishCols.some((c) => c.name === 'portion')) {
    await run("ALTER TABLE dishes ADD COLUMN portion TEXT DEFAULT ''");
  }

  // 数据迁移：把旧的单分类字段 dishes.category_id 同步进关联表（仅关联表为空时执行一次）
  const dcCount = await get('SELECT COUNT(*) AS c FROM dish_categories');
  if (dcCount.c === 0) {
    const rows = await all('SELECT id, category_id FROM dishes WHERE category_id IS NOT NULL');
    const ins = db.prepare('INSERT OR IGNORE INTO dish_categories (dish_id, category_id) VALUES (?, ?)');
    for (const r of rows) {
      await new Promise((res, rej) => ins.run(r.id, r.category_id, (e) => (e ? rej(e) : res())));
    }
    ins.finalize();
  }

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
    const insDC = db.prepare('INSERT OR IGNORE INTO dish_categories (dish_id, category_id) VALUES (?, ?)');
    const seed = [
      ['宫保鸡丁', '鸡丁花生干辣椒，微辣下饭', 38, hot.id],
      ['红烧肉', '肥而不腻，入口即化', 48, hot.id],
      ['米饭', '东北珍珠米，一碗', 2, staple.id],
      ['可乐', '冰镇听装 330ml', 6, drink.id],
    ];
    for (const [name, desc, price, catId] of seed) {
      const r = await new Promise((res, rej) =>
        insDish.run(name, desc, price, catId, 1, function (err) {
          err ? rej(err) : res(this);
        })
      );
      await new Promise((res, rej) => insDC.run(r.lastID, catId, (e) => (e ? rej(e) : res())));
    }
    insDish.finalize();
    insDC.finalize();
  }
}

init()
  .then(() => console.log('✅ 数据库已就绪:', DB_PATH))
  .catch((e) => {
    console.error('❌ 数据库初始化失败:', e);
    process.exit(1);
  });

module.exports = { db, run, get, all };
