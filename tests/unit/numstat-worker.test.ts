import { expect, it } from 'vitest';
import { parseStats } from '../../packages/git-engine/numstat';
import { parseBatch } from '../../packages/git-engine/parse-batch';

const header = [
  'GITPULSE',
  'a'.repeat(40),
  '100',
  'Tester',
  'test@example.invalid',
  '测试',
  '',
  '',
].join('\0');
const payload = `${header}1\t3\t\0old\0含制表符\t和换行\n.ts\0-\t-\t图.png\0`;
const bulk = `2\t0\t${'x'.repeat(150)}\0`.repeat(7000);
it('大型索引批次在后台解析，保留重命名、二进制以及特殊路径', async () => {
  const small = await parseBatch(payload);
  expect(small).toEqual(parseStats(payload));
  const [record] = await parseBatch(payload + bulk);
  expect(record.files).toHaveLength(7002);
  expect(record.files.slice(0, 2)).toEqual(small[0].files);
  expect(record.files[0].path).toBe('含制表符\t和换行\n.ts');
  expect(record.files[1].binary).toBe(true);
});
it('后台解析失败不提交半批结果，不泄露内容，后续任务仍正常', async () => {
  await expect(parseBatch(`${header + bulk}private text`)).rejects.toThrow(
    /^Git 文件变更格式异常$/,
  );
  expect((await parseBatch(header + bulk))[0].files).toHaveLength(7000);
});
