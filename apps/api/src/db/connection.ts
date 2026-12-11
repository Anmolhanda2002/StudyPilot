import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../core/logger.js';

// Reject unknown filter keys instead of silently ignoring them (defence against operator smuggling
// through loosely-typed filters) and never let a query run against an undefined field.
mongoose.set('strictQuery', true);
mongoose.set('sanitizeFilter', false); // we sanitize at the HTTP edge + validate with Zod
mongoose.set('autoIndex', env.NODE_ENV !== 'production');

interface EmbeddedMongo {
  getUri(dbName?: string): string;
  stop(): Promise<boolean>;
}
let embedded: EmbeddedMongo | undefined;

/**
 * Development convenience: when no MongoDB server is reachable, start one inside this process
 * (mongodb-memory-server, a dev dependency) with its data kept in apps/api/.data/mongo, so
 * `npm run dev` works without installing MongoDB. Never used in production or tests.
 */
async function startEmbeddedMongo(): Promise<string> {
  const { MongoMemoryServer } = await import('mongodb-memory-server');
  const dbPath = path.resolve(process.cwd(), '.data', 'mongo');
  const { mkdirSync } = await import('node:fs');
  mkdirSync(dbPath, { recursive: true });
  // A previous dev process may still be releasing the data folder (watch-mode restart): retry.
  for (let attempt = 1; ; attempt++) {
    try {
      embedded = await MongoMemoryServer.create({ instance: { dbPath, storageEngine: 'wiredTiger' } });
      break;
    } catch (err) {
      if (attempt >= 15) throw err;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  const dbName = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^/?]+)/.exec(env.MONGODB_URI)?.[1] ?? 'ai_study';
  const uri = embedded.getUri(dbName);
  logger.warn({ dbPath }, 'No MongoDB server reachable: using the built-in development database');
  return uri;
}

export async function connectDatabase(uri: string = env.MONGODB_URI): Promise<typeof mongoose> {
  const allowEmbedded = env.NODE_ENV === 'development' && process.env.MONGODB_EMBEDDED !== 'false';
  let conn: typeof mongoose;
  try {
    conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: allowEmbedded ? 2_500 : 10_000,
      maxPoolSize: 20,
    });
  } catch (err) {
    if (!allowEmbedded) throw err;
    await mongoose.disconnect().catch(() => undefined);
    conn = await mongoose.connect(await startEmbeddedMongo(), { maxPoolSize: 20 });
  }
  // Listeners go on after the first connect, so a failed probe before the fallback stays quiet.
  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));
  mongoose.connection.on('error', (err: Error) => logger.error({ err }, 'MongoDB error'));
  logger.info({ host: conn.connection.host, db: conn.connection.name }, 'MongoDB connected');
  return conn;
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (embedded) {
    await embedded.stop().catch(() => false);
    embedded = undefined;
  }
}

export function isDatabaseReady(): boolean {
  return mongoose.connection.readyState === 1;
}
