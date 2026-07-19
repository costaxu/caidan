# 🍽 餐厅点菜系统（DB 版）

一个分 **B端（顾客点菜）** 与 **S端（商家管理）** 两部分的餐厅点菜软件。
技术栈：**Node.js + Express + SQLite**，单项目双入口，菜品图片上传到本地。

---

## 快速开始

```bash
# 1. 安装依赖（首次）
npm install

# 2. 启动服务
npm start
# 或：node server.js
```

启动后访问：

| 入口 | 地址 | 说明 |
| --- | --- | --- |
| **B端 · 点菜** | http://localhost:3000/ | 顾客浏览菜谱、加购物车、提交订单 |
| **S端 · 管理** | http://localhost:3000/admin.html | 菜品增删改查、图片上传、订单管理 |

> 端口可用环境变量覆盖：`PORT=8080 node server.js`
> 首次启动会自动建库 `data.db` 并写入示例分类与菜品（热菜/主食/酒水等）。

---

## 目录结构

```
caidan/
├── server.js          # Express 后端：API + 静态资源 + 图片上传
├── db.js              # SQLite 数据层（建表 + 示例数据）
├── data.db            # 运行时自动生成的数据库文件
├── package.json
├── uploads/           # 菜品图片存放目录（运行时生成）
└── public/
    ├── index.html     # B端 点菜页面
    ├── admin.html     # S端 管理后台
    ├── css/style.css  # 公共样式（浅色主题）
    └── js/
        ├── b.js       # B端 逻辑
        └── s.js       # S端 逻辑
```

---

## 数据模型

- **categories（分类）**：id、name、sort_order
- **dishes（菜品）**：id、name、description、price、category_id、image、available、created_at
- **orders（订单）**：id、table_no、status、total、note、created_at
- **order_items（订单明细）**：id、order_id、dish_id、name、price、quantity

订单状态流转：`pending（待处理）→ preparing（制作中）→ done（已完成）`，也可 `cancelled（已取消）`。

---

## 接口一览

### 分类
- `GET  /api/categories` —— 分类列表（含菜品数）
- `POST /api/categories` —— 新增分类 `{name}`
- `DELETE /api/categories/:id` —— 删除分类（其下菜品置为未分类）

### 菜品
- `GET  /api/dishes` —— 全部菜品（`?available=1` 仅返回在售，供 B端）
- `POST /api/dishes` —— 新增菜品（支持 `multipart/form-data` 图片上传）
- `PUT  /api/dishes/:id` —— 更新菜品（可替换图片、上下架）
- `DELETE /api/dishes/:id` —— 删除菜品（同时删除其图片文件）

### 订单
- `POST /api/orders` —— B端下单 `{table_no, note, items:[{dish_id, quantity}]}`
- `GET  /api/orders` —— 订单列表（含明细，`?status=` 可按状态筛选）
- `PUT  /api/orders/:id/status` —— 更新状态 `{status}`
- `DELETE /api/orders/:id` —— 删除订单

---

## 功能对照

**B端（点菜）**
- 顶部分类切换，菜品卡片展示图片/名称/价格
- 加入购物车、增减数量、查看合计
- 填写桌号后一键下单

**S端（管理）**
- 菜品：新增 / 编辑 / 删除，上传并预览图片，设置上下架与分类
- 分类：新增 / 删除
- 订单：查看明细、接单 / 完成 / 取消 / 删除，按状态筛选

---

## 后续可扩展（建议）
1. **管理端鉴权**：目前 S端 无登录保护，上线前建议加管理员账号/Token。
2. **支付对接**：接入微信/支付宝支付，订单状态与支付联动。
3. **桌台与叫号**：桌号绑定、出餐叫号、后厨分单打印。
4. **图片云存储**：多实例部署时把 `uploads` 换成 OSS/COS 等对象存储。
5. **数据统计**：营业额、热销菜品、分类销售占比报表。
