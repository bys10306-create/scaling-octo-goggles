import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { env } from '../env.js';
import * as schema from './schema.js';

mkdirSync(dirname(env.dbFile), { recursive: true });

const sqlite = new Database(env.dbFile);
sqlite.pragma('journal_mode = WAL');

export const db = drizzle(sqlite, { schema });
