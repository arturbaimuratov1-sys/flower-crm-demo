import { z } from 'zod'
import { one, rows } from './database.mjs'
import { Problem } from './store.mjs'
import { services, stages, labels } from '../print.js'
const field = z.string().trim().min(1).max(200)
const amount = z.number().int().min(0).max(1e10)
const schema = z
  .object({
    client: field,
    phone: z.string().trim().max(30),
    title: field,
    service: z.enum(services),
    stage: z.enum(stages),
    size: field,
    material: field,
    qty: z.number().int().positive().max(1000000),
    due: z.iso.date(),
    price: amount,
    paid: amount,
    notes: z.string().max(4000),
  })
  .refine((v) => v.paid <= v.price)
export function save(db, body, botId) {
  return db.transaction((tx) => saveInTransaction(tx, body, { botId }))
}
export async function saveInTransaction(tx, body, { botId, chat } = {}) {
  const data = schema.parse(body)
  const message = z.string().trim().max(3000).optional().parse(body.message)
  const file = z
    .object({ name: field, base64: z.string().min(4).max(14000000).base64() })
    .optional()
    .parse(body.file)

  const id = z.number().int().positive().optional().parse(body.id)
  const old = id ? await one(tx, 'SELECT * FROM print_jobs WHERE id=$1 FOR UPDATE', [id]) : null
  if (id && (!old || old.revision !== body.revision))
    throw new Problem('Заказ изменён. Обновите страницу', 409)
  const job =
    id ||
    (await one(tx, 'INSERT INTO print_jobs(data) VALUES($1) RETURNING id', [JSON.stringify(data)])).id
  const changes = old
    ? Object.keys(labels)
        .filter((k) => old.data[k] !== data[k])
        .map((k) => labels[k] + ' • ' + old.data[k] + ' → ' + data[k])
    : [chat ? 'Заявка из Telegram' : 'Заказ создан']
  let attachment
  if (file)
    attachment = await one(
      tx,
      'INSERT INTO print_files(job,name,content) VALUES($1,$2,$3) RETURNING id,name',
      [job, file.name, Buffer.from(file.base64, 'base64')],
    )
  const history = old?.history || []
  if (message || attachment || changes.length)
    history.unshift({ at: new Date(), changes, message, attachment })
  await tx.query('UPDATE print_jobs SET data=$1,history=$2,revision=revision+1 WHERE id=$3', [
    JSON.stringify(data),
    JSON.stringify(history),
    job,
  ])
  if (chat) {
    await tx.query('INSERT INTO print_job_chats(job,bot_id,chat_id) VALUES($1,$2,$3)', [
      job,
      botId,
      chat,
    ])
  } else if (botId && old && old.data.stage !== data.stage) {
    const status =
      data.stage === 'Готово'
        ? 'готов. Свяжитесь с менеджером, чтобы согласовать получение.'
        : '· ' + data.stage
    await tx.query(
      'INSERT INTO print_outbox(bot_id,chat_id,message) SELECT bot_id,chat_id,$2 FROM print_job_chats WHERE job=$1 AND bot_id=$3',
      [job, 'Mango Print · Заказ №' + job + ' ' + status, botId],
    )
  }
  return { id: job }
}
export function printRoutes(api, db, demo, telegram) {
  const activeBot = () =>
    telegram.configured && !telegram.legacy && !telegram.error ? telegram.botId : null
  api.get('/jobs', async (req, res) => {
    const info = {
      configured: !!telegram.configured && !telegram.legacy,
      username: telegram.legacy ? null : telegram.username,
      error: !telegram.legacy && !!telegram.error,
    }
    const botId = activeBot()
    // Each create or edit increases the sum. Skip serializing full histories on idle refreshes.
    const version = (sum) => [sum, info.configured, info.username, info.error].join('-')
    if (req.query.since) {
      const { sum } = await one(db, 'SELECT COALESCE(sum(revision),0) AS sum FROM print_jobs')
      if (req.query.since === version(sum)) return res.json({ unchanged: true })
    }
    const jobs = await rows(
      db,
      `
      SELECT j.*, c.job IS NOT NULL AS "fromTelegram", COALESCE(c.bot_id=$1,false) AS "canNotify"
      FROM print_jobs j LEFT JOIN print_job_chats c ON c.job=j.id ORDER BY j.id DESC`,
      [botId ?? null],
    )
    res.json({
      demo,
      telegram: info,
      version: version(jobs.reduce((sum, j) => sum + j.revision, 0)),
      jobs: jobs.map(({ data, ...row }) => ({ ...data, ...row })),
    })
  })
  api.post('/jobs', async (req, res) => res.json(await save(db, req.body || {}, activeBot())))
  api.get('/files/:id', async (req, res) => {
    const file = await one(db, 'SELECT * FROM print_files WHERE id=$1', [
      z.coerce.number().int().positive().parse(req.params.id),
    ])
    if (!file) throw new Problem('Файл не найден', 404)
    res.attachment(file.name).type('application/octet-stream').send(Buffer.from(file.content))
  })
}
