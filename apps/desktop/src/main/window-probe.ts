import type { BrowserWindow } from 'electron';
import type { createWindows } from './windows';
import { setTimeout as wait } from 'node:timers/promises';

async function until(win: BrowserWindow, expression: string, failure: string) {
  const limit = Date.now() + 5000;
  do {
    if (await win.webContents.executeJavaScript(expression))
      return;
    await wait(80);
  } while (Date.now() < limit);
  throw new Error(failure);
}

// Only invoked by --smoke-test in an isolated fixture profile. All scripts are constants.
export async function verifyWindows(windows: ReturnType<typeof createWindows>) {
  const selectors = { main: 'main h1', quick: '.quick-note textarea', tray: '.tray-panel' };
  for (const role of ['main', 'quick', 'tray'] as const) {
    const win = await windows.open(role, false);
    if (win.isVisible())
      throw new Error('冒烟测试窗口意外显示');
    await until(
      win,
      `Boolean(document.querySelector('${selectors[role]}'))`,
      `桌面窗口未完成渲染 ${role}`,
    );
    const ok = await win.webContents.executeJavaScript(`(async()=>{
    const api=window.gitpulseDesktop
    const main=location.search===''
    if(!api||window.require||window.process||window.ipcRenderer||!(await api.getAppInfo()).version)return false
    if(Boolean(api.configure)!==main||Boolean(api.onNavigate)!==main)return false
    if(Boolean(api.updateNotes)!==main||Boolean(api.onUpdateProgress)!==main)return false
    if(main)api.onUpdateProgress("probe",()=>{})()
    const rejected=async call=>{try{await call();return false}catch{return true}}
    if(!await rejected(()=>api.windowCommand('invalid')))return false
    if(!await rejected(()=>api.open('invalid')))return false
    if(main&&!await rejected(()=>api.configure({quitOnClose:'false',shortcut:''})))return false
    if(!main&&!await rejected(()=>api.windowCommand('minimize')))return false
    const res=await fetch('/api/state',{method:'POST',headers:{'x-gitpulse':'1','content-type':'application/json'},body:'{}'})
    if(!res.ok)return false
    return new Promise(resolve=>{
     const es=new EventSource('/api/events')
     const end=ok=>{es.close();resolve(ok)}
     es.onmessage=()=>end(true)
     es.onerror=()=>end(false)
     setTimeout(()=>end(false),3000)
    })
  })()`);
    if (!ok)
      throw new Error(`窗口桥接、权限边界或事件流异常 ${role}`);
  }
  const main = await windows.open('main', false);
  const quick = await windows.open('quick', false);
  const tray = await windows.open('tray', false);
  const closed = new Promise<void>(resolve => quick.once('close', () => resolve()));
  await quick.webContents.executeJavaScript(`(()=>{
  const field=document.querySelector('.quick-note textarea')
  field.value='GitPulse smoke note'
  field.dispatchEvent(new Event('input',{bubbles:true}))
 })()`);
  await until(
    quick,
    'document.querySelector(\'.quick-note [type=submit]\')?.disabled===false',
    '快速记录未响应输入',
  );
  await quick.webContents.executeJavaScript(`(()=>{
  const field=document.querySelector('.quick-note textarea')
  field.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))
 })()`);
  await until(
    main,
    `[...document.querySelectorAll('main .note')].some(el=>el.textContent.includes('GitPulse smoke note'))`,
    '快速记录未同步至工作台',
  );
  await Promise.race([
    closed,
    wait(2000).then(() => {
      throw new Error('快速记录保存后窗口未关闭');
    }),
  ]);
  if (quick.isDestroyed() || quick.isVisible() || quick !== (await windows.open('quick', false)))
    throw new Error('快速记录窗口未被复用');
  await tray.webContents.executeJavaScript('window.gitpulseDesktop.open(\'reports\')');
  await until(
    main,
    'location.pathname===\'/reports\'&&document.querySelector(\'main h1\')?.textContent.includes(\'工作报告\')',
    '托盘未切换到工作报告',
  );
  await main.webContents.executeJavaScript('window.gitpulseDesktop.windowCommand(\'close\')');
  if (main.isDestroyed() || main.isVisible() || main !== (await windows.open('main', false)))
    throw new Error('关闭后主窗口未保留');
  return {
    windows: Object.keys(selectors),
    ipcGuards: true,
    quickNote: true,
    trayNavigation: true,
    hiddenWindowReuse: true,
  };
}
