import type { Config } from './config';
import type { Project } from './project';
import type { Filter, Metrics } from './statistics';

export interface Note {
  id: string
  date: string
  time: string
  pid: string
  category: string
  text: string
}
export interface Report {
  id: string
  series: string
  version: number
  title: string
  body: string
  manual: string
  time: number
  state: string
  delivery: string
  target: string
  filter: Filter
  metrics: Metrics
  warnings: string[]
  status: string
  fingerprint?: string
  rules: string
  refs: string[]
  projectSources?: { id: string, name: string, count: number }[]
  kind: string
}
export interface EventLog { time: number, type: string, message: string }
export function needsAttention(log: EventLog) {
  return /失败|降级|异常|结果待核实/.test(log.type)
    || /失败|降级|结果待核实/.test(log.message)
    || (log.type === 'Slack' && log.message.includes('发送中断'));
}

export type CallPurpose = '报告生成' | 'AI 润色' | '示例试运行' | '真实数据试运行' | '模板调整' | '风格提炼' | '连接测试';
/** One model call as shown in AI 管理; prompts and responses are never kept here. */
export interface AiCall {
  id: string
  time: number
  purpose: CallPurpose
  service: string
  model: string
  ms: number
  ok: boolean
  tokens?: number
  error?: string
  /** Groups the calls made while generating one report until `report` is known. */
  job?: string
  report?: string
}
export interface Task { id: string, name: string, message: string, paused: boolean }
export interface State {
  config: Config
  projects: Project[]
  removedProjects?: Project[]
  pastProjects?: { id: string, name: string }[]
  notes: Note[]
  reports: Report[]
  logs: EventLog[]
  aiCalls: AiCall[]
  tasks: Task[]
  git: string
  agents: string[]
  keys: string[]
  backups: string[]
  desktop: boolean
}
