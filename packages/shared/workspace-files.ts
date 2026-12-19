import { z } from 'zod';

export const WORKSPACE_LIMITS = {
  MAX_TEXT_LOAD_BYTES: 20 * 1024 * 1024,
  READONLY_THRESHOLD_BYTES: 10 * 1024 * 1024,
  MAX_WRITE_BYTES: 10 * 1024 * 1024,
  BINARY_SNIFF_BYTES: 8 * 1024,
  MAX_DIFF_BYTES: 4 * 1024 * 1024,
  MAX_SEARCH_RESULTS: 200,
  MAX_DIR_ENTRIES: 5000,
  MAX_RAW_MEDIA_BYTES: 25 * 1024 * 1024,
} as const;

export interface DirEntry {
  name: string
  path: string
  type: 'file' | 'directory' | 'symlink'
  sizeBytes?: number
  mtimeMs?: number
}

export interface DirListingResponse {
  dir: string
  entries: DirEntry[]
}

export interface SearchFileHit {
  path: string
  score: number
}

export interface FileSearchResponse {
  query: string
  mode: 'fuzzy' | 'glob'
  entries: SearchFileHit[]
  truncated: boolean
}

export interface TextFilePayload {
  path: string
  content: string
  sizeBytes: number
  mtimeMs: number
  readonly: boolean
  hasUtf8Bom: boolean
  eol: 'lf' | 'crlf'
  isBinary: false
}

export interface BinaryFileMetadata {
  path: string
  sizeBytes: number
  mtimeMs: number
  mimeType: string
  isBinary: true
}

export type FileContentResponse = TextFilePayload | BinaryFileMetadata;

export const saveFileSchema = z.object({
  path: z.string().min(1).max(1000),
  content: z.string(),
  expectedMtimeMs: z.number().optional(),
  eol: z.enum(['lf', 'crlf']).optional(),
  hasUtf8Bom: z.boolean().optional(),
  force: z.boolean().optional(),
}).refine(req => req.force || req.expectedMtimeMs !== undefined, {
  message: '缺少文件版本，请重新打开文件后再保存',
  path: ['expectedMtimeMs'],
});

export type SaveFileRequest = z.infer<typeof saveFileSchema>;

export interface SaveFileResponse {
  path: string
  sizeBytes: number
  mtimeMs: number
}

export interface SaveFileConflictResponse {
  code: 'EXTERNAL_CONFLICT'
  message: string
  diskSnapshot: TextFilePayload
}

export const diffComparisonSourceSchema = z.enum(['unstaged', 'staged', 'uncommitted', 'branch', 'commit']);
export type DiffComparisonSource = z.infer<typeof diffComparisonSourceSchema>;

export interface DiffComparisonTarget {
  source: DiffComparisonSource
  baseBranch?: string
  commitSha?: string
}

export type FileChangeKind = 'added' | 'modified' | 'deleted' | 'renamed' | 'untracked' | 'unmerged';

export interface ChangedFileEntry {
  path: string
  previousPath?: string
  changeKind: FileChangeKind
  additions: number
  deletions: number
  isBinary: boolean
}

export interface DiffSummaryResponse {
  target: DiffComparisonTarget
  files: ChangedFileEntry[]
  totalAdditions: number
  totalDeletions: number
  truncated: boolean
}

export interface FileDiffResponse {
  path: string
  previousPath?: string
  changeKind: FileChangeKind | 'unchanged'
  isBinary: boolean
  diffTooLarge?: boolean
  oldContent: string | null
  newContent: string | null
}

export interface DiffCommitItem {
  sha: string
  shortSha: string
  subject: string
  author: string
  date: string
}

export interface DiffRefsResponse {
  currentBranch: string
  defaultBaseBranch: string
  branches: string[]
  recentCommits: DiffCommitItem[]
}

export interface BlameRange {
  startLine: number
  endLine: number
  sha: string
  shortSha: string
  author: string
  authorEmail: string
  authorTime: number
  summary: string
  uncommitted: boolean
}

export interface BlameResponse {
  status: 'success' | 'untracked' | 'too-large' | 'timeout'
  ranges: BlameRange[]
}
