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
  rules: string
  refs: string[]
  kind: string
}
export interface EventLog { time: number, type: string, message: string }
export interface Task { id: string, name: string, message: string, paused: boolean }
export interface State {
  config: Config
  projects: Project[]
  notes: Note[]
  reports: Report[]
  logs: EventLog[]
  tasks: Task[]
  git: string
  agents: string[]
  keys: string[]
  backups: string[]
  desktop: boolean
}
