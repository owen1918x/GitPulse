import type { Project } from '@gitpulse/shared';

import { projectOptionsFor } from '@/utils/projectOptions';

export const noteCategories = ['开发', '评审', '调研', '会议', '文档', '问题排查', '协作', '其他'];

export function noteProjects(projects: Project[]) {
  return projectOptionsFor(projects, '不关联项目');
}
