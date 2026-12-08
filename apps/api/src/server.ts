import { loadConfig } from './config.js';
import { openDatabase, runMigrations } from './db/database.js';
import { runSeedInvestigations, seedDemoDatabase } from './db/seed.js';
import { InvestigationOrchestrator } from './orchestration/orchestrator.js';
import { defaultLogger } from './logging/logger.js';
import { createApp } from './app.js';

async function main() {
  const config = loadConfig();
  const db = openDatabase(config.databasePath);
  const { currentVersion } = runMigrations(db);

  if (config.seedDemoData) {
    seedDemoDatabase(db, config);
    await runSeedInvestigations(db, config);
  } else {
    defaultLogger.info('DEMO_SEED_SKIPPED', {
      metadata: { nodeEnv: config.nodeEnv, seedDemoData: false },
    });
  }

  const orchestrator = new InvestigationOrchestrator(db, config);
  const recovery = await orchestrator.recoverInterruptedInvestigations();
  if (recovery.recoveredIds.length > 0 || recovery.failedIds.length > 0) {
    defaultLogger.info('STARTUP_RECOVERY_COMPLETE', {
      metadata: {
        recoveredCount: recovery.recoveredIds.length,
        failedCount: recovery.failedIds.length,
      },
    });
  }

  const app = createApp(db, config, currentVersion, orchestrator);

  const server = app.listen(config.port, () => {
    defaultLogger.info('SERVER_STARTED', {
      metadata: {
        port: config.port,
        nodeEnv: config.nodeEnv,
        migrationVersion: currentVersion,
        seedDemoData: config.seedDemoData,
      },
    });
    console.log(
      `Findora AI API listening on http://localhost:${config.port} (SQLite v${currentVersion}, env=${config.nodeEnv})`,
    );
  });

  const shutdown = (signalName: string) => {
    defaultLogger.info('SERVER_SHUTDOWN_STARTED', { metadata: { signal: signalName } });
    server.close(() => {
      db.close();
      defaultLogger.info('SERVER_SHUTDOWN_COMPLETE');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void main();
