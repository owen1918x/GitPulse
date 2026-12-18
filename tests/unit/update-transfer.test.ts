import { expect, it, vi } from 'vitest';
import { readUpdate, releaseNotes } from '../../apps/desktop/src/main/update-transfer';

it('按字节累计进度，节流中间通知并保留校验通知', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(0);
  try {
    const chunks = new ReadableStream({
      start(controller) {
        for (let i = 0; i < 4; i++)
          controller.enqueue(Uint8Array.of(i));
        controller.close();
      },
    });
    const response = new Response(chunks, { headers: { 'Content-Length': '4' } });
    const notify = vi.fn();
    now.mockReturnValueOnce(0).mockReturnValueOnce(1).mockReturnValue(101);
    const data = await readUpdate(response, 4, notify);
    expect([...data]).toEqual([0, 1, 2, 3]);
    expect(notify.mock.calls.flat()).toEqual([
      { phase: 'downloading', received: 0, total: 4 },
      { phase: 'downloading', received: 2, total: 4 },
      { phase: 'verifying', received: 4, total: 4 },
    ]);
  }
  finally {
    now.mockRestore();
  }
});

it('没有长度时不伪造总数，拒绝过大、截断和空响应', async () => {
  const notify = vi.fn();
  await readUpdate(new Response('abc'), 3, notify);
  expect(notify.mock.calls[0][0].total).toBeUndefined();
  await expect(readUpdate(new Response('abcd'), 3)).rejects.toThrow('超出限制');
  const short = new Response('a', { headers: { 'Content-Length': '2' } });
  await expect(readUpdate(short, 3)).rejects.toThrow('不完整');
  await expect(readUpdate(new Response(''), 3)).rejects.toThrow('不完整');
});

it('仅显示指定正式版的更新段落，旧版、超限和 API 故障不影响更新', async () => {
  const body = '## 版本更新\r\n\r\n- 新功能\r\n\r\n## 安装与更新\r\n安装说明';
  const data = { tag_name: 'v1.0.1', body };
  const request = vi.fn(async () => Response.json(data));
  expect(await releaseNotes('1.0.1', request)).toBe('- 新功能');
  expect(request).toHaveBeenCalledWith('https://api.github.com/repos/owen1918x/GitPulse/releases/tags/v1.0.1', expect.objectContaining({ credentials: 'omit', redirect: 'error' }));
  expect(await releaseNotes('1.0.0', request)).toBe('');
  expect(await releaseNotes('1.0.1', async () => Response.json({ ...data, prerelease: true }))).toBe('');
  data.body = '旧版安装提示';
  expect(await releaseNotes('1.0.1', request)).toBe('');
  data.body = body + 'x'.repeat(131072);
  expect(await releaseNotes('1.0.1', request)).toBe('');
  expect(await releaseNotes('1.0.1', async () => Promise.reject(new Error('timeout')))).toBe('');
});
