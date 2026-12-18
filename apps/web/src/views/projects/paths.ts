export function pathKey(path: string) {
  const key = path.replaceAll('\\', '/').replace(/\/+$/, '');
  return /^[A-Z]:/i.test(key) || key.startsWith('//') ? key.toLowerCase() : key;
}
export function under(path: string, dir: string) {
  return pathKey(path) === pathKey(dir) || pathKey(path).startsWith(`${pathKey(dir)}/`);
}
