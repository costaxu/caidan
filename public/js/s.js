// s.js —— S端（商家管理）逻辑
const $ = (s) => document.querySelector(s);
let categories = [];
let dishes = [];
let orders = [];
let editingId = null;
let currentEditImage = '';
let dishKeyword = ''; // 菜品列表搜索关键字（防抖过滤用）

const fmt = (n) => '¥' + (Number(n) || 0).toFixed(2);

// 防抖：连续触发时只在停止 wait 毫秒后执行一次，避免输入时频繁重渲染
function debounce(fn, wait = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}
const STATUS_TXT = { pending: '待处理', preparing: '制作中', done: '已完成', cancelled: '已取消' };

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------- 标签切换 ----------
document.querySelectorAll('.tabs button').forEach((b) => {
  b.onclick = () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.remove('active'));
    document.querySelectorAll('.panel').forEach((x) => x.classList.remove('active'));
    b.classList.add('active');
    $('#panel-' + b.dataset.tab).classList.add('active');
    if (b.dataset.tab === 'orders') loadOrders();
    if (b.dataset.tab === 'cats') loadCats();
  };
});

// ---------- 菜品管理 ----------
async function loadCategories() {
  categories = await (await fetch('/api/categories')).json();
}
async function loadDishes() {
  dishes = await (await fetch('/api/dishes')).json();
  renderDishes();
}
function renderCatChecks(selected) {
  const box = $('#dishCats');
  const sel = new Set((selected || []).map(Number));
  box.innerHTML = categories.length
    ? categories
        .map((c) => `<label class="cat-check"><input type="checkbox" value="${c.id}" ${sel.has(c.id) ? 'checked' : ''}/><span>${esc(c.name)}</span></label>`)
        .join('')
    : '<span class="muted">暂无分类，请先在「分类管理」添加</span>';
}
function renderDishes() {
  const kw = dishKeyword.trim().toLowerCase();
  const list = kw
    ? dishes.filter((d) => {
        const catNames = (d.categories || []).map((c) => c.name.toLowerCase());
        return (
          (d.name || '').toLowerCase().includes(kw) ||
          (d.description || '').toLowerCase().includes(kw) ||
          (d.portion || '').toLowerCase().includes(kw) ||
          catNames.some((n) => n.includes(kw))
        );
      })
    : dishes;
  const tb = $('#dishRows');
  $('#dishCount').textContent = kw ? `匹配 ${list.length} / ${dishes.length} 道` : `共 ${dishes.length} 道菜品`;
  if (!list.length) {
    tb.innerHTML = `<tr><td colspan="6" class="muted" style="text-align:center;padding:30px">${kw ? '没有匹配的菜品' : '还没有菜品，点「新增菜品」添加'}</td></tr>`;
    return;
  }
  tb.innerHTML = list
    .map((d) => {
      const cats = d.categories || [];
      const catCell = cats.length
        ? cats.map((c) => `<span class="tag">${esc(c.name)}</span>`).join('')
        : '<span class="muted">未分类</span>';
      const thumb = d.image ? `<img class="thumb" src="${d.image}" />` : `<div class="thumb"></div>`;
      return `<tr>
        <td>${thumb}</td>
        <td>${esc(d.name)}</td>
        <td>${catCell}</td>
        <td class="price">${fmt(d.price)}</td>
        <td>${d.portion ? `<span class="portion-tag">${esc(d.portion)}</span>` : '<span class="muted">—</span>'}</td>
        <td><div class="row-actions">
          <button class="btn ghost sm" data-edit="${d.id}">编辑</button>
          <button class="btn danger sm" data-del="${d.id}">删除</button>
        </div></td>
      </tr>`;
    })
    .join('');
  tb.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => openDishModal(parseInt(b.dataset.edit, 10))));
  tb.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => delDish(parseInt(b.dataset.del, 10))));
}

// ---------- 菜品弹窗 ----------
function openDishModal(id) {
  editingId = id || null;
  const m = $('#dishModal');
  const img = $('#imgPreview');
  if (id) {
    const d = dishes.find((x) => x.id === id);
    $('#dishModalTitle').textContent = '编辑菜品';
    $('#dishName').value = d.name;
    $('#dishDesc').value = d.description || '';
    $('#dishPrice').value = d.price;
    $('#dishPortion').value = d.portion || '';
    renderCatChecks(d.categories ? d.categories.map((c) => c.id) : []);
    currentEditImage = d.image || '';
    img.style.backgroundImage = d.image ? `url('${d.image}')` : 'none';
    img.textContent = d.image ? '' : '点击上方按钮选择图片';
  } else {
    $('#dishModalTitle').textContent = '新增菜品';
    $('#dishName').value = ''; $('#dishDesc').value = ''; $('#dishPrice').value = '';
    $('#dishPortion').value = '';
    renderCatChecks([]);
    currentEditImage = '';
    img.style.backgroundImage = 'none';
    img.textContent = '点击上方按钮选择图片';
  }
  $('#dishImage').value = '';
  m.classList.add('open');
}
function closeDishModal() { $('#dishModal').classList.remove('open'); }

$('#addDish').onclick = () => openDishModal(null);
$('#dishSearch').addEventListener('input', debounce((e) => {
  dishKeyword = e.target.value;
  renderDishes();
}, 300));
$('#closeDish').onclick = closeDishModal;
$('#cancelDish').onclick = closeDishModal;
$('#pickImg').onclick = () => $('#dishImage').click();
$('#dishImage').onchange = (e) => {
  const f = e.target.files[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = $('#imgPreview');
    img.style.backgroundImage = `url('${ev.target.result}')`;
    img.textContent = '';
  };
  reader.readAsDataURL(f);
};

$('#saveDish').onclick = async () => {
  const name = $('#dishName').value.trim();
  const price = parseFloat($('#dishPrice').value);
  if (!name) return toast('请填写菜品名称');
  if (isNaN(price) || price < 0) return toast('请填写正确价格');

  const fd = new FormData();
  fd.append('name', name);
  fd.append('description', $('#dishDesc').value);
  fd.append('price', price);
  fd.append('portion', $('#dishPortion').value.trim());
  document.querySelectorAll('#dishCats input:checked').forEach((cb) => fd.append('category_ids', cb.value));
  const file = $('#dishImage').files[0];
  if (file) fd.append('image', file);
  else if (editingId) fd.append('image', currentEditImage || '');

  const method = editingId ? 'PUT' : 'POST';
  const url = editingId ? `/api/dishes/${editingId}` : '/api/dishes';
  try {
    const r = await fetch(url, { method, body: fd }).then((x) => x.json());
    if (r.error) return toast(r.error);
    toast(editingId ? '已保存' : '已新增');
    closeDishModal();
    await loadDishes();
  } catch (e) {
    toast('保存失败');
  }
};

async function delDish(id) {
  if (!confirm('确定删除这道菜？')) return;
  const r = await fetch('/api/dishes/' + id, { method: 'DELETE' }).then((x) => x.json());
  if (r.error) return toast(r.error);
  toast('已删除');
  await loadDishes();
}

// ---------- 分类管理 ----------
async function loadCats() {
  categories = await (await fetch('/api/categories')).json();
  const tb = $('#catRows');
  if (!categories.length) {
    tb.innerHTML = '<tr><td colspan="3" class="muted" style="text-align:center;padding:30px">暂无分类</td></tr>';
    return;
  }
  tb.innerHTML = categories
    .map(
      (c) => `<tr>
        <td>${esc(c.name)}</td>
        <td>${c.dish_count}</td>
        <td><button class="btn danger sm" data-catdel="${c.id}">删除</button></td>
      </tr>`
    )
    .join('');
  tb.querySelectorAll('[data-catdel]').forEach((b) => (b.onclick = delCat.bind(null, parseInt(b.dataset.catdel, 10))));
}
$('#addCat').onclick = async () => {
  const name = $('#newCat').value.trim();
  if (!name) return toast('请输入分类名称');
  const r = await fetch('/api/categories', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }),
  }).then((x) => x.json());
  if (r.error) return toast(r.error);
  $('#newCat').value = '';
  toast('已添加');
  await loadCats();
  await loadCategories();
};
async function delCat(id) {
  if (!confirm('删除分类？该分类下的菜品将变为「未分类」。')) return;
  const r = await fetch('/api/categories/' + id, { method: 'DELETE' }).then((x) => x.json());
  if (r.error) return toast(r.error);
  toast('已删除');
  await loadCats();
  await loadCategories();
  await loadDishes();
}

// ---------- 订单管理 ----------
async function loadOrders() {
  const f = $('#orderFilter').value;
  const url = f ? '/api/orders?status=' + f : '/api/orders';
  orders = await (await fetch(url)).json();
  renderOrders();
}
function renderOrders() {
  const box = $('#orderList');
  if (!orders.length) {
    box.innerHTML = '<div class="empty">暂无订单</div>';
    return;
  }
  box.innerHTML = orders
    .map((o) => {
      const items = (o.items || [])
        .map((it) => `<div><span>${esc(it.name)} ×${it.quantity}</span><span>${fmt(it.price * it.quantity)}</span></div>`)
        .join('');
      let actions = '';
      if (o.status === 'pending') {
        actions = `<button class="btn sm" data-act="preparing" data-oid="${o.id}">接单</button>
                   <button class="btn danger sm" data-act="cancelled" data-oid="${o.id}">取消</button>`;
      } else if (o.status === 'preparing') {
        actions = `<button class="btn sm" data-act="done" data-oid="${o.id}">完成</button>
                   <button class="btn danger sm" data-act="cancelled" data-oid="${o.id}">取消</button>`;
      }
      actions += `<button class="btn ghost sm" data-delorder="${o.id}">删除</button>`;
      return `<div class="order-card">
        <div class="o-head">
          <strong>#${o.id} ${o.table_no ? '· 桌号 ' + esc(o.table_no) : ''}</strong>
          <span class="badge ${o.status}">${STATUS_TXT[o.status]}</span>
        </div>
        <div class="o-meta">${o.created_at}${o.note ? ' · 备注：' + esc(o.note) : ''}</div>
        <div class="o-items">${items}</div>
        <div class="o-foot">
          <strong class="price">合计 ${fmt(o.total)}</strong>
          <div class="row-actions">${actions}</div>
        </div>
      </div>`;
    })
    .join('');
  box.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => setStatus(b.dataset.oid, b.dataset.act)));
  box.querySelectorAll('[data-delorder]').forEach((b) => (b.onclick = () => delOrder(b.dataset.delorder)));
}
async function setStatus(id, status) {
  const r = await fetch('/api/orders/' + id + '/status', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
  }).then((x) => x.json());
  if (r.error) return toast(r.error);
  toast('状态已更新');
  await loadOrders();
}
async function delOrder(id) {
  if (!confirm('删除该订单？')) return;
  const r = await fetch('/api/orders/' + id, { method: 'DELETE' }).then((x) => x.json());
  if (r.error) return toast(r.error);
  toast('已删除');
  await loadOrders();
}
$('#orderFilter').onchange = loadOrders;

// ---------- 启动 ----------
(async function init() {
  await loadCategories();
  await loadDishes();
})();
