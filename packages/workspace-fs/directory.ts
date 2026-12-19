import type { DirEntry, DirListingResponse } from '@gitpulse/shared';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { WORKSPACE_LIMITS } from '@gitpulse/shared';
import { resolveSafePath, WorkspaceFsError } from './path-guard';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export async function listDirectory(
  rootPath: string,
  dirInput = '',
  includeHidden = true,
): Promise<DirListingResponse> {
  const { absPath, relativePath } = await resolveSafePath(rootPath, dirInput, { mustExist: true });
  const info = await stat(absPath);
  if (!info.isDirectory())
    throw new WorkspaceFsError('NOT_DIRECTORY', 400, '目标路径不是目录');

  const rawEntries = await readdir(absPath, { withFileTypes: true });
  const entries: DirEntry[] = [];

  for (const dirent of rawEntries) {
    if (entries.length >= WORKSPACE_LIMITS.MAX_DIR_ENTRIES)
      break;
    const name = dirent.name;
    if (name.toLowerCase() === '.git')
      continue;
    if (!includeHidden && name.startsWith('.'))
      continue;

    const entryRel = relativePath ? `${relativePath}/${name}` : name;
    if (dirent.isDirectory()) {
      entries.push({ name, path: entryRel, type: 'directory' });
    }
    else if (dirent.isFile()) {
      let sizeBytes: number | undefined;
      let mtimeMs: number | undefined;
      try {
        const st = await stat(path.join(absPath, name));
        sizeBytes = st.size;
        mtimeMs = st.mtimeMs;
      }
      catch {}
      entries.push({ name, path: entryRel, type: 'file', sizeBytes, mtimeMs });
    }
    else if (dirent.isSymbolicLink()) {
      entries.push({ name, path: entryRel, type: 'symlink' });
    }
  }

  entries.sort((a, b) => {
    const aDir = a.type === 'directory' ? 0 : 1;
    const bDir = b.type === 'directory' ? 0 : 1;
    if (aDir !== bDir)
      return aDir - bDir;
    return collator.compare(a.name, b.name);
  });

  return { dir: relativePath, entries };
}
