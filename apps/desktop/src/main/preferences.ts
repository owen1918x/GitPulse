import type { Preferences } from '../ipc/contract';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, globalShortcut } from 'electron';

export function parsePreferences(value: unknown): Preferences {
  if (
    !value
    || typeof value !== 'object'
    || Object.keys(value).length !== 2
    || !('quitOnClose' in value)
    || typeof value.quitOnClose !== 'boolean'
    || !('shortcut' in value)
    || typeof value.shortcut !== 'string'
    || (value.shortcut !== ''
      && !/^(?:(?:CommandOrControl|CmdOrCtrl|Ctrl|Control|Alt|Shift|Command|Meta)\+){1,3}(?:[a-z0-9]|F(?:1[0-2]|[1-9])|Space)$/i.test(
        value.shortcut,
      ))
  ) {
    throw new Error('快捷键格式无效，请使用 Ctrl+Shift+N 等组合键');
  }
  return { quitOnClose: value.quitOnClose, shortcut: value.shortcut };
}
export function preferences(testing: boolean, record: () => void) {
  const file = join(app.getPath('userData'), 'desktop.json');
  let current: Preferences = { quitOnClose: false, shortcut: 'CommandOrControl+Shift+N' };
  try {
    current = parsePreferences(JSON.parse(readFileSync(file, 'utf8')));
  }
  catch {}
  function register(shortcut: string) {
    if (!testing && shortcut && !globalShortcut.register(shortcut, record))
      throw new Error('快捷键已被占用，请尝试其他组合');
  }
  try {
    register(current.shortcut);
  }
  catch {
    current.shortcut = '';
  }
  return {
    get: () => ({ ...current }),
    configure(value: unknown) {
      const next = parsePreferences(value);
      const changed = next.shortcut !== current.shortcut;
      if (changed)
        register(next.shortcut);
      try {
        writeFileSync(`${file}.tmp`, JSON.stringify(next));
        renameSync(`${file}.tmp`, file);
      }
      catch {
        if (changed && next.shortcut && !testing)
          globalShortcut.unregister(next.shortcut);
        throw new Error('无法保存桌面偏好');
      }
      if (changed && current.shortcut && !testing)
        globalShortcut.unregister(current.shortcut);
      current = next;
    },
  };
}
