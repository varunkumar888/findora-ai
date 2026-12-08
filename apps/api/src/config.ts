import path from 'node:path';

export const DEV_DEFAULT_HMAC_SECRET = 'dev-only-change-me-in-production-findora-hmac-key';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  corsOrigins: string[];
  databasePath: string;
  uploadStorageDir: string;
  cookieSecure: boolean;
  hmacSecret: string;
  sessionTtlMs: number;
  seedDemoData: boolean;
  trustProxy: boolean;
  serveWebDist: boolean;
  webDistDir: string;
}

export function loadConfig(overrides?: Partial<AppConfig>): AppConfig {
  const rootDir = path.resolve(process.cwd(), '../..');
  const defaultDb = path.resolve(rootDir, 'data/findora.sqlite');
  const defaultUploads = path.resolve(rootDir, 'storage/uploads');
  const defaultWebDist = path.resolve(rootDir, 'apps/web/dist');
  const nodeEnv = overrides?.nodeEnv ?? process.env.NODE_ENV ?? 'development';

  const resolvedHmac =
    overrides?.hmacSecret ?? process.env.APP_HMAC_SECRET ?? DEV_DEFAULT_HMAC_SECRET;

  if (
    nodeEnv === 'production' &&
    (!resolvedHmac || resolvedHmac === DEV_DEFAULT_HMAC_SECRET || resolvedHmac.length < 32)
  ) {
    throw new Error(
      'SECURITY_CONFIG_ERROR: APP_HMAC_SECRET must be set to at least 32 non-default characters when NODE_ENV=production.',
    );
  }

  const seedDemoData =
    overrides?.seedDemoData ??
    (process.env.SEED_DEMO_DATA !== undefined
      ? process.env.SEED_DEMO_DATA === 'true'
      : nodeEnv !== 'production');

  const trustProxy = overrides?.trustProxy ?? process.env.TRUST_PROXY === 'true';

  const cookieSecure =
    overrides?.cookieSecure ??
    (process.env.COOKIE_SECURE !== undefined
      ? process.env.COOKIE_SECURE === 'true'
      : nodeEnv === 'production');

  const rawUploadDir = process.env.UPLOAD_STORAGE_DIR ?? process.env.UPLOAD_DIR;

  const rawCors =
    overrides?.corsOrigins !== undefined
      ? overrides.corsOrigins.join(',')
      : process.env.CORS_ORIGIN;

  const corsOrigins =
    overrides?.corsOrigins ??
    (rawCors ?? (nodeEnv === 'production' ? '' : 'http://localhost:5173'))
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  if (nodeEnv === 'production' && corsOrigins.length === 0) {
    throw new Error(
      'SECURITY_CONFIG_ERROR: CORS_ORIGIN must include at least one approved frontend origin in production.',
    );
  }

  return {
    port: Number(process.env.PORT ?? 3001),
    nodeEnv,
    corsOrigins,
    databasePath: process.env.DATABASE_PATH
      ? path.resolve(process.env.DATABASE_PATH)
      : defaultDb,
    uploadStorageDir: rawUploadDir ? path.resolve(rawUploadDir) : defaultUploads,
    cookieSecure,
    hmacSecret: resolvedHmac,
    sessionTtlMs: 7 * 24 * 60 * 60 * 1000, // 7 days
    seedDemoData,
    trustProxy,
    serveWebDist: overrides?.serveWebDist ?? process.env.SERVE_WEB_DIST === 'true',
    webDistDir: process.env.WEB_DIST_DIR ? path.resolve(process.env.WEB_DIST_DIR) : defaultWebDist,
    ...overrides,
  };
}
