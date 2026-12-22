import './src/env';
import type { Config } from 'drizzle-kit';
import { resolveDatabaseConfig } from '@hono-elplus-admin/database';

const dbConfig = resolveDatabaseConfig();

export default {
  schema: './src/db/schema/**/*.ts',
  out: './drizzle',
  dialect: 'mysql',
  dbCredentials: {
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database: dbConfig.database,
  },
} satisfies Config;
