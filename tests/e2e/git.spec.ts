import type { State } from '../../packages/shared/index';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

test('扫描临时仓库，排除目录，验证作者、统计明细与图表', async ({ page, request }) => {
  test.setTimeout(75000);
  const dir = realpathSync.native(mkdtempSync(join(tmpdir(), 'gitpulse-e2e-')));
  const name = 'pulse-sample';
  const call = async (url: string, data: unknown = {}) =>
    (await request.post(`/api/${url}`, { data, headers: { 'x-gitpulse': '1' } })).json();
  const initial: State = await call('state');
  try {
    for (const cwd of [join(dir, name), join(dir, 'skip-this', 'excluded')]) {
      mkdirSync(cwd, { recursive: true });
      const git = (...args: string[]) =>
        execFileSync('git', args, {
          cwd,
          env: {
            ...process.env,
            GIT_CONFIG_GLOBAL: join(dir, 'empty-global'),
            GIT_CONFIG_NOSYSTEM: '1',
            GIT_AUTHOR_NAME: 'Pulse Author',
            GIT_AUTHOR_EMAIL: 'pulse@example.test',
            GIT_COMMITTER_NAME: 'Pulse Author',
            GIT_COMMITTER_EMAIL: 'pulse@example.test',
          },
        });
      git('init', '-b', 'main');
      writeFileSync(join(cwd, 'sample.ts'), 'export const count = 15\n');
      git('add', 'sample.ts');
      git('commit', '-m', 'feat: dashboard activity');
    }
    await page.goto('/projects?scan=1');
    await page.locator('.repo textarea').first().fill(`${dir}/.`);
    await page.getByRole('button', { name: '开始扫描' }).click();
    await expect(page.locator('.tree')).toContainText('excluded', { timeout: 30000 });
    await page.getByRole('checkbox', { name: 'skip-this', exact: true }).uncheck({ timeout: 15000 });
    await page.getByRole('checkbox', { name, exact: true }).check();
    await page.getByRole('button', { name: '确认选择' }).click();
    const active = page.locator('.repo article').filter({ hasText: dir });
    await expect(active).toHaveCount(1);
    await expect(active).toContainText('已索引', { timeout: 30000 });
    await page.goto('/people');
    const person = page.locator('tbody tr').filter({ hasText: 'pulse@example.test' });
    await person.getByRole('button', { name: '设为本人' }).click();
    await expect(person).toContainText('本人');
    await page.goto('/analytics');
    await expect(page.locator('.commit').filter({ hasText: 'dashboard activity' })).toBeVisible();
    await expect(page.locator('.dash canvas').nth(3)).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.dash')).toContainText('原始提交 1');
    await page.getByRole('checkbox', { name: '分项目' }).check();
    await page.getByRole('button', { name: '加载全年热力图' }).click();
    await expect(page.locator('.heat button.level4')).toHaveCount(1);
    await expect(page.locator('.dash canvas')).toHaveCount(4);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(550);
    await page.screenshot({ path: 'test-results/pulse.png', fullPage: true });
    await page.locator('.commit').filter({ hasText: 'dashboard activity' }).click();
    await page.getByRole('button', { name: '从本地读取代码差异' }).click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('feat: dashboard activity');
    await expect(page.locator('.dialog pre')).toContainText('+export const count = 15');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  finally {
    const state: State = await call('state');
    await call(
      'projects',
      state.projects.filter(p => p.path.startsWith(dir)).map(p => ({ ...p, enabled: false })),
    );
    await call('config', initial.config);
    rmSync(dir, { recursive: true, force: true });
  }
});
