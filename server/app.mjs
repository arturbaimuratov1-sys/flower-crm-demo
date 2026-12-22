import { printRoutes } from './print.mjs'
import { convertImage, loadImage } from './images.mjs'
import express from 'express'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { one, rows } from './database.mjs'
import { state, saveCustomer, saveProduct, settings, createOrder, editOrder, Problem } from './store.mjs'
import { fileURLToPath } from 'node:url'

const hash = (s) => createHash('sha256').update(s).digest()
const key = (req) => z.coerce.number().int().positive().max(2147483647).parse(req.params.id)
export function appFor(
  db,
  { password, secure = true, demo = false, admin, telegram = {}, timezone = 'Europe/Moscow' },
) {
  const app = express()
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { 'upgrade-insecure-requests': secure ? [] : null, 'img-src': ["'self'", 'data:'] },
      },
    }),
  )
  if (secure) app.set('trust proxy', 1)
  app.get('/health', async (req, res) => {
    await db.query('SELECT 1 FROM shop')
    res.json({ ok: true })
  })
  const api = express.Router()
  app.use('/api', api)
  api.use(
    (req, res, next) => {
      res.set('Cache-Control', 'no-store')
      if (
        req.method !== 'GET' &&
        (!(req.is('application/json') || (req.path === '/images' && req.is('image/*'))) ||
          req.get('X-Flora') !== '1')
      )
        throw new Problem('Неверный формат запроса', 403)
      next()
    },
    (req, res, next) => express.json({ limit: req.path === '/jobs' ? '15mb' : '48kb' })(req, res, next),
  )
  const cookie = { httpOnly: true, sameSite: 'strict', secure, path: '/' }
  const sessionKey = (value) => hash((password || '') + ':' + value).toString('hex')
  const token = (req) =>
    sessionKey(req.headers.cookie?.match(/(?:^|;\s*)flora=([a-f0-9]{64})(?:;|$)/)?.[1] || '')
  api.post(
    '/login',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 12,
      skipSuccessfulRequests: true,
      message: { error: 'Слишком много попыток. Попробуйте через 15 минут.' },
    }),
    async (req, res) => {
      if (
        !password ||
        typeof req.body?.password !== 'string' ||
        !timingSafeEqual(hash(req.body.password), hash(password))
      )
        throw new Problem('Неверный пароль', 401)
      const value = randomBytes(32).toString('hex')
      await db.query('DELETE FROM sessions WHERE expires<=now()')
      await db.query("INSERT INTO sessions VALUES($1,now()+interval '12 hours')", [sessionKey(value)])
      res.cookie('flora', value, { ...cookie, maxAge: 12 * 3600000 }).json({ ok: true })
    },
  )
  api.use(async (req, res, next) => {
    if (
      !demo &&
      !(await one(db, 'SELECT 1 FROM sessions WHERE hash=$1 AND expires>now()', [token(req)]))
    )
      throw new Problem('Войдите в CRM', 401)
    next()
  })
  printRoutes(api, db, demo, telegram)
  api.post('/images', express.raw({ type: 'image/*', limit: '8mb' }), async (req, res) => {
    let bytes
    try {
      bytes = await convertImage(req.body)
    } catch {
      throw new Problem('Нужна фотография JPEG, PNG или WebP до 50 Мп')
    }
    const image = await one(db, 'INSERT INTO images(content) VALUES($1) RETURNING id', [bytes])
    res.status(201).json(image)
  })
  api.get('/images/:id', async (req, res) => {
    const bytes = await loadImage(db, z.uuid().parse(req.params.id))
    if (!bytes) throw new Problem('Фото не найдено', 404)
    res.set('Cache-Control', 'private, max-age=3600').type('image/webp').send(Buffer.from(bytes))
  })
  api.post('/logout', async (req, res) => {
    await db.query('DELETE FROM sessions WHERE hash=$1', [token(req)])
    res.clearCookie('flora', cookie).json({ ok: true })
  })
  api.get('/state', async (req, res) => {
    const { configured, notifications, username, error } = telegram
    res.json({
      ...(await state(db)),
      demo,
      timezone,
      telegram: { configured, notifications, username, error },
    })
  })
  api.put('/settings', async (req, res) => {
    const s = settings.parse(req.body)
    await db.query('UPDATE shop SET name=$1,contact=$2,address=$3,accepting=$4', [
      s.name,
      s.contact,
      s.address,
      s.accepting,
    ])
    res.json({ ok: true })
  })
  for (const [path, save] of [
    ['customers', saveCustomer],
    ['products', saveProduct],
  ]) {
    api.post('/' + path, async (req, res) => res.status(201).json(await save(db, req.body)))
    api.put('/' + path + '/:id', async (req, res) => {
      const result = await save(db, req.body, key(req))
      if (!result) throw new Problem('Запись не найдена', 404)
      res.json(result)
    })
  }
  api.post('/orders', async (req, res) =>
    res.status(201).json(await db.transaction((tx) => createOrder(tx, req.body, { admin }))),
  )
  api.patch('/orders/:id', async (req, res) =>
    res.json(await db.transaction((tx) => editOrder(tx, key(req), req.body))),
  )
  api.get('/orders/:id/events', async (req, res) =>
    res.json(await rows(db, 'SELECT * FROM events WHERE order_id=$1 ORDER BY id DESC', [key(req)])),
  )
  api.use(() => {
    throw new Problem('Метод не найден', 404)
  })
  app.use(express.static(fileURLToPath(new URL('../dist/', import.meta.url))))
  app.use((err, req, res, next) => {
    if (err instanceof Problem) return res.status(err.status).json({ error: err.message })
    if (err instanceof z.ZodError)
      return res.status(400).json({
        error: err.issues.some((i) => i.path.includes('phone'))
          ? 'Проверьте номер телефона (7–15 цифр)'
          : 'Проверьте данные формы',
      })
    if (err.code === '23505')
      return res.status(409).json({
        error:
          err.constraint === 'customers_phone_key'
            ? 'Номер уже есть в базе клиентов'
            : 'Запись уже существует',
      })
    if ([400, 413].includes(err.status))
      return res.status(err.status).json({ error: 'Проверьте размер и формат данных' })
    console.error('API', err.code || err.name)
    res.status(500).json({ error: 'Ошибка сервера. Повторите позже.' })
  })
  return app
}
