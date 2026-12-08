const SENSITIVE_KEY_PATTERN =
  /password|token|secret|apikey|api_key|cookie|clue|answer|email|authorization/i;

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(value);
}

export interface LogEntry {
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  event: string;
  investigationId?: string;
  stageKey?: string;
  metadata?: Record<string, unknown>;
}

export class StructuredLogger {
  private readonly sink: (entry: LogEntry) => void;

  constructor(sink?: (entry: LogEntry) => void) {
    this.sink =
      sink ??
      ((entry) => {
        if (process.env.NODE_ENV === 'test') return;
        const line = JSON.stringify(entry);
        if (entry.level === 'error') console.error(line);
        else if (entry.level === 'warn') console.warn(line);
        else console.log(line);
      });
  }

  log(
    level: LogEntry['level'],
    event: string,
    ctx?: {
      investigationId?: string;
      stageKey?: string;
      metadata?: Record<string, unknown>;
    },
  ) {
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      event,
      ...(ctx?.investigationId ? { investigationId: ctx.investigationId } : {}),
      ...(ctx?.stageKey ? { stageKey: ctx.stageKey } : {}),
      ...(ctx?.metadata
        ? { metadata: sanitizeValue(ctx.metadata) as Record<string, unknown> }
        : {}),
    };
    this.sink(entry);
  }

  info(event: string, ctx?: { investigationId?: string; stageKey?: string; metadata?: Record<string, unknown> }) {
    this.log('info', event, ctx);
  }

  warn(event: string, ctx?: { investigationId?: string; stageKey?: string; metadata?: Record<string, unknown> }) {
    this.log('warn', event, ctx);
  }

  error(event: string, ctx?: { investigationId?: string; stageKey?: string; metadata?: Record<string, unknown> }) {
    this.log('error', event, ctx);
  }
}

export const defaultLogger = new StructuredLogger();
