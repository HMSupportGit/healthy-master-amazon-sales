import { getChatGPTUser } from '../../chatgpt-auth';
import { getMysqlPool } from '../../../lib/mysql';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!(await getChatGPTUser())) {
    return Response.json({ error: 'Sign in required.' }, { status: 401 });
  }
  try {
    const pool = getMysqlPool();
    const [rows] = await pool.query('SHOW TABLES');
    return Response.json({
      ok: true,
      database: process.env.MYSQL_DATABASE || null,
      host: process.env.MYSQL_HOST || null,
      tables: rows,
    });
  } catch (err) {
    const e = err as { message?: string; code?: string };
    return Response.json(
      {
        ok: false,
        code: e?.code ?? null,
        error: e?.message ?? 'Unknown MySQL error',
        hasHost: Boolean(process.env.MYSQL_HOST),
        hasDatabase: Boolean(process.env.MYSQL_DATABASE),
        hasUser: Boolean(process.env.MYSQL_USER),
        hasPassword: Boolean(process.env.MYSQL_PASSWORD),
      },
      { status: 500 }
    );
  }
}
