function request(path: string, data: unknown) {
  return fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-gitpulse': '1' },
    body: JSON.stringify(data),
  });
}
export async function postBlob(path: string, data: unknown): Promise<Blob> {
  const response = await request(path, data);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || '报告导出失败');
  }
  return response.blob();
}
export async function post<T = unknown>(path: string, data: unknown = {}): Promise<T> {
  const res = await request(path, data);
  const text = await res.text();
  let value;
  try {
    value = text ? JSON.parse(text) : null;
  }
  catch {
    throw new Error('服务响应异常，请检查本地服务');
  }
  if (!res.ok)
    throw new Error(value?.message || '请求失败');
  return value as T;
}
