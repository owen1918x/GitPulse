import { computed } from 'vue';
import { useApp } from '@/client';

export interface ReadinessItem {
  label: string
  ok: boolean
  detail: string
  action: string
  to: string
}

/** AI is optional: until a service exists there is nothing to report as missing. */
export function useAiReadiness() {
  const { state } = useApp();
  return computed(() => {
    const c = state.config;
    const service = c.providers.find(p => p.id === c.provider && p.kind !== 'Cursor');
    const projects = state.projects.filter(p => p.enabled && !p.link);
    const authorized = projects.filter(p => p.ai).length;
    const items: ReadinessItem[] = [
      {
        label: '报告生成服务',
        ok: !!service,
        detail: service ? service.name : '未选择可调用的服务',
        action: '选择服务',
        to: '/ai?tab=模型服务',
      },
      {
        label: '项目授权',
        ok: authorized > 0,
        detail: projects.length ? `${authorized} / ${projects.length} 个项目允许 AI 分析` : '还没有统计项目',
        action: projects.length ? '授权项目' : '添加项目',
        to: projects.length ? '/ai?tab=数据与隐私' : '/projects',
      },
    ];
    const missing = items.find(item => !item.ok);
    return {
      items,
      ready: !missing,
      missing,
      configured: c.providers.length > 0 || !!c.provider,
    };
  });
}
