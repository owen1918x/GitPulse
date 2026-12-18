import type { Project } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import type { Context } from '../../config/context';
import { diff, scan, workspace } from '@gitpulse/git-engine';
import { projectSchema } from '@gitpulse/shared';
import { z } from 'zod';
import { saveProjects } from './projects.service';

export function registerProjects(app: FastifyInstance, { store, jobs, desktop }: Context) {
  app.post('/api/scan', async (req) => {
    const { roots } = z.object({ roots: z.array(z.string().min(1)).min(1) }).parse(req.body);
    return scan(roots);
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
