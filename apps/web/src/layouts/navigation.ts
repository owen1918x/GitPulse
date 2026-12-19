import {
  Bot,
  ChartNoAxesColumn,
  Clock3,
  FileCode2,
  Files,
  FolderGit2,
  House,
  NotebookPen,
  Settings,
  Users,
} from 'lucide-vue-next';

export const groups = [
  {
    label: '工作空间',
    links: [
      ['/', House, '工作台'],
      ['/projects', FolderGit2, '项目管理'],
      ['/files', FileCode2, '项目文件'],
      ['/analytics', ChartNoAxesColumn, '统计分析'],
      ['/people', Users, '人员管理'],
    ],
  },
  {
    label: '个人工作',
    links: [
      ['/notes', NotebookPen, '工作记录'],
      ['/reports', Files, '工作报告'],
    ],
  },
  {
    label: '自动化',
    links: [
      ['/ai', Bot, 'AI 管理'],
      ['/tasks', Clock3, '任务中心'],
    ],
  },
  { label: '', links: [['/settings', Settings, '系统设置']] },
] as const;
