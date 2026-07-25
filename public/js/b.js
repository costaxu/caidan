// b.js —— B端（顾客点菜）逻辑
const $ = (s) => document.querySelector(s);
let categories = [];
let dishes = [];
let activeCat = 'all';
const cart = {}; // { dishId: {dish, qty} }

const fmt = (n) => '¥' + (Number(n) || 0).toFixed(2);

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._t);
  t._t = setTimeout(() => t.classList.remove('show'), 1800);
}

async function loadData() {
  try {
    categories = await (await fetch('/api/categories')).json();
    dishes = await (await fetch('/api/dishes')).json();
    renderCats();
    renderDishes();
  } catch (e) {
    $('#dishGrid').innerHTML = '<div class="empty">加载失败，请确认服务已启动</div>';
  }
}

function renderCats() {
  const nav = $('#catNav');
  let html = `<button data-cat="all" class="${String(activeCat) === 'all' ? 'active' : ''}">全部</button>`;
  categories.forEach((c) => {
    html += `<button data-cat="${c.id}" class="${String(activeCat) === String(c.id) ? 'active' : ''}">${c.name}</button>`;
  });
  nav.innerHTML = html;
  nav.querySelectorAll('button').forEach((b) => {
    b.onclick = () => {
      activeCat = b.dataset.cat;
      renderCats();
      renderDishes();
    };
  });
}

function thumbHtml(d) {
  if (d.image)
    return `<div class="dish-thumb img-zoomable" data-img="${esc(d.image)}" style="background-image:url('${d.image}')"></div>`;
  return `<div class="dish-thumb">🍲</div>`;
}

function renderDishes() {
  const grid = $('#dishGrid');
  const list =
    activeCat === 'all'
      ? dishes
      : dishes.filter((d) => (d.categories || []).some((c) => String(c.id) === String(activeCat)));
  if (!list.length) {
    grid.innerHTML = '<div class="empty">该分类下暂无菜品</div>';
    return;
  }
  grid.innerHTML = list
    .map(
      (d) => `
    <div class="dish-card">
      ${thumbHtml(d)}
      <div class="dish-body">
        <div class="dish-name">${esc(d.name)}</div>
        <div class="dish-cats">${(d.categories || []).map((c) => `<span class="tag">${esc(c.name)}</span>`).join('')}</div>
        <div class="dish-desc">${esc(d.description || '')}</div>
        <div class="dish-foot">
          <div class="price-wrap">
            <span class="dish-price"><small>¥</small>${Number(d.price).toFixed(2)}</span>
            ${d.portion ? `<span class="portion-tag">${esc(d.portion)}</span>` : ''}
          </div>
          <button class="btn sm" data-add="${d.id}">吃</button>
        </div>
      </div>
    </div>`
    )
    .join('');
  grid.querySelectorAll('[data-add]').forEach((b) => {
    b.onclick = () => addToCart(parseInt(b.dataset.add, 10));
  });
  grid.querySelectorAll('.img-zoomable').forEach((el) => {
    el.onclick = () => openPreview(el.dataset.img);
  });
}

function openPreview(src) {
  if (!src) return;
  $('#imgPreviewImg').src = src;
  $('#imgPreview').classList.add('show');
}
function closePreview() {
  $('#imgPreview').classList.remove('show');
  $('#imgPreviewImg').src = '';
}

function addToCart(id) {
  const d = dishes.find((x) => x.id === id);
  if (!d) return;
  if (!cart[id]) cart[id] = { dish: d, qty: 0 };
  cart[id].qty++;
  renderCart();
  toast(`已加入「${d.name}」`);
}

function changeQty(id, delta) {
  if (!cart[id]) return;
  cart[id].qty += delta;
  if (cart[id].qty <= 0) delete cart[id];
  renderCart();
}

function renderCart() {
  const ids = Object.keys(cart);
  const count = ids.reduce((s, id) => s + cart[id].qty, 0);
  const total = ids.reduce((s, id) => s + cart[id].qty * cart[id].dish.price, 0);
  $('#cartCount').textContent = count ? `已选 ${count} 件` : '餐桌还没点菜';
  $('#cartTotal').textContent = fmt(total);

  const list = $('#cartList');
  if (!ids.length) {
    list.innerHTML = '<div class="cart-empty">还没有选菜哦～</div>';
    return;
  }
  list.innerHTML = ids
    .map(
      (id) => `
    <div class="cart-item">
      <div class="ci-name">${esc(cart[id].dish.name)}</div>
      <div class="ci-price">${fmt(cart[id].dish.price * cart[id].qty)}</div>
      <div class="stepper">
        <button data-minus="${id}">−</button>
        <span>${cart[id].qty}</span>
        <button data-plus="${id}">+</button>
      </div>
    </div>`
    )
    .join('');
  list.querySelectorAll('[data-minus]').forEach(
    (b) => (b.onclick = () => changeQty(parseInt(b.dataset.minus, 10), -1))
  );
  list.querySelectorAll('[data-plus]').forEach(
    (b) => (b.onclick = () => changeQty(parseInt(b.dataset.plus, 10), 1))
  );
}

async function submitOrder() {
  const ids = Object.keys(cart);
  if (!ids.length) return toast('请先选择菜品');

  const count = ids.reduce((s, id) => s + cart[id].qty, 0);
  if (count > 6) {
    const ok = window.confirm(`已经点了 ${count} 个菜啦，菜多了怕吃不完哦～\n确定要提交这么多吗？`);
    if (!ok) return;
  }

  const items = ids.map((id) => ({ dish_id: cart[id].dish.id, quantity: cart[id].qty }));
  try {
    const r = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    }).then((x) => x.json());
    if (r.error) return toast(r.error);
    toast(`已下单！合计 ${fmt(r.total)}，去厨房做菜咯～`);
    for (const k of Object.keys(cart)) delete cart[k];
    renderCart();
    $('#cartDrawer').classList.remove('open');
  } catch (e) {
    toast('下单失败');
  }
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 事件绑定
$('#openCart').onclick = () => $('#cartDrawer').classList.toggle('open');
$('#clearCart').onclick = () => {
  for (const k of Object.keys(cart)) delete cart[k];
  renderCart();
};
$('#submitOrder').onclick = submitOrder;

// 全屏预览：点图片打开，再点任意处关闭
$('#imgPreview').onclick = closePreview;

loadData();
