import '../env';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.env.DATA_DIR || path.join(process.cwd(), 'data'));
for (const name of ['app.db', 'app.db-wal', 'app.db-shm']) {
  const p = path.join(dataDir, name);
  if (fs.existsSync(p)) fs.unlinkSync(p);
}

const { seedDatabase } = await import('../seed');
seedDatabase();
console.log('数据库已重置并重新写入演示数据（上传图片保留）。');
