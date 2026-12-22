import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { PGlite } from '@electric-sql/pglite'
import { migrate, connect, one, rows } from '../server/database.mjs'
import { appFor } from '../server/app.mjs'
import { createOrder, editOrder, saveProduct, state } from '../server/store.mjs'
import { deliver, handleUpdate } from '../server/shop-bot.mjs'
const db = process.env.TEST_DATABASE_URL ? connect(process.env.TEST_DATABASE_URL) : new PGlite()
const password = crypto.randomUUID()
let server, base
before(async () => {
  await migrate(db)
  await migrate(db)
  server = appFor(db, { password, secure: false }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = 'http://127.0.0.1:' + server.address().port
})
after(async () => {
  server?.close()
  await db.close()
})
const rose = { name: 'Розы', description: 'Красные', stock: 3, price: 3210, photo: '20' }
const order = {
  customer: { name: 'Анна', phone: '8 (999) 000-00-01' },
  source: 'shop',
  delivery: true,
  address: 'Цветочная, 2',
  paid: true,
  scheduled: '2026-08-31T11:30',
}
async function request(path, body, cookie = '', method = body ? 'POST' : 'GET') {
  return fetch(base + path, {
    method,
    headers: { cookie, 'content-type': 'application/json', 'X-Flora': '1' },
    body: JSON.stringify(body),
  })
}
test('access, session revocation, image conversion and CRM API', async () => {
  assert.equal((await request('/health')).status, 200)
  assert.equal((await request('/api/state')).status, 401)
  assert.equal((await request('/api/login', { password: 'oops' })).status, 401)
  const login = await request('/api/login', { password })
  const cookie = login.headers.get('set-cookie').split(';')[0]
  assert.match(login.headers.get('set-cookie'), /HttpOnly/)
  assert.equal((await fetch(base + '/api/logout', { method: 'POST', headers: { cookie } })).status, 403)
  const upload = (body) =>
    fetch(base + '/api/images', {
      method: 'POST',
      headers: { cookie, 'Content-Type': 'image/webp', 'X-Flora': '1' },
      body,
    })
  assert.equal((await upload('no image')).status, 400)
  const image = await upload(await readFile('public/flowers/1.webp'))
  assert.equal(image.status, 201)
  const photo = (await image.json()).id
  const url = '/api/images/' + photo
  assert.equal((await request(url)).status, 401)
  assert.equal((await request(url, undefined, cookie)).headers.get('content-type'), 'image/webp')
  const p = await (await request('/api/products', { ...rose, photo }, cookie)).json()
  const data = {
    ...order,
    items: [{ product_id: p.id, qty: 2 }],
    total: 1,
    request_id: crypto.randomUUID(),
  }
  const response = await request('/api/orders', data, cookie)
  assert.equal(response.status, 201)
  const saved = await response.json()
  assert.equal(saved.total, 6420)
  assert.deepEqual(await (await request('/api/orders', data, cookie)).json(), saved)
  const snapshot = await (await request('/api/state', undefined, cookie)).json()
  assert.equal(snapshot.orders[0].scheduled, order.scheduled)
  assert.equal(snapshot.customers[0].phone, '+79990000001')
  assert.equal(snapshot.products[0].stock, 1)
  assert.equal((await request('/api/products/' + p.id, p, cookie, 'PUT')).status, 409)
  const path = '/api/orders/' + saved.id
  const cancel = { ...order, status: 'cancelled', version: 1 }
  assert.equal((await request(path, cancel, cookie, 'PATCH')).status, 400)
  cancel.paid = false
  assert.equal((await request(path, cancel, cookie, 'PATCH')).status, 200)
  assert.equal((await request(path, cancel, cookie, 'PATCH')).status, 409)
  assert.equal((await state(db)).products[0].stock, 3)
  assert.equal((await (await request(path + '/events', undefined, cookie)).json()).length, 2)
  await request('/api/logout', {}, cookie)
  assert.equal((await request('/api/state', undefined, cookie)).status, 401)
})
test('one last bouquet, concurrent orders and rollback', async () => {
  const p = await saveProduct(db, { ...rose, stock: 1 })
  const place = (qty) =>
    db.transaction((tx) => createOrder(tx, { ...order, items: [{ product_id: p.id, qty }] }))
  await assert.rejects(place(0))
  const results = await Promise.allSettled([place(1), place(1)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal((await one(db, 'SELECT stock FROM products WHERE id=$1', [p.id])).stock, 0)
  const available = await saveProduct(db, rose)
  await assert.rejects(
    db.transaction((tx) =>
      createOrder(tx, {
        ...order,
        items: [
          { product_id: available.id, qty: 1 },
          { product_id: p.id, qty: 1 },
        ],
      }),
    ),
  )
  assert.equal((await one(db, 'SELECT stock FROM products WHERE id=$1', [available.id])).stock, 3)
  assert.equal((await state(db)).customers.length, 1)
})
test('Telegram checkout, own contact, duplicate delivery, photo and status notifications', async () => {
  const p = await saveProduct(db, rose)
  let id = 10
  const update = (text, other = {}) => ({
    update_id: ++id,
    message: { chat: { type: 'private', id: 55 }, text, ...other },
  })
  const send = (...args) => handleUpdate(db, update(...args), '44')
  await send('/start')
  await send('/ping')
  await send('/catalog')
  await send('№' + p.id + ' Розы')
  await send('Доставка')
  await send('ул. Весны, 2')
  await send('завтра в полдень')
  await send('', { contact: { user_id: 66, phone_number: '70000000000' } })
  assert.equal((await one(db, 'SELECT state FROM conversations WHERE chat_id=55')).state.step, 'contact')
  await send('', { contact: { user_id: 55, phone_number: '70000000000' } })
  const confirm = update('Подтвердить заказ')
  await handleUpdate(db, confirm, '44')
  await handleUpdate(db, confirm, '44')
  const orders = await rows(db, 'SELECT * FROM orders WHERE chat_id=55')
  assert.equal(orders.length, 1)
  assert.equal(orders[0].address, 'ул. Весны, 2')
  const o = orders[0]
  await db.transaction((tx) => editOrder(tx, o.id, { ...o, status: 'ready' }))
  const messages = []
  while (await deliver(db, async (method, data) => messages.push({ method, data }))) {}
  assert.ok(messages.some((m) => m.method === 'sendPhoto'))
  assert.ok(messages.some((m) => m.data.chat_id === '44'))
  assert.ok(messages.some((m) => m.data.text?.includes('Готов')))
  assert.equal((await rows(db, 'SELECT * FROM outbox')).length, 0)
})

test('price change, stock, duplicate customer and edit conflict', async () => {
  const p = await saveProduct(db, rose)
  await assert.rejects(
    db.transaction((tx) =>
      createOrder(tx, { ...order, items: [{ product_id: p.id, qty: 1, price: 100 }] }),
    ),
    { status: 409 },
  )
  const { customers, products } = await state(db)
  assert.equal(products.find((i) => i.id === p.id).stock, 3)
  const cookie = (await request('/api/login', { password })).headers.get('set-cookie').split(';')[0]
  const client = customers[0]
  assert.equal((await request('/api/customers', client, cookie)).status, 409)
  const update = () =>
    request('/api/customers/' + client.id, { ...client, notes: 'Любит розы' }, cookie, 'PUT')
  assert.equal((await update()).status, 200)
  assert.equal((await update()).status, 409)
})
