import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

test('跨日从其他进展接续，补记后日报只有今日事实', async ({ page }) => {
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const today = (await pending).postDataJSON().from;
  const date = new Date(Date.parse(today) - 3 * 86400000).toISOString().slice(0, 10);
  const headers = { 'x-gitpulse': '1' };
  for (const [time, text] of [['18:31', '整理本地目录'], ['18:30', '旧环境回调未通过']]) {
    const res = await page.request.post('/api/notes/save', {
      headers,
      data: { id: '', pid: '', date, time, category: '其他', text },
    });
    expect(res.ok()).toBeTruthy();
  }
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.reload();
  const recent = page.locator('.board .resume');
  await expect(recent).toContainText('整理本地目录');
  await recent.getByRole('button', { name: /再看.*同日进展/ }).click();
  const alternative = recent.locator('.fact').filter({ hasText: '旧环境回调未通过' });
  await alternative.getByText('下次继续').click();
  await page.locator('.resume .itemHead').filter({ hasText: '旧环境回调未通过' }).waitFor();
  await page.reload();
  await expect(page.locator('.board .sections').filter({ hasText: '下次继续' })).toContainText('今日暂无进展 1 项');
  await expect(page.locator('.recall .toggle')).toContainText('其他工作');
  await page.locator('.recall .toggle').click();
  await expect(page.locator('.recall')).toContainText(date);
  await expect(page.locator('.recall')).toContainText('整理本地目录');
  await expect(page.locator('.recall')).not.toContainText('旧环境回调未通过');
  await recent.getByText('补进展').click();
  await page.getByRole('textbox', { name: '进展内容' }).fill('新环境复查通过');
  await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click();
  await expect(recent).toContainText('新环境复查通过');
  await expect(page.locator('.board .sections').filter({ hasText: '下次继续' })).toContainText('今日有进展 1 项');
  await recent.getByText('完成', { exact: true }).click();
  await expect(page.locator('.board .itemHead').filter({ hasText: '旧环境回调未通过' })).toContainText('已完成');
  await page.goto('/reports?new=1');
  await page.getByRole('combobox', { name: '生成方式' }).click();
  await page.getByText('按工作事项', { exact: true }).click();
  await page.getByRole('button', { name: '同步并生成', exact: true }).click();
  const article = page.locator('.reports article');
  await expect(article).toContainText('新环境复查通过');
  await expect(article).not.toContainText('旧环境回调未通过');
  await expect(article).not.toContainText('整理本地目录');
});

test('上次工作可直接补记，无编号的跨日接续可拒绝、撤销和采纳', async ({ page }) => {
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const today = (await pending).postDataJSON().from;
  const previous = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  const topic = `验签联调${randomUUID().slice(0, 6)}`;
  const saveNote = async (date: string, text: string, time: string, id = '') => {
    const response = await page.request.post('/api/notes/save', {
      headers: { 'x-gitpulse': '1' },
      data: { id, pid: '', date, time, category: '其他', text },
    });
    expect(response.ok()).toBeTruthy();
    return (await response.json()).id as string;
  };
  const initial = await saveNote(previous, `【${topic}】旧环境回调未通过`, '16:00');
  await saveNote(previous, '核对监控范围', '17:00');
  const second = await saveNote(today, `${topic}：新环境复查`, '10:00');
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.reload();
  const resume = page.locator('.board .resume').filter({ hasText: '核对监控范围' });
  await resume.getByText('补进展', { exact: true }).first().click();
  await page.getByRole('textbox', { name: '进展内容' }).fill('新增监控检查记录');
  await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.board .entry').filter({ hasText: '新增监控检查记录' })).toContainText('核对监控范围');
  await expect(resume).toHaveCount(0);
  const hints = page.locator('.board .suggestions');
  await hints.locator('summary').first().click();
  const candidate = hints.locator('section').filter({ hasText: topic });
  await expect(candidate).toContainText(previous);
  await expect(candidate).toContainText('今天');
  await candidate.getByText('不相关', { exact: true }).click();
  await expect(candidate).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.board .itemHead').filter({ hasText: topic })).toBeVisible();
  await expect(candidate).toHaveCount(0);
  await page.getByText('撤销整理', { exact: true }).click();
  await hints.locator('summary').first().click();
  await candidate.getByText('接续到此事项').click();
  await expect(candidate).toHaveCount(0);
  const joined = page.locator('.board .entry').filter({ hasText: topic });
  await expect(joined.locator('.itemHead strong')).toHaveText(topic);
  await expect(joined).toContainText('1 条当日来源');
  await expect(joined).toContainText('旧环境回调未通过');
  await expect(joined).toContainText('新环境复查');
  await expect(page.locator('.board .sections').filter({ hasText: '下次继续' })).toHaveCount(0);

  // Shift the two retained facts back without changing their source IDs.
  const earlier = new Date(Date.parse(today) - 4 * 86400000).toISOString().slice(0, 10);
  await saveNote(earlier, `【${topic}】旧环境回调未通过`, '16:00', initial);
  await saveNote(previous, `${topic}：新环境复查`, '10:00', second);
  await saveNote(today, `${topic}：补充签名校验`, '12:00');
  await page.reload();
  await hints.locator('summary').first().click();
  await candidate.locator('summary').click();
  await expect(candidate).toContainText('旧环境回调未通过');
  await candidate.getByText('接续到此事项').click();
  await expect(candidate).toHaveCount(0);
  await expect(joined.locator('.itemHead strong')).toHaveText(topic);
  await expect(joined).toContainText('新环境复查');
  await expect(joined).toContainText('补充签名校验');
  await expect(joined).not.toContainText('旧环境回调未通过');
});

test('个人工作台无提交路径：接续、补记、重载、撤销、按事项生成日报', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const name = `联调复核 ${randomUUID().slice(0, 8)}`;
  await page.clock.install();
  await page.goto('/notes?new=1');
  await page.getByRole('textbox', { name: '记录内容' }).fill(name);
  await button('保存记录').click();
  await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.goto('/');
  const item = page.locator('.board .itemHead').filter({ hasText: name });
  await item.click();
  await page.locator('.board .entry').filter({ hasText: name }).getByText('下次继续', { exact: true }).click();
  await expect(page.locator('.board .resume').filter({ hasText: name })).toBeVisible();
  await page.reload();
  const pinned = page.locator('.board .resume').filter({ hasText: name });
  await expect(pinned).toBeVisible();
  expect((await pinned.textContent())?.split(name)).toHaveLength(2);
  await expect(pinned).toContainText('今天');
  await pinned.getByText('补进展').click();
  await page.getByRole('textbox', { name: '进展内容' }).fill('回调未复现，继续排查');
  await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click();
  await expect(pinned).toContainText('回调未复现');
  await page.screenshot({ path: test.info().outputPath('workday.png') });
  await pinned.getByText('完成', { exact: true }).click();
  await expect(item).toContainText('已完成');
  await button('撤销整理').click();
  await expect(pinned).toBeVisible();
  await page.setViewportSize({ width: 1000, height: 660 });
  await expect(page.locator('.board')).toBeVisible();
  expect(await page.locator('.board').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  );
  await pinned.getByText('补进展').click();
  const draft = page.getByRole('textbox', { name: '进展内容' });
  await draft.fill('跨日草稿需保留');
  await page.clock.fastForward(86400000);
  await expect(page.getByText(/日期或来源已变化/)).toBeVisible();
  await expect(draft).toContainText('跨日草稿需保留');
  await expect(
    page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }),
  ).toBeDisabled();
  await page.clock.setSystemTime(new Date());
  await page.keyboard.press('Escape');
  await page.goto('/reports?new=1');
  await page.getByRole('combobox', { name: '生成方式' }).click();
  await page.getByText('按工作事项', { exact: true }).click();
  await button('同步并生成').click();
  await expect(page.locator('.reports article')).toContainText('回调未复现', { timeout: 30000 });
  await expect(page.locator('.reports article')).toContainText(name);
});

test('工作台合并、拆分、切换时间线和修改同一份原始记录', async ({ page }) => {
  const seed = randomUUID().slice(0, 8);
  const a = `接口排查 ${seed}`;
  const b = `联调结果 ${seed}`;
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  for (const text of [a, b]) {
    await page.goto('/notes?new=1');
    await page.getByRole('textbox', { name: '记录内容' }).fill(text);
    await button('保存记录').click();
    await expect(page.getByText(text, { exact: true })).toBeVisible();
  }
  await page.goto('/');
  const item = page.locator('.board .itemHead').filter({ hasText: a });
  await item.click();
  await button('合并').click();
  await page.getByRole('searchbox', { name: '搜索合并来源' }).fill(seed);
  await page.getByRole('checkbox', { name: b }).click();
  await expect(page.getByRole('dialog')).toContainText('将并入 1 条来源');
  await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click();
  await expect(item).toContainText('2 条当日来源');
  await item.click();
  await page.locator('.board .fact').filter({ hasText: b }).getByText('移出').click();
  await expect(item).toContainText('1 条当日来源');
  await button('时间线').click();
  await page.locator('.board .fact').filter({ hasText: b }).getByText('编辑').click();
  const editor = page.getByRole('textbox', { name: '记录内容' });
  await expect(editor).toContainText(b);
  await editor.fill(`${b}已确认`);
  await button('保存记录').click();
  await expect(page.getByText(`${b}已确认`, { exact: true })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.board .fact').filter({ hasText: `${b}已确认` })).toBeVisible();
});

test('整理失败可重试，加载更多后可用键盘定位时间线来源', async ({ page }) => {
  let failed = true;
  await page.route('**/api/work/list', async (route) => {
    if (failed)
      return route.fulfill({ status: 400, json: { message: '工作事项暂不可用' } });
    const { from } = route.request().postDataJSON();
    const items = Array.from({ length: 61 }, (_, index) => ({
      id: String(index),
      title: `排查 ${index}`,
      facts: [{ key: `n:${index}`, date: from, time: '10:00', text: `进展 ${index}`, hash: '', pid: '' }],
    }));
    return route.fulfill({ json: { items, editable: true, version: 'a'.repeat(64) } });
  });
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.goto('/');
  await expect(page.locator('.board [role=alert]')).toBeVisible();
  failed = false;
  await page.getByRole('button', { name: '重试', exact: true }).click();
  const heads = page.locator('.board .itemHead');
  await expect(heads).toHaveCount(60);
  const search = page.getByRole('button', { name: '搜索当日进展' });
  await search.click();
  const field = page.getByRole('searchbox', { name: '当日进展关键词' });
  await expect(field).toBeFocused();
  await field.fill('无此关键词');
  await expect(page.getByText('没有匹配的当日进展。')).toBeVisible();
  await field.press('Escape');
  await expect(search).toBeFocused();
  await search.click();
  await field.fill('排查 进展 60');
  await expect(page.locator('.board .timeline-row')).toHaveCount(1);
  await page.getByRole('button', { name: '查看事项' }).click();
  await expect(heads.last()).toBeFocused();
  await expect(heads.last()).toContainText('排查 60');
  await expect(field).toHaveCount(0);
  await search.click();
  await field.fill('进展 21');
  await field.press('Escape');
  await expect(heads).toHaveCount(61);
  await expect(heads.last()).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await expect(heads).toHaveCount(60);
  await page.getByRole('button', { name: /加载更多事项/ }).press('Enter');
  await expect(heads.last()).toBeFocused();
  await page.reload();
  await expect(heads).toHaveCount(60);
  await page.getByRole('button', { name: '时间线', exact: true }).click();
  await page.getByRole('button', { name: /加载更多进展/ }).press('Enter');
  const last = page.getByRole('button', { name: '查看事项', exact: true }).last();
  await expect(last).toBeFocused();
  await last.press('Enter');
  await expect(heads.last()).toContainText('排查 60');
  await expect(heads.last()).toBeFocused();
  await expect(heads.last()).toHaveAttribute('aria-expanded', 'true');
});

test('工作台按事项和时间线只显示一份记录，摘要可核对并编辑同一原文', async ({ page }) => {
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const date = (await pending).postDataJSON().from;
  const text = `核对支付渠道 ${randomUUID().slice(0, 8)}`;
  const saved = await page.request.post('/api/notes/save', {
    headers: { 'x-gitpulse': '1' },
    data: { id: '', pid: '', date, time: '13:00', category: '接口评审', text },
  });
  expect(saved.ok()).toBeTruthy();
  const id = (await saved.json()).id;
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.reload();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('按事项').click();
  await expect(page.locator('.board .itemHead').filter({ hasText: text })).toBeVisible();
  await expect(page.getByText(text, { exact: true })).toHaveCount(1);
  const summary = page.locator('.note-summary');
  await expect(summary).toContainText('接口评审');
  await button('时间线').click();
  const row = page.locator('.timeline-row').filter({ hasText: text });
  await expect(row).toBeVisible();
  expect((await row.textContent())?.split(text)).toHaveLength(2);
  await button('查看记录原文').click();
  const link = page.locator('a.note').filter({ hasText: text });
  await expect(link).toHaveAttribute('href', `/notes?edit=${id}`);
  await button('收起原文').click();
  await expect(link).toHaveCount(0);
  await button('提交动态').click();
  await expect(link).toBeVisible();
  await button('按事项').click();
  await expect(link).toHaveCount(0);
  await button('查看记录原文').click();
  await link.click();
  await expect(page.getByRole('textbox', { name: '记录内容' })).toContainText(text);
});

test('同分钟同标题的记录可核对正文并选对合并来源', async ({ page }) => {
  const seed = randomUUID().slice(0, 8);
  const title = `对账 ${seed}`;
  const target = `查账 ${seed}`;
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const date = (await pending).postDataJSON().from;
  for (const text of [target, `${title}\n交易成功`, `${title}\n交易失败`]) {
    const response = await page.request.post('/api/notes/save', {
      headers: { 'x-gitpulse': '1' },
      data: { id: '', pid: '', date, time: '10:11', category: '其他', text },
    });
    expect(response.ok()).toBeTruthy();
  }
  await page.reload();
  const head = page.locator('.board .itemHead').filter({ hasText: target });
  await head.click();
  await page.getByRole('button', { name: '合并', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').fill(seed);
  for (const text of ['交易失败', '交易成功']) {
    const row = dialog.locator('label').filter({ hasText: title }).filter({ hasText: text });
    await row.click();
    await expect(row.getByRole('checkbox')).toBeChecked();
    if (text === '交易失败')
      await row.click();
  }
  await page.getByRole('dialog').getByRole('button', { name: '保存', exact: true }).click();
  await expect(head).toContainText('2 条当日来源');
  await head.click();
  await expect(page.locator('.board .fact').filter({ hasText: '交易成功' })).toBeVisible();
  await expect(page.locator('.board .fact').filter({ hasText: '交易失败' })).toHaveCount(0);
});

test('跨搜索多选后一次命名合并，重载可整批撤销', async ({ page }) => {
  const seed = randomUUID().slice(0, 8);
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const date = (await pending).postDataJSON().from;
  for (const text of ['收银台', '核对签名', '联调结果']) {
    const response = await page.request.post('/api/notes/save', {
      headers: { 'x-gitpulse': '1' },
      data: { id: '', pid: '', date, time: '10:13', category: '其他', text: `${text} ${seed}` },
    });
    expect(response.ok()).toBeTruthy();
  }
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.reload();
  const heads = page.locator('.board .itemHead').filter({ hasText: seed });
  await heads.filter({ hasText: '收银台' }).click();
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('合并').click();
  const dialog = page.getByRole('dialog');
  for (const text of ['签名', '结果']) {
    await dialog.getByRole('searchbox').fill(`${seed} ${text}`);
    await dialog.getByRole('checkbox').click();
  }
  await button('核对已选').click();
  await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(2);
  await dialog.getByRole('checkbox').first().click();
  await dialog.getByRole('checkbox').click();
  await expect(dialog.getByRole('searchbox')).toBeVisible();
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeDisabled();
  await dialog.getByRole('searchbox').fill(seed);
  await dialog.getByRole('checkbox').first().click();
  await dialog.getByRole('checkbox').last().click();
  await dialog.getByRole('textbox', { name: '合并后名称' }).fill(`支付联调 ${seed}`);
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().height <= innerHeight)).toBe(true);
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(heads).toHaveCount(1);
  await expect(heads).toContainText('支付联调');
  await expect(heads).toContainText('3 条当日来源');
  await page.reload();
  await button('撤销整理').click();
  await expect(heads).toHaveCount(3);
});

test('可忽略关联建议，明确拒绝后跨重载保留，可撤销与采纳', async ({ page }) => {
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const date = (await pending).postDataJSON().from;
  const title = `核对账目${randomUUID().slice(0, 6)}`;
  for (const text of [`【${title}】核对首笔记录`, `${title}：第二笔未通过`]) {
    const response = await page.request.post('/api/notes/save', {
      headers: { 'x-gitpulse': '1' },
      data: { id: '', pid: '', date, time: '11:11', category: '其他', text },
    });
    expect(response.ok()).toBeTruthy();
  }
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.reload();
  const hints = page.locator('.board .suggestions');
  const heads = page.locator('.board .itemHead').filter({ hasText: title });
  await heads.first().click();
  await page.getByRole('button', { name: '合并', exact: true }).click();
  await expect(page.getByRole('dialog').locator('label').first()).toContainText('可能相关');
  await page.getByRole('dialog').getByText('取消', { exact: true }).click();
  await hints.locator('summary').click();
  await expect(hints).toContainText('第二笔未通过');
  await hints.locator('summary').click();
  await page.reload();
  await hints.locator('summary').click();
  await hints.getByText('不相关', { exact: true }).click();
  await expect(hints).toHaveCount(0);
  await page.reload();
  await expect(heads).toHaveCount(2);
  await expect(hints).toHaveCount(0);
  await page.getByText('撤销整理', { exact: true }).click();
  await hints.locator('summary').click();
  await hints.getByText('合并这两条').click();
  await expect(heads).toHaveCount(1);
  await expect(heads).toContainText('2 条当日来源');
  await page.reload();
  await expect(heads).toHaveCount(1);
  await expect(hints).toHaveCount(0);
});

test('AI 整理需主动发送，确认前可核对原文和单独选择建议', async ({ page }) => {
  const id = randomUUID();
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    data.config.provider = id;
    await route.fulfill({ response, json: data });
  });
  let calls = 0;
  const inputs = ['核对签名', '联调验签', '梳理文档'].map((text, i) => ({
    index: i + 1,
    text,
    project: i ? '服务端' : '客户端',
    kind: '记录',
  }));
  await page.route('**/api/ai/work/preview', route => route.fulfill({ json: { target: '模拟模型', inputs, localTitles: ['原始签名排查', '联调验签', '文档'], token: 'preview' } }));
  await page.route('**/api/ai/work/run', async (route) => {
    calls++;
    expect(route.request().postDataJSON().selected).toEqual([1, 2, 3]);
    await route.fulfill({ json: {
      token: 'result',
      proposals: [
        { sources: [1, 2], title: '签名联调', reason: '客户端与服务端核对签名' },
        { sources: [3], title: '整理文档', reason: '保留独立记录' },
      ],
    } });
  });
  let applied: number[] = [];
  await page.route('**/api/ai/work/apply', async (route) => {
    applied = route.request().postDataJSON().selected;
    await route.fulfill({ json: { ok: true } });
  });
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('AI 整理').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('模拟模型');
  await expect(button('发送并分析')).toBeDisabled();
  await button('全选').click();
  expect(calls).toBe(0);
  await button('发送并分析').click();
  await expect(dialog).toContainText('原始签名排查');
  await expect(dialog).toContainText('客户端与服务端核对签名');
  await expect(dialog).toContainText('联调验签');
  await expect(dialog).not.toContainText('原事项 · 联调验签');
  const outline = await page.locator('.workspace').evaluate(el => Number(getComputedStyle(el, '::after').zIndex));
  expect(outline).toBeLessThan(await dialog.evaluate(el => Number(getComputedStyle(el).zIndex)));
  await expect(button('应用所选建议')).toBeDisabled();
  await dialog.getByRole('checkbox', { name: '签名联调' }).click();
  await button('应用所选建议').click();
  await expect(dialog).toHaveCount(0);
  expect(applied).toEqual([0]);
  expect(calls).toBe(1);
});

test('上次活跃日分页与搜索覆盖其他事项和同事项的早期来源', async ({ page }) => {
  await page.route('**/api/work/list', async (route) => {
    const { from } = route.request().postDataJSON();
    const date = new Date(Date.parse(from) - 3 * 86400000).toISOString().slice(0, 10);
    const items = Array.from({ length: 10 }, (_, i) => {
      const fact = { key: String(i), date, pid: '', hash: '', time: `16:0${i}`, text: `检查订单 ${i}` };
      return { id: String(i), title: fact.text, facts: [fact], pinned: 0, finished: 0, earlier: false, plan: '', reason: '' };
    });
    items[0].facts.push({ ...items[0].facts[0], text: '早期异常待复核', key: 'old', time: '09:50' });
    await route.fulfill({ json: { items, lastFact: items[9].facts[0], version: 'sample', editable: true, suggestions: [] } });
  });
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.goto('/');
  const recall = page.locator('.recall');
  const rows = recall.locator('.fact');
  await expect(rows).toHaveCount(1);
  await recall.getByRole('button', { name: '再看 9 项同日进展' }).click();
  const input = recall.getByRole('searchbox');
  await expect(input).toBeFocused();
  await expect(rows).toHaveCount(6);
  await input.fill('09:50 异常');
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('早期异常待复核');
  await input.fill('没有此工作');
  await expect(recall).toContainText('没有匹配的上次工作');
  await input.press('Escape');
  await recall.getByRole('button', { name: /加载更多上次工作/ }).click();
  await expect(rows).toHaveCount(10);
  await expect(rows.nth(6)).toBeFocused();
  await rows.last().locator('summary').click();
  await expect(rows.last().getByText('早期异常待复核')).toBeVisible();
  expect(await recall.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('接续可筛出暂无进展和更早事项，恢复保留计划，当日事实不重不漏', async ({ page }) => {
  let restored = false;
  await page.route('**/api/work/change', async (route) => {
    const { action } = route.request().postDataJSON();
    expect(action).toEqual({ type: 'pin', id: '4', plan: '与财务确认' });
    restored = true;
    await route.fulfill({ json: {} });
  });
  await page.route('**/api/work/list', async (route) => {
    const { from } = route.request().postDataJSON();
    const items = Array.from({ length: 5 }, (_, i) => {
      const fact = { key: String(i), date: i < 3 ? from : '2024-01-01', pid: '', hash: '', time: '16:00', text: `订单核对 ${i}` };
      return { id: fact.key, title: fact.text, facts: [fact], pinned: 1, finished: 0, earlier: i === 4 && !restored, plan: i === 4 ? '与财务确认' : '', reason: '' };
    });
    if (restored)
      items.unshift(items.pop()!);
    await route.fulfill({ json: { items, version: 'sample', editable: true, suggestions: [] } });
  });
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.goto('/');
  const board = page.locator('.board');
  const pins = board.locator('.resume');
  const button = (name: string) => board.getByRole('button', { name, exact: true });
  await expect(pins).toHaveCount(3);
  await button('下次继续 · 5').click();
  await expect(pins).toHaveCount(0);
  await expect(board.locator('.entry')).toHaveCount(3);
  await button('今日暂无进展 2 项').click();
  await expect(pins).toHaveCount(2);
  await expect(board.locator('.itemHead')).toHaveCount(5);
  await button('更早的接续 1 项').click();
  await expect(pins).toHaveCount(1);
  await expect(pins).toContainText('与财务确认');
  await expect(board.locator('.entry')).toHaveCount(3);
  await button('恢复接续').click();
  await expect(pins).toHaveCount(3);
  await expect(pins.first()).toContainText('与财务确认');
  await expect(button('更早的接续 1 项')).toHaveCount(0);
  await button('展开全部接续').click();
  await expect(pins).toHaveCount(5);
  await button('返回默认接续').click();
  await expect(pins).toHaveCount(3);
  expect(await board.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});

test('未置顶事项缺失来源时可核对原文，不展示无法保存的整理操作', async ({ page }) => {
  await page.route('**/api/work/list', async (route) => {
    const { from } = route.request().postDataJSON();
    const fact = { key: 'note', date: from, pid: '', hash: '', time: '16:00', text: '核对可见记录' };
    const item = { id: 'partial', title: fact.text, facts: [fact], pinned: 0, finished: 0, incomplete: true, plan: '', reason: '' };
    await route.fulfill({ json: { items: [item], version: 'sample', editable: true, suggestions: [] } });
  });
  await page.goto('/');
  const entry = page.locator('.entry').filter({ hasText: '核对可见记录' });
  await entry.locator('.itemHead').click();
  await expect(entry).toContainText('部分来源不可见');
  await expect(entry.locator('.actions')).toHaveCount(0);
  await expect(entry.getByRole('link', { name: '编辑' })).toBeVisible();
});

test('只剩更早接续时可从折叠进入，来源不完整时提示原因', async ({ page }) => {
  await page.route('**/api/work/list', async (route) => {
    const fact = { key: 'old', date: '2024-01-01', pid: '', hash: '', time: '16:00', text: '复核旧版' };
    const item = { id: fact.key, title: fact.text, facts: [fact, { ...fact, key: 'older', time: '15:00' }], pinned: 1, finished: 0, earlier: true, incomplete: true, plan: '', reason: '' };
    await route.fulfill({ json: { items: [item], version: 'sample', editable: true, suggestions: [] } });
  });
  await page.goto('/');
  const section = page.getByRole('button', { name: '下次继续 · 1' });
  await expect(section).toHaveAttribute('aria-expanded', 'false');
  await section.click();
  await expect(section).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.resume')).toContainText('部分来源不可见');
  await page.locator('.resume .itemHead').click();
  await expect(page.locator('.resume').getByRole('button', { name: '移出' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '恢复接续' })).toHaveCount(0);
  await section.click();
  await expect(page.locator('.resume')).toHaveCount(0);
});

test('无建议时从搜索直接合并，筛选接续和命名项，改选名称并原地撤销', async ({ page }) => {
  const seed = randomUUID().slice(0, 8);
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const filter = (await pending).postDataJSON();
  const post = async (path: string, data: object) => {
    const res = await page.request.post(`/api/${path}`, { headers: { 'x-gitpulse': '1' }, data });
    expect(res.ok()).toBeTruthy();
    return res.json();
  };
  const names = ['收银台验签', '支付联调', '稍后核对', '普通记录'].map(t => t + seed);
  for (const [i, title] of names.entries()) {
    const note = await post('notes/save', { id: '', pid: '', date: filter.from, time: '10:11', category: '其他', text: `记录${i} ${seed}` });
    if (i === 3)
      continue;
    const { version } = await post('work/list', filter);
    const id = `n:${note.id}`;
    const action = i === 2 ? { type: 'pin', id, plan: title } : { type: 'rename', id, title };
    await post('work/change', { filter, version, action });
  }
  await page.setViewportSize({ width: 1000, height: 660 });
  await page.reload();
  const board = page.locator('.board');
  await board.getByRole('button', { name: '搜索当日进展' }).click();
  const search = board.getByRole('searchbox', { name: '当日进展关键词' });
  const term = `记录0 ${seed}`;
  await search.fill(term);
  const row = board.locator('.timeline-row');
  await expect(row).toHaveCount(1);
  const merge = row.getByRole('button', { name: '合并', exact: true });
  await merge.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: /已命名或接续/ }).click();
  await dialog.getByRole('searchbox').fill(seed);
  await expect(dialog.getByRole('checkbox')).toHaveCount(2);
  await expect(dialog.getByText(names[2], { exact: false })).toBeVisible();
  const target = dialog.getByRole('checkbox', { name: names[1] });
  await target.click();
  const pick = dialog.getByRole('combobox', { name: '沿用已有名称' });
  await expect(pick).toContainText(names[0]);
  await pick.click();
  await page.getByRole('option', { name: names[1] }).click();
  await target.click();
  await expect(pick).toHaveCount(0);
  await target.click();
  await expect(pick).toContainText(names[0]);
  await pick.click();
  await page.getByRole('option', { name: names[1] }).click();
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(row).toContainText(names[1]);
  await expect(search).toHaveValue(term);
  await expect(merge).toHaveCount(0);
  await board.getByRole('button', { name: '撤销整理' }).click();
  await expect(row).toContainText(names[0]);
  await expect(merge).toBeVisible();
});

test('从时间线合并跨日进展后重载与撤销都保留时间线，日报只含今日事实', async ({ page }) => {
  const seed = randomUUID().slice(0, 8);
  const pending = page.waitForRequest('**/api/work/list');
  await page.goto('/');
  const filter = (await pending).postDataJSON();
  const previous = new Date(Date.parse(filter.from) - 86400000).toISOString().slice(0, 10);
  const headers = { 'x-gitpulse': '1' };
  for (const [date, text] of [[previous, '旧记录'], [filter.from, '新记录']]) {
    const result = await page.request.post('/api/notes/save', {
      headers,
      data: { id: '', pid: '', date, time: '12:15', category: '其他', text: `${text}${seed}` },
    });
    expect(result.ok()).toBeTruthy();
  }
  await page.reload();
  const board = page.locator('.board');
  await board.getByRole('button', { name: '时间线', exact: true }).click();
  const row = board.locator('.timeline-row').filter({ hasText: seed });
  const merge = row.getByRole('button', { name: '合并', exact: true });
  await merge.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('searchbox').fill(seed);
  await dialog.getByRole('checkbox', { name: `旧记录${seed}` }).click();
  await expect(dialog).toContainText('包含历史来源');
  await dialog.getByRole('textbox', { name: '合并后名称' }).fill(`跨日名称${seed}`);
  await dialog.getByRole('button', { name: '保存', exact: true }).click();
  await expect(row).toContainText(`跨日名称${seed}`);
  await page.reload();
  await expect(row).toContainText(`跨日名称${seed}`);
  await expect(merge).toHaveCount(0);
  const report = await page.request.post('/api/reports/generate', { headers, data: { filter, kind: '日报', mode: '事项' } });
  expect(report.ok()).toBeTruthy();
  const { body } = await report.json();
  expect(body).toContain(`新记录${seed}`);
  expect(body).not.toContain(`旧记录${seed}`);
  expect(body).not.toContain(`跨日名称${seed}`);
  await board.getByRole('button', { name: '撤销整理' }).click();
  await expect(merge).toBeVisible();
  await expect(row).not.toContainText(`跨日名称${seed}`);
});
