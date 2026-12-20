import type { WorkerPoolManager } from '@pierre/diffs/worker';
import { getOrCreateWorkerPoolSingleton } from '@pierre/diffs/worker';
import PierreWorker from '@pierre/diffs/worker/worker-portable.js?worker';
import { useColorMode, usePreferredDark } from '@vueuse/core';
import { computed } from 'vue';

let pool: WorkerPoolManager | undefined;

export function getSharedPierreWorkerPool(): WorkerPoolManager | undefined {
  if (typeof Worker === 'undefined')
    return undefined;
  if (!pool) {
    try {
      pool = getOrCreateWorkerPoolSingleton({
        poolOptions: {
          workerFactory: () => new PierreWorker(),
          poolSize: Math.min(4, Math.max(1, navigator.hardwareConcurrency || 2)),
        },
        highlighterOptions: {
          theme: { light: 'github-light', dark: 'github-dark' },
        },
      });
    }
    catch {
      return undefined;
    }
  }
  return pool;
}

export function useResolvedDark() {
  const mode = useColorMode({ emitAuto: true });
  const prefersDark = usePreferredDark();
  return computed(() =>
    mode.value === 'dark' || (mode.value === 'auto' && prefersDark.value),
  );
}

export function resolveEffectiveDiffStyle(
  mode: 'auto' | 'split' | 'unified',
  stats: { additions: number, deletions: number },
  containerWidthPx: number,
): 'split' | 'unified' {
  if (mode !== 'auto')
    return mode;
  return containerWidthPx >= 900 && stats.additions > 0 && stats.deletions > 0
    ? 'split'
    : 'unified';
}
