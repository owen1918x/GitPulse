import type {
  BlameResponse,
  DiffComparisonTarget,
  DiffRefsResponse,
  DiffSummaryResponse,
  DirListingResponse,
  FileContentResponse,
  FileDiffResponse,
  FileSearchResponse,
  SaveFileConflictResponse,
  SaveFileRequest,
  SaveFileResponse,
  TextFilePayload,
} from '@gitpulse/shared';
import { isExternalHref, resolveProjectPath } from '@/utils/projectPath';

export class SaveFileConflictError extends Error {
  constructor(
    message: string,
    public readonly diskSnapshot?: TextFilePayload,
  ) {
    super(message);
    this.name = 'SaveFileConflictError';
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'x-gitpulse': '1',
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const text = await res.text();
  let data: Record<string, unknown> | null = null;
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  }
  catch {
    throw new Error('服务响应异常，请检查本地服务');
  }
  if (res.status === 409 && data?.code === 'EXTERNAL_CONFLICT') {
    const conflict = data as unknown as SaveFileConflictResponse;
    throw new SaveFileConflictError(conflict.message || '文件已被外部修改', conflict.diskSnapshot);
  }
  if (!res.ok)
    throw new Error(typeof data?.message === 'string' ? data.message : '请求失败');
  return data as T;
}

function base(projectId: string) {
  return `/api/projects/${encodeURIComponent(projectId)}/workspace`;
}

export function fetchDirectoryTree(projectId: string, dir = '', includeHidden = true, signal?: AbortSignal) {
  const params = new URLSearchParams({ dir, includeHidden: String(includeHidden) });
  return fetchJson<DirListingResponse>(`${base(projectId)}/files/tree?${params}`, { signal });
}

export function searchFiles(
  projectId: string,
  q: string,
  mode: 'auto' | 'fuzzy' | 'glob' = 'auto',
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ q, mode });
  return fetchJson<FileSearchResponse>(`${base(projectId)}/files/search?${params}`, { signal });
}

export function fetchFileContent(projectId: string, path: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ path });
  return fetchJson<FileContentResponse>(`${base(projectId)}/files/content?${params}`, { signal });
}

export function saveFileContent(projectId: string, payload: SaveFileRequest) {
  return fetchJson<SaveFileResponse>(`${base(projectId)}/files/content`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function revealInFolder(projectId: string, path: string) {
  return fetchJson<{ ok: true }>(`${base(projectId)}/files/reveal`, {
    method: 'POST',
    body: JSON.stringify({ path }),
  });
}

export function fetchFileBlame(projectId: string, path: string, signal?: AbortSignal) {
  const params = new URLSearchParams({ path });
  return fetchJson<BlameResponse>(`${base(projectId)}/files/blame?${params}`, { signal });
}

export function fetchDiffRefs(projectId: string, signal?: AbortSignal) {
  return fetchJson<DiffRefsResponse>(`${base(projectId)}/diff/refs`, { signal });
}

export function fetchDiffSummary(projectId: string, target: DiffComparisonTarget, signal?: AbortSignal) {
  const params = new URLSearchParams({ source: target.source });
  if (target.baseBranch)
    params.set('baseBranch', target.baseBranch);
  if (target.commitSha)
    params.set('commitSha', target.commitSha);
  return fetchJson<DiffSummaryResponse>(`${base(projectId)}/diff/summary?${params}`, { signal });
}

export function fetchFileDiff(
  projectId: string,
  path: string,
  target: DiffComparisonTarget,
  signal?: AbortSignal,
) {
  const params = new URLSearchParams({ path, source: target.source });
  if (target.baseBranch)
    params.set('baseBranch', target.baseBranch);
  if (target.commitSha)
    params.set('commitSha', target.commitSha);
  return fetchJson<FileDiffResponse>(`${base(projectId)}/diff/file?${params}`, { signal });
}

export function rawFileUrl(projectId: string, path: string) {
  return `${base(projectId)}/files/raw?path=${encodeURIComponent(path)}`;
}

export function resolveImageSrc(projectId: string | undefined, fromFile: string | undefined, href: string) {
  if (isExternalHref(href))
    return href;
  if (!projectId)
    return null;
  const path = resolveProjectPath(fromFile, href);
  return path ? rawFileUrl(projectId, path) : null;
}
