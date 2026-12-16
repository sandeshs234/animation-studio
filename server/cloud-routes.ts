import { Router, Response } from 'express';
import { AuthRequest, requireAuth } from '../src/middleware/auth.js';
import {
  createCloudWorkspaceForUid,
  deleteCloudWorkspaceForUid,
  getOrCreateUser,
  listCloudWorkspacesForUid,
} from '../src/db/users.js';

export function createCloudRouter(): Router {
  const router = Router();

  router.get('/me', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const profile = await getOrCreateUser(user.uid, user.email ?? '', user.name ?? undefined);
      res.json({ user: profile });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to load authenticated Cloud SQL user profile.',
      });
    }
  });

  router.get('/workspaces', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      await getOrCreateUser(user.uid, user.email ?? '', user.name ?? undefined);
      const workspaces = await listCloudWorkspacesForUid(user.uid);
      res.json({ workspaces });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to fetch Cloud SQL workspaces.',
      });
    }
  });

  router.post('/workspaces', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const title = String(req.body?.title || '').trim();
      const category = String(req.body?.category || 'production-brief').trim().slice(0, 64);
      const content = String(req.body?.content || '').trim();
      const metadataJson =
        typeof req.body?.metadataJson === 'string'
          ? req.body.metadataJson
          : JSON.stringify(req.body?.metadata || {});

      if (!title || title.length > 200) {
        res.status(400).json({ error: 'Workspace title is required (max 200 characters).' });
        return;
      }

      const workspace = await createCloudWorkspaceForUid(
        user.uid,
        user.email ?? '',
        user.name ?? undefined,
        {
          title,
          category,
          content,
          metadataJson,
        }
      );
      res.status(201).json({ workspace });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create Cloud SQL workspace record.',
      });
    }
  });

  router.delete('/workspaces/:id', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
      }
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        res.status(400).json({ error: 'Invalid workspace ID.' });
        return;
      }
      const deleted = await deleteCloudWorkspaceForUid(user.uid, id);
      if (!deleted) {
        res.status(404).json({ error: 'Workspace record not found for current user.' });
        return;
      }
      res.json({ deleted: true, id });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to delete Cloud SQL workspace record.',
      });
    }
  });

  return router;
}
