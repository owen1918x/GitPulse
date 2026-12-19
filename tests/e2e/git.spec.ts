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
    const sample = page.getByRole('checkbox', { name, exact: true });
    const excluded = page.getByRole('checkbox', { name: 'excluded', exact: true });
    await sample.check();
    await excluded.check();
    await page.getByRole('searchbox', { name: '搜索项目名称或路径' }).fill('excluded');
    await page.getByRole('button', { name: '取消可见' }).click();
    await page.getByRole('button', { name: '清空搜索' }).click();
    await expect(sample).toBeChecked();
    await expect(excluded).not.toBeChecked();
    await excluded.check();
    await page.getByRole('checkbox', { name: 'skip-this', exact: true }).uncheck({ timeout: 15000 });
    await page.getByRole('checkbox', { name, exact: true }).check();
    await page.getByRole('button', { name: '确认选择' }).click();
    const active = page.locator('.repo article').filter({ hasText: dir });
    await expect(active).toHaveCount(1);
    await expect(active).toContainText('已索引', { timeout: 30000 });
    await page.setViewportSize({ width: 1280, height: 650 });
    const settings = page.getByRole('button', { name: '项目设置', exact: true });
    await settings.click();
    const form = page.getByRole('dialog', { name: '项目设置' });
    const save = form.getByRole('button', { name: '保存设置', exact: true });
    await expect(save).toBeInViewport({ ratio: 1 });
    const color = form.getByRole('button', { name: '项目颜色' });
    await color.click();
    const hex = page.getByRole('textbox', { name: '十六进制颜色' });
    await hex.fill('#xx');
    await expect(hex).toHaveAccessibleDescription(/六位十六进制/);
    await hex.press('Escape');
    await expect(color).toBeFocused();
    const link = form.getByRole('combobox', { name: '关联主项目' });
    await link.click();
    await page.keyboard.press('Escape');
    await expect(link).toBeFocused();
    await form.getByRole('checkbox', { name: '允许 AI 分析' }).focus();
    await expect(form.getByRole('heading', { name: '项目设置' })).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(settings).toBeFocused();
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto('/people');
    await page.getByRole('button', { name: '全部人员', exact: true }).click();
    const person = page.locator('tbody tr').filter({ hasText: 'pulse@example.test' });
    await person.locator('.person').click();
    const details = page.getByRole('region', { name: '身份详情' });
    await expect(details).toContainText('pulse@example.test');
    await details.getByRole('button', { name: '设为本人' }).click();
    await expect(person).toContainText('本人');
    await page.goto('/analytics');
    await expect(page.locator('.commit').filter({ hasText: 'dashboard activity' })).toBeVisible();
    await expect(page.locator('.dash .analysis canvas')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.breakdowns canvas')).toBeVisible();
    await expect(page.locator('.project-ring canvas')).toBeVisible();
    const author = page.locator('.breakdowns .ranking button').first();
    await author.click();
    await expect(page.locator('.commits .picked')).toContainText('人员贡献');
    await expect(page.locator('.commits')).toBeFocused();
    await expect(page.locator('.commits .picked')).toBeInViewport();
    await expect(page.locator('.commit')).toHaveCount(1);
    await page.locator('.commits .picked').click();
    await page.getByRole('button', { name: '逐日增删明细' }).click();
    await expect(page.locator('.breakdowns button.dates')).toHaveCount(30);
    await page.getByRole('button', { name: '增删图表' }).click();
    await expect(page.locator('.dash')).toContainText('原始提交 1');
    await page.getByRole('checkbox', { name: '分项目' }).check();
    const squareCells = () => page.locator('.calendar .board').evaluate(board => board.scrollWidth <= board.clientWidth && Array.from(board.querySelectorAll('.heat')).every((panel) => {
      const cells = Array.from(panel.querySelectorAll('button:not(:disabled)'));
      return cells.every(cell => cell.clientWidth === cell.clientHeight && cell.clientWidth > 0 && cell.clientWidth <= 16);
    }));
    await expect(page.locator('.calendar .toolbar')).toContainText('最近一年');
    await expect(page.locator('.heat button')).toHaveCount(53 * 7);
    await expect.poll(squareCells).toBe(true);
    await page.getByRole('button', { name: '按年份查看' }).click();
    await expect(page.locator('.heat button.level4')).toHaveCount(1);
    await expect(page.locator('.dash canvas')).toHaveCount(3);
    await expect.poll(squareCells).toBe(true);
    const collapse = page.getByRole('button', { name: '返回最近一年' });
    await expect(collapse).toBeFocused();
    await page.getByLabel('年份', { exact: true }).fill('');
    await collapse.press('Enter');
    await expect(page.getByRole('button', { name: '按年份查看' })).toBeFocused();
    await expect(page.locator('.heat button.level4')).toHaveCount(1);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(550);
    await page.screenshot({ path: 'test-results/pulse.png', fullPage: true });
    await page.locator('.commit').filter({ hasText: 'dashboard activity' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('变更文件', { exact: false })).toBeVisible();
    await expect(dialog.locator('pre')).toHaveCount(0);
    await dialog.getByRole('button', { name: '从本地读取代码差异' }).click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('feat: dashboard activity');
    await expect(page.locator('.dialog .diff-viewer-root')).toContainText('export const count = 15');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('checkbox', { name: '分项目' }).uncheck();
    await page.getByRole('combobox', { name: '日期范围' }).click();
    await page.getByRole('option', { name: '今日', exact: true }).click();
    const previous = page.locator('.prior-day');
    await expect(previous).toBeVisible();
    const date = (await previous.textContent())?.trim();
    if (!date)
      throw new Error('缺少对比日期');
    await previous.press('Enter');
    await expect(page.locator('.dash .page-head:visible')).toContainText(date);
    await page.getByRole('button', { name: '返回统计分析' }).click();
    for (const [metric, title] of [['count', '有效提交'], ['del', '删除行数'], ['total', '总变更行数'], ['active', '活跃项目']]) {
      await page.locator(`.metric.${metric}`).click();
      await expect(page.getByRole('heading', { name: `${title}明细` })).toBeVisible();
      if (metric === 'active')
        await expect(page.getByRole('button', { name: /pulse-sample/ }).first()).toBeVisible();
      else
        await expect(page.getByRole('combobox', { name: '明细排序与筛选' })).toContainText(metric === 'count' ? '按提交时间' : title);
      await page.getByRole('button', { name: '返回统计分析' }).click();
    }
    await expect(page.locator('.metric.add')).toBeVisible();
    await page.locator('.metric.add').click();
    await expect(page.getByRole('heading', { name: '新增行数明细' })).toBeVisible();
    await expect.poll(() => page.getByRole('button', { name: '返回统计分析' }).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
    await expect(page.locator('.commit')).toHaveCount(1);
    await page.goBack();
    await expect(page.getByRole('combobox', { name: '日期范围' })).toContainText('今日');
    await expect.poll(() => page.locator('.calendar .board').evaluate((el) => {
      const cell = el.querySelector('.heat button.level4');
      return cell && cell.clientWidth === cell.clientHeight && cell.clientWidth > 0 && el.scrollWidth <= el.clientWidth;
    })).toBe(true);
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
