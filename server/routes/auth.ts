import { Router } from 'express';
import { db } from '../db';
import { verifyPassword } from '../lib/password';
import {
  clearSessionCookie,
  readAuthUser,
  requireMerchant,
  setSessionCookie,
  updatePassword,
  verifyLogin,
} from '../auth';
import { AppError } from '../lib/errors';
import { h } from '../lib/http';

const router = Router();

router.post(
  '/login',
  h((req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    if (!username || !password) throw new AppError('请输入账号和密码');
    const user = verifyLogin(username, password);
    if (!user) throw new AppError('账号或密码不正确', 401, 'LOGIN_FAILED');
    if (!user.memberships.length) throw new AppError('当前账号尚未绑定门店，请联系管理员', 403);
    setSessionCookie(res, user.id);
    res.json({ user });
  }),
);

router.post(
  '/logout',
  h((_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  }),
);

router.get(
  '/me',
  h((req, res) => {
    const user = readAuthUser(req);
    res.json({ user: user || null });
  }),
);

router.post(
  '/change-password',
  requireMerchant,
  h((req, res) => {
    const oldPassword = String(req.body?.oldPassword || '');
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) throw new AppError('新密码至少需要 6 位');
    if (newPassword.length > 64) throw new AppError('新密码过长');
    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.auth!.user.id) as any;
    if (!row || !verifyPassword(oldPassword, row.password_hash)) throw new AppError('原密码不正确');
    updatePassword(req.auth!.user.id, newPassword);
    res.json({ ok: true });
  }),
);

export default router;
