import type { Snapshot } from './index';

export const message = (r: Snapshot) => [r.body, r.manual].filter(Boolean).join('\n\n');
export async function exportFile(r: Snapshot, format: string) {
  if (format === 'docx') {
    const { Document, HeadingLevel, Packer, Paragraph } = await import('docx');
    const children = message(r)
      .split('\n')
      .map(
        line =>
          new Paragraph({
            text: line.replace(/^#{1,2} /, ''),
            heading: line.startsWith('# ')
              ? HeadingLevel.HEADING_1
              : line.startsWith('## ')
                ? HeadingLevel.HEADING_2
                : undefined,
          }),
      );
    return {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      buffer: await Packer.toBuffer(new Document({ sections: [{ children }] })),
    };
  }
  if (format === 'xlsx') {
    const { default: ExcelJS } = await import('exceljs');
    const workbook = new ExcelJS.Workbook();
    const totals = workbook.addWorksheet('统计汇总');
    totals.addRow([
      '项目',
      '提交次数',
      '总变更行数',
      '新增行',
      '删除行',
      '净增行',
      '文件数',
      '累计文件变更次数',
      '数据状态',
    ]);
    if (r.status === '不可用') {
      totals.addRow(['统计数据不可用']);
    }
    else {
      for (const [name, m] of [...(r.projectStats ?? []), ['合计', r.metrics] as const]) {
        totals.addRow([
          name,
          m.count,
          m.add + m.del,
          m.add,
          m.del,
          m.add - m.del,
          m.files,
          m.touches,
          r.status,
        ]);
      }
    }
    const details = workbook.addWorksheet('提交明细');
    details.addRow(['日期', '项目', '作者', '提交哈希', '提交说明', '新增行', '删除行', '文件数']);
    for (const row of r.details || []) details.addRow(row);
    for (const sheet of workbook.worksheets) {
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.columns.forEach(
        (c, i) =>
          (c.width
            = sheet === details && i === 4 ? 60 : sheet === details && i === 3 ? 45 : i === 0 ? 25 : 18),
      );
      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF117560' } };
    }
    return {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    };
  }
  return { type: 'text/markdown; charset=utf-8', buffer: Buffer.from(message(r)) };
}
