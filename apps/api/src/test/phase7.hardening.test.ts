import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { Jimp } from 'jimp';
import { loadConfig } from '../config.js';
import { openDatabase, runMigrations } from '../db/database.js';
import { seedDemoDatabase } from '../db/seed.js';
import { createApp } from '../app.js';
import { InvestigationOrchestrator } from '../orchestration/orchestrator.js';
import { runEvaluationBenchmark } from '../eval/runEval.js';

const tempDirs: string[] = [];
const openDbs: Array<ReturnType<typeof openDatabase>> = [];

function createEnv() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'findora-phase7-'));
  tempDirs.push(dir);
  const dbPath = path.join(dir, 'test.sqlite');
  const uploadDir = path.join(dir, 'uploads');
  fs.mkdirSync(uploadDir, { recursive: true });

  const config = loadConfig({
    databasePath: dbPath,
    uploadStorageDir: uploadDir,
    cookieSecure: false,
    hmacSecret: 'phase7-hardening-secret-32chars-minimum!',
  });

  const db = openDatabase(dbPath);
  openDbs.push(db);
  const mig = runMigrations(db);
  seedDemoDatabase(db, config);
  const orchestrator = new InvestigationOrchestrator(db, config);
  const app = createApp(db, config, mig.currentVersion, orchestrator);
  return { dir, db, config, app, uploadDir };
}

afterEach(() => {
  while (openDbs.length > 0) {
    try {
      openDbs.pop()?.close();
    } catch {
      // ignore
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Phase 7 Security, Isolation, Health & Evaluation Hardening', () => {
  it('refuses production startup with missing or default HMAC secret and disables demo seeding by default in production', () => {
    expect(() =>
      loadConfig({
        nodeEnv: 'production',
        hmacSecret: 'dev-only-change-me-in-production-findora-hmac-key',
      }),
    ).toThrow(/SECURITY_CONFIG_ERROR/);

    expect(() =>
      loadConfig({
        nodeEnv: 'production',
        hmacSecret: 'too-short',
      }),
    ).toThrow(/SECURITY_CONFIG_ERROR/);

    expect(() =>
      loadConfig({
        nodeEnv: 'production',
        hmacSecret: 'a-strong-unique-production-hmac-secret-64-bytes-long-random',
        corsOrigins: [],
      }),
    ).toThrow(/CORS_ORIGIN/);

    const prodCfg = loadConfig({
      nodeEnv: 'production',
      hmacSecret: 'a-strong-unique-production-hmac-secret-64-bytes-long-random',
      corsOrigins: ['https://pilot.findora.example'],
    });
    expect(prodCfg.seedDemoData).toBe(false);
    expect(prodCfg.cookieSecure).toBe(true);
  });

  it('prevents real user reports from matching against seeded demo fixtures', async () => {
    const { app } = createEnv();
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({ email: 'maya.chen@campus.edu', password: 'FindoraStudent2026!' });
    expect(loginRes.status).toBe(200);

    // Create a real lost report identical in copy to RPT-DEMO-F901 (black over-ear headphones)
    const createRes = await agent
      .post('/api/reports/lost')
      .set('X-CSRF-Token', loginRes.body.csrfToken)
      .send({
        title: 'Black Over-Ear Wireless Headphones',
        category: 'audio',
        color: 'Black',
        brand: 'Sony',
        description:
          'Matte black over-ear wireless headphones with compass decal on left earcup.',
        campusZoneId: 'main-lib',
        locationDetail: '2F Reading Room',
        eventAt: '2026-12-08T14:15',
        privateCluePrompt: 'Last 4 digits?',
        privateClueAnswer: '9911',
        contactPreference: 'in_app_only',
        privacyAck: true,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.investigation.candidateMatches).toHaveLength(0);

    // Confirm /api/matches?includeDemo=false has zero matches (no demo cross-leak!)
    const realMatches = await request(app).get('/api/matches?includeDemo=false');
    expect(realMatches.status).toBe(200);
    expect(realMatches.body.matches).toHaveLength(0);
  });

  it('validates /api/health liveness and rejects corrupted/oversized image uploads without leaving orphaned files', async () => {
    const { db, app, uploadDir } = createEnv();

    const healthOk = await request(app).get('/api/health');
    expect(healthOk.status).toBe(200);
    expect(healthOk.body.ok).toBe(true);
    expect(healthOk.body.storageReady).toBe(true);
    expect(healthOk.body.migrationVersion).toBe(4);

    // Sign in and attempt corrupted JPEG header upload
    const agent = request.agent(app);
    const csrfRes = await agent.get('/api/auth/csrf');
    const loginRes = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfRes.body.csrfToken)
      .send({ email: 'maya.chen@campus.edu', password: 'FindoraStudent2026!' });

    const lost = await agent
      .post('/api/reports/lost')
      .set('X-CSRF-Token', loginRes.body.csrfToken)
      .send({
        title: 'Test Camera Strap',
        category: 'accessories',
        color: 'Black',
        description: 'Woven camera neck strap left near Science Commons bench.',
        campusZoneId: 'sci-commons',
        locationDetail: 'Bench',
        eventAt: '2026-12-08T12:00',
        privateCluePrompt: 'Knot color?',
        privateClueAnswer: 'ORANGE',
        contactPreference: 'in_app_only',
        privacyAck: true,
      });

    const badJpeg = await agent
      .post(`/api/reports/${lost.body.report.id}/images`)
      .set('X-CSRF-Token', loginRes.body.csrfToken)
      .attach('image', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 1, 2, 3, 4, 5, 6]), {
        filename: 'corrupt.jpg',
        contentType: 'image/jpeg',
      });
    expect(badJpeg.status).toBe(400);
    expect(badJpeg.body.error.code).toBe('MALFORMED_IMAGE');
    expect(fs.readdirSync(uploadDir)).toHaveLength(0);

    // Valid PNG upload succeeds and leaves exact 1 file
    const img = new Jimp({ width: 12, height: 12, color: 0x10b981ff });
    const pngBuf = await img.getBuffer('image/png');
    const goodUpload = await agent
      .post(`/api/reports/${lost.body.report.id}/images`)
      .set('X-CSRF-Token', loginRes.body.csrfToken)
      .attach('image', pngBuf, { filename: 'valid.png', contentType: 'image/png' });
    expect(goodUpload.status).toBe(201);
    expect(fs.readdirSync(uploadDir)).toHaveLength(1);

    // Simulate DB unavailability -> /api/health returns 503 cleanly
    db.close();
    const healthFail = await request(app).get('/api/health');
    expect(healthFail.status).toBe(503);
    expect(healthFail.body.ok).toBe(false);
  });

  it('computes expanded evaluation benchmark metrics with category and missing-modality breakdowns', async () => {
    const result = await runEvaluationBenchmark();
    expect(result.queryCount).toBe(18);
    expect(result.candidatePoolSize).toBe(18);
    expect(result.metrics.precisionAt1).toBeGreaterThanOrEqual(0.8);
    expect(result.metrics.recallAt3).toBeGreaterThanOrEqual(0.9);
    expect(result.metrics.falsePositiveRateAt60).toBeLessThanOrEqual(0.05);
    expect(Object.keys(result.byCategory).length).toBeGreaterThanOrEqual(6);
    expect(result.confidencePolicy.autoVerifyAllowed).toBe(false);
  });
});
