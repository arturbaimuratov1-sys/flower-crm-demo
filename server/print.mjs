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
export async function save(db, body) {
  const data = schema.parse(body)
  const message = z.string().trim().max(3000).optional().parse(body.message)
  const file = z
    .object({ name: field, base64: z.string().min(4).max(14000000).base64() })
    .optional()
    .parse(body.file)
  return db.transaction(async (tx) => {
    const id = z.number().int().positive().optional().parse(body.id)
    const old = id ? await one(tx, 'SELECT * FROM print_jobs WHERE id=$1 FOR UPDATE', [id]) : null
    if (id && old?.revision !== body.revision) throw new Problem('Заказ изменён. Обновите страницу', 409)
    const job =
      id ||
      (await one(tx, 'INSERT INTO print_jobs(data) VALUES($1) RETURNING id', [JSON.stringify(data)])).id
    const changes = old
      ? Object.keys(labels)
          .filter((k) => old.data[k] !== data[k])
          .map((k) => labels[k] + ' • ' + old.data[k] + ' → ' + data[k])
      : ['Заказ создан']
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
    return { id: job }
  })
}
export function printRoutes(api, db, demo) {
  api.get('/jobs', async (req, res) =>
    res.json({
      demo,
      jobs: (await rows(db, 'SELECT * FROM print_jobs ORDER BY id DESC')).map(({ data, ...row }) => ({
        ...data,
        ...row,
      })),
    }),
  )
  api.post('/jobs', async (req, res) => res.json(await save(db, req.body || {})))
  api.get('/files/:id', async (req, res) => {
    const file = await one(db, 'SELECT * FROM print_files WHERE id=$1', [
      z.coerce.number().int().positive().parse(req.params.id),
    ])
    if (!file) throw new Problem('Файл не найден', 404)
    res.attachment(file.name).type('application/octet-stream').send(Buffer.from(file.content))
  })
}
