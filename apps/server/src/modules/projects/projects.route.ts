import type { Project } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import type { Context } from '../../config/context';
import { randomUUID } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { diff, ownCommits, scan, workspace } from '@gitpulse/git-engine';
import { projectSchema } from '@gitpulse/shared';
import { z } from 'zod';
import { lifecycleSchema, pathKey, saveProjects, updateLifecycle } from './projects.service';

export function registerProjects(app: FastifyInstance, { store, jobs, desktop }: Context) {
  async function discover(roots: string[]) {
    const found = await scan(roots);
    const removed = store.all<Project>('removed');
    for (const p of found) {
      const known = removed.find(q => pathKey(q.path) === pathKey(p.path));
      if (known) {
        p.id = known.id;
        p.removed = true;
      }
      else if (store.get('retired-id', p.id) || removed.some(q => q.id === p.id)) {
        p.id = randomUUID();
      }
    }
    return found;
  }
  app.post('/api/projects/lifecycle', async (req) => {
    const op = lifecycleSchema.parse(req.body);
    if (op.action !== 'pin' && (jobs.running.size || jobs.tasks.size))
      throw new Error('请等当前任务完成后再调整项目');
    updateLifecycle(store, op);
    return { ok: true };
  });
  app.post('/api/projects/own-commits', async (req) => {
    const { id, main } = z.object({ id: z.string().min(1), main: z.string().min(1) })
      .refine(body => body.id !== body.main, '项目不能关联到自身')
      .parse(req.body);
    const target = store.get<Project>('project', main);
    if (!store.get('project', id) || !target || target.link)
      throw new Error('项目或主项目不存在');
    return ownCommits(store, id, main) ?? { unknown: true };
  });
  app.post('/api/projects/directory', async (req) => {
    const { id } = z.object({ id: z.string().min(1) }).parse(req.body);
    const p = store.get<Project>('project', id);
    if (!desktop?.directory || !p)
      throw new Error('请在桌面客户端中打开已添加的项目');
    await desktop.directory(await realpath(p.path));
    return { ok: true };
  });
  app.post('/api/scan', async (req) => {
    const { roots, includeRoots } = z.object({ roots: z.array(z.string().min(1)).min(1), includeRoots: z.boolean().optional() }).parse(req.body);
    if (!includeRoots)
      return discover(roots);
    const resolved = [...new Set(await Promise.all(roots.map(root => realpath(root))))];
    return { roots: resolved, projects: await discover(resolved) };
  });
  app.post('/api/pick', async () => {
    if (!desktop)
      throw new Error('请在桌面版使用系统目录选择器');
    return { path: await desktop.pick() };
  });
  app.post('/api/projects', async (req) => {
    const list = z.array(projectSchema).parse(req.body);
    const ids = saveProjects(store, list);
    if (ids.length)
      void jobs.synchronize(ids);
    return { ok: true };
  });
  app.post('/api/inspect', async (req) => {
    const { id, hash } = z
      .object({
        id: z.string(),
        hash: z
          .string()
          .regex(/^[a-f0-9]{40,64}$/)
          .optional(),
      })
      .parse(req.body);
    const p = store.get<Project>('project', id);
    if (!p)
      throw new Error('项目未找到');
    return { text: hash ? await diff(p, hash) : await workspace(p) };
  });
}
