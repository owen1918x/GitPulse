export function basename(path: string) {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function dirname(path: string) {
  const idx = path.lastIndexOf('/');
  return idx < 0 ? '' : path.slice(0, idx);
}

export function isExternalHref(href: string) {
  return /^(?:https?:\/\/|data:image\/)/i.test(href);
}

function decode(value: string) {
  return value.replace(/(?:%[\da-f]{2})+/gi, (seq) => {
    try {
      return decodeURIComponent(seq);
    }
    catch {
      return seq;
    }
  });
}

/** Returns a project-relative POSIX path, or null when the href is not a file inside the project. */
export function resolveProjectPath(fromFile: string | undefined, href: string): string | null {
  const target = decode(href.split('#')[0].split('?')[0].trim()).replaceAll('\\', '/');
  if (!target || target.startsWith('//') || target.includes('\0') || /^[a-z][a-z\d+.-]*:/i.test(target))
    return null;
  const combined = target.startsWith('/') ? target : `${fromFile ? dirname(fromFile) : ''}/${target}`;
  const parts: string[] = [];
  for (const seg of combined.split('/')) {
    if (!seg || seg === '.')
      continue;
    if (seg === '..') {
      if (!parts.length)
        return null;
      parts.pop();
    }
    else {
      parts.push(seg);
    }
  }
  return parts.length ? parts.join('/') : null;
}
