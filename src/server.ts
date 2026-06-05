import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';

import authRoutes from './routes/auth.routes';
import eventRoutes from './routes/event.routes';
import orderRoutes from './routes/order.routes';
import ticketRoutes from './routes/ticket.routes';
import adminRoutes from './routes/admin.routes';

import { errorHandler, AppError } from './middleware/error.middleware';
import { webSocketService } from './services/websocket.service';
import { notificationService } from './services/notification.service';

const app = express();
const server = createServer(app);

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('combined'));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: '请求过于频繁，请稍后再试',
});
app.use('/api', limiter);

app.use('/api/auth', authRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/admin', adminRoutes);

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    message: '票务系统服务运行正常',
    timestamp: new Date().toISOString(),
  });
});

app.all('*', (req, res, next) => {
  next(new AppError(`找不到 ${req.originalUrl} 路由`, 404));
});

app.use(errorHandler);

webSocketService.init(server);

notificationService.startReminderScheduler();

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════════╗
║                                                           ║
║   🎫 大型多场馆活动票务与智能运营系统                     ║
║                                                           ║
║   🚀 HTTP 服务:   http://localhost:${PORT}                  ║
║   🔌 WebSocket:  ws://localhost:${PORT}/ws                  ║
║   📊 API 文档:   http://localhost:${PORT}/api/health        ║
║                                                           ║
╚═══════════════════════════════════════════════════════════╝
  `);
});

process.on('unhandledRejection', (err: Error) => {
  console.error('未处理的Promise拒绝:', err);
  process.exit(1);
});

export { server };
