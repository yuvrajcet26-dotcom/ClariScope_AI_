import type { NextFunction, Request, Response } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { verifyJwt } from '../security/crypto.js';

export interface AuthenticatedUser {
  id: string;
  username: string;
  fullName: string;
  email: string | null;
  emailVerified: boolean;
  accountType: 'personal' | 'organization' | 'team';
  officialRole: string | null;
  isOfficialTeam: boolean;
  rbacLevel: string;
  permissions: string[];
  organizationId: string | null;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

export function extractBearerUser(db: DatabaseSync, req: Request): AuthenticatedUser | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyJwt(token, 'access');
  if (!payload) return null;

  const session = db
    .prepare('SELECT id, revoked_at, expires_at FROM sessions WHERE id = ? AND user_id = ?')
    .get(payload.sessionId, payload.sub) as
    | { id: string; revoked_at: string | null; expires_at: string }
    | undefined;
  if (!session || session.revoked_at || new Date(session.expires_at).getTime() <= Date.now()) {
    return null;
  }

  const user = db
    .prepare('SELECT * FROM users WHERE id = ? AND status = ?')
    .get(payload.sub, 'active') as Record<string, unknown> | undefined;
  if (!user || Number(user.token_version) !== payload.tokenVersion) {
    return null;
  }

  return {
    id: String(user.id),
    username: String(user.username),
    fullName: String(user.full_name),
    email: user.email ? String(user.email) : null,
    emailVerified: Boolean(user.email_verified),
    accountType: user.account_type as 'personal' | 'organization' | 'team',
    officialRole: user.official_role ? String(user.official_role) : null,
    isOfficialTeam: Boolean(user.is_official_team),
    rbacLevel: String(user.rbac_level),
    permissions: JSON.parse(String(user.permissions_json || '[]')),
    organizationId: user.organization_id ? String(user.organization_id) : null,
    sessionId: session.id,
  };
}

export function requireAuth(db: DatabaseSync) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = extractBearerUser(db, req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    req.authUser = user;
    next();
  };
}

export function requireOfficialTeam(permission?: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = req.authUser;
    if (!user || !user.isOfficialTeam || !user.officialRole) {
      res.status(403).json({
        error: 'Access denied. Admin Center is restricted to verified official ClariScope AI team members.',
      });
      return;
    }
    if (
      permission &&
      !user.permissions.includes('*') &&
      !user.permissions.includes(permission)
    ) {
      res.status(403).json({
        error: `Missing required permission (${permission}) for role ${user.officialRole}.`,
      });
      return;
    }
    next();
  };
}

export function canAccessProject(user: AuthenticatedUser, project: Record<string, unknown>): boolean {
  if (project.owner_user_id === user.id) return true;
  if (
    user.organizationId &&
    project.organization_id &&
    user.organizationId === project.organization_id
  ) {
    return true;
  }
  // Strict organization isolation: official team members cannot view private client projects unless owned by org-clariscope-official
  return false;
}
