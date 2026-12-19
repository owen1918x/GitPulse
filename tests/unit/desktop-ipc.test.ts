import { expect, it, vi } from 'vitest';
import { createDesktopBridge, desktopChannel, parseThemePayload } from '../../apps/desktop/src/ipc/contract';
import { createDesktopHandler } from '../../apps/desktop/src/ipc/handler';

const entry = 'file:///GitPulse/index.html';
function fixture() {
  const frame = { url: `${entry}#/reports` };
  const sender = { mainFrame: frame };
  const event = { sender, senderFrame: frame };
  const target = {
    webContents: sender,
    isDestroyed: vi.fn(() => false),
    minimize: vi.fn(),
    isMaximized: vi.fn(() => false),
    maximize: vi.fn(),
    unmaximize: vi.fn(),
    close: vi.fn(),
  };
  const info = { version: '0.1.0', platform: 'win32', privateValue: 'hidden' };
  const handle = createDesktopHandler(target, entry, info);
  const bridge = createDesktopBridge(async (channel, request) => {
    expect(channel).toBe(desktopChannel);
    return handle(event, request);
  });
  return { event, handle, target, bridge };
}

it('仅返回公开信息，窗口命令作用于指定窗口', async () => {
  const { bridge, target } = fixture();
  expect(await bridge.getAppInfo()).toEqual({ version: '0.1.0', platform: 'win32' });
  await bridge.windowCommand('minimize');
  await bridge.windowCommand('toggleMaximize');
  target.isMaximized.mockReturnValue(true);
  await bridge.windowCommand('toggleMaximize');
  await bridge.windowCommand('close');
  for (const action of [target.minimize, target.maximize, target.unmaximize, target.close])
    expect(action).toHaveBeenCalledOnce();
});

it('拒绝其他窗口、子框架、已导航或已销毁的窗口', () => {
  const { event, target, handle } = fixture();
  expect(() => handle({ ...event, sender: { ...event.sender } }, 'close')).toThrow();
  expect(() => handle({ ...event, senderFrame: { ...event.senderFrame } }, 'close')).toThrow();
  expect(() => handle({ ...event, senderFrame: null }, 'close')).toThrow();
  event.senderFrame.url = `${entry}.other`;
  expect(() => handle(event, 'close')).toThrow();
  event.senderFrame.url = entry;
  target.isDestroyed.mockReturnValue(true);
  expect(() => handle(event, 'close')).toThrow();
  expect(target.close).not.toHaveBeenCalled();
});

it('拒绝未授权命令、多余参数和无效响应', async () => {
  const { event, target, handle } = fixture();
  expect(() => handle(event, 'destroy')).toThrow();
  expect(() => handle(event, ['close'])).toThrow();
  expect(() => handle(event, 'close', 1)).toThrow();
  expect(target.close).not.toHaveBeenCalled();
  await expect(createDesktopBridge(async () => null).getAppInfo()).rejects.toThrow();
});

it('主题同步只接受已知字段与合法取值', () => {
  expect(parseThemePayload({ mode: 'dark' })).toEqual({ mode: 'dark', opaque: false, zoom: 1 });
  expect(parseThemePayload({ mode: 'system', opaque: true, zoom: 1.25 })).toEqual({ mode: 'system', opaque: true, zoom: 1.25 });
  for (const value of [null, 'dark', {}, { mode: 'blue' }, { mode: 'light', opaque: 'yes' }, { mode: 'light', zoom: 9 }, { mode: 'light', zoom: Number.NaN }, { mode: 'light', extra: 1 }])
    expect(() => parseThemePayload(value)).toThrow('无效主题参数');
});
