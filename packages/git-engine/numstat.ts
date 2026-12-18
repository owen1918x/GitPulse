import type { Commit } from '@gitpulse/shared';

export const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

// -z keeps tabs, newlines and Unicode in file names intact. A numstat item
// begins with a count or dash, so it cannot collide with the marker.
export function parseStats(raw: string) {
  const data = raw.split('\0');
  const commits: Commit[] = [];
  let current: Commit | undefined;
  for (let i = 0; i < data.length; i++) {
    const token = data[i].replace(/^\r?\n/, '');
    if (!token)
      continue;
    if (token === 'GITPULSE') {
      const [hash, ts, author, email, subject, parents] = data.slice(i + 1, i + 7);
      i += 6;
      if (!oid.test(hash) || !Number.isFinite(+ts))
        throw new Error('提交格式异常');
      current = {
        hash,
        ts: +ts,
        author,
        email: email.trim().toLowerCase(),
        subject,
        merge: parents.includes(' '),
        files: [],
        patch: '',
      };
      commits.push(current);
    }
    else {
      const file = token.match(/^(\d+|-)\t(\d+|-)\t([\s\S]*)$/);
      if (!file || !current)
        throw new Error('Git 文件变更格式异常');
      // -z emits old and new names as separate tokens for a rename.
      const path = file[3] || data[(i += 2)];
      if (!path)
        throw new Error('Git 文件名缺失');
      current.files.push({
        path,
        add: +file[1] || 0,
        del: +file[2] || 0,
        binary: file[1] === '-',
      });
    }
  }
  return commits;
}
