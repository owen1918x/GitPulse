import { expect, test } from '@playwright/test';

test('空库备份，恢复前预览，恢复后原有记录回滚', async ({ request }) => {
  const post = async (path: string, data: unknown = {}) => {
    const r = await request.post(`/api/${path}`, { headers: { 'x-gitpulse': '1' }, data });
    expect(r.ok(), await r.text()).toBeTruthy();
    return r.json();
  };
  const state = await post('state');
  const { file } = await post('maintenance', { action: 'backup' });
  await post('notes/save', {
    id: '',
    date: '2026-12-17',
    time: '10:20',
    category: '测试',
    text: '只用于恢复验证',
    pid: '',
  });
  const preview = await post('maintenance', { action: 'preview', name: file });
  expect(Array.isArray(preview)).toBeTruthy();
  expect((await post('state')).notes.length).toBe(state.notes.length + 1);
  await post('maintenance', { action: 'restore', name: file });
  const after = await post('state');
  expect(after.notes).toEqual(state.notes);
  expect(after.config.slack).toBe(false);
  expect(after.config.auto).toBe(false);
});
