import { z } from 'zod'
import { one, rows } from './database.mjs'
import { statuses, sources, photos, normalizePhone, money } from '../shared.js'

export class Problem extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
const id = z.int().positive().max(2147483647)
const name = z.string().trim().min(1).max(100)
const notes = z.string().trim().max(1000).default('')
export const phone = z
  .string()
  .trim()
  .max(30)
  .regex(/^[+()\d\s-]+$/)
  .transform(normalizePhone)
  .pipe(z.string().regex(/^\+\d{7,15}$/))
const contact = z.object({ name, phone })
export const customer = contact.extend({ notes })
export const product = z.object({
  name,
  description: notes,
  price: z.int().min(1).max(10000000),
  stock: z.int().min(0).max(100000),
  photo: z.union([z.enum(photos), z.uuid()]),
  active: z.boolean().default(true),
})
export const settings = z.object({
  name,
  address: z.string().trim().max(300),
  contact: z.string().trim().max(100),
  accepting: z.boolean(),
})
const fulfillment = z.object({
  delivery: z.boolean(),
  address: z.string().trim().max(300).default(''),
  scheduled: z.iso
    .datetime({ local: true, precision: -1 })
    .refine((s) => s.length === 16 && s.slice(0, 4) >= '1900')
    .nullable(),
  notes,
  paid: z.boolean(),
})
const validDelivery = (data) => !data.delivery || data.address.length > 0
export const order = fulfillment
  .extend({
    customer: contact,
    source: z.enum(Object.keys(sources)),
    items: z
      .array(z.object({ product_id: id, qty: z.int().min(1).max(999), price: id.optional() }))
      .min(1)
      .max(50),
    request_id: z.uuid().optional(),
  })
  .refine(validDelivery)
const changes = fulfillment
  .extend({ status: z.enum(Object.keys(statuses)), version: id })
  .refine(validDelivery)
const stale = () => new Problem('Данные изменились. Обновите страницу и повторите действие.', 409)

export async function state(db) {
  // A sale may create a customer while the dashboard is refreshing.
  return db.transaction(async (tx) => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')
    const shop = await one(tx, 'SELECT name,address,contact,accepting FROM shop')
    const customers = await rows(tx, 'SELECT * FROM customers ORDER BY id DESC')
    const products = await rows(tx, 'SELECT * FROM products ORDER BY active DESC,id DESC')
    const orders = await rows(
      tx,
      `SELECT o.id,o.customer_id,o.source,o.status,o.paid,o.paid_at,o.delivery,o.address,
      to_char(o.scheduled,'YYYY-MM-DD"T"HH24:MI') AS scheduled,o.notes,o.total,o.created_at,o.version,
      json_agg(i ORDER BY i.product_id) items FROM orders o JOIN order_items i ON o.id=i.order_id
      GROUP BY o.id ORDER BY o.created_at DESC,o.id DESC`,
    )
    return { shop, customers, products, orders }
  })
}

export async function saveCustomer(db, data, key) {
  const { name, phone, notes } = customer.parse(data)
  const values = [name, phone, notes]
  if (key) {
    const saved = await one(
      db,
      'UPDATE customers SET name=$1,phone=$2,notes=$3,version=version+1 WHERE id=$4 AND version=$5 RETURNING *',
      [...values, key, id.parse(data.version)],
    )
    if (!saved) throw stale()
    return saved
  }
  return one(db, 'INSERT INTO customers(name,phone,notes) VALUES($1,$2,$3) RETURNING *', values)
}
export async function saveProduct(db, data, key) {
  const { name, description, price, stock, photo, active } = product.parse(data)
  if (!photos.includes(photo) && !(await one(db, 'SELECT 1 FROM images WHERE id=$1', [photo])))
    throw new Problem('Фото не найдено')
  const values = [name, description, price, stock, photo, active]
  if (!key)
    return one(
      db,
      'INSERT INTO products(name,description,price,stock,photo,active) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',
      values,
    )
  const saved = await one(
    db,
    `UPDATE products SET name=$1,description=$2,price=$3,stock=$4,photo=$5,active=$6,version=version+1
    WHERE id=$7 AND version=$8 RETURNING *`,
    [...values, key, id.parse(data.version)],
  )
  if (!saved) throw stale()
  return saved
}
export function enqueue(tx, chat_id, text, reply_markup, photo) {
  return tx.query('INSERT INTO outbox(payload) VALUES($1)', [
    JSON.stringify({ chat_id, text, reply_markup, photo }),
  ])
}
export function logEvent(tx, key, label) {
  return tx.query('INSERT INTO events(order_id,label) VALUES($1,$2)', [key, label])
}

// Keep price snapshots, stock and notification writes in the caller's transaction.
export async function createOrder(tx, body, { chat, admin } = {}) {
  const data = order.parse(body)
  if (data.request_id) {
    const existing = await one(tx, 'SELECT id,total FROM orders WHERE request_id=$1', [data.request_id])
    if (existing) return existing
  }
  const lines = []
  let total = 0
  for (const item of data.items.sort((a, b) => a.product_id - b.product_id)) {
    if (lines.at(-1)?.id === item.product_id) throw new Problem('Объедините одинаковые позиции')
    const p = await one(tx, 'SELECT * FROM products WHERE id=$1 FOR UPDATE', [item.product_id])
    if (!p?.active || p.stock < item.qty)
      throw new Problem('Недостаточно на складе' + (p ? ' — ' + p.name : ''), 409)
    if (item.price !== undefined && item.price !== p.price) throw stale()
    lines.push({ ...p, qty: item.qty })
    total += p.price * item.qty
  }
  if (total > 2147483647) throw new Problem('Слишком большая сумма заказа')
  const c = await one(
    tx,
    `INSERT INTO customers(name,phone) VALUES($1,$2)
    ON CONFLICT(phone) DO UPDATE SET phone=excluded.phone RETURNING id`,
    [data.customer.name, data.customer.phone],
  )
  const saved = await one(
    tx,
    `INSERT INTO orders(customer_id,source,paid,paid_at,delivery,address,scheduled,notes,total,chat_id,request_id)
    VALUES($1,$2,$3,CASE WHEN $3 THEN now() END,$4,$5,$6,$7,$8,$9,$10) RETURNING id,total`,
    [
      c.id,
      data.source,
      data.paid,
      data.delivery,
      data.delivery ? data.address : '',
      data.scheduled,
      data.notes,
      total,
      chat ?? null,
      data.request_id ?? null,
    ],
  )
  for (const p of lines) {
    await tx.query('UPDATE products SET stock=stock-$1, version=version+1 WHERE id=$2', [p.qty, p.id])
    await tx.query(
      'INSERT INTO order_items(order_id,product_id,name,price,qty,photo) VALUES($1,$2,$3,$4,$5,$6)',
      [saved.id, p.id, p.name, p.price, p.qty, p.photo],
    )
  }
  await logEvent(tx, saved.id, 'Создан · ' + sources[data.source] + (data.paid ? ' · Оплачен' : ''))
  if (admin)
    await enqueue(
      tx,
      admin,
      `Новый заказ №${saved.id} · ${sources[data.source]}\n${lines.map((l) => l.name + ' × ' + l.qty).join(', ')}\n${money(total)} · ${data.delivery ? 'Доставка' : 'Самовывоз'}`.slice(
        0,
        4000,
      ),
    )
  return saved
}
export async function editOrder(tx, key, body) {
  const data = changes.parse(body)
  const old = await one(
    tx,
    'SELECT *,to_char(scheduled,\'YYYY-MM-DD"T"HH24:MI\') AS slot FROM orders WHERE id=$1 FOR UPDATE',
    [key],
  )
  if (!old || data.version !== old.version) throw stale()
  if (old.status === 'cancelled') throw new Problem('Отменённый заказ закрыт')
  if (!data.delivery && data.status === 'shipping')
    throw new Problem('Для самовывоза недоступен статус «В пути»')
  const cancelled = data.status === 'cancelled'
  if (cancelled) {
    if (old.status === 'done') throw new Problem('Сначала верните заказ в работу')
    if (data.paid) throw new Problem('Подтвердите возврат, сняв отметку об оплате')
    const lines = await rows(tx, 'SELECT * FROM order_items WHERE order_id=$1 ORDER BY product_id', [
      key,
    ])
    for (const l of lines)
      await tx.query('UPDATE products SET stock=stock+$1,version=version+1 WHERE id=$2', [
        l.qty,
        l.product_id,
      ])
  }
  const address = data.delivery ? data.address : ''
  const messages = []
  if (old.status !== data.status) {
    messages.push(statuses[data.status])
    if (old.chat_id) await enqueue(tx, String(old.chat_id), `Заказ №${key} · ${statuses[data.status]}`)
  }
  if (old.paid !== data.paid) messages.push(data.paid ? 'Оплачен' : 'Оплата снята')
  if (old.slot !== data.scheduled || old.address !== address || data.delivery !== old.delivery)
    messages.push(
      (data.delivery ? 'Доставка' : 'Самовывоз') +
        ' · ' +
        (data.scheduled?.replace('T', ' ') || 'Время уточняется'),
    )
  if (old.notes !== data.notes) messages.push('Изменён комментарий')
  if (messages.length) await logEvent(tx, key, messages.join(' · '))
  return one(
    tx,
    `UPDATE orders SET status=$2,paid=$3,paid_at=CASE WHEN $3 THEN coalesce(paid_at,now()) END,
    delivery=$4,address=$5,scheduled=$6,notes=$7,version=version+1 WHERE id=$1 RETURNING id`,
    [key, data.status, data.paid, data.delivery, address, data.scheduled, data.notes],
  )
}
