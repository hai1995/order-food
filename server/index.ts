import './env';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOAD_DIR } from './db';
import { seedDatabase } from './seed';
import { AppError } from './lib/errors';
import { expireStalePendingPayments } from './lib/orders';
import authRoutes from './routes/auth';
import publicRoutes from './routes/public';
import merchantRoutes from './routes/merchant';

seedDatabase();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: false, limit: '2mb' }));

// 上传的图片
app.use(
  '/uploads',
  express.static(UPLOAD_DIR, {
    maxAge: '30d',
    fallthrough: true,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
    },
  }),
);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, name: 'shike-restaurant', time: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/merchant', merchantRoutes);

// 生产环境静态资源
const distDir = path.resolve(process.cwd(), 'dist');
const indexHtml = path.join(distDir, 'index.html');
if (fs.existsSync(indexHtml)) {
  app.use(
    express.static(distDir, {
      index: false,
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
        else if (filePath.includes(`${path.sep}assets${path.sep}`)) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }),
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(indexHtml);
  });
} else {
  app.get('/', (_req, res) => {
    res
      .status(200)
      .type('text/plain; charset=utf-8')
      .send('食刻服务端已启动。开发环境请访问 Vite 地址（默认 http://localhost:5173）；生产环境请先执行 npm run build。');
  });
}

app.use('/api', (_req, res) => {
  res.status(404).json({ error: '接口不存在', code: 'NOT_FOUND' });
});

app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (res.headersSent) return;
  if (err instanceof AppError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  if (err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: '请求数据格式不正确', code: 'BAD_JSON' });
    return;
  }
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    res.status(400).json({ error: '文件大小超出限制', code: 'FILE_TOO_LARGE' });
    return;
  }
  console.error('[server error]', err);
  res.status(500).json({ error: '服务器开小差了，请稍后重试', code: 'INTERNAL_ERROR' });
});

// 定时清理超时未支付订单
const cleanupTimer = setInterval(() => {
  try {
    const stores = db.prepare('SELECT id FROM stores').all() as { id: number }[];
    for (const s of stores) expireStalePendingPayments(s.id);
  } catch (err) {
    console.error('[cleanup]', err);
  }
}, 60 * 1000);
cleanupTimer.unref?.();

const port = Number(process.env.PORT || 3001);
const server = app.listen(port, '0.0.0.0', () => {
  console.log(`\n  食刻 · 餐饮一站式系统服务端已启动`);
  console.log(`  API:      http://localhost:${port}/api`);
  console.log(`  管理后台: http://localhost:${port}/merchant`);
  console.log(`  演示账号: admin / admin123（老板）  cashier / 123456（收银）  kitchen / 123456（后厨）\n`);
});

function shutdown() {
  clearInterval(cleanupTimer);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
