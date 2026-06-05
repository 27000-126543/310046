# 大型多场馆活动票务与智能运营系统

基于 Node.js + TypeScript + Express + Prisma ORM 的企业级票务系统后端 API。

## 功能特性

### 1. 活动发布与阶梯定价推荐
- 根据场馆容量和历史上座率自动计算阶梯定价
- 支持早鸟票、标准票、末班票三种定价策略
- 自动生成对应票种和座位分配

### 2. 购票风控与电子票生成
- 根据用户历史行为、购票频率自动计算风控等级
- 高风险用户需实名验证或限制单次购票上限
- 锁定座位并生成带二维码的电子票

### 3. 入场通道分配与引导
- 根据座位区域自动分配最优入场通道
- 生成入场引导路线
- 推送入场提示通知

### 4. 票务转赠与提醒短信
- 活动开始前24小时自动发送提醒短信
- 支持票务转赠，校验转赠次数和接收人实名信息
- 转赠后自动更新票务状态

### 5. 实时人流监控与限流
- 实时监控各入口人流
- 超过安全阈值自动启动限流
- 关闭部分入口、开启备用通道
- 通知现场安保，记录限流时长和人数

### 6. 收入分成与结算
- 根据各区域实际核销率、票种价格自动计算收入分成
- 支持场馆方、主办方、平台方三方分成
- 生成多方可对账的结算明细

### 7. 套票购买与优惠
- 多场馆多活动组合套票购买
- 自动计算优惠金额
- 校验时间冲突，冲突则建议调整时段

### 8. 运营看板与报表导出
- 实时生成运营看板
- 各活动出票进度、核销率、退票率、投诉数
- 支持按日期和场馆导出 CSV/JSON 报表

### 9. 实时状态推送
- WebSocket 实时推送票务状态变更
- 支持用户、售票员、运营人员多端推送

## 技术栈

- **运行时**: Node.js
- **语言**: TypeScript
- **框架**: Express.js
- **ORM**: Prisma
- **数据库**: PostgreSQL
- **缓存**: Redis (可选)
- **实时通信**: WebSocket (ws)
- **任务调度**: node-cron
- **认证**: JWT
- **二维码**: qrcode

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env` 并修改配置：

```bash
cp .env.example .env
```

配置项说明：
- `DATABASE_URL`: PostgreSQL 数据库连接字符串
- `REDIS_URL`: Redis 连接地址 (可选)
- `JWT_SECRET`: JWT 签名密钥
- `PORT`: 服务端口
- `SMS_API_KEY`: 短信服务 API Key

### 3. 初始化数据库

```bash
# 生成 Prisma Client
npm run prisma:generate

# 执行数据库迁移
npm run prisma:migrate --name init
```

### 4. 启动开发服务

```bash
npm run dev
```

服务将在 `http://localhost:3000` 启动。

### 5. 构建生产版本

```bash
npm run build
npm start
```

## API 接口文档

### 认证接口

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/auth/register` | 用户注册 | 公开 |
| POST | `/api/auth/login` | 用户登录 | 公开 |
| POST | `/api/auth/verify` | 实名认证 | 已登录 |
| GET | `/api/auth/profile` | 获取用户信息 | 已登录 |

### 活动接口

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/events/pricing-recommendation` | 获取定价推荐 | 管理员/主办方 |
| POST | `/api/events` | 创建活动 | 管理员/主办方 |
| GET | `/api/events` | 获取活动列表 | 已登录 |
| GET | `/api/events/:id` | 获取活动详情 | 已登录 |
| PUT | `/api/events/:id` | 更新活动 | 管理员/主办方 |

### 订单接口

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/orders/assess-risk` | 购票风险评估 | 已登录 |
| POST | `/api/orders` | 创建订单 | 已登录 |
| POST | `/api/orders/confirm-payment` | 确认支付 | 已登录 |
| POST | `/api/orders/refund` | 申请退票 | 已登录 |
| GET | `/api/orders/my` | 我的订单 | 已登录 |
| GET | `/api/orders/:id` | 订单详情 | 已登录 |

### 票务接口

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| GET | `/api/tickets/my` | 我的票券 | 已登录 |
| GET | `/api/tickets/available` | 获取可用票 | 已登录 |
| GET | `/api/tickets/:id` | 票券详情 | 已登录 |
| GET | `/api/tickets/navigation/:ticketId` | 入场引导 | 已登录 |
| POST | `/api/tickets/transfer` | 转赠票券 | 已登录 |
| POST | `/api/tickets/verify` | 验票核销 | 管理员/工作人员 |

### 管理接口

| 方法 | 路径 | 说明 | 权限 |
|------|------|------|------|
| POST | `/api/admin/venues` | 创建场馆 | 管理员 |
| GET | `/api/admin/venues` | 场馆列表 | 管理员 |
| POST | `/api/admin/zones` | 创建区域 | 管理员/场馆方 |
| POST | `/api/admin/entrances` | 创建入口 | 管理员/场馆方 |
| POST | `/api/admin/seats` | 批量创建座位 | 管理员/场馆方 |
| POST | `/api/admin/flow/record` | 记录人流量 | 管理员 |
| GET | `/api/admin/flow/:eventId` | 获取人流状态 | 管理员 |
| POST | `/api/admin/settlement/calculate` | 计算结算 | 管理员 |
| GET | `/api/admin/dashboard/stats` | 运营统计 | 管理员 |
| GET | `/api/admin/dashboard/performance` | 活动绩效 | 管理员 |
| POST | `/api/admin/dashboard/export` | 导出报表 | 管理员 |

## WebSocket 接口

连接地址: `ws://localhost:3000/ws`

### 消息类型

#### 客户端发送

```json
// 认证
{
  "type": "authenticate",
  "data": {
    "userId": "user-uuid",
    "roles": ["USER"]
  }
}

// 订阅活动更新
{
  "type": "subscribe",
  "eventId": "event-uuid"
}
```

#### 服务端推送

```json
// 票券状态变更
{
  "type": "ticket_status_changed",
  "data": {
    "ticketId": "ticket-uuid",
    "status": "SOLD",
    "eventName": "演唱会",
    "seatInfo": "A区 A排 1座"
  },
  "timestamp": "2024-01-01T00:00:00.000Z"
}

// 订单状态变更
{
  "type": "order_status_changed",
  "data": {
    "orderId": "order-uuid",
    "status": "PAID",
    "totalAmount": 999.00
  },
  "timestamp": "2024-01-01T00:00:00.000Z"
}

// 人流预警
{
  "type": "flow_alert",
  "data": {
    "eventId": "event-uuid",
    "entranceName": "A入口",
    "level": "CRITICAL",
    "message": "已启动限流"
  },
  "timestamp": "2024-01-01T00:00:00.000Z"
}
```

## 数据模型

### 核心实体

- **User**: 用户信息、角色、风险等级
- **Venue**: 场馆信息
- **Zone**: 场馆区域
- **SeatMap**: 座位图
- **Entrance**: 场馆入口
- **Event**: 活动信息
- **TicketTypeConfig**: 票种配置
- **Ticket**: 票券
- **Order**: 订单
- **Transfer**: 转赠记录
- **FlowRecord**: 人流记录
- **Settlement**: 结算记录
- **Notification**: 通知消息

## 项目结构

```
src/
├── config/          # 配置文件
│   └── prisma.ts    # Prisma 客户端
├── controllers/     # 控制器
│   ├── auth.controller.ts
│   ├── event.controller.ts
│   ├── order.controller.ts
│   ├── ticket.controller.ts
│   └── admin.controller.ts
├── middleware/      # 中间件
│   ├── auth.middleware.ts
│   └── error.middleware.ts
├── routes/          # 路由
│   ├── auth.routes.ts
│   ├── event.routes.ts
│   ├── order.routes.ts
│   ├── ticket.routes.ts
│   └── admin.routes.ts
├── services/        # 业务服务
│   ├── pricing.service.ts      # 定价服务
│   ├── risk.service.ts         # 风控服务
│   ├── ticket.service.ts       # 票务服务
│   ├── flowMonitoring.service.ts # 人流监控
│   ├── settlement.service.ts   # 结算服务
│   ├── combo.service.ts        # 套票服务
│   ├── dashboard.service.ts    # 看板服务
│   ├── websocket.service.ts    # WebSocket服务
│   └── notification.service.ts # 通知服务
├── prisma/          # 数据库
│   └── schema.prisma
└── server.ts        # 入口文件
```

## License

MIT
