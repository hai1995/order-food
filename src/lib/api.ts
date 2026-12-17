export class ApiError extends Error {
  status: number;
  code: string;

  constructor(message: string, status: number, code = 'ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

interface ApiOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  storeId?: number | null;
  signal?: AbortSignal;
}

type DemoFetch = (
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: unknown },
) => Promise<{ status: number; data: any }>;

function getDemoFetch(): DemoFetch | undefined {
  return (window as any).__shikeDemoFetch;
}

export async function api<T = any>(path: string, options: ApiOptions = {}): Promise<T> {
  const { method = 'GET', body, storeId, signal } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (storeId) headers['x-store-id'] = String(storeId);

  const demoFetch = getDemoFetch();
  if (demoFetch) {
    let result: { status: number; data: any };
    try {
      result = await demoFetch(path, { method, headers, body });
    } catch (err: any) {
      if (err?.name === 'AbortError') throw err;
      throw new ApiError('演示环境处理失败，请重试', 0, 'NETWORK_ERROR');
    }
    if (result.status === 401) {
      window.dispatchEvent(new CustomEvent('shike:unauthorized'));
    }
    if (result.status >= 400) {
      throw new ApiError(result.data?.error || `请求失败（${result.status}）`, result.status, result.data?.code || 'ERROR');
    }
    return result.data as T;
  }

  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: 'include',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError('网络连接失败，请检查网络后重试', 0, 'NETWORK_ERROR');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent('shike:unauthorized'));
    }
    throw new ApiError(data?.error || `请求失败（${res.status}）`, res.status, data?.code || 'ERROR');
  }
  return data as T;
}

export async function uploadImage(file: File, storeId: number): Promise<{ url: string }> {
  const demoFetch = getDemoFetch();
  if (demoFetch) {
    const result = await demoFetch('/api/merchant/upload', {
      method: 'POST',
      headers: { 'x-store-id': String(storeId) },
      body: file,
    });
    if (result.status >= 400) {
      throw new ApiError(result.data?.error || '图片上传失败', result.status, result.data?.code || 'UPLOAD_FAILED');
    }
    return result.data as { url: string };
  }

  const form = new FormData();
  form.append('file', file);
  let res: Response;
  try {
    res = await fetch('/api/merchant/upload', {
      method: 'POST',
      credentials: 'include',
      headers: { 'x-store-id': String(storeId) },
      body: form,
    });
  } catch {
    throw new ApiError('图片上传失败，请检查网络', 0, 'NETWORK_ERROR');
  }
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) throw new ApiError(data?.error || '图片上传失败', res.status, data?.code || 'UPLOAD_FAILED');
  return data as { url: string };
}
