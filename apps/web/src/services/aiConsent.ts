import { confirm as confirmAction } from './dialog';

export function confirmDiffSharing(projectName: string) {
  return confirmAction(
    `深度输入范围下，「${projectName}」的代码差异会发送给所选 AI 服务。系统会过滤常见敏感文件，但不能保证识别所有敏感文本。`,
    '允许发送代码差异？',
    '允许发送',
  );
}
