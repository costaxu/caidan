// server.js —— Express 后端：B端点菜 API + S端管理 API + 图片上传
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { db, run, get, all } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

const uploadDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(uploadDir));

// ---- 图片上传配置（multer 2.x）----
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const name = Date.now() + '-' + Math.round(Math.random() * 1e9) + ext;
    cb(null, name);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (/^image\//.test(file.mimetype)) cb(null, true);
    else cb(new Error('只能上传图片文件'));
  },
});

const toIntOrNull = (v) =>
  v === undefined || v === null || v === '' ? null : parseInt(v, 10);

// 把各类形式的 category_ids 解析为数字数组（支持数组 / 逗号串）
function parseCatIds(v) {
  if (v === undefined || v === null) return [];
  const arr = Array.isArray(v) ? v : String(v).split(',');
  return arr.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
}
// 同步一道菜的分类关联（先删后插，支持多分类）
function syncDishCategories(dishId, catIds) {
  return (async () => {
    await run('DELETE FROM dish_categories WHERE dish_id=?', [dishId]);
    for (const cid of catIds) {
      await run('INSERT OR IGNORE INTO dish_categories (dish_id, category_id) VALUES (?, ?)', [dishId, cid]);
    }
  })();
}

// ============ 分类 API ============
app.get('/api/categories', async (req, res) => {
  try {
    const rows = await all(
      'SELECT c.*, (SELECT COUNT(*) FROM dish_categories dc WHERE dc.category_id=c.id) AS dish_count FROM categories c ORDER BY c.sort_order, c.id'
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/categories', async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: '分类名不能为空' });
    const r = await run('INSERT INTO categories (name) VALUES (?)', [name]);
    res.json({ ok: true, id: r.lastID, name });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete('/api/categories/:id', async (req, res) => {
  try {
    await run('DELETE FROM dish_categories WHERE category_id=?', [req.params.id]);
    await run('UPDATE dishes SET category_id=NULL WHERE category_id=?', [
      req.params.id,
    ]);
    await run('DELETE FROM categories WHERE id=?', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============ 菜品 API ============
// 列表：B端只取在售(?available=1)，S端取全部
app.get('/api/dishes', async (req, res) => {
  try {
    let sql = 'SELECT d.* FROM dishes d';
    const params = [];
    if (req.query.available === '1') sql += ' WHERE d.available=1';
    sql += ' ORDER BY d.id DESC';
    const rows = await all(sql, params);
    // 拼接每道菜的分类列表（支持多分类）
    const dc = await all(
      'SELECT dc.dish_id AS dish_id, c.id AS id, c.name AS name FROM dish_categories dc JOIN categories c ON c.id=dc.category_id'
    );
    const byDish = {};
    dc.forEach((c) => {
      (byDish[c.dish_id] = byDish[c.dish_id] || []).push({ id: c.id, name: c.name });
    });
    rows.forEach((d) => {
      d.categories = byDish[d.id] || [];
    });
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 新增菜品（支持图片）
app.post('/api/dishes', upload.single('image'), async (req, res) => {
  try {
    const name = (req.body.name || '').trim();
    if (!name) return res.status(400).json({ error: '菜品名不能为空' });
    const price = parseFloat(req.body.price) || 0;
    const catIds = parseCatIds(req.body.category_ids);
    const image = req.file ? '/uploads/' + req.file.filename : req.body.image || null;
    const portion = (req.body.portion || '').trim();
    const r = await run(
      'INSERT INTO dishes (name, description, price, category_id, image, available, portion) VALUES (?,?,?,?,?,1,?)',
      [name, req.body.description || '', price, catIds[0] || null, image, portion]
    );
    const dishId = r.lastID;
    await syncDishCategories(dishId, catIds);
    const dish = await get('SELECT * FROM dishes WHERE id=?', [dishId]);
    res.json({ ok: true, dish });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// 更新菜品（支持替换图片）
app.put('/api/dishes/:id', upload.single('image'), async (req, res) => {
  try {
    const id = req.params.id;
    const existing = await get('SELECT * FROM dishes WHERE id=?', [id]);
    if (!existing) return res.status(404).json({ error: '菜品不存在' });

    const name = req.body.name?.trim() || existing.name;
    const description =
      req.body.description !== undefined ? req.body.description : existing.description;
    const price =
      req.body.price !== undefined ? parseFloat(req.body.price) || 0 : existing.price;
    let image = existing.image;
    if (req.file) {
      // 删旧图，存新图
      if (existing.image && existing.image.startsWith('/uploads/')) {
        fs.unlink(path.join(__dirname, existing.image), () => {});
      }
      image = '/uploads/' + req.file.filename;
    } else if (req.body.image === '' || req.body.image === null) {
      image = null;
    }
    const portion =
      req.body.portion !== undefined ? (req.body.portion || '').trim() : existing.portion;

    // 分类：前端传了 category_ids 则整体替换为多选，否则保留原有
    let mainCat = existing.category_id;
    if (req.body.category_ids !== undefined) {
      const catIds = parseCatIds(req.body.category_ids);
      await syncDishCategories(parseInt(id, 10), catIds);
      mainCat = catIds[0] || null;
    }

    await run(
      'UPDATE dishes SET name=?, description=?, price=?, category_id=?, image=?, portion=? WHERE id=?',
      [name, description, price, mainCat, image, portion, id]
    );
    const dish = await get('SELECT * FROM dishes WHERE id=?', [id]);
    res.json({ ok: true, dish });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete('/api/dishes/:id', async (req, res) => {
  try {
    const dish = await get('SELECT * FROM dishes WHERE id=?', [req.params.id]);
    if (!dish) return res.status(404).json({ error: '菜品不存在' });
    if (dish.image && dish.image.startsWith('/uploads/')) {
      fs.unlink(path.join(__dirname, dish.image), () => {});
    }
    await run('DELETE FROM dishes WHERE id=?', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ============ 订单 API ============
// B端下单
app.post('/api/orders', async (req, res) => {
  try {
    const { table_no = '', note = '', items = [] } = req.body;
    if (!Array.isArray(items) || items.length === 0)
      return res.status(400).json({ error: '订单中没有菜品' });

    let total = 0;
    const rows = [];
    for (const it of items) {
      const dish = await get(
        'SELECT id, name, price FROM dishes WHERE id=?',
        [it.dish_id]
      );
      if (!dish) continue; // 跳过不存在的菜品
      const qty = Math.max(1, parseInt(it.quantity, 10) || 1);
      total += dish.price * qty;
      rows.push({ dish_id: dish.id, name: dish.name, price: dish.price, qty });
    }
    if (rows.length === 0)
      return res.status(400).json({ error: '所选菜品无效' });

    const r = await run(
      'INSERT INTO orders (table_no, status, total, note) VALUES (?,?,?,?)',
      [table_no, 'pending', total, note]
    );
    const orderId = r.lastID;
    const ins = db.prepare(
      'INSERT INTO order_items (order_id, dish_id, name, price, quantity) VALUES (?,?,?,?,?)'
    );
    rows.forEach((ir) =>
      ins.run(orderId, ir.dish_id, ir.name, ir.price, ir.qty)
    );
    ins.finalize();
    res.json({ ok: true, order_id: orderId, total });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// S端订单列表（含明细）
app.get('/api/orders', async (req, res) => {
  try {
    let sql = 'SELECT * FROM orders';
    const params = [];
    if (req.query.status) {
      sql += ' WHERE status=?';
      params.push(req.query.status);
    }
    sql += ' ORDER BY id DESC';
    const orders = await all(sql, params);
    for (const o of orders) {
      o.items = await all('SELECT * FROM order_items WHERE order_id=?', [o.id]);
    }
    res.json(orders);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// S端更新订单状态：pending -> preparing -> done / cancelled
app.put('/api/orders/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const allowed = ['pending', 'preparing', 'done', 'cancelled'];
    if (!allowed.includes(status))
      return res.status(400).json({ error: '非法状态' });
    await run('UPDATE orders SET status=? WHERE id=?', [status, req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/orders/:id', async (req, res) => {
  try {
    await run('DELETE FROM order_items WHERE order_id=?', [req.params.id]);
    await run('DELETE FROM orders WHERE id=?', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// 友好提示：直接访问根路径就是 B端
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  console.error('⚠️', err.message);
  res.status(400).json({ error: err.message });
});

const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => {
  console.log(`🍽  点菜系统已启动（监听 ${HOST}:${PORT}）`);
  console.log(`   本机访问:    http://localhost:${PORT}/`);
  console.log(`   内网/手机:   http://<本机内网IP>:${PORT}/   （同网段设备可访问）`);
  console.log(`   S端(管理):  http://localhost:${PORT}/admin.html`);
});
