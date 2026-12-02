// Brings your Postgres database (Neon or Supabase) up to date directly — no SQL Editor needed.
// 1. Vercel → your project → Settings → Environment Variables → copy NEON_DATABASE_URL_UNPOOLED
//    (Neon) or POSTGRES_URL_NON_POOLING (Supabase; or Supabase → Project Settings → Database → "Session", port 5432).
// 2. Run:  DATABASE_URL="postgres://..." npm run db:setup
// It runs supabase/full/hexa-battlegrounds-v16.sql (run `npm run db:bundle` first if you changed a migration) in ONE
// transaction: all or nothing. Every migration runs once per database (hexa_migrations), so it is safe to re-run and
// it upgrades an existing install from whatever version it is at, keeping every event, squad and score.
import { readFileSync } from 'node:fs';
import pg from 'pg';

const url = process.env.DATABASE_URL || process.env.NEON_DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
if (!url) {
  console.error('Set DATABASE_URL to your Postgres connection string (NEON_DATABASE_URL_UNPOOLED or POSTGRES_URL_NON_POOLING in Vercel).');
  process.exit(1);
}
const sql = readFileSync(new URL('../supabase/full/hexa-battlegrounds-v16.sql', import.meta.url), 'utf8');
const client = new pg.Client({ connectionString: url.replace(/[?&]sslmode=[^&]*/, ''), ssl: { rejectUnauthorized: false } });
await client.connect();
const before = await client.query(`select to_regclass('public.hexa_migrations') is not null as tracked`);
const ran0 = before.rows[0].tracked ? (await client.query('select count(*)::int n from hexa_migrations')).rows[0].n : 0;
// the game clock (pg_cron) ticks every second; pause it during the upgrade so it never deadlocks with it (the upgrade
// schedules it again itself)
const paused = [];
try {
  const jobs = await client.query(`select jobid from cron.job where active and command like '%hexa_tick_all%'`);
  for (const j of jobs.rows) { await client.query('select cron.alter_job(job_id := $1, active := false)', [j.jobid]); paused.push(j.jobid); }
} catch { /* no pg_cron here (Neon): nothing to pause */ }
process.stdout.write('Upgrading (one transaction) … ');
try {
  await client.query('begin');
  await client.query(sql); // simple protocol: multiple statements allowed
  await client.query('commit');
  console.log('ok');
} catch (e) {
  await client.query('rollback').catch(() => {});
  console.log('FAILED — nothing was changed');
  console.error(e.message, e.where ? `\n  where: ${String(e.where).slice(0, 400)}` : '');
  for (const id of paused) await client.query('select cron.alter_job(job_id := $1, active := true)', [id]).catch(() => {});
  await client.end();
  process.exit(1);
}
const { rows } = await client.query(`select (select count(*)::int from hexa_migrations) as ran, (select count(*)::int from mission_templates) as missions,
  (select count(*)::int from events) as events`);
console.log(`Done. ${rows[0].ran - ran0} migration(s) applied (${rows[0].ran} recorded), ${rows[0].missions} challenges, ${rows[0].events} event(s) kept.`);
await client.end();
