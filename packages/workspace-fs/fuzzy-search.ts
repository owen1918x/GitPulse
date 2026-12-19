import type { FileSearchResponse, SearchFileHit } from '@gitpulse/shared';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { WORKSPACE_LIMITS } from '@gitpulse/shared';
import { execa } from 'execa';
import { minimatch } from 'minimatch';
import { resolveSafePath } from './path-guard';

const GLOB_RE = /[*?]|\[[^[\]]+\]|\{[^,{}]*,[^{}]*\}/;
const FALLBACK_IGNORE = new Set(['.git', 'node_modules', 'dist', '.next', '.nuxt', 'target', 'build']);
const CACHE_TTL_MS = 5000;

const fileListCache = new Map<string, { at: number, files: string[] }>();

export function invalidateFileListCache(rootPath?: string) {
  if (!rootPath)
    fileListCache.clear();
  else
    fileListCache.delete(rootPath);
}

async function listAllRepoFiles(realRoot: string): Promise<string[]> {
  const cached = fileListCache.get(realRoot);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS)
    return cached.files;

  let files: string[] | null = null;
  try {
    const out = await execa(
      'git',
      [
        '--no-pager',
        '--no-optional-locks',
        '-c',
        'core.fsmonitor=false',
        '-c',
        'core.quotePath=false',
        'ls-files',
        '-z',
        '--cached',
        '--others',
        '--exclude-standard',
      ],
      {
        cwd: realRoot,
        env: { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'Never' },
        windowsHide: true,
        maxBuffer: 32 * 1024 * 1024,
        timeout: 15000,
        reject: false,
      },
    );
    if (!out.failed && out.stdout) {
      files = out.stdout
        .split('\0')
        .filter(Boolean)
        .map(p => p.replace(/\\/g, '/'));
    }
  }
  catch {}

  if (!files) {
    files = [];
    const queue = [''];
    while (queue.length && files.length < 50_000) {
      const rel = queue.shift()!;
      const abs = rel ? path.join(realRoot, rel) : realRoot;
      let ents;
      try {
        ents = await readdir(abs, { withFileTypes: true });
      }
      catch {
        continue;
      }
      for (const e of ents) {
        if (FALLBACK_IGNORE.has(e.name))
          continue;
        const next = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory())
          queue.push(next);
        else if (e.isFile())
          files.push(next);
      }
    }
  }

  fileListCache.set(realRoot, { at: Date.now(), files });
  return files;
}

function scoreFuzzy(candidate: string, queryLower: string): number {
  const lower = candidate.toLowerCase();
  const baseIdx = lower.lastIndexOf('/') + 1;
  let qi = 0;
  let score = 0;
  let consecutive = 0;

  for (let i = 0; i < lower.length && qi < queryLower.length; i++) {
    if (lower[i] === queryLower[qi]) {
      consecutive++;
      score += 10 + consecutive * 6;
      if (i === 0 || lower[i - 1] === '/' || lower[i - 1] === '-' || lower[i - 1] === '_' || lower[i - 1] === '.')
        score += 14;
      else if (candidate[i] !== lower[i] && candidate[i - 1] === lower[i - 1])
        score += 10;
      if (i >= baseIdx)
        score += 8;
      qi++;
    }
    else {
      consecutive = 0;
    }
  }
  if (qi < queryLower.length)
    return -1;
  // Shorter paths win ties
  return score - candidate.length * 0.15;
}

export async function searchWorkspaceFiles(
  rootPath: string,
  queryRaw: string,
  requestedMode: 'auto' | 'fuzzy' | 'glob' = 'auto',
  limit: number = WORKSPACE_LIMITS.MAX_SEARCH_RESULTS,
): Promise<FileSearchResponse> {
  const query = queryRaw.trim();
  const mode: 'fuzzy' | 'glob' = requestedMode === 'auto'
    ? (GLOB_RE.test(query) ? 'glob' : 'fuzzy')
    : requestedMode;
  if (!query)
    return { query: '', mode, entries: [], truncated: false };

  const { realRoot } = await resolveSafePath(rootPath, '', { mustExist: true });
  const files = await listAllRepoFiles(realRoot);
  const capped = Math.max(1, Math.min(WORKSPACE_LIMITS.MAX_SEARCH_RESULTS, limit));

  const hits: SearchFileHit[] = [];
  if (mode === 'glob') {
    const pattern = query.includes('/') ? query : `**/${query}`;
    for (const f of files) {
      if (minimatch(f, pattern, { nocase: true, dot: true }))
        hits.push({ path: f, score: 100 - f.length * 0.1 });
    }
  }
  else {
    const qLower = query.toLowerCase();
    for (const f of files) {
      const s = scoreFuzzy(f, qLower);
      if (s >= 0)
        hits.push({ path: f, score: s });
    }
  }

  hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path));
  const truncated = hits.length > capped;
  return {
    query,
    mode,
    entries: hits.slice(0, capped),
    truncated,
  };
}
