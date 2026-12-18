// Match only the fixed entry points and single-level Vite outputs in app.asar.
export function webAsset(path: string) {
  if (path === '/' || path === '/index.html')
    return { name: 'index.html', type: 'text/html; charset=utf-8' };
  if (path === '/mark.svg')
    return { name: 'mark.svg', type: 'image/svg+xml' };
  if (/^\/assets\/[\w-][\w.-]*\.(?:js|css)$/.test(path))
    return { name: path.slice(1), type: path.endsWith('.js') ? 'text/javascript' : 'text/css' };
}
