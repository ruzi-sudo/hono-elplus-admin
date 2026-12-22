import { createDatabaseClient } from '@hono-elplus-admin/database';
import * as schema from './schema';

const database = createDatabaseClient({ schema });

export const getDb = database.getDb;
export const getPool = database.getPool;
export const closePool = database.closePool;
