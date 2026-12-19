import type { DiffComparisonTarget, Project } from '@gitpulse/shared';
import type { FastifyInstance, FastifyReply } from 'fastify';
import type { Context } from '../../config/context';
import { getDiffRefs, getDiffSummary, getFileBlame, getFileDiff } from '@gitpulse/git-engine';
import { diffComparisonSourceSchema, saveFileSchema } from '@gitpulse/shared';
import {
  listDirectory,
  readRawMediaFile,
  readWorkspaceFile,
  resolveSafePath,
  searchWorkspaceFiles,
  WorkspaceFsError,
  writeWorkspaceFile,
} from '@gitpulse/workspace-fs';
import { z } from 'zod';

const paramsSchema = z.object({
  projectId: z.string().min(1).max(120),
});

const treeQuerySchema = z.object({
  dir: z.string().max(1000).optional().default(''),
  includeHidden: z.enum(['true', 'false']).optional(),
});

const searchQuerySchema = z.object({
  q: z.string().max(200).optional().default(''),
  mode: z.enum(['auto', 'fuzzy', 'glob']).optional().default('auto'),
  limit: z.coerce.number().int().min(1).max(200).optional().default(200),
});

const pathSchema = z.object({
  path: z.string().min(1).max(1000),
});

const diffTargetSchema = z.object({
  source: diffComparisonSourceSchema.optional().default('uncommitted'),
  baseBranch: z.string().max(200).regex(/^(?!-)(?!.*\.\.)[\w./@^~-]+$/).optional(),
  commitSha: z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/).optional(),
}).transform(({ source, baseBranch, commitSha }): DiffComparisonTarget => ({ source, baseBranch, commitSha }));

function handleWorkspaceError(error: unknown, reply: FastifyReply) {
  if (error instanceof WorkspaceFsError) {
    return reply.code(error.statusCode).send({
      code: error.code,
      message: error.message,
      ...(error.details ?? {}),
    });
  }
  throw error;
}

export function registerWorkspace(app: FastifyInstance, { store, desktop }: Context) {
  function requireProjectRoot(projectId: string): string {
    const project = store.get<Project>('project', projectId);
    if (!project || project.removed)
      throw new WorkspaceFsError('PROJECT_NOT_FOUND', 404, '项目不存在或已移除，请先恢复后再打开项目文件');
    return project.path;
  }

  app.get('/api/projects/:projectId/workspace/files/tree', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const { dir, includeHidden } = treeQuerySchema.parse(req.query);
      const root = requireProjectRoot(projectId);
      return await listDirectory(root, dir, includeHidden !== 'false');
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.get('/api/projects/:projectId/workspace/files/search', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const { q, mode, limit } = searchQuerySchema.parse(req.query);
      const root = requireProjectRoot(projectId);
      return await searchWorkspaceFiles(root, q, mode, limit);
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.get('/api/projects/:projectId/workspace/files/content', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const { path } = pathSchema.parse(req.query);
      const root = requireProjectRoot(projectId);
      return await readWorkspaceFile(root, path);
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.put(
    '/api/projects/:projectId/workspace/files/content',
    { bodyLimit: 12 * 1024 * 1024 },
    async (req, reply) => {
      try {
        const { projectId } = paramsSchema.parse(req.params);
        const body = saveFileSchema.parse(req.body);
        const root = requireProjectRoot(projectId);
        return await writeWorkspaceFile(root, body);
      }
      catch (err) {
        return handleWorkspaceError(err, reply);
      }
    },
  );

  app.get('/api/projects/:projectId/workspace/files/raw', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const { path } = pathSchema.parse(req.query);
      const root = requireProjectRoot(projectId);
      const media = await readRawMediaFile(root, path);
      reply.header('content-type', media.mimeType);
      reply.header('cache-control', 'no-store');
      if (media.isSvg)
        reply.header('content-security-policy', 'sandbox');
      return reply.send(media.bytes);
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.post('/api/projects/:projectId/workspace/files/reveal', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const { path } = pathSchema.parse(req.body);
      const root = requireProjectRoot(projectId);
      if (!desktop?.reveal)
        throw new WorkspaceFsError('DESKTOP_ONLY', 400, '请在桌面客户端中使用该操作');
      const { absPath } = await resolveSafePath(root, path);
      await desktop.reveal(absPath);
      return { ok: true };
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.get('/api/projects/:projectId/workspace/files/blame', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const { path } = pathSchema.parse(req.query);
      const root = requireProjectRoot(projectId);
      const { relativePath } = await resolveSafePath(root, path);
      return await getFileBlame(root, relativePath);
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.get('/api/projects/:projectId/workspace/diff/refs', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const root = requireProjectRoot(projectId);
      return await getDiffRefs(root);
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.get('/api/projects/:projectId/workspace/diff/summary', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const target = diffTargetSchema.parse(req.query);
      return await getDiffSummary(requireProjectRoot(projectId), target);
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });

  app.get('/api/projects/:projectId/workspace/diff/file', async (req, reply) => {
    try {
      const { projectId } = paramsSchema.parse(req.params);
      const { path } = pathSchema.parse(req.query);
      const target = diffTargetSchema.parse(req.query);
      const root = requireProjectRoot(projectId);
      const { relativePath } = await resolveSafePath(root, path, { mustExist: false });
      return await getFileDiff(root, relativePath, target);
    }
    catch (err) {
      return handleWorkspaceError(err, reply);
    }
  });
}
