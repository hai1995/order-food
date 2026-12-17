import { DemoError, commit, getDB } from './db';
import { RequestContext, prefixImages } from './context';
import { handleAuthRoutes, handleMerchantCoreRoutes } from './routes-merchant-core';
import { handleMerchantManageRoutes } from './routes-merchant-manage';
import { handlePublicRoutes } from './routes-public';

export interface DemoInit {
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
}

async function handle(path: string, init: DemoInit = {}): Promise<{ status: number; data: any }> {
  const db = getDB();
  const url = new URL(path, 'http://demo.local');
  const method = (init.method || 'GET').toUpperCase();
  const headers: Record<string, string> = {};
  for (const [k, v] of Object.entries(init.headers || {})) headers[k.toLowerCase()] = v;
  const ctx: RequestContext = {
    db,
    method,
    pathname: url.pathname,
    query: url.searchParams,
    body: init.body,
    headers,
  };

  let result: { status: number; data: any } | null = null;
  result = handleAuthRoutes(ctx);
  if (!result) result = handlePublicRoutes(ctx);
  if (!result) result = handleMerchantCoreRoutes(ctx);
  if (!result) result = await handleMerchantManageRoutes(ctx);
  if (!result) {
    return { status: 404, data: { error: '接口不存在', code: 'NOT_FOUND' } };
  }
  if (method !== 'GET' && method !== 'HEAD') {
    try {
      commit();
    } catch (err) {
      if (err instanceof DemoError) {
        return { status: err.status, data: { error: err.message, code: err.code } };
      }
      throw err;
    }
  }
  return { status: result.status, data: prefixImages(result.data) };
}

export function installDemoBackend() {
  (window as any).__shikeDemoFetch = async (path: string, init: DemoInit = {}) => {
    try {
      return await handle(path, init);
    } catch (err: any) {
      if (err instanceof DemoError) {
        return { status: err.status, data: { error: err.message, code: err.code } };
      }
      console.error('[demo backend]', err);
      return { status: 500, data: { error: '演示环境处理失败，请刷新后重试', code: 'INTERNAL_ERROR' } };
    }
  };
}
