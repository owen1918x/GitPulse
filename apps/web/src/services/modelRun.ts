import { onBeforeUnmount, ref } from 'vue';
import { useApp } from '@/client';

/** One model call at a time, streamed by polling and cancelled when the owner unmounts. */
export function useModelRun() {
  const { post, notify, refresh } = useApp();
  const job = ref('');
  const mode = ref('');
  const result = ref('');
  let disposed = false;
  let preparing = false;
  let timer: ReturnType<typeof setInterval>;
  async function stop() {
    if (preparing) {
      job.value = '';
      return;
    }
    if (job.value)
      await post('/ai/status', { id: job.value, stop: true });
  }
  onBeforeUnmount(() => {
    disposed = true;
    clearInterval(timer);
    void stop().catch(() => notify('未能取消模型任务', 'warning'));
  });
  async function run(task: string, body: Record<string, unknown>, before?: () => Promise<unknown>) {
    if (job.value || preparing)
      return;
    const id = crypto.randomUUID();
    job.value = id;
    mode.value = task;
    result.value = '';
    try {
      if (before) {
        preparing = true;
        await before();
        preparing = false;
        if (disposed || job.value !== id)
          return;
      }
      timer = setInterval(async () => {
        const r = await post<{ text: string }>('/ai/status', { id, stop: false }).catch(() => null);
        if (job.value === id && r?.text)
          result.value = r.text;
      }, 600);
      const r = await post<{ text: string }>('/ai/run', { text: '', ...body, task, id });
      result.value = r.text;
      return r.text;
    }
    finally {
      preparing = false;
      clearInterval(timer);
      job.value = '';
      await refresh();
    }
  }
  return { job, mode, result, run, stop };
}
