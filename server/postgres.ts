
import { Pool } from 'pg';

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL não foi configurada no ambiente.');
}

export const postgres = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
});

export async function testPostgresConnection(): Promise<boolean> {
  try {
    const result = await postgres.query('SELECT NOW() AS current_time');

    console.log(
      '[PostgreSQL] Conexão estabelecida:',
      result.rows[0].current_time
    );

    return true;
  } catch (error) {
    console.error('[PostgreSQL] Erro na conexão:', error);
    return false;
  }
}

