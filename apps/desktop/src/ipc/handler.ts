import type { BrowserWindow, WebFrameMain } from 'electron';
import type { AppInfo } from './contract';

type Frame = Pick<WebFrameMain, 'url'>;
interface Contents {
  readonly mainFrame: Frame
}
interface Sender {
  readonly sender: Contents
  readonly senderFrame: Frame | null
}
type Target = Pick<
  BrowserWindow,
  'isDestroyed' | 'minimize' | 'isMaximized' | 'maximize' | 'unmaximize' | 'close'
> & {
  readonly webContents: Contents
};

// Bind to the intended window and a trusted entry URL supplied by main.
// Hash navigation is allowed, but a different document loses access.
export function createDesktopHandler(target: Target, entryUrl: string, info: AppInfo) {
  const entry = new URL(entryUrl);
  entry.hash = '';
  return (event: Sender, ...args: unknown[]) => {
    const frame = event.senderFrame;
    if (
      target.isDestroyed()
      || event.sender !== target.webContents
      || !frame
      || frame !== event.sender.mainFrame
      || frame.url.split('#')[0] !== entry.href
    ) {
      throw new Error('拒绝非受信窗口请求');
    }

    if (args.length !== 1)
      throw new Error('桌面命令参数无效');

    switch (args[0]) {
      case 'getAppInfo':
        return { version: info.version, platform: info.platform };
      case 'minimize':
        return target.minimize();
      case 'toggleMaximize':
        return target.isMaximized() ? target.unmaximize() : target.maximize();
      case 'close':
        return target.close();
      default:
        throw new Error('未知桌面命令');
    }
  };
}
