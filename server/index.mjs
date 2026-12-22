import { connect, migrate } from './database.mjs'
import { appFor } from './app.mjs'
import { startBot } from '../bot.mjs'
const {
  DATABASE_URL,
  CRM_PASSWORD,
  TELEGRAM_BOT_TOKEN,
  TELEGRAM_ADMIN_CHAT_ID,
  PORT = 3000,
  SHOP_TIMEZONE = 'Asia/Aqtobe',
} = process.env
if (!DATABASE_URL || !CRM_PASSWORD || CRM_PASSWORD.trim().length < 12)
  throw new Error('Set DATABASE_URL and CRM_PASSWORD (12+ characters)')
new Intl.DateTimeFormat('ru', { timeZone: SHOP_TIMEZONE })
const db = connect(DATABASE_URL)
await migrate(db)
// Remove abandoned conversations and unattached uploads without touching order history.
async function cleanup() {
  await db.query("DELETE FROM print_conversations WHERE updated_at < now()-interval '1 hour'")
  await db.query("DELETE FROM print_outbox WHERE created_at < now()-interval '1 day'")
  await db.query("DELETE FROM conversations WHERE updated_at < now()-interval '1 hour'")
  await db.query('DELETE FROM sessions WHERE expires <= now()')
  await db.query(`DELETE FROM images i WHERE created_at < now()-interval '1 day'
    AND NOT EXISTS (SELECT 1 FROM products WHERE photo=i.id::text)
    AND NOT EXISTS (SELECT 1 FROM order_items WHERE photo=i.id::text)
    AND NOT EXISTS (SELECT 1 FROM outbox WHERE payload->>'photo'=i.id::text)`)
}
const timer = setInterval(() => cleanup().catch((e) => console.error('Cleanup failed', e.code)), 3600000)
const controller = new AbortController()
const token = TELEGRAM_BOT_TOKEN?.trim()
const legacy = process.env.LEGACY_SHOP === '1'
const admin = token && TELEGRAM_ADMIN_CHAT_ID?.trim()
const telegram = { configured: !!token, notifications: !!admin, legacy }
const app = appFor(db, {
  password: CRM_PASSWORD,
  admin: legacy ? admin : undefined,
  telegram,
  timezone: SHOP_TIMEZONE,
  secure: !!process.env.RAILWAY_ENVIRONMENT || process.env.NODE_ENV === 'production',
})
const server = app.listen(Number(PORT), '0.0.0.0', () =>
  console.log('Mango Print CRM listening on', PORT),
)
if (token) startBot(db, token, admin, telegram, controller.signal, SHOP_TIMEZONE)
for (const sig of ['SIGINT', 'SIGTERM'])
  process.once(sig, () => {
    clearInterval(timer)
    controller.abort()
    server.close(() => db.close())
    setTimeout(() => process.exit(0), 10000).unref()
  })
