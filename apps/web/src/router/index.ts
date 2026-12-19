import type { RouteComponent } from 'vue-router';
import { createRouter, createWebHistory } from 'vue-router';

function route(
  path: string,
  title: string,
  component: () => Promise<RouteComponent>,
  statistics?: 'dashboard' | 'analytics',
) {
  return {
    path,
    meta: { title, statistics },
    component,
  };
}
const router = createRouter({
  history: createWebHistory(),
  routes: [
    route('/', '工作台', () => import('@/views/dashboard/index.vue'), 'dashboard'),
    route('/analytics', '统计分析', () => import('@/views/analytics/index.vue'), 'analytics'),
    route('/projects', '项目管理', () => import('@/views/projects/index.vue')),
    route('/files', '项目文件', () => import('@/views/workspace/index.vue')),
    route('/people', '人员管理', () => import('@/views/people/index.vue')),
    route('/notes', '工作记录', () => import('@/views/notes/index.vue')),
    route('/reports', '工作报告', () => import('@/views/reports/index.vue')),
    route('/ai', 'AI 管理', () => import('@/views/ai/index.vue')),
    route('/tasks', '任务中心', () => import('@/views/tasks/index.vue')),
    route('/settings', '系统设置', () => import('@/views/settings/index.vue')),
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
});
export default router;
