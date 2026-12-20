export const formatCount = (n: number) => n.toLocaleString('en-US');

export function formatLineCount(n: number, sign: '+' | '−' | '') {
  return n === 0 ? '0' : sign + formatCount(n);
}
