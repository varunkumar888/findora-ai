import crypto from 'node:crypto';
import { Router } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { loginSchema, passwordResetSchema, signupSchema } from '@findora/shared';
import type { AppConfig } from '../config.js';
import {
  PREAUTH_CSRF_COOKIE,
  SESSION_COOKIE_NAME,
  createAuthMiddleware,
  signPreAuthCsrf,
} from '../middleware/auth.js';
import { ApiError } from '../middleware/errors.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import {
  generateRandomToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../security/crypto.js';
import { writeAuditLog } from '../services/auditService.js';

const resetConfirmSchema = z.object({
  token: z.string().min(16),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

export function createAuthRouter(db: DatabaseSync, config: AppConfig) {
  const router = Router();
  const { requireAuth } = createAuthMiddleware(db, config);
  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30, keyPrefix: 'auth' });

  const cookieBase = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: config.cookieSecure,
    path: '/',
  };

  function issueSession(userId: string) {
    const sessionId = `SES-${crypto.randomUUID()}`;
    const rawToken = generateRandomToken(32);
    const csrfToken = generateRandomToken(24);
    const expiresAt = new Date(Date.now() + config.sessionTtlMs).toISOString();

    db.prepare(
      `INSERT INTO auth_sessions (id, user_id, token_hash, csrf_token, expires_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(sessionId, userId, sha256Hex(rawToken), csrfToken, expiresAt);

    return { rawToken, csrfToken, expiresAt };
  }

  router.get('/csrf', (req, res) => {
    if (req.authSession) {
      res.json({ csrfToken: req.authSession.csrfToken });
      return;
    }
    const token = generateRandomToken(24);
    res.cookie(PREAUTH_CSRF_COOKIE, signPreAuthCsrf(token, config.hmacSecret), {
      ...cookieBase,
      maxAge: 60 * 60 * 1000,
    });
    res.json({ csrfToken: token });
  });

  router.post('/signup', authLimiter, (req, res) => {
    const parsed = signupSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const existing = db
      .prepare('SELECT id FROM users WHERE lower(email) = ?')
      .get(normalizedEmail);
    if (existing) {
      throw new ApiError(409, 'EMAIL_EXISTS', 'An account with this email already exists.');
    }

    const userId = `USR-${crypto.randomUUID()}`;
    const passwordHash = hashPassword(parsed.password);

    db.prepare(
      `INSERT INTO users (id, email, password_hash, full_name, role, campus_id)
       VALUES (?, ?, ?, ?, 'student', ?)`,
    ).run(userId, normalizedEmail, passwordHash, parsed.fullName, parsed.campusId);

    const { rawToken, csrfToken } = issueSession(userId);
    writeAuditLog(db, {
      actorId: userId,
      actorRole: 'student',
      action: 'USER_SIGNUP',
      resourceType: 'user',
      resourceId: userId,
      ipAddress: req.ip,
    });

    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      ...cookieBase,
      maxAge: config.sessionTtlMs,
    });
    res.status(201).json({
      user: {
        id: userId,
        email: normalizedEmail,
        fullName: parsed.fullName,
        role: 'student',
        campusId: parsed.campusId,
      },
      csrfToken,
    });
  });

  router.post('/login', authLimiter, (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const normalizedEmail = parsed.email.toLowerCase();

    const row = db
      .prepare(
        `SELECT id, email, password_hash, full_name, role, campus_id
         FROM users WHERE lower(email) = ? AND deleted_at IS NULL`,
      )
      .get(normalizedEmail) as
      | {
          id: string;
          email: string;
          password_hash: string;
          full_name: string;
          role: 'student' | 'moderator';
          campus_id: string;
        }
      | undefined;

    if (!row || !verifyPassword(parsed.password, row.password_hash)) {
      writeAuditLog(db, {
        actorId: row?.id ?? null,
        actorRole: row?.role ?? 'anonymous',
        action: 'LOGIN_FAILED',
        resourceType: 'auth',
        resourceId: normalizedEmail,
        ipAddress: req.ip,
      });
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
    }

    const { rawToken, csrfToken } = issueSession(row.id);
    writeAuditLog(db, {
      actorId: row.id,
      actorRole: row.role,
      action: 'USER_LOGIN',
      resourceType: 'user',
      resourceId: row.id,
      ipAddress: req.ip,
    });

    res.cookie(SESSION_COOKIE_NAME, rawToken, {
      ...cookieBase,
      maxAge: config.sessionTtlMs,
    });
    res.json({
      user: {
        id: row.id,
        email: row.email,
        fullName: row.full_name,
        role: row.role,
        campusId: row.campus_id,
      },
      csrfToken,
    });
  });

  router.post('/logout', requireAuth, (req, res) => {
    db.prepare("UPDATE auth_sessions SET revoked_at = datetime('now') WHERE id = ?").run(
      req.authSession!.sessionId,
    );
    writeAuditLog(db, {
      actorId: req.authUser!.id,
      actorRole: req.authUser!.role,
      action: 'USER_LOGOUT',
      resourceType: 'session',
      resourceId: req.authSession!.sessionId,
      ipAddress: req.ip,
    });
    res.clearCookie(SESSION_COOKIE_NAME, cookieBase);
    res.json({ ok: true });
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({
      user: req.authUser,
      csrfToken: req.authSession!.csrfToken,
    });
  });

  router.post('/password-reset/request', authLimiter, (req, res) => {
    const parsed = passwordResetSchema.parse(req.body);
    const user = db
      .prepare('SELECT id FROM users WHERE lower(email) = ? AND deleted_at IS NULL')
      .get(parsed.email.toLowerCase()) as { id: string } | undefined;

    if (user) {
      const rawToken = generateRandomToken(24);
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      db.prepare(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at)
         VALUES (?, ?, ?, ?)`,
      ).run(`RST-${crypto.randomUUID()}`, user.id, sha256Hex(rawToken), expiresAt);
    }

    res.status(202).json({
      ok: true,
      message: 'If an account matches that email, password reset instructions have been staged.',
    });
  });

  router.post('/password-reset/confirm', authLimiter, (req, res) => {
    const parsed = resetConfirmSchema.parse(req.body);
    const row = db
      .prepare(
        `SELECT id, user_id, expires_at, used_at
         FROM password_reset_tokens
         WHERE token_hash = ?`,
      )
      .get(sha256Hex(parsed.token)) as
      | { id: string; user_id: string; expires_at: string; used_at: string | null }
      | undefined;

    if (!row || row.used_at || Date.parse(row.expires_at) <= Date.now()) {
      throw new ApiError(400, 'INVALID_RESET_TOKEN', 'Reset token is invalid or expired.');
    }

    db.exec('BEGIN;');
    try {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
        hashPassword(parsed.newPassword),
        row.user_id,
      );
      db.prepare("UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?").run(
        row.id,
      );
      db.prepare("UPDATE auth_sessions SET revoked_at = datetime('now') WHERE user_id = ?").run(
        row.user_id,
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    res.json({ ok: true });
  });

  return router;
}
