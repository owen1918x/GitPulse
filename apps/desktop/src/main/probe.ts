import type { Session } from 'electron';
import type { createTray } from './tray';
import type { createWindows } from './windows';
import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { app } from 'electron';
import { verifyWindows } from './window-probe';

export function setupProbe() {
  const dir = process.env.GITPULSE_HOME;
  if (!process.argv.includes('--smoke-test'))
    return;
  if (
    !dir
    || dirname(resolve(dir)) !== resolve(tmpdir())
    || !basename(dir).startsWith('gitpulse-desktop-')
    || existsSync(join(dir, 'data.sqlite'))
  ) {
    throw new Error('冒烟测试仅允许新建的专属临时目录');
  }
  const profile = join(dir, 'test-profile');
  mkdirSync(profile, { recursive: true });
  app.setPath('userData', profile);
  const resultPath = join(dir, 'desktop-test.json');
  // Shutdown can trigger another service failure. Preserve the original failed check.
  const record = (data: unknown) => writeFileSync(resultPath, JSON.stringify(data));
  return {
    fail: (error: unknown) => {
      if (!existsSync(resultPath))
        record({ error: error instanceof Error ? error.message : '启动失败' });
    },
    async verify(
      base: string,
      gui: ReturnType<typeof createTray>,
      windows: ReturnType<typeof createWindows>,
      local: Session,
      servicePid: number | undefined,
    ) {
      const fetch = (input: string, init?: RequestInit) => local.fetch(input, init);
      async function request(path: string, body: unknown) {
        const response = await fetch(`${base}/api/${path}`, {
          method: 'POST',
          headers: { 'x-gitpulse': '1', 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (!response.ok)
          throw new Error(`测试接口失败 ${path} ${response.status}`);
        return response;
      }
      async function post(path: string, body: unknown = {}) {
        return (await request(path, body)).json();
      }
      const state = (await post('state')) as { git: string, desktop: boolean };
      const page = await fetch(base);
      if (!state.desktop || !page.ok || gui.tray.isDestroyed())
        throw new Error('桌面服务未就绪');
      const html = await page.text();
      const assets = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g));
      if (!assets.length)
        throw new Error('未找到构建后的 Web 页面');
      for (const [, asset] of assets) {
        const file = await fetch(base + asset);
        if (!file.ok || file.headers.get('content-type')?.includes('text/html'))
          throw new Error('前端资源缺失');
        await file.arrayBuffer();
      }
      if (process.argv.includes('--update-probe')) {
        const checks = await verifyWindows(windows);
        record({ ...checks, ok: true, version: app.getVersion() });
        return;
      }
      const list = (await post('scan', { roots: [join(dir, 'fixture')] })) as Record<
        string,
        unknown
      >[];
      if (list.length !== 1)
        throw new Error('试验仓库扫描异常');
      await post('projects', [{ ...list[0], sync: false }]);
      const date = process.env.GITPULSE_FIXTURE_DAY;
      const report = (await post('reports/generate', {
        filter: { from: date, to: date, people: [], ids: [], team: '', tag: '', group: '' },
        kind: '日报',
        mode: '提交',
      })) as { id: string, metrics: { count: number, add: number } };
      if (report.metrics.count !== 1 || report.metrics.add !== 1)
        throw new Error('试验报告生成异常');
      const office = { docx: 'word/document.xml', xlsx: 'xl/workbook.xml' };
      for (const [format, entry] of Object.entries(office)) {
        const response = await request('reports/export', { id: report.id, format });
        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.subarray(0, 2).toString() !== 'PK' || !bytes.includes(entry))
          throw new Error(`试验报告导出异常 ${format}`);
      }
      const checks = await verifyWindows(windows);
      record({
        ...checks,
        mainPid: process.pid,
        servicePid,
        ok: true,
        git: state.git,
        tray: gui.menu().items.length,
        desktop: state.desktop,
        web: page.status,
        assets: assets.length,
        version: app.getVersion(),
        commits: report.metrics.count,
        exports: Object.keys(office),
      });
    },
  };
}
