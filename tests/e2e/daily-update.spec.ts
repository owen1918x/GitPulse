import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

const dailyTest = test.extend<{ createdNotes: string[] }>({
  createdNotes: async ({ request }, use) => {
    const ids: string[] = [];
    await use(ids);
    for (const id of ids) {
      const result = await request.post('/api/notes/delete', { headers: { 'x-gitpulse': '1' }, data: { id } });
      expect(result.ok()).toBeTruthy();
    }
  },
});

dailyTest('今日准确打开同范围日报，核对晚到记录并另存草稿', async ({ page, createdNotes }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } },
    });
  });
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const filter = (await pending).postDataJSON();
  const post = async (path: string, data: object) => {
    const response = await page.request.post(`/api/${path}`, { headers: { 'x-gitpulse': '1' }, data });
    expect(response.ok(), await response.text()).toBeTruthy();
    return response.json();
  };
  const note = async (text: string) => {
    const saved = await post('notes/save', { id: '', pid: '', date: filter.from, time: '18:30', category: '评审', text });
    createdNotes.push(saved.id);
  };
  await note('核对初版结果');
  const first = await post('reports/generate', { filter, kind: '日报', mode: '事项' });
  const edited = await post('reports/edit', { id: first.id, body: `${first.body}\n\n保留原文`, manual: '跟进联调' });
  await post('reports/generate', { filter: { ...filter, people: ['someone@example.com'] }, kind: '日报', mode: '提交' });
  await note('联调通过');
  // Simulate the additional collapsed commit list only in the first preview.
  await page.route('**/api/reports/daily-preview', async (route) => {
    const response = await route.fetch();
    const changes = await response.json();
    await route.fulfill({ response, json: { ...changes, repeated: ['商城 · 购物车显示优惠金额'] } });
  });
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.reload();
  await page.getByRole('button', { name: '补充日报' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('18:30 · 评审 · 联调通过');
  await expect(dialog).not.toContainText('核对初版结果');
  await expect(page).toHaveURL(/\/reports$/);
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(page.locator('.reports article')).toContainText('保留原文');
  await checkPreviewNavigation(page, edited.id);
  await page.goto('/');
  await page.getByRole('button', { name: '补充日报' }).click();
  await expect(dialog).toContainText('联调通过');
  const repeated = dialog.getByText('商城 · 购物车显示优惠金额', { exact: true });
  await expect(repeated).toBeHidden();
  await dialog.locator('summary').click();
  await expect(repeated).toBeVisible();
  await page.unroute('**/api/reports/daily-preview');
  await dialog.getByRole('textbox', { name: '补充内容' }).fill('验签联调通过');
  await note('复核签名');
  const apply = dialog.getByRole('button', { name: '补入并另存草稿' });
  await apply.click();
  await expect(apply).toBeDisabled();
  await expect(dialog).toContainText('来源或版本已变化');
  await expect(dialog).toContainText('验签联调通过');
  await dialog.getByRole('button', { name: '取消' }).click();
  await page.getByRole('button', { name: '核对新增进展' }).click();
  await expect(dialog).toContainText('复核签名');
  await expect(dialog.locator('summary')).toHaveCount(0);
  await dialog.getByRole('textbox', { name: '补充内容' }).fill('验签联调通过并已复核');
  await apply.click();
  const article = page.locator('.reports article');
  await expect(article).toContainText('验签联调通过');
  await expect(article).toContainText('跟进联调');
  await expect(article).toContainText('保留原文');
  await expect(page.getByRole('button', { name: '核对新增进展' })).toHaveCount(0);
  const copied = () => page.locator('html').getAttribute('data-copied');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('复制进展').click();
  const text = await copied();
  expect(text).toContain('跟进联调');
  expect(text).toContain('18:30 · 评审 · 核对初版结果');
  expect(text).toContain('验签联调通过');
  expect(text).not.toContain('统计数据不可用');
  expect(text).not.toContain('提交数量未知');
  await expect(article).toContainText('未启用代码项目，代码统计不可用，提交数量未知');
  expect(text).not.toContain('# 工作日报');
  await button('预览和调整进展').click();
  const editor = dialog.getByRole('textbox', { name: '进展摘录' });
  await editor.press('Control+End');
  await page.keyboard.insertText('临时核对');
  await expect(editor).toContainText('临时核对');
  await page.keyboard.press('Escape');
  await expect(editor).toBeVisible();
  await button('复制当前内容').click();
  expect(await copied()).toContain('临时核对');
  await expect(article).not.toContainText('临时核对');
  await expect(button('保存为新版本')).toHaveCount(0);
  await button('复制 Markdown').click();
  expect(await copied()).toContain('# 工作日报');
  const source = page.getByRole('textbox', { name: '报告正文' });
  await source.press('Control+End');
  await page.keyboard.insertText('未保存的进展');
  await button('复制进展').click();
  expect(await copied()).toContain('未保存的进展');
  await expect(button('保存为新版本')).toBeVisible();
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('denied'));
  });
  await button('复制进展').click();
  await expect(editor).toContainText('未保存的进展');
  await button('取消').click();
  await source.press('Control+Home');
  await page.keyboard.insertText('人工标题');
  await expect(button('复制进展')).toBeDisabled();
  await expect(button('复制 Markdown')).toBeEnabled();
});

test('简洁摘录只改系统标记，切换和复制不覆盖正文或手动补充', async ({ page }) => {
  const header = '# 工作日报';
  const label = '功能（app） · ';
  const content = `## 商城\n\n- ${label}订单列表增加导出`;
  const manual = `${label}人工说明（2 次提交）`;
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } },
    });
  });
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const report = {
      id: 'daily',
      series: 'sample',
      version: 1,
      kind: '日报',
      time: Date.now(),
      title: '工作日报',
      body: `${header}\n\n${content}`,
      manual,
      state: '草稿',
      delivery: '未发送',
      target: '',
      refs: [],
      warnings: [],
      status: '完整',
      rules: '{}',
      metrics: { count: 1, active: 1 },
      filter: { from: '2026-12-18', to: '2026-12-18', ids: [], people: [], team: '', group: '', tag: '' },
      progressStart: header.length,
      progressOmissions: [[content.indexOf(label), label]],
    };
    await route.fulfill({ response, json: { ...state, reports: [report] } });
  });
  await page.route('**/api/reports/daily-preview', route => route.fulfill({ json: { status: 'unchanged' } }));
  await page.goto('/reports');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('预览和调整进展').click();
  const editor = page.getByRole('textbox', { name: '进展摘录' });
  await button('简洁').click();
  await expect(editor).not.toContainText(`${label}订单列表`);
  await expect(editor).toContainText(manual);
  await button('原文').click();
  await expect(editor).toContainText(`${label}订单列表`);
  await button('简洁').click();
  await editor.press('Control+End');
  await page.keyboard.insertText('临时备注');
  await expect(button('原文')).toBeDisabled();
  await button('复制当前内容').click();
  const copied = () => page.locator('html').getAttribute('data-copied');
  expect(await copied()).toBe(`## 商城\n\n- 订单列表增加导出\n\n${manual}临时备注`);
  await button('复制进展').click();
  expect(await copied()).toBe(`${content}\n\n${manual}`);
});

test('旧版本人筛选在生成页显示原身份，保留默认生成方式', async ({ page }) => {
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    Object.assign(state.config, { me: 'legacy@example.test', meId: '', defaultScope: 'me', onboard: true });
    await route.fulfill({ response, json: state });
  });
  await page.goto('/reports?daily=1');
  await expect(page.getByRole('button', { name: '筛选人员' })).toHaveText('我 · legacy@example.test');
  await expect(page.getByRole('combobox', { name: '生成方式' })).toHaveText('整理提交说明');
});

async function checkPreviewNavigation(page: Page, id: string) {
  const dialog = page.getByRole('dialog');
  const previewPath = '**/api/reports/daily-preview';
  await page.route(previewPath, route => route.fulfill({ json: { status: 'review', message: '请核对原来源' } }), { times: 1 });
  await page.goto(`/reports?report=${id}&append=1`);
  await expect(page.getByText('请核对原来源')).toBeVisible();
  await expect(dialog).toHaveCount(0);

  // Switching tasks before the preview arrives cancels the one-shot request.
  let release!: () => void;
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(previewPath, async (route) => {
    await delay;
    await route.fallback();
  }, { times: 1 });
  const pendingPreview = page.waitForRequest(previewPath);
  await page.goto(`/reports?report=${id}&append=1`);
  await pendingPreview;
  await page.getByRole('button', { name: '生成报告', exact: true }).click();
  await expect(page.getByRole('heading', { name: '生成工作报告' })).toBeVisible();
  release();
  await page.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('button', { name: '核对新增进展' })).toBeVisible();
  await expect(dialog).toHaveCount(0);

  await page.goto(`/reports?report=${id}`);
  await expect(page.getByRole('button', { name: '核对新增进展' })).toBeVisible();
  await expect(dialog).toHaveCount(0);
}
