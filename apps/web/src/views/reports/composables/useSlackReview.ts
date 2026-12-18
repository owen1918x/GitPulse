import type { Ref } from 'vue';
import { ref } from 'vue';
import { useApp } from '@/client';
import { confirm as confirmAction } from '@/services/dialog';

interface ReportContext {
  panel: Ref<string>
  id: Ref<string>
  run: (fn: () => Promise<void>) => Promise<void>
}
export function useSlackReview({ id, panel, run }: ReportContext) {
  const { state, post, refresh, notify } = useApp();
  const cfg = ref({ enabled: false, target: '', url: '' });
  const review = ref<{ target: string, text: string, token: string, fingerprint: string }>();
  function slack() {
    cfg.value = { enabled: state.config.slack, target: state.config.target, url: '' };
    panel.value = 'slack';
  }
  function configure() {
    return run(async () => {
      await post('/reports/slack', cfg.value);
      cfg.value.url = '';
      await refresh();
      panel.value = '';
      notify('Slack 配置已更新');
    });
  }
  function preview() {
    return run(async () => {
      review.value = await post<NonNullable<typeof review.value>>('/reports/review', {
        id: id.value,
      });
      panel.value = 'review';
    });
  }
  function send() {
    return run(async () => {
      if (!review.value)
        return;
      try {
        await post('/reports/send', { id: id.value, token: review.value.token });
        notify('已发送到 Slack');
      }
      finally {
        review.value = undefined;
        panel.value = '';
        await refresh();
      }
    });
  }

  function reconcile(received: boolean) {
    const report = state.reports.find(item => item.id === id.value);
    if (!report || report.delivery !== '结果待核实')
      return;
    return run(async () => {
      const target = `${report.title} V${report.version} · ${report.target}`;
      const result = received ? '已收到' : '未收到';
      const message = received
        ? '将标记为已发送并保留防重复发送记录。'
        : '将解除此版本的防重复发送限制。再次发送前须重新审核，不会自动发送。';
      if (!(await confirmAction(`${target}。${message}`, `确认频道${result}？`, `确认${result}`, !received)))
        return;
      await post('/reports/reconcile', { id: report.id, received });
      review.value = undefined;
      await refresh();
      notify(received ? '已标记为已发送' : '已恢复待审核状态');
    });
  }

  return { cfg, review, slack, preview, configure, send, reconcile };
}
