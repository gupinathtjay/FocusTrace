import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';
import { ensureReferenceSeedData } from '../prisma/seed';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbFile = path.resolve(__dirname, '..', 'prisma', 'dev.db');
const rawDbUrl = (process.env.DATABASE_URL || '').trim();
export const resolvedDatabaseUrl =
  rawDbUrl.startsWith('file:') && rawDbUrl.length > 'file:'.length
    ? rawDbUrl
    : `file:${defaultDbFile}`;

process.env.DATABASE_URL = resolvedDatabaseUrl;

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: resolvedDatabaseUrl,
      },
    },
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

let seededPromise: Promise<void> | null = null;
export function initDatabaseSeed() {
  if (!seededPromise) {
    seededPromise = (async () => {
      try {
        await prisma.$queryRawUnsafe('SELECT 1 FROM User LIMIT 1');
      } catch {
        fs.mkdirSync(path.dirname(defaultDbFile), { recursive: true });
        execFileSync('npx', ['prisma', 'db', 'push', '--skip-generate', '--accept-data-loss'], {
          env: { ...process.env, DATABASE_URL: resolvedDatabaseUrl },
          stdio: 'inherit',
        });
      }
      await ensureReferenceSeedData(prisma);
    })();
  }
  return seededPromise;
}
