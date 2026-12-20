import type { Store } from '@gitpulse/database';
import type { Config, Filter, Project, Task } from '@gitpulse/shared';
import type { Vault } from '../../services/vault';
import type { Plan } from './plan';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { summarize } from '@gitpulse/ai-provider';
import { statisticScope, stats, sync } from '@gitpulse/git-engine';
import { confirmedDays, createReport, selectNotes } from '@gitpulse/report-engine';
import { day, personId, templateFor } from '@gitpulse/shared';
import { formatInTimeZone } from 'date-fns-tz';
import { canRunAI, planFilter, planScope, unrunnable } from './plan';

export class Jobs {
  tasks = new Map<string, Task>();
  abort = new Map<string, AbortController>();
  running = new Map<string, Promise<void>>();
  listeners = new Set<() => void>();
  private interactive = 0;
  private updating = false;
  constructor(
    public store: Store,
    public vault: Vault,
  ) {}

  emit() {
    for (const listener of this.listeners) listener();
  }

  // Some desktop calls write to the store without creating a visible task.
  async runInteractive<T>(run: () => Promise<T>) {
    if (this.updating)
      throw new Error('正在安装更新');
    this.interactive++;
    try {
      return await run();
    }
    finally {
      this.interactive--;
    }
  }

  // Check and close admission in the same turn of the worker event loop.
  prepareUpdate() {
    if (this.updating || this.interactive || this.ticking || this.tasks.size || this.running.size)
      return false;
    this.updating = true;
    return true;
  }

  async job<T>(
    name: string,
    run: (update: (s: string) => Promise<void>, signal: AbortSignal) => Promise<T>,
  ) {
    const task: Task = { id: randomUUID(), name, message: '准备中', paused: false };
    const controller = new AbortController();
    this.store.put('activeTask', task.id, { id: task.id, name, pid: process.pid });
    this.tasks.set(task.id, task);
    this.abort.set(task.id, controller);
    const update = async (s: string) => {
      task.message = s;
      this.emit();
      while (task.paused && !controller.signal.aborted) await wait(250);
      controller.signal.throwIfAborted();
    };
    try {
      this.emit();
      const result = await run(update, controller.signal);
      controller.signal.throwIfAborted();
      this.store.transaction(() => {
        this.store.remove('activeTask', task.id);
        this.store.log('完成', name);
      });
      return result;
    }
    catch (e) {
      this.store.transaction(() => {
        this.store.remove('activeTask', task.id);
        this.store.log(
          controller.signal.aborted ? '取消' : '失败',
          `${name} · ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`,
        );
      });
      throw e;
    }
    finally {
      this.tasks.delete(task.id);
      this.abort.delete(task.id);
      this.emit();
    }
  }

  private activeSync = 0;
  private pendingSync = new Set<() => void>();
  private rebuilds = new Set<string>();
  /** Repositories synced during the current scheduler tick. */
  private round?: Set<string>;
  // All callers share the same limit. A requested rebuild must not be swallowed
  // by an incremental sync which is already in progress.
  private async repository(repo: Project, rebuild: boolean): Promise<void> {
    const running = this.running.get(repo.id);
    if (running) {
      if (!rebuild || this.rebuilds.has(repo.id))
        return running;
      await running.catch(() => {});
      return this.repository(repo, true);
    }
    if (rebuild)
      this.rebuilds.add(repo.id);
    const task = this.job((rebuild ? '重建 ' : '同步 ') + repo.name, async (update, signal) => {
      while (this.activeSync >= this.store.config.syncLimit) {
        await update('等待同步槽位');
        signal.throwIfAborted();
        if (this.activeSync < this.store.config.syncLimit)
          break;
        await new Promise<void>((resolve) => {
          const wake = () => {
            this.pendingSync.delete(wake);
            signal.removeEventListener('abort', wake);
            resolve();
          };
          this.pendingSync.add(wake);
          signal.addEventListener('abort', wake, { once: true });
        });
        signal.throwIfAborted();
      }
      this.activeSync++;
      try {
        for (let attempt = 0; attempt < 2; attempt++) {
          const current = this.store.get<Project>('project', repo.id);
          if (!current?.enabled || (current.link && !this.store.get<Project>('project', current.link)?.enabled))
            return;
          try {
            await sync(this.store, current, update, rebuild);
            const error = this.store.get<Project>('project', repo.id)?.error;
            if (error)
              this.store.log('同步异常', `${repo.name} · ${error}`);
            return;
          }
          catch (e) {
            if (signal.aborted || attempt)
              throw e;
            await update('首次失败，正在重试');
            await wait(1200, undefined, { signal });
          }
        }
      }
      finally {
        this.activeSync--;
        for (const wake of this.pendingSync) wake();
      }
    }).finally(() => {
      this.running.delete(repo.id);
      this.rebuilds.delete(repo.id);
    });
    this.running.set(repo.id, task);
    return task;
  }

  /**
   * Enabled repositories to sync: all when `ids` is undefined. A listed main project brings its copies,
   * except for rebuilds: filter rules apply when counting, so rebuilding a main project leaves copies intact.
   */
  syncTargets(ids?: readonly string[], rebuild = false) {
    const projects = this.store.projects;
    const enabled = new Set(projects.filter(p => p.enabled && !p.link).map(p => p.id));
    const wanted = ids && new Set(ids);
    return projects.filter(p => p.enabled && enabled.has(p.link || p.id) && (!wanted || wanted.has(p.id) || (!rebuild && wanted.has(p.link))));
  }

  async synchronize(ids?: readonly string[], rebuild = false) {
    const targets = this.syncTargets(ids, rebuild);
    for (const p of targets) this.round?.add(p.id);
    await Promise.allSettled(targets.map(p => this.repository(p, rebuild)));
  }

  private describe(ids: string[]) {
    const names = ids.map(id => this.store.get<Project>('project', id)?.name ?? id);
    return names.length > 2 ? `${names.slice(0, 2).join('、')} 等 ${names.length} 个项目` : names.join('、');
  }

  async generate(filter: Filter, kind: string, mode: string, scheduled: boolean | Plan = false, template?: string) {
    const plan = typeof scheduled === 'object' ? scheduled : undefined;
    const scope = statisticScope(this.store, filter);
    const target = plan?.name ?? (scope?.projects.length ? this.describe(scope.projects) : '');
    return this.job(`生成${kind}${target ? ` · ${target}` : ''}`, async (update, signal) => {
      // Such a schedule is paused below; syncing for it first would be wasted.
      const stale = !!scheduled && unrunnable(this.store, this.store.config, filter, plan);
      const repositories = stale ? [] : scope?.repositories;
      await update(stale
        ? '计划的人员或项目已失效，跳过同步'
        : !scope
            ? '同步统计范围 · 全部项目'
            : !repositories?.length
                ? '统计范围内没有需要同步的项目'
                : `同步统计范围 · ${this.describe(scope.projects)}${scope.upstreams.length ? `，及上游 ${this.describe(scope.upstreams)}` : ''}`);
      const synced = this.synchronize(repositories);
      // Synchronization may be shared by other jobs. Only cancel this waiter.
      await new Promise<void>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        if (signal.aborted)
          return abort();
        signal.addEventListener('abort', abort, { once: true });
        synced.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
      });
      await update('核对提交与工作记录');
      const data = stats(this.store, filter);
      const enabled = () => plan ? this.store.config.plans.some(p => p.enabled && JSON.stringify(p) === JSON.stringify(plan)) : this.store.config.auto;
      const notes = selectNotes(this.store, filter);
      if (scheduled) {
        const c = this.store.config;
        if (!enabled())
          return;
        if (plan) {
          const scope = planScope(this.store, c, filter, data.people);
          const current = c.plans.find(p => p.id === plan.id)!;
          if (scope.invalid || !c.templates.some(t => t.name === plan.template)) {
            current.enabled = false;
            current.issue = '人员、项目或模板已失效，请重新选择';
            this.store.put('config', 'main', c);
            this.store.log('计划异常', `${plan.name} · ${current.issue}`);
            return;
          }
          if (plan.ai && !canRunAI(this.store, plan.id, scope, data.rows)) {
            mode = '提交';
            data.warnings.push('计划范围超出 AI 授权，仅生成本地报告');
            this.store.log('降级', `${plan.name} · 请重新确认 AI 数据范围`);
            current.issue = '范围超出 AI 授权，已使用本地报告。请重新确认范围';
            this.store.put('config', 'main', c);
            plan.issue = current.issue;
          }
        }
        else if (!c.meId || filter.people[0] !== `id:${c.meId}` || c.ignored.includes(c.meId) || !data.people.some(p => personId(c, p.email) === c.meId)) {
          this.store.put('config', 'main', { ...c, auto: false, autoAI: false });
          this.store.log('计划异常', '定时日报已暂停，请在人员管理中重新确认本人身份');
          return;
        }
        else if (c.autoAI && !canRunAI(this.store, 'daily', planScope(this.store, c, filter, data.people), data.rows)) {
          mode = '提交';
          data.warnings.push('日报范围超出 AI 授权，仅生成本地报告');
          this.store.log('降级', '请重新确认定时日报 AI 授权');
        }
        else if (!c.autoAI) {
          mode = '提交';
        }
        if (
          !data.metrics.count
          && data.status !== '部分完整'
          && (c.empty === '跳过' || (c.empty === '工作记录' && !notes.length))
        ) {
          const missing = data.status !== '完整';
          this.store.log(
            missing ? '数据异常' : '跳过',
            filter.from
            + (missing ? ' · 未取得完整提交数据，未生成日报' : ' · 没有有效提交，未生成日报'),
          );
          return;
        }
      }
      let text = '';
      const calls = randomUUID();
      if (mode === 'AI' && (data.metrics.count || notes.length)) {
        try {
          const covered = confirmedDays(this.store, filter, kind, data);
          const input = { ...data, rows: data.rows.filter(r => !r.reason && !covered.has(r.date)) };
          const remaining = notes.filter(n => !covered.has(n.date));
          if (input.rows.length || remaining.length) {
            text = await summarize(this.store, this.vault, input, filter, remaining, signal, (s) => {
              if (!signal.aborted)
                void update(s).catch(() => {});
            }, plan?.template ?? template ?? templateFor(this.store.config, kind), calls);
          }
        }
        catch (e) {
          signal.throwIfAborted();
          this.store.log(
            '降级',
            `AI 不可用，使用数据报告 · ${(e instanceof Error ? e.message : '未知错误').slice(0, 120)}`,
          );
          data.warnings.push('AI 未生成，已降级为数据报告');
          mode = notes.length || confirmedDays(this.store, filter, kind, data).size ? '提交' : '数据';
        }
      }
      await update('保存本地版本');
      signal.throwIfAborted();
      if (scheduled && !enabled())
        return;
      const report = createReport(this.store, data, filter, kind, mode, text, stats);
      if (plan)
        report.title = `${plan.name} · ${filter.from}`;
      this.store.transaction(() => {
        this.store.put('report', report.id, report);
        this.store.linkCalls(calls, report.id);
        if (scheduled)
          this.store.put('clock', plan ? `plan:${plan.id}` : 'daily', filter.from);
      });
      return report;
    });
  }

  ticking = false;
  enableDaily(c: Config) {
    this.store.put('clock', 'dailyStart', day(Date.now(), c.zone));
  }

  private due(c: Config) {
    if (!c.auto)
      return;
    const now = Date.now();
    const d = day(now, c.zone);
    // Subtract a calendar day, not 24 elapsed hours across DST changes.
    const yesterday = new Date(`${d}T00:00:00Z`);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const due
      = formatInTimeZone(now, c.zone, 'HH:mm') >= c.time ? d : yesterday.toISOString().slice(0, 10);
    const previous = this.store.get<string>('clock', 'daily');
    const start = this.store.get<string>('clock', 'dailyStart');
    if (!start && !previous)
      this.enableDaily(c);
    if ((previous && previous >= due) || due < (start ?? (previous ? '' : d)))
      return;
    return due;
  }

  // Persist attempts across app restarts. Cancellations are terminal for the
  // current occurrence. Manual report generation never moves this cursor.
  private async once(key: string, date: string, fn: () => Promise<void>) {
    if (this.store.get<string>('clock', key) === date)
      return;
    const last = this.store.get<{ date: string, count: number }>('attempt', key);
    const count = (last?.date === date ? last.count : 0) + 1;
    if (count > 2)
      return;
    this.store.put('attempt', key, { date, count });
    try {
      await fn();
      this.store.put('clock', key, date);
    }
    catch (e) {
      if (e instanceof Error && e.name === 'AbortError') {
        this.store.put('clock', key, date);
        return;
      }
      const title = key === 'backup' ? '每日备份' : '定时日报';
      this.store.log(
        '失败',
        `${date
        } · ${
          title
        }${count === 1 ? '，下次检查重试一次' : '，重试次数已用尽'
        } · ${
          (e instanceof Error ? e.message : '未知错误').slice(0, 150)}`,
      );
    }
  }

  async tick() {
    if (this.updating || this.ticking)
      return;
    this.ticking = true;
    try {
      const c = this.store.config;
      if (c.autoBackup) {
        await this.once('backup', day(Date.now(), c.zone), async () => {
          this.store.backup();
          this.store.log('备份', '已完成每日备份');
        });
      }
      const due = this.due(c);
      const interval
        = c.syncEvery > 0
          && Date.now() - Number(this.store.get('clock', 'sync') || 0) >= c.syncEvery * 60000;
      if (interval)
        this.store.put('clock', 'sync', Date.now());
      // Reports sync only their own scope; the interval sync then covers the repositories they left out.
      this.round = new Set();
      if (due) {
        await this.once('daily', due, async () => {
          await this.generate(
            { from: due, to: due, ids: [], people: [`id:${c.meId}`], includeNotes: true, team: '', tag: '', group: '' },
            '日报',
            c.autoAI ? 'AI' : '提交',
            true,
          );
        });
      }
      for (const p of c.plans) {
        if (!p.enabled)
          continue;
        const now = Date.now();
        const today = day(now, c.zone);
        const date = new Date(`${today}T00:00:00Z`);
        if (formatInTimeZone(now, c.zone, 'HH:mm') < p.time)
          date.setUTCDate(date.getUTCDate() - 1);
        while (p.weekdays && [0, 6].includes(date.getUTCDay()))date.setUTCDate(date.getUTCDate() - 1);
        const planned = date.toISOString().slice(0, 10);
        const key = `plan:${p.id}`;
        if (planned < (this.store.get<string>('clock', `start:${p.id}`) ?? today) || planned <= (this.store.get<string>('clock', key) ?? ''))
          continue;
        await this.once(key, planned, async () => {
          await this.generate(planFilter(p, planned), '日报', p.ai ? 'AI' : '提交', p);
        });
      }
      const done = this.round;
      const remaining = this.syncTargets().filter(p => !done.has(p.id)).map(p => p.id);
      if (interval && remaining.length)
        await this.synchronize(remaining);
    }
    finally {
      this.round = undefined;
      this.ticking = false;
    }
  }
}
