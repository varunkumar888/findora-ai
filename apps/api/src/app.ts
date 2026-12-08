import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import type { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from './config.js';
import { createAuthMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/errors.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createReportRouter } from './routes/reportRoutes.js';
import { createVerificationRouter } from './routes/verificationRoutes.js';
import { createNotificationRouter } from './routes/notificationRoutes.js';
import { createHandoverRouter } from './routes/handoverRoutes.js';
import { createModerationRouter } from './routes/moderationRoutes.js';
import { createMatchingRouter } from './routes/matchingRoutes.js';
import { InvestigationOrchestrator } from './orchestration/orchestrator.js';
import { measureDirectoryBytes } from './ops/backupRestore.js';

export function createApp(
  db: DatabaseSync,
  config: AppConfig,
  migrationVersion = 1,
  sharedOrchestrator?: InvestigationOrchestrator,
) {
  const app = express();
  const orchestrator = sharedOrchestrator ?? new InvestigationOrchestrator(db, config);
  const { attachSession, requireCsrf } = createAuthMiddleware(db, config);

  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(
    cors({
      origin: config.corsOrigins,
      credentials: true,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.use(attachSession);

  app.get('/api/health', (_req, res) => {
    try {
      const dbCheck = db.prepare('SELECT 1 AS alive').get() as { alive: number } | undefined;
      fs.mkdirSync(config.uploadStorageDir, { recursive: true });
      const activeRunsRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM investigation_runs
           WHERE state IN ('queued', 'validating', 'analyzing', 'retrieving_candidates', 'ranking', 'assembling_evidence')`,
        )
        .get() as { cnt: number };

      const failed24hRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM investigation_runs
           WHERE state = 'failed' AND created_at >= datetime('now', '-1 day')`,
        )
        .get() as { cnt: number };

      if (!dbCheck || dbCheck.alive !== 1) {
        res.status(503).json({ ok: false, db: 'unreachable', migrationVersion });
        return;
      }

      const databaseSizeBytes =
        config.databasePath !== ':memory:' && fs.existsSync(config.databasePath)
          ? fs.statSync(config.databasePath).size
          : 0;
      const uploadStorageBytes = measureDirectoryBytes(config.uploadStorageDir);

      res.json({
        ok: true,
        db: 'sqlite',
        migrationVersion,
        environment: config.nodeEnv,
        storageReady: true,
        activeInvestigations: activeRunsRow.cnt,
        failedInvestigationsLast24h: failed24hRow.cnt,
        databaseSizeBytes,
        uploadStorageBytes,
      });
    } catch {
      res.status(503).json({ ok: false, db: 'error', migrationVersion });
    }
  });

  // Enforce CSRF on all state-mutating API endpoints
  app.use('/api', requireCsrf);

  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api', createReportRouter(db, config, orchestrator));
  app.use('/api/verifications', createVerificationRouter(db, config));
  app.use('/api/notifications', createNotificationRouter(db, config));
  app.use('/api/handovers', createHandoverRouter(db, config));
  app.use('/api/moderation', createModerationRouter(db, config));
  app.use('/api', createMatchingRouter(db, config, orchestrator));

  if (config.serveWebDist && fs.existsSync(config.webDistDir)) {
    app.use(express.static(config.webDistDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(config.webDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
