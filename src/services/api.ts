let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function withAuthQuery(url: string): string {
  if (!memoryToken) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}authToken=${encodeURIComponent(memoryToken)}`;
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (memoryToken) {
    headers.set('Authorization', `Bearer ${memoryToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Erro ${res.status}`) as Error & {
      status?: number;
      payload?: any;
    };
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data as T;
}

export async function uploadImageFile(blob: Blob, fileName = 'image.png'): Promise<string> {
  const fd = new FormData();
  fd.append('file', blob, fileName);
  const res = await apiFetch<{ url: string }>('/api/upload/image', {
    method: 'POST',
    body: fd,
  });
  return res.url;
}

export async function uploadVideoFile(file: File): Promise<{ fileName: string; mimeType: string }> {
  const fd = new FormData();
  fd.append('file', file, file.name);
  return apiFetch<{ fileName: string; mimeType: string }>('/api/upload/video', {
    method: 'POST',
    body: fd,
  });
}
