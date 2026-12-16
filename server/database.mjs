import pg from 'pg'
import { readFile } from 'node:fs/promises'

export function connect(connectionString) {
  const pool = new pg.Pool({ connectionString, max: 8, connectionTimeoutMillis: 10000 })
  pool.on('error', (e) => console.error('PostgreSQL', e.code))
  return {
    query: (...args) => pool.query(...args),
    close: () => pool.end(),
    async transaction(work) {
      const client = await pool.connect()
      try {
        await client.query('BEGIN')
        const value = await work(client)
        await client.query('COMMIT')
        return value
      } catch (e) {
        await client.query('ROLLBACK')
        throw e
      } finally {
        client.release()
      }
    },
  }
}
export async function migrate(db) {
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8')
  await db.transaction(async (tx) => {
    if (tx.exec) await tx.exec(schema)
    else {
      await tx.query('SELECT pg_advisory_xact_lock(625601)')
      await tx.query(schema)
    }
  })
}
export async function rows(db, sql, args = []) {
  return (await db.query(sql, args)).rows
}
export async function one(db, sql, args = []) {
  return (await rows(db, sql, args))[0]
}
