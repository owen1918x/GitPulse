import { expect, it } from 'vitest';
import { trayPosition } from '../../apps/desktop/src/main/tray-position';

it('托盘跟随点击所在显示器，支持负坐标、顶部和侧边任务栏', () => {
  const area = { x: -1600, y: 40, width: 1600, height: 860 };
  const icon = { x: -70, y: 5, width: 24, height: 24 };
  expect(trayPosition(area, icon, { x: -830, y: 785 }, 360, 430)).toEqual({ x: -370, y: 50 });
  expect(trayPosition(area, icon, { x: -60, y: 18 }, 360, 430)).toEqual({ x: -370, y: 50 });
  expect(trayPosition(area, { ...icon, width: 0 }, { x: -1608, y: 400 }, 360, 430)).toEqual({ x: -1590, y: 185 });
});

it('托盘图标无坐标或来自其他屏幕时回退到鼠标位置，面板保持在工作区内', () => {
  const area = { x: 1920, y: -400, width: 1200, height: 800 };
  for (const icon of [{ x: 0, y: 0, width: 0, height: 0 }, { x: 1600, y: 1040, width: 26, height: 26 }])
    expect(trayPosition(area, icon, { x: 2600, y: 412 }, 360, 430)).toEqual({ x: 2420, y: -40 });
});
