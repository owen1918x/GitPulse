import {
  PanelsTopLeft,
  ChartNoAxesCombined,
  FolderGit2,
  Users,
  NotebookPen,
  Files,
  BrainCircuit,
  ListChecks,
  Settings,
  Layers3,
  Command,
  Box,
  Hexagon,
  Globe2,
  Smartphone,
  Database,
  Component,
} from 'lucide-vue-next';
export const nav = [
  ['工作台', PanelsTopLeft],
  ['项目管理', FolderGit2],
  ['统计分析', ChartNoAxesCombined],
  ['人员管理', Users],
  ['工作记录', NotebookPen],
  ['工作报告', Files],
  ['AI 管理', BrainCircuit],
  ['任务中心', ListChecks],
  ['系统设置', Settings],
];
export const projects = [
  ['k2-project-app', 'K2', Layers3, 'develop', 'TypeScript', '2 分钟前'],
  ['release-server-web', '发布平台', Box, 'main', 'Vue', '8 分钟前'],
  ['sync-app-h5-svip', '会员业务', Smartphone, 'feature/svip', 'Vue', '12 分钟前'],
  ['git-statistics', '个人项目', Command, 'main', 'TypeScript', '28 分钟前'],
  ['release-server-api', '发布平台', Database, 'develop', 'Go', '1 小时前'],
  ['k2-components', 'K2', Component, 'main', 'TypeScript', '昨天'],
  ['sync-admin-web', '会员业务', Globe2, 'main', 'Vue', '昨天'],
  ['infra-scripts', '个人项目', Hexagon, 'master', 'Python', '12 月 12 日'],
].map(([name, group, icon, branch, lang, time], id) => ({
  id,
  name,
  group,
  icon,
  branch,
  lang,
  time,
}));
const raw = [
  [0, '优化会话列表的增量加载逻辑', 'feat', 168, 42, '17:42', '4cd8af1'],
  [1, '修复发布审批状态未及时更新的问题', 'fix', 64, 21, '16:58', 'c91b2da'],
  [2, '新增会员权益详情页与领取入口', 'feat', 244, 18, '16:21', '2da1fe6'],
  [0, '拆分消息气泡与引用内容组件', 'refactor', 195, 132, '15:06', '8af31d2'],
  [3, '增加多仓库提交去重测试', 'test', 94, 12, '14:33', '02c89a1'],
  [0, '修正未读消息计数的边界条件', 'fix', 25, 7, '13:45', '6b51fa2'],
  [1, '补充部署环境筛选条件', 'feat', 101, 16, '11:32', 'e8da429'],
  [3, '补充统计口径说明', 'docs', 32, 8, '10:16', 'ade730b'],
  [0, '缓存最近访问的频道', 'perf', 67, 23, '09:38', '026ef71'],
  [2, '调整权益列表间距', 'style', 31, 18, '09:12', 'd20a8ae'],
  [1, '调整分支选择器的空状态', 'fix', 40, 14, '16:50', 'a920bf3'],
  [4, '保存流水线执行日志', 'feat', 148, 40, '14:19', '85ef21d'],
  [5, '更新组件类型声明', 'fix', 72, 24, '11:52', '29b2a6e'],
  [6, '调整分页参数', 'fix', 19, 5, '11:21', 'db179e3'],
  [7, '补充缓存清理脚本', 'chore', 34, 16, '09:20', 'c72ad49'],
];
export const authors = ['Owen', '林晓', '周远'];
export const items = [];
for (let i = 0; i < 366; i++) {
  const date = new Date(Date.UTC(2026, 11, 18 - i));
  const day = date.toISOString().slice(0, 10);
  const volume = [
    13, 9, 14, 7, 11, 4, 0, 6, 10, 6, 12, 8, 2, 0, 11, 5, 8, 13, 9, 1, 0, 3, 7, 9, 8, 6, 2, 0, 4,
    10,
  ][i % 30];
  for (let j = 0; j < volume; j++) {
    const [id, subject, type, a, d, time, hash] = raw[i ? (j + i * 7) % 15 : j];
    const factor = i ? 0.26 + ((i * 19 + j * 23) % 47) / 38 : 1;
    const person =
      authors[i ? (j % 5 === 2 ? 1 : j % 6 === 3 ? 2 : 0) : j < 10 ? 0 : j < 12 ? 1 : 2];
    const add = Math.round(factor * a),
      del = Math.round(factor * d);
    items.push({
      id: i ? (id + i) % 8 : id,
      day,
      i,
      subject,
      type,
      time,
      hash: i ? (parseInt(hash, 16) + i * 50239).toString(16).slice(-7) : hash,
      person,
      add,
      del,
      lines: add + del,
    });
  }
}
export const sum = (list, key = 'lines') => list.reduce((s, r) => s + r[key], 0);
export const dateAt = i => new Date(Date.UTC(2026, 11, 18 - i)).toISOString().slice(0, 10);
