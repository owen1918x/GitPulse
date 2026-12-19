import type { Store } from '@gitpulse/database';
import type {
  Config,
  Filter,
  Note,
  Project,
  Row,
  Stats,
  SecretStore as Vault,
} from '@gitpulse/shared';
import { createHash } from 'node:crypto';
import { redactWebhooks } from '@gitpulse/shared';
import { execa } from 'execa';
import { minimatch } from 'minimatch';
import { Session } from './providers';

export function clean(text: string) {
  return redactWebhooks(text)
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*/gi, '[密钥已移除]')
    .replace(
      /(?:token|password|secret|authorization|api[_-]?key)\s*(?:["']\s*)?[:=]\s*.+|(?:sk-|xox[baprs]-|ghp_)[\w-]{12,}/gi,
      '[已隐藏]',
    );
}
export function safe(path: string, cfg: Config) {
  if (
    /(?:^|[/\\])(?:\.env(?:\.|$)|\.npmrc|\.netrc|id_(?:rsa|dsa|ecdsa|ed25519)|[^/]*(?:credential|secret|passwd|password|private[_-]?key))|\.(?:pem|key|p12|pfx|crt|cer|jks|keystore|der|kdbx)$/i.test(
      path,
    )
  ) {
    return false;
  }
  return !cfg.aiIgnore
    .split('\n')
    .some(
      pattern =>
        pattern.trim()
        && minimatch(path, pattern.trim(), { matchBase: true, dot: true, nocase: true }),
    );
}
async function difference(p: Project, r: Row, paths: string[], max: number, signal?: AbortSignal) {
  if (!paths.length || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(r.hash))
    return '';
  try {
    const { stdout } = await execa(
      'git',
      [
        '--no-pager',
        '--literal-pathspecs',
        'show',
        '--no-ext-diff',
        '--no-textconv',
        '--no-renames',
        '--no-color',
        '--format=',
        '-U1',
        r.hash,
        '--',
        ...paths.slice(0, 60),
      ],
      { cwd: p.path, cancelSignal: signal, windowsHide: true, maxBuffer: 8_000_000 },
    );
    return clean(stdout).slice(0, max);
  }
  catch {
    signal?.throwIfAborted();
    return '差异不可用';
  }
}
interface Evidence {
  ref: string
  date: string
  text: string
  author?: string
  add?: number
  del?: number
  files?: Row['files']
  diff?: string
}
export interface Batch {
  project: string
  group: string
  context: string
  items: Evidence[]
}
export async function prepare(
  cfg: Config,
  projects: Project[],
  stats: Stats,
  notes: Note[],
  signal?: AbortSignal,
) {
  const groups = new Map<string, Evidence[]>();
  const index = new Map(projects.filter(p => p.enabled && p.ai).map(p => [p.id, p]));
  function append(pid: string, item: Evidence) {
    if (!groups.has(pid))
      groups.set(pid, []);
    groups.get(pid)!.push(item);
  }
  for (const row of stats.rows) {
    signal?.throwIfAborted();
    const p = index.get(row.pid);
    const source = index.get(row.source || row.pid);
    if (!p || !source || row.reason)
      continue;
    const item: Evidence = {
      ref: row.hash.slice(0, 12),
      date: row.date,
      text: clean(row.subject).slice(0, 1000),
      author: clean(row.person),
      add: row.add,
      del: row.del,
    };
    if (cfg.aiMode !== '基础') {
      item.files = row.files.filter(f => safe(f.path, cfg)).slice(0, 100);
      if (cfg.aiMode === '深度' && p.deep && source.deep) {
        item.diff = await difference(
          source,
          row,
          item.files.filter(f => !f.binary).map(f => f.path),
          cfg.maxDiff,
          signal,
        );
      }
    }
    append(p.id, item);
  }
  for (const note of notes) {
    if (index.has(note.pid)) {
      append(note.pid, {
        ref: `记录-${note.id.slice(0, 8)}`,
        text: clean(note.text).slice(0, 4000),
        date: note.date,
      });
    }
  }
  const batches: Batch[] = [];
  for (const [id, items] of groups) {
    const p = index.get(id)!;
    let batch: Batch = {
      project: clean(p.name),
      group: cfg.groupBy === '分组' ? clean(p.group) : '',
      context: clean(p.description).slice(0, 1000),
      items: [],
    };
    let size = 0;
    for (const item of items) {
      const n = JSON.stringify(item).length;
      if (size + n > 24000 && batch.items.length) {
        batches.push(batch);
        batch = { ...batch, items: [] };
        size = 0;
      }
      size += n;
      batch.items.push(item);
    }
    if (batch.items.length)
      batches.push(batch);
  }
  return batches;
}
export function render(template: string, filter: Pick<Filter, 'from' | 'to'>, batches: Batch[]) {
  const rows = batches.flatMap(b => b.items);
  const vars: Record<string, string> = {
    startDate: filter.from,
    endDate: filter.to,
    author: [...new Set(rows.map(r => r.author).filter(Boolean))].join('、'),
    projects: [...new Set(batches.map(b => b.project))].join('、'),
    statistics: `授权提交 ${rows.filter(i => i.author).length} 次，新增 ${rows.reduce(
      (s, i) => s + (i.add || 0),
      0,
    )}，删除 ${rows.reduce((s, i) => s + (i.del || 0), 0)}`,
    commits: rows.map(i => `${i.ref} ${i.text}`).join('\n'),
    diff:
      rows
        .map(i => i.diff)
        .filter(Boolean)
        .join('\n') || '未提供',
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
    Object.hasOwn(vars, k) ? vars[k] : '');
}
export function instruction(cfg: Config, filter: Filter, batches: Batch[]) {
  const template = cfg.templates.find(t => t.name === cfg.template)?.text || '撰写工作报告';
  return [
    redactWebhooks(render(template, filter, batches)),
    clean(cfg.style),
    `按${
      cfg.groupBy
    }组织。用简洁中文归纳功能、修复、优化和重构，合并重复工作。每条附原始引用编号，仅基于材料，不臆测结果，不回显代码、密钥或重算数字。`,
    JSON.stringify(batches),
  ].join('\n');
}
export async function summarize(
  store: Store,
  vault: Vault,
  stats: Stats,
  filter: Filter,
  notes: Note[],
  signal?: AbortSignal,
  progress?: (s: string) => void,
  template?: string,
) {
  const cfg = store.config;
  const promptConfig = template ? { ...cfg, template } : cfg;
  const projects = store.projects;
  const batches = await prepare(cfg, projects, stats, notes, signal);
  if (!batches.length)
    throw new Error('没有可用于 AI 的已授权项目数据');
  const result: string[] = [];
  const check = () => {
    signal?.throwIfAborted();
    if (
      JSON.stringify(cfg) !== JSON.stringify(store.config)
      || projects.some((p) => {
        const latest = store.get<Project>('project', p.id);
        return (
          !latest
          || p.ai !== latest.ai
          || p.deep !== latest.deep
          || p.enabled !== latest.enabled
          || p.path !== latest.path
          || p.link !== latest.link
        );
      })
    ) {
      throw new Error('授权或配置已变更，请重新生成');
    }
  };
  const session = new Session(store, vault, signal, check);
  for (const [i, b] of batches.entries()) {
    check();
    progress?.(`分析 ${b.project} · ${i + 1}/${batches.length}`);
    const prompt = instruction(promptConfig, filter, [b]);
    const digest = createHash('sha256')
      .update(JSON.stringify([cfg.providers, cfg.provider, cfg.fallback, prompt]))
      .digest('hex');
    let text = store.get<string>('aiSummary', digest);
    if (!text) {
      try {
        text = clean(await session.generate(prompt)).replace(/```[\s\S]*?```/g, '[省略代码]');
        check();
        store.put('aiSummary', digest, text);
      }
      catch (e) {
        check();
        if (batches.length === 1)
          throw e;
        text = `（AI 未完成，保留原始事项）\n${b.items
          .map(r => `- ${r.text} [${r.ref}]`)
          .join('\n')}`;
      }
    }
    result.push(
      `### ${b.group || b.project}\n${text}\n\n来源 ${b.items.map(x => x.ref).join('、')}`,
    );
  }
  if (result.length > 1 && session.left && result.join('\n').length < 32000) {
    check();
    progress?.('合并项目摘要');
    try {
      const grouped = batches.map(b => ({
        ...b,
        items: b.items.map(i => ({ ...i, diff: undefined, files: undefined })),
      }));
      const prompt = instruction(promptConfig, filter, grouped)
        .split('\n')
        .slice(0, -1)
        .join('\n')
        .slice(0, 4000);
      const merged = await session.generate(
        `${prompt}\n合并以下摘要，保留来源编号：\n${result.join('\n')}`,
      );
      check();
      return `${clean(merged)}\n\n来源 ${batches.flatMap(b => b.items.map(i => i.ref)).join('、')}`;
    }
    catch {
      check();
    }
  }
  return result.join('\n\n');
}
