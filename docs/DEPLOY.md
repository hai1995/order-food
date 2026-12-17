# 食刻 · 部署与运维手册

本文档面向门店自建部署。按照「上线前准备 → 服务器部署 → 首次配置 → 日常运维」的顺序执行即可。

---

## 1. 系统概览

| 项目 | 说明 |
| --- | --- |
| 技术栈 | React 18 + Vite 6 + Tailwind CSS v4（前端） / Express 4 + better-sqlite3（后端） |
| 运行方式 | 单个 Node 进程同时提供 API 与前端静态页面，默认端口 `3001` |
| 数据库 | SQLite 文件 `${DATA_DIR}/app.db`（WAL 模式），无需单独安装数据库 |
| 上传文件 | `${DATA_DIR}/uploads/` |
| 顾客端 | `/t/:token` 扫码堂食、`/s/:slug` 到店自取、`/order/:orderNo` 订单跟踪 |
| 商家端 | `/merchant/login`、`/merchant` 后台、`/merchant/kitchen` 后厨看板 |
| 健康检查 | `GET /api/health` 返回 `{"ok":true}` |

> 单机 SQLite 足以支撑单店 / 小店连锁的日常订单量。若未来需要多实例横向扩展，再将数据层迁移至 PostgreSQL 等数据库。

### 在线 Demo（GitHub Pages，无需服务器）

- 访问地址：<https://hai1995.github.io/order-food/>
- 演示版仅包含前端构建产物，由浏览器内 Mock 后端模拟全部 API，数据存于 `localStorage`，不会写入服务器数据库，也不影响正式环境。
- 仓库已配置 `.github/workflows/deploy-pages.yml`：向 `main` 分支推送后自动执行 `npm ci` → `VITE_BASE=/order-food/ VITE_DEMO_MODE=1 npm run build` → 生成 `404.html` 与 `.nojekyll` → 部署到 GitHub Pages。
- GitHub 仓库需在 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**（当前已配置）。
- 本地重新生成演示数据：修改 `server/seed.ts` 或本地数据库后执行 `npm run demo:export`，将新快照提交到 `src/demo/snapshot.json`；本地预览可执行 `npm run build:demo`，再把 `dist/` 部署在 `/order-food/` 路径下。
- 演示账号与正式环境一致：`admin / admin123`（老板韩老板）、`manager / 123456`、`cashier / 123456`、`kitchen / 123456`。

### 上线前准备清单

- 一台云服务器（建议 2 核 2G 及以上，Ubuntu 22.04 / Debian 12）。
- 一个已备案域名（国内服务器需要 ICP 备案），解析 A 记录到服务器公网 IP，例如 `order.example.com`。
- 服务器安全组 / 防火墙放行 `80`、`443`；**不要**对公网开放 `3001` 端口。
- 项目代码（Git 拉取或上传压缩包）。

---

## 2. 环境变量

复制 `.env.example` 为 `.env` 并按需修改：

```bash
cp .env.example .env
```

| 变量 | 必填 | 默认 | 说明 |
| --- | --- | --- | --- |
| `NODE_ENV` | 是 | `production` | 生产环境设为 `production` |
| `PORT` | 否 | `3001` | Node 进程监听端口（容器内保持 3001，外部映射可调整） |
| `TZ` | 建议 | `Asia/Shanghai` | 时区，影响报表「今日」、订单时间与小票时间 |
| `DATA_DIR` | 是 | `./data` | 数据库与上传图片目录，**必须挂载持久化磁盘** |
| `SESSION_SECRET` | 是 | 无 | 商家登录 Cookie 签名密钥，至少 16 位随机字符串，生产务必替换 |
| `COOKIE_SECURE` | 建议 | `0` | 启用 HTTPS 后设为 `1`，登录 Cookie 仅经 HTTPS 传输 |

生成随机密钥：

```bash
openssl rand -hex 32
```

> 安全提示：`.env` 含密钥，不要提交到 Git，也不要放在公开可访问的目录。

---

## 3. 部署方式一：Docker Compose（推荐）

项目已内置 `Dockerfile` 与 `docker-compose.yml`。

### 3.1 安装 Docker

```bash
curl -fsSL https://get.docker.com | sh
# 安装 compose 插件（若未自带）
apt-get update && apt-get install -y docker-compose-plugin
docker --version && docker compose version
```

### 3.2 配置并启动

```bash
cd /opt/shike            # 上传或克隆代码后的项目目录
cp .env.example .env
sed -i "s#^SESSION_SECRET=.*#SESSION_SECRET=$(openssl rand -hex 32)#" .env
sed -i 's#^COOKIE_SECURE=.*#COOKIE_SECURE=1#' .env   # 配好 HTTPS 后启用
# 检查并确认 DATA_DIR 在容器中为 /app/data（compose 已覆盖）
docker compose up -d --build
```

首次启动会自动初始化演示数据。检查服务：

```bash
docker compose ps
docker compose logs -f app
curl http://127.0.0.1:3001/api/health
```

看到 `{"ok":true,...}` 即启动成功。数据持久化在 Docker 卷 `shike-data`（对应容器内 `/app/data`）。

### 3.3 Nginx + HTTPS

安装 Nginx：

```bash
apt-get update && apt-get install -y nginx certbot python3-certbot-nginx
```

新建 `/etc/nginx/sites-available/shike`：

```nginx
server {
    listen 80;
    server_name order.example.com;   # 替换为你的域名

    client_max_body_size 10m;        # 图片上传最大 5MB，留冗余

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 60s;
    }
}
```

启用站点并申请证书：

```bash
ln -sf /etc/nginx/sites-available/shike /etc/nginx/sites-enabled/shike
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
certbot --nginx -d order.example.com     # 自动配置 443 与证书续期
```

确认 `.env` 中 `COOKIE_SECURE=1` 后重启应用：

```bash
docker compose up -d
```

> 若 Nginx 与应用不在同一台机器，请把 compose 端口改为仅绑定内网地址或通过私有网络访问；不要把 3001 暴露给公网。云服务器安全组仅放行 80/443。

### 3.4 更新升级

```bash
cd /opt/shike
git pull                 # 或替换为新的代码包
docker compose up -d --build
docker compose logs -f app
```

更新前请先按第 7 节备份数据库与上传目录。

---

## 4. 部署方式二：裸机 Node + systemd + Nginx

适合已有 Node 环境的服务器。

### 4.1 安装依赖并构建

```bash
# Node.js 建议 22 LTS
node -v
apt-get update && apt-get install -y python3 make g++ nginx certbot python3-certbot-nginx

cd /opt/shike
npm ci
npm run build
```

### 4.2 配置环境变量

```bash
mkdir -p /var/lib/shike/uploads
cp .env.example .env
# 编辑 .env：
# DATA_DIR=/var/lib/shike
# SESSION_SECRET=$(openssl rand -hex 32)
# COOKIE_SECURE=1
```

### 4.3 systemd 服务

创建 `/etc/systemd/system/shike.service`：

```ini
[Unit]
Description=Shike Restaurant Ordering System
After=network.target

[Service]
Type=simple
User=www-data
WorkingDirectory=/opt/shike
EnvironmentFile=/opt/shike/.env
ExecStart=/usr/bin/npm run start
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
```

> `ExecStart` 中的 `npm` 路径以 `which npm` 为准。确保运行用户对 `/opt/shike` 与 `DATA_DIR` 有读写权限：
> `chown -R www-data:www-data /opt/shike /var/lib/shike`

启动：

```bash
systemctl daemon-reload
systemctl enable --now shike
systemctl status shike
journalctl -u shike -f
```

Nginx 配置与 HTTPS 步骤同第 3.3 节，上游仍为 `http://127.0.0.1:3001`。

---

## 5. 首次上线配置

首次启动时数据库为空会自动写入演示数据（品牌「正欣餐饮」、两家门店、17 道菜、示例订单与优惠券）。

### 5.1 演示账号（首次启动后务必修改密码）

| 账号 | 密码 | 角色 | 权限 |
| --- | --- | --- | --- |
| `admin` | `admin123` | 老板 | 全部门店与功能，可管理店长 |
| `manager` | `123456` | 店长 | 订单、后厨、收银、菜单、桌台、营销、报表、设置、员工 |
| `cashier` | `123456` | 收银员 | 订单、后厨、收银、桌台、菜单（只读） |
| `kitchen` | `123456` | 后厨 | 仅后厨看板 |

**上线前必须完成：**

1. 用 `admin / admin123` 登录 `/merchant/login`。
2. 点右上角头像 → **修改密码**，换成强密码。
3. 进入「员工管理」：
   - 为真实店长 / 收银 / 后厨创建新账号并设置强密码；
   - 演示账号 `manager`、`cashier`、`kitchen` 可停用，避免默认弱密码在线。
4. 如只需单店经营，可在备份数据库后删除演示的滨江店（先不要启动营业）：
   ```bash
   # 示例：SQLite 命令行如未安装，可进入容器执行 node 脚本或安装 sqlite3
   sqlite3 /var/lib/shike/app.db "DELETE FROM stores WHERE slug='zhengxin-binjiang';"
   ```
   Docker 部署可执行：
   ```bash
   docker compose exec app node -e "const D=require('better-sqlite3');const db=new D('/app/data/app.db');db.prepare(\"DELETE FROM stores WHERE slug='zhengxin-binjiang'\").run();db.close();console.log('done')"
   ```
5. 进入「门店设置」填写真实门店名称、标语、介绍、电话、地址、公告、营业时间，上传封面图，确认自动接单与餐后付款开关。
6. 进入「菜单管理」：
   - 修改 / 删除演示分类与菜品，新增本店菜品、规格、价格、库存与图片；
   - 售罄菜品可下架或设置库存为 0。
7. 进入「桌台二维码」：按实际桌号增删改桌台，**在公司域名与 HTTPS 配置完成后**再下载/打印二维码（见第 6 节）。
8. 进入「优惠营销」：停用或删除演示优惠券，新建本店活动。
9. 清空演示订单数据（在正式营业前执行一次）：
   ```bash
   # Docker
   docker compose exec app npm run db:clear-orders
   # 裸机
   cd /opt/shike && npm run db:clear-orders
   ```
   该命令会清空全部订单、支付、服务呼叫记录，并重置菜品销量与优惠券使用次数；门店、账号、菜单、桌台、优惠券配置均保留。
10. 回到「门店设置」确认状态为「营业中」，用手机扫码实测一单并完成收款、后厨出餐与小票打印。

> **警告**：`npm run db:reset` 会**删除整个数据库**并重新写入演示数据，仅用于开发/演示环境。正式营业后切勿执行！清理已有数据请使用 `db:clear-orders` 或恢复备份。

---

## 6. 桌台二维码使用说明

- 进入「桌台二维码」→「查看二维码」，可复制链接、下载 PNG 或直接打印台卡。
- **二维码内容取自当前浏览器地址栏的域名**（`/t/<桌台token>`）。请务必在绑定正式 HTTPS 域名后再生成并打印二维码；若在 `localhost` 或测试 IP 下下载，二维码会指向内网地址，顾客无法打开。
- 更换域名后，无需逐个重置 token，只需用新域名重新下载/打印二维码即可。
- 若二维码被拍照外传，可在桌台列表中点击「重置码」，旧二维码立即失效，再重新打印。
- 桌台还有进行中或未结账订单时无法删除桌台，请先在收银台结账清台。

---

## 7. 数据备份与恢复

需要备份的只有 `${DATA_DIR}` 下的两部分：

1. `app.db`（SQLite 数据库，注意 WAL 模式会产生 `app.db-wal` / `app.db-shm`）
2. `uploads/`（后台上传的菜品与门店图片）

### 7.1 在线热备份（推荐，不停止服务）

使用 better-sqlite3 的在线备份能力，生成一致性快照：

```bash
# Docker 部署
docker compose exec app node -e "
const D=require('better-sqlite3');
const db=new D('/app/data/app.db');
const f='/app/data/backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.db';
db.backup(f).then(()=>{console.log(f);db.close();});
"
docker compose cp app:/app/data/ ./backups/
```

```bash
# 裸机部署
cd /opt/shike
node -e "
const D=require('better-sqlite3');
const db=new D('/var/lib/shike/app.db');
const f='/var/lib/shike/backup-'+new Date().toISOString().replace(/[:.]/g,'-')+'.db';
db.backup(f).then(()=>{console.log(f);db.close();});
"
```

把备份文件（`.db` 与 `uploads/`）同步到服务器之外：对象存储 / 另一台机器 / 定时 `rsync`。

定时任务示例（每天凌晨 3:30 备份并保留 14 天）：

```cron
30 3 * * * cd /opt/shike && docker compose exec -T app node -e "const D=require('better-sqlite3');const db=new D('/app/data/app.db');db.backup('/app/data/backup-'+new Date().toISOString().slice(0,10)+'.db').then(()=>db.close());" && docker compose cp app:/app/data/ /opt/shike-backups/$(date +\%F)/ && find /opt/shike-backups -type f -name '*.db' -mtime +14 -delete
```

### 7.2 恢复

```bash
# Docker 部署：先停服务，再用备份覆盖数据库后启动
docker compose stop app
docker compose run --rm --no-deps app sh -c "cp /app/data/backup-XXXX.db /app/data/app.db && rm -f /app/data/app.db-wal /app/data/app.db-shm"
docker compose start app
```

```bash
# 裸机部署
systemctl stop shike
cp /var/lib/shike/backup-XXXX.db /var/lib/shike/app.db
rm -f /var/lib/shike/app.db-wal /var/lib/shike/app.db-shm
systemctl start shike
```

上传图片目录 `uploads/` 直接整体覆盖还原即可。恢复后访问后台并下一笔测试单确认数据正常。

> 建议每季度做一次「恢复演练」，确认备份文件真实可用。

---

## 8. 日常运维

### 8.1 查看日志

```bash
docker compose logs -f --tail=200 app     # Docker
journalctl -u shike -f                    # systemd
```

### 8.2 健康检查

```bash
curl -fsS http://127.0.0.1:3001/api/health
```

Compose 已内置容器健康检查；也可接入 Uptime Kuma / 阿里云监控等对 `/api/health` 做拨测。

### 8.3 营业开关

每天打烊或临时休息时，在后台「门店设置」或侧边栏顶部将营业状态切换为「休息中」。休息期间顾客仍可浏览菜单，但无法提交订单。已有订单不受影响。

### 8.4 超时未支付订单

顾客选择在线支付但未付款的订单，超过 **15 分钟**会自动取消并释放库存与优惠券；服务端每分钟也会定时清理一次，无需人工介入。

### 8.5 小票打印

后台订单详情、订单列表和收银台均支持「打印小票」，调用浏览器打印窗口（80mm 热敏小票样式）。请在收银电脑浏览器中允许本站弹窗，并在系统打印设置中选择小票打印机。小票抬头与底部寄语在「门店设置」中维护。

---

## 9. 接入真实在线支付

> **当前版本为演示支付**：顾客点击「确认支付」后，前端调用 `/api/public/orders/:orderNo/pay`，服务端直接调用 `server/lib/orders.ts` 中的 `payOrder()` 将订单标记为已支付并写入 `payments` 流水，不会产生真实扣款。

上线真实收款有两种方式：

### 方式 A：门店收银台收款（无需开发）

- 后台「门店设置」关闭餐后付款或保留；顾客下单选「餐后付款」或下单后到收银台；
- 收银员在「收银台」选择桌台账单或自取订单，选择微信 / 支付宝 / 现金 / 银行卡后点击收款，系统记录流水与对账。

### 方式 B：接入微信支付 / 支付宝官方接口（需商户资质）

需要自行或委托开发者完成以下改造：

1. **申请商户资质**：微信支付商户号（需营业执照、对公账户等）、支付宝开放平台当面付 / 手机网站支付；准备已备案的 HTTPS 域名。
2. **新增下单接口**：例如 `POST /api/public/orders/:orderNo/payment-intent`，校验 `accessToken` 后调用官方 SDK 统一下单，返回支付二维码链接 / JSAPI 参数。
3. **新增支付回调接口**：例如 `POST /api/pay/wechat/notify`，必须完成验签、金额校验、幂等处理，确认成功后再调用现有的 `payOrder(orderId, method)`，并把官方交易号写入 `payments.transaction_no`。
4. **前端改造**：
   - 顾客端 `src/pages/customer/CheckoutSheet.tsx` 的 `confirmPay()` 与 `src/pages/customer/OrderTracking.tsx` 的 `pay()` 改为拉起官方支付（JSAPI / H5 / 扫码），不再调用演示 `/pay` 接口；
   - 支付后轮询订单状态（订单跟踪页已内置 3.5 秒轮询），直到 `paymentStatus === 'paid'`。
5. **退款**：订单取消时当前后端只写入退款流水（`payments.type = 'refund'`）。接入真实支付后，需要在取消订单流程中调用官方退款接口，并以退款回调结果为准。
6. **安全**：回调地址必须公网 HTTPS；校验签名与订单金额；不要信任前端传入的支付结果；`SESSION_SECRET` 与商户密钥分开保管。

相关代码位置：

- 订单状态机与收款：`server/lib/orders.ts`（`payOrder`、`cancelOrder`）
- 公开订单路由：`server/routes/public.ts`
- 前端支付交互：`src/pages/customer/CheckoutSheet.tsx`、`src/pages/customer/OrderTracking.tsx`

---

## 10. 安全加固建议

- 全程 HTTPS（`COOKIE_SECURE=1`），不要使用 HTTP 登录后台。
- 修改全部默认密码，停用不用的演示账号；员工离职及时在「员工管理」停用账号。
- `SESSION_SECRET` 使用 32 字节以上随机值，并妥善保管 `.env`。
- 云服务器安全组只开放 80 / 443；`3001` 仅监听本机或内网；数据库文件权限仅运行用户可读写。
- 在 Nginx 层增加限流，降低暴力登录与刷单风险，例如在 `server` 块中加入：
  ```nginx
  limit_req_zone $binary_remote_addr zone=shike_api:10m rate=20r/s;
  ```
  并在 `/api/auth/login` location 上应用更严格的 `limit_req`。
- 后厨 / 收银设备设置锁屏密码；浏览器退出登录后再离岗。
- 定期备份并异地保存；不要把 `data/` 目录暴露为静态站点。
- 上传目录只允许 JPG / PNG / WebP 且限制 5MB，服务端已做校验；不要随意放开类型。
- 保持 Node 依赖更新：`npm audit` 定期检查，升级前先在测试环境验证。

---

## 11. 常见问题排查

| 现象 | 排查方向 |
| --- | --- |
| 容器启动失败 / better-sqlite3 报错 | 重新构建 `docker compose build --no-cache`；裸机安装 `python3 make g++` 后重装依赖 |
| 登录成功但刷新后又变未登录 | 未走 HTTPS 却设置了 `COOKIE_SECURE=1`，或反向代理未传 `X-Forwarded-Proto` |
| 上传的图片重启后消失 | `DATA_DIR` 或 Docker 卷未持久化，检查 compose `volumes` |
| 二维码扫码打不开或指向 localhost | 二维码在非正式域名下生成；用正式 HTTPS 域名重新打开后台下载/打印 |
| 时间比实际慢 8 小时 | 设置 `TZ=Asia/Shanghai` 并重启容器/服务 |
| 打印小票没有反应 | 浏览器拦截了弹窗，允许本站弹窗后重试 |
| 顾客端提示「门店当前休息中」 | 门店设置中营业状态为休息中，或营业时间/手动开关未打开 |
| 端口被占用 | 修改 `.env` 的 `PORT` 与 compose 端口映射（容器内保持 3001） |
| 报表历史数据仍是演示数据 | 营业前执行 `db:clear-orders` 清空演示订单；如错过，可在备份后清理 |
| 误操作导致数据损坏 | 停止服务，用最近一次备份恢复（见第 7 节） |

---

## 12. 验收与日常检查建议

上线当天建议逐项确认：

- [ ] `https://你的域名` 打开品牌页与顾客菜单页，图片加载正常。
- [ ] 手机扫码桌台二维码 → 选菜（含规格）→ 用券 → 下单支付 / 餐后付款 → 订单跟踪状态自动更新。
- [ ] 后厨看板出现新订单并响铃，接单 → 出餐 → 完成流程顺畅。
- [ ] 收银台能合并收款、清台、快速开单，收款记录进入报表。
- [ ] 顾客呼叫服务能在后台提示并标记处理。
- [ ] 菜单增删改、售罄/库存、桌台二维码下载与重置正常。
- [ ] 打印小票样式正确。
- [ ] 修改默认密码、停用演示账号、备份一次数据库并异地保存。
