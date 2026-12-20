export interface FrontmatterEntry {
  key: string
  value: string | string[]
}

export interface ParsedFrontmatter {
  body: string
  entries: FrontmatterEntry[]
  rawLength: number
}

const escapes: Record<string, string> = { n: '\n', r: '\r', t: '\t' };

function unescapeQuoted(raw: string): string {
  if (raw.startsWith('\'') && raw.endsWith('\''))
    return raw.slice(1, -1).replaceAll('\'\'', '\'');
  if (raw.startsWith('"') && raw.endsWith('"')) {
    return raw.slice(1, -1).replace(/\\(x[\da-f]{2}|u[\da-f]{4}|.)/gi, (_, code: string) => {
      if (code.length === 1)
        return escapes[code] ?? code;
      const num = Number.parseInt(code.slice(1), 16);
      return num <= 0x10FFFF ? String.fromCodePoint(num) : code;
    });
  }
  return raw;
}

function parseScalar(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.startsWith('{') || /^[>|][+-]?$/.test(value))
    return null;
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith('\'') && value.endsWith('\'')))
    return unescapeQuoted(value);
  return value;
}

function parseInlineArray(raw: string): string[] | null {
  const inner = raw.trim();
  if (!inner.startsWith('[') || !inner.endsWith(']'))
    return null;
  const parts = inner.slice(1, -1).split(',').map(s => parseScalar(s)).filter((x): x is string => !!x);
  return parts.length ? parts : null;
}

export function parseFrontmatter(input: string): ParsedFrontmatter | null {
  const firstBreak = input.indexOf('\n');
  if (firstBreak === -1)
    return null;
  const firstLine = input.slice(0, firstBreak).trim();
  if (!/^-{3,}$/.test(firstLine))
    return null;

  let cursor = firstBreak + 1;
  while (cursor < input.length) {
    const nextBreak = input.indexOf('\n', cursor);
    const lineEnd = nextBreak === -1 ? input.length : nextBreak;
    const line = input.slice(cursor, lineEnd).trim();
    if (/^-{3,}$/.test(line)) {
      const yamlBlock = input.slice(firstBreak + 1, cursor);
      const bodyStart = nextBreak === -1 ? input.length : nextBreak + 1;
      const lines = yamlBlock.split(/\r?\n/);
      const entries: FrontmatterEntry[] = [];
      let i = 0;
      while (i < lines.length) {
        const row = lines[i++];
        if (!row || /^[ \t]/.test(row))
          continue;
        const colon = row.indexOf(':');
        if (colon <= 0)
          continue;
        const key = row.slice(0, colon).trim();
        if (!key || /^[#-]/.test(key))
          continue;
        const rest = row.slice(colon + 1).trim();
        if (!rest) {
          const items: string[] = [];
          while (i < lines.length) {
            const trimmed = lines[i].trimStart();
            if (!trimmed.startsWith('- ') && !trimmed.startsWith('-\t'))
              break;
            const scalar = parseScalar(trimmed.slice(1));
            if (scalar)
              items.push(scalar);
            i++;
          }
          if (items.length)
            entries.push({ key, value: items });
        }
        else if (rest.startsWith('[')) {
          const arr = parseInlineArray(rest);
          if (arr)
            entries.push({ key, value: arr });
        }
        else {
          const scalar = parseScalar(rest);
          if (scalar !== null)
            entries.push({ key, value: scalar });
        }
      }
      if (!entries.length)
        return null;
      return {
        body: input.slice(bodyStart),
        entries,
        rawLength: bodyStart,
      };
    }
    if (nextBreak === -1)
      break;
    cursor = nextBreak + 1;
  }
  return null;
}

/** Strip Markdown syntax into a clean single-line summary for Dashboard / previews. */
export function stripMarkdownToPlain(input: string): string {
  const fm = parseFrontmatter(input);
  const body = fm ? fm.body : input;
  const spans: string[] = [];
  return body
    .replace(/```[\s\S]*?```/g, ' [代码] ')
    .replace(/`([^`]+)`/g, (_, code: string) => `\0${spans.push(code) - 1}\0`)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+\[[ x]\]\s+/gim, '')
    .replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|~~)(?!\s)(.+?)(?<!\s)\1/g, '$2')
    .replace(/\b__(?![\s_])(.+?)(?<![\s_])__\b/g, '$1')
    .replace(/(?<![\w*])\*(?![\s*])(.+?)(?<![\s*])\*(?![\w*])/g, '$1')
    .replace(/\b_(?![\s_])(.+?)(?<![\s_])_\b/g, '$1')
    .replace(/\s+/g, ' ')
    .replace(/\0(\d+)\0/g, (_, index: string) => spans[Number(index)])
    .trim();
}
