const assetTypes: Record<string, string> = {
  js: 'text/javascript',
  css: 'text/css',
  woff2: 'font/woff2',
  woff: 'font/woff',
  ttf: 'font/ttf',
};

// Match only the fixed entry points and single-level Vite outputs in app.asar.
export function webAsset(path: string) {
  if (path === '/' || path === '/index.html')
    return { name: 'index.html', type: 'text/html; charset=utf-8' };
  if (path === '/mark.svg')
    return { name: 'mark.svg', type: 'image/svg+xml' };
  const match = /^\/assets\/[\w-][\w.-]*\.([a-z0-9]+)$/i.exec(path);
  if (match) {
    const type = assetTypes[match[1].toLowerCase()];
    if (type)
      return { name: path.slice(1), type };
  }
}
