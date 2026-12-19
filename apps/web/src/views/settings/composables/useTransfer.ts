import type { Project } from '@gitpulse/shared';
import { projectSchema } from '@gitpulse/shared';
import { ref } from 'vue';
import { z } from 'zod';
import { useApp } from '@/client';
import { confirm as confirmAction } from '@/services/dialog';
import { usePreferences } from './usePreferences';

const profile = projectSchema
  .pick({
    path: true,
    name: true,
    color: true,
    tags: true,
    group: true,
    description: true,
    ignore: true,
    selected: true,
  })
  .extend({
    path: z
      .string()
      .max(4096)
      .regex(/^(?:[A-Z]:[\\/]|\/(?!\/))[^\r\n\0]+$/i),
    selected: z.array(z.string().regex(/^refs\/(?:heads|remotes)\/[^\s\0]+$/)),
    color: z.string().regex(/^#[\da-f]{6}$/i),
  });
const bundle = z.object({
  version: z.literal(1),
  projects: z.array(profile).max(500),
  templates: z
    .array(z.object({ name: z.string().trim().min(1).max(150), text: z.string().max(200000) }))
    .max(200),
});
type Bundle = z.infer<typeof bundle>;
export function useTransfer() {
  const { state, post, refresh, notify } = useApp();
  const { perform, busy, writeConfig } = usePreferences();
  const staging = ref<Bundle>();
  const upload = ref<HTMLInputElement>();
  function download(kind: string) {
    try {
      const data = bundle.parse({
        version: 1,
        projects: kind === '项目' ? state.projects : [],
        templates: kind === '报告模板' ? state.config.templates : [],
      });
      const el = document.createElement('a');
      el.href = URL.createObjectURL(
        new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
      );
      el.download = `GitPulse-${kind}.json`;
      el.click();
      setTimeout(() => URL.revokeObjectURL(el.href), 30000);
    }
    catch {
      notify('配置内容不符合导出要求，请检查项目路径、分支或颜色', 'warning');
    }
  }
  function readFile(e: Event) {
    const el = e.target as HTMLInputElement;
    const file = el.files?.[0];
    el.value = '';
    staging.value = undefined;
    if (!file)
      return;
    perform(async () => {
      if (file.size > 4 * 1024 * 1024)
        throw new Error('配置文件超过 4 MB');
      const result = bundle.safeParse(JSON.parse(await file.text()));
      if (!result.success || (!result.data.projects.length && !result.data.templates.length))
        throw new Error('请选择有效的 GitPulse 配置文件');
      staging.value = result.data;
    });
  }
  async function apply() {
    const data = staging.value;
    if (
      !data
      || !await confirmAction(
        '仅导入可信配置。将读取清单中新增的本地 Git 目录，跳过重名模板和已有项目。',
        '导入配置？',
        '读取并导入',
      )
    ) {
      return;
    }
    perform(async () => {
      const additions: Project[] = [];
      const paths = new Set(state.projects.map(p => p.path));
      const ids = new Set(state.projects.map(p => p.id));
      const roots = [...new Set(data.projects.map(p => p.path).filter(p => !paths.has(p)))];
      if (roots.length) {
        const found = await post<Project[]>('/scan', { roots });
        for (const p of found) {
          const input = data.projects.find(i => i.path === p.path);
          if (!input || ids.has(p.id))
            continue;
          ids.add(p.id);
          additions.push({
            ...p,
            ...input,
            enabled: false,
            ai: false,
            deep: false,
            sync: false,
            selected: input.selected.filter(s => p.refs.includes(s)),
          });
        }
        if (additions.length)
          await post('/projects', additions);
      }
      const templates = [...state.config.templates];
      for (const t of data.templates) {
        if (!templates.some(other => t.name === other.name))
          templates.push({ ...t, history: [] });
      }
      const count = templates.length - state.config.templates.length;
      if (count)
        await writeConfig({ ...state.config, templates });
      else await refresh();
      staging.value = undefined;
      notify(`已导入 ${additions.length} 个项目、${count} 个模板。已跳过重复项和未找到的路径。`);
    });
  }
  return { download, upload, readFile, apply, staging, busy };
}
