import type { Filter, Report, Row, Stats } from '@gitpulse/shared';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { stats as readStats } from '@gitpulse/git-engine';
import { createReport, fingerprint } from '@gitpulse/report-engine';
import { projectSchema, zero } from '@gitpulse/shared';
import { execa } from 'execa';
import fastify from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { registerAI } from '../../apps/server/src/modules/ai/ai.route';
import { registerPolish } from '../../apps/server/src/modules/reports/polish.route';
import { registerReports } from '../../apps/server/src/modules/reports/reports.route';
import { Vault } from '../../apps/server/src/services/vault';
import { endpoint, Session } from '../../packages/ai-provider/providers';
import { prepare, render, safe, summarize } from '../../packages/ai-provider/summary';

let s: Store, v: Vault;
const primary = {
  id: randomUUID(),
  name: 'test',
  kind: 'API' as const,
  url: 'https://example.invalid/v1',
  model: 'test',
  effort: '',
  limit: 1000,
  timeout: 5,
  temperature: 0.1,
};
const backup = { ...primary, id: randomUUID(), url: 'https://other.invalid/v1' };
const project = projectSchema.parse({
  id: 'p',
  path: 'temp',
  name: 'example',
  ai: true,
  branch: '',
  latest: '',
  remote: '',
  common: '',
  refs: [],
});
const f: Filter = {
  includeNotes: true,
  from: '2026-01-01',
  to: '2026-01-01',
  ids: [],
  people: [],
  group: '',
  team: '',
  tag: '',
};
const row: Row = {
  source: 'p',
  pid: 'p',
  date: f.from,
  hash: 'abcd1234',
  person: 'example',
  team: '',
  email: '',
  author: 'example',
  patch: '',
  reason: '',
  duplicate: '',
  add: 10,
  del: 1,
  merge: false,
  ts: 0,
  subject: 'Improve panel',
  files: ['.env.local', 'ui.vue', 'id_rsa', 'folder/db.pfx', 'private/x.ts'].map(path => ({
    path,
    add: 1,
    del: 0,
    binary: false,
  })),
};
const stats: Stats = {
  metrics: zero(),
  rows: [row],
  warnings: [],
  status: '完整',
  people: [],
  daily: {},
  projects: {},
};
function success() {
  return Response.json({
    choices: [{ message: { content: '测试摘要' } }],
    usage: { total_tokens: 10 },
  });
}
beforeEach(() => {
  s = new Store(mkdtempSync(join(tmpdir(), 'gp-test-')));
  v = new Vault(s.dir);
  s.put('config', 'main', {
    ...s.config,
    aiIgnore: 'private/**',
    providers: [primary, backup],
    provider: primary.id,
  });
  s.put('project', 'p', project);
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => success()),
  );
});
afterEach(() => {
  s.db.close();
  rmSync(s.dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
});
it('checks authorization again after loading credentials before disclosing project data', async () => {
  vi.spyOn(v, 'get').mockImplementationOnce(async () => {
    s.put('project', project.id, { ...project, ai: false });
    return '';
  });
  await expect(summarize(s, v, stats, f, [])).rejects.toThrow('授权或配置已变更');
  expect(fetch).not.toHaveBeenCalled();
});
it('masks Slack webhook URLs in AI inputs', async () => {
  const url = 'https://hooks.slack.com/services/fake/fake/fake';
  const batches = await prepare(
    s.config,
    s.projects,
    { ...stats, rows: [{ ...row, subject: url }] },
    [],
  );
  expect(batches[0].items[0].text).toBe('[Webhook 已隐藏]');
  await new Session(s, v).call(primary.id, url);
  expect(vi.mocked(fetch).mock.calls[0][1]?.body).not.toContain(url);
  s.log('AI', url);
  expect(s.logs[0].message).toBe('[Webhook 已隐藏]');
});
it('requires a matching live preview and excludes confirmed daily inputs from weekly prompts', async () => {
  const app = fastify({ logger: false });
  registerAI(app, s, v);
  try {
    const post = (name: string, payload: object) =>
      app.inject({ method: 'POST', url: `/api/ai/${name}`, payload });
    const note = {
      id: 'abc',
      pid: 'p',
      date: f.from,
      time: '10:00',
      text: 'authorized work',
      category: 'test',
    };
    s.put('note', note.id, note);
    s.put('report', 'r', {
      kind: '日报',
      filter: f,
      state: '已确认',
      fingerprint: fingerprint(s, f, readStats(s, f), f.from),
      body: 'private daily note',
      manual: '',
    });
    const weekly = await post('preview', { filter: f, kind: '周报' });
    expect(weekly.json().text).toContain('已确认');
    expect(weekly.json().text).not.toContain(note.text);
    expect(weekly.json().text).not.toContain('private daily note');
    expect((await post('preview', { filter: f, kind: '日报' })).json().text).toContain(note.text);
    const request = { date: f.from, project: 'p', draft: '测试 {{projects}}' };
    const first = (await post('trial', request)).json();
    expect(first.text).toContain('测试 example');
    expect(first.text).toContain(note.text);
    expect(fetch).not.toHaveBeenCalled();
    const run = { ...request, id: randomUUID(), text: '', task: '真实数据', token: first.token };
    expect((await post('run', { ...run, draft: 'different' })).statusCode).toBeGreaterThanOrEqual(
      400,
    );
    expect(fetch).not.toHaveBeenCalled();
    expect((await post('run', run)).json().text).toBe('测试摘要');
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body)).messages[1].content).toBe(
      first.text,
    );
    s.put('project', project.id, { ...project, ai: false });
    expect((await post('run', run)).statusCode).toBeGreaterThanOrEqual(400);
    expect(fetch).toHaveBeenCalledTimes(1);
  }
  finally {
    await app.close();
  }
});
it('previews AI input with the chosen or per-kind default template', async () => {
  const app = fastify({ logger: false });
  registerAI(app, s, v);
  const templates = [
    { name: '日报写法', text: '日报要求 {{startDate}}', history: [] },
    { name: '周报写法', text: '周报要求', history: [] },
  ];
  s.put('config', 'main', { ...s.config, templates, template: '日报写法', kindTemplates: { 周报: '周报写法' } });
  s.put('note', 'n', { id: 'n', pid: 'p', date: f.from, time: '10:00', text: 'note', category: 'test' });
  try {
    const preview = (payload: object) =>
      app.inject({ method: 'POST', url: '/api/ai/preview', payload: { filter: f, ...payload } });
    const daily = (await preview({ kind: '日报' })).json();
    expect(daily.text).toContain(`日报要求 ${f.from}`);
    expect(daily.sections).toMatchObject({ template: `日报要求 ${f.from}`, style: '' });
    expect(daily.sections.material[0]).toContain('note');
    expect((await preview({ kind: '周报' })).json().text).toContain('周报要求');
    expect((await preview({ kind: '周报', template: '日报写法' })).json().text).toContain('日报要求');
    expect((await preview({ kind: '日报', template: '不存在' })).statusCode).toBeGreaterThanOrEqual(400);
    expect(fetch).not.toHaveBeenCalled();
  }
  finally {
    await app.close();
  }
});
it('tests a draft service without saving it and keeps stored keys on their saved address', async () => {
  const app = fastify({ logger: false });
  registerAI(app, s, v);
  const saved = JSON.stringify(s.config);
  try {
    const run = (payload: object) =>
      app.inject({ method: 'POST', url: '/api/ai/run', payload: { id: randomUUID(), task: '连接', text: '', ...payload } });
    const draft = { ...primary, id: randomUUID(), name: 'draft' };
    expect((await run({ provider: draft, secret: 'typed-key' })).json().text).toBe('测试摘要');
    const sent = vi.mocked(fetch).mock.calls[0][1]?.headers as Record<string, string>;
    expect(sent.authorization).toBe('Bearer typed-key');
    expect(JSON.stringify(s.config)).toBe(saved);
    await v.set(primary.id, 'stored-key');
    s.put('keySite', primary.id, endpoint(primary));
    const moved = await run({ provider: { ...primary, url: 'https://elsewhere.invalid/v1' } });
    expect(moved.statusCode).toBeGreaterThanOrEqual(400);
    expect((await run({ provider: { ...draft, kind: 'Cursor' } })).statusCode).toBeGreaterThanOrEqual(400);
    expect(fetch).toHaveBeenCalledTimes(1);
  }
  finally {
    await app.close();
  }
}, 20000);
it('generates reports with the chosen or per-kind default template and rejects unknown ones', async () => {
  const app = fastify({ logger: false });
  const generate = vi.fn(async () => ({ id: randomUUID() }) as Report);
  registerReports(app, s, v, generate);
  const templates = ['通用', '周报写法'].map(name => ({ name, text: name, history: [] }));
  s.put('config', 'main', { ...s.config, templates, template: '通用', kindTemplates: { 周报: '周报写法' } });
  try {
    const post = (payload: object) =>
      app.inject({ method: 'POST', url: '/api/reports/generate', payload: { filter: f, mode: 'AI', ...payload } });
    await post({ kind: '周报' });
    await post({ kind: '日报', template: '周报写法' });
    expect(generate.mock.calls.map(call => (call as unknown[])[3])).toEqual(['周报写法', '周报写法']);
    expect((await post({ kind: '日报', template: '已删除' })).statusCode).toBeGreaterThanOrEqual(400);
    expect(generate).toHaveBeenCalledTimes(2);
  }
  finally {
    await app.close();
  }
});
it('extracts only explicitly authorized diff paths from a local repository', async () => {
  const git = (...args: string[]) =>
    execa(
      'git',
      [
        '-c',
        `core.hooksPath=${join(s.dir, 'no-hooks')}`,
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: s.dir },
    );
  await git('init', '-b', 'main');
  writeFileSync(join(s.dir, 'ui.vue'), 'example component\n');
  writeFileSync(join(s.dir, '.env.local'), 'SENSITIVE_FIXTURE=should-never-appear\n');
  await git('add', '--force', 'ui.vue', '.env.local');
  await git('commit', '-m', 'feat: example');
  const { stdout: hash } = await git('rev-parse', 'HEAD');
  const batch = await prepare(
    { ...s.config, aiMode: '深度' },
    [{ ...project, path: s.dir, deep: true }],
    { ...stats, rows: [{ ...row, hash }] },
    [],
  );
  const input = batch[0].items[0].diff;
  expect(input).toContain('example component');
  expect(input).not.toContain('SENSITIVE_FIXTURE');
  expect(fetch).not.toHaveBeenCalled();
});
it('sends Codex input over stdin to an isolated fake executable', async () => {
  const win = process.platform === 'win32';
  const basename = win ? 'codex.cmd' : 'codex';
  const child = join(s.dir, basename);
  const fixture = join(s.dir, 'fixture.cjs');
  writeFileSync(
    fixture,
    `const input=require('fs').readFileSync(0,'utf8')
 if(process.argv.includes('--help'))console.log('--ignore-user-config --ephemeral read-only --disable --skip-git-repo-check --json --model --sandbox --config')
 else if(process.argv.includes('features'))console.log('shell_tool stable true')
 else if(process.argv.includes('--ephemeral') && process.argv.includes('read-only') && process.argv.includes('shell_tool') && input.includes('example input') && process.cwd()!==__dirname)console.log(JSON.stringify({type:'item.completed',item:{type:'agent_message',text:'OK'}}))
 else process.exit(1)`,
  );
  writeFileSync(
    child,
    `${win ? '@echo off\r\n' : '#!/bin/sh\n'}"${process.execPath}" "${fixture}" ${
      win ? '%*' : '"$@"'
    }\n`,
    { mode: 0o700 },
  );
  s.put('config', 'main', { ...s.config, providers: [{ ...primary, kind: 'Codex', url: child }] });
  expect(await new Session(s, v).generate('example input')).toBe('OK');
  expect(fetch).not.toHaveBeenCalled();
});
it('sends only eligible authorized rows and files', async () => {
  const parts = await prepare(
    s.config,
    s.projects,
    {
      ...stats,
      rows: [
        row,
        { ...row, reason: 'excluded' },
        { ...row, pid: 'disabled' },
        { ...row, source: 'disabled' },
      ],
    },
    [],
  );
  expect(parts[0].items).toHaveLength(1);
  expect(parts[0].items[0].files?.map(f => f.path)).toEqual(['ui.vue']);
  expect(render('{{author}} {{projects}}{{commits}}{{diff}}', f, parts)).toBe('example example');
  expect(safe('certs/client.pem', s.config)).toBeFalsy();
  const basic = await prepare({ ...s.config, aiMode: '基础' }, s.projects, stats, []);
  expect(basic[0].items[0]).not.toHaveProperty('files');
  const deep = await prepare({ ...s.config, aiMode: '深度' }, s.projects, stats, []);
  expect(deep[0].items[0]).not.toHaveProperty('diff');
  expect(fetch).not.toHaveBeenCalled();
});
it('links the calls made for one report once the report is saved', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 401 }));
  await expect(summarize(s, v, stats, f, [], undefined, undefined, undefined, 'job-1')).rejects.toThrow('401');
  await new Session(s, v, undefined, undefined, { purpose: '示例试运行' }).call(primary.id, 'test');
  s.linkCalls('job-1', 'report-1');
  const [trial, generation] = s.aiCalls;
  expect(generation).toMatchObject({ purpose: '报告生成', ok: false, job: 'job-1', report: 'report-1' });
  expect(trial.report).toBeUndefined();
});
it('caches summaries but honors permission revocation', async () => {
  expect(await summarize(s, v, stats, f, [])).toContain(row.hash);
  await summarize(s, v, stats, f, []);
  expect(fetch).toHaveBeenCalledTimes(1);
  s.put('project', 'p', { ...project, ai: false });
  await expect(summarize(s, v, stats, f, [])).rejects.toThrow('授权');
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(s.logs)).not.toContain(row.subject);
});
it('does not switch providers by default and stays within budget', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 503 }));
  await expect(new Session(s, v).generate('test')).rejects.toThrow('503');
  expect(fetch).toHaveBeenCalledTimes(2);
  for (const call of vi.mocked(fetch).mock.calls)
    expect(call[0]).toBe(`${primary.url}/chat/completions`);
  s.put('config', 'main', { ...s.config, budget: 2, fallback: backup.id });
  vi.mocked(fetch)
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(success());
  const session = new Session(s, v);
  expect(await session.generate('test')).toBe('测试摘要');
  await expect(session.generate('test')).rejects.toThrow('预算');
  expect(fetch).toHaveBeenCalledTimes(4);
});
it('records each call with its purpose and failure reason but never the prompt', async () => {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 401 })).mockResolvedValueOnce(success());
  const session = new Session(s, v, undefined, undefined, { purpose: '报告生成' });
  await expect(session.call(primary.id, 'private prompt')).rejects.toThrow('401');
  await session.call(primary.id, 'private prompt');
  const [done, failed] = s.aiCalls;
  expect(failed).toMatchObject({ purpose: '报告生成', service: primary.name, ok: false, error: '服务返回 HTTP 401' });
  expect(done).toMatchObject({ ok: true, tokens: 10, model: primary.model });
  expect(JSON.stringify(s.aiCalls)).not.toContain('private prompt');
  for (let i = 0; i < 305; i++)
    s.recordCall({ ...done, id: randomUUID() });
  expect(s.aiCalls).toHaveLength(300);
  vi.spyOn(s, 'recordCall').mockImplementation(() => {
    throw new Error('disk full');
  });
  expect(await session.call(primary.id, 'test')).toBe('测试摘要');
});
it('rejects insecure or changed key destinations', async () => {
  expect(() => endpoint({ ...primary, url: 'http://example.com/v1' })).toThrow();
  vi.spyOn(v, 'get').mockResolvedValue('fake');
  await expect(new Session(s, v).generate('test')).rejects.toThrow('接口已变更');
  expect(fetch).not.toHaveBeenCalled();
});
it('decodes streamed responses without logging content', async () => {
  const stream = 'data: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: [DONE]\n';
  vi.mocked(fetch).mockResolvedValueOnce(
    new Response(stream, { headers: { 'content-type': 'text/event-stream' } }),
  );
  const cb = vi.fn();
  expect(await new Session(s, v).call(primary.id, 'test', cb)).toBe('你好');
  expect(cb).toHaveBeenCalledWith('你好');
  expect(JSON.stringify(s.logs)).not.toContain('你好');
});

it('润色必须核对生成时的记录归属，改绑和旧版缺少归属时拒绝发送', async () => {
  const app = fastify();
  const privateProject = { ...project, id: 'private', name: '未授权项目', ai: false };
  s.put('project', privateProject.id, privateProject);
  s.put('config', 'main', { ...s.config, me: 'Lin' });
  const note = { id: randomUUID(), pid: privateProject.id, text: '内部评审', category: '评审', date: f.from, time: '10:00' };
  s.put('note', note.id, note);
  const make = () => createReport(s, { ...stats, rows: [] }, { ...f, people: ['Lin'] }, '日报', '事项');
  let report = make();
  registerPolish(app, s, v, () => report);
  const request = (token?: string) => app.inject({
    method: 'POST',
    url: token ? '/api/reports/polish' : '/api/reports/polish/preview',
    payload: { id: report.id, action: '精简内容', token },
  });
  try {
    expect(report.body).toContain(note.text);
    s.put('note', note.id, { ...note, pid: project.id });
    expect((await request()).json().message).toContain('原项目无法核对');
    report = make();
    const preview = await request();
    expect(preview.statusCode).toBe(200);
    s.put('project', privateProject.id, { ...privateProject, ai: true });
    s.put('note', note.id, note);
    expect((await request(preview.json().token)).json().message).toContain('原项目无法核对');
    report = { ...report, rules: JSON.stringify({ projects: [privateProject, project] }) };
    expect((await request()).json().message).toContain('原项目无法核对');
    expect(fetch).not.toHaveBeenCalled();
  }
  finally {
    await app.close();
  }
});

it('requires a single reviewed report, redacts secrets, and rejects revoked access', async () => {
  const app = fastify();
  const report = {
    id: randomUUID(),
    refs: [`example ${'a'.repeat(40)}`],
    body: 'hello password=secret',
    rules: JSON.stringify({ projects: [project] }),
  } as Report;
  registerPolish(app, s, v, () => report);
  const payload = { id: report.id, action: '精简内容' };
  const preview = async () =>
    (await app.inject({ method: 'POST', url: '/api/reports/polish/preview', payload })).json();
  const call = (token: string) =>
    app.inject({ method: 'POST', url: '/api/reports/polish', payload: { ...payload, token } });
  const first = await preview();
  expect(first.text).not.toContain('secret');
  expect(first.target).toContain('test');
  expect(fetch).not.toHaveBeenCalled();
  expect((await call(first.token)).json().text).toBe('测试摘要');
  expect(report.body).toBe('hello password=secret');
  expect((await call(first.token)).statusCode).not.toBe(200);
  const second = await preview();
  vi.spyOn(v, 'get').mockImplementationOnce(async () => {
    s.put('project', project.id, { ...project, ai: false });
    return '';
  });
  expect((await call(second.token)).statusCode).not.toBe(200);
  expect(fetch).toHaveBeenCalledTimes(1);
  await app.close();
});
