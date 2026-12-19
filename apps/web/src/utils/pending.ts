import type { Project, Report } from '@gitpulse/shared';

export function syncFailed(project: Project) {
  return project.enabled && !!project.error;
}

export function awaitingReview(report: Report) {
  return report.delivery === '待审核' && report.state !== '已归档';
}
