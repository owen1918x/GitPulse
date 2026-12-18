export function installerName(version: string, arch: string, platform: string) {
  return `GitPulse-Setup-${version}-${arch}${platform === 'darwin' ? '.dmg' : '.exe'}`;
}
