import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { migrate, rows } from '../server/database.mjs'
import { appFor } from '../server/app.mjs'
import { save } from '../server/print.mjs'
import { handleUpdate, deliver, startBot } from '../bot.mjs'
import { dayOf, shift } from '../shared.js'

const settings = { botId: 101, admin: '44000', timezone: 'Asia/Aqtobe' }
async function fixture(t) {
  const db = new PGlite()
  await migrate(db)
  t.after(() => db.close())
  let seq = 0
  const update = (text, id = 23001, extra = {}) => ({
    update_id: ++seq,
    message: { chat: { type: 'private', id }, from: { id, first_name: 'Арман' }, text, ...extra },
  })
  const send = (...args) => handleUpdate(db, update(...args), settings)
  const drain = async (botId = settings.botId) => {
    const sent = []
    while (
      await deliver(
        db,
        async (method, data) => {
          assert.equal(method, 'sendMessage')
          sent.push(data)
        },
        botId,
      )
    ) {}
    return sent
  }
  const last = async () => (await drain()).at(-1)?.text
  return { db, update, send, drain, last }
}

test('Mango Print only takes private, confirmed requests with a valid date and own contact', async (t) => {
  const { db, send, last, drain, update } = await fixture(t)
  await send('/start')
  assert.match(await last(), /Mango Print/)
  await send('/new', 23001, { chat: { type: 'group', id: -100 } })
  assert.deepEqual(await drain(), [])
  for (const text of ['/new', 'Полиграфия', 'Визитки', '0']) await send(text)
  assert.match(await last(), /количество/i)
  for (const text of ['500', '90 × 50 мм', 'Картон', '31.02.2099']) await send(text)
  assert.match(await last(), /дату/i)
  await send('01.01.2000')
  assert.match(await last(), /дату/i)
  await send('Завтра')
  const contact = { phone_number: '87071234567', user_id: 23002 }
  await send(undefined, 23001, { contact })
  assert.match(await last(), /свой|своим/i)
  await send(undefined, 23001, { contact: { ...contact, user_id: 23001 } })
  assert.match(await last(), /Визитки/)
  assert.deepEqual(await rows(db, 'SELECT * FROM print_jobs'), [])
  const confirm = update('Отправить заявку')
  await handleUpdate(db, confirm, settings)
  await handleUpdate(db, confirm, settings)
  const sent = await drain()
  assert.equal(sent.length, 2)
  assert.ok(sent.some((m) => String(m.chat_id) === settings.admin && m.text.includes('№1')))
  assert.ok(sent.some((m) => String(m.chat_id) === '23001' && m.text.includes('№1')))
  const jobs = await rows(db, 'SELECT * FROM print_jobs')
  assert.equal(jobs.length, 1)
  assert.deepEqual(jobs[0].data, {
    client: 'Арман',
    phone: '+77071234567',
    title: 'Визитки',
    service: 'Полиграфия',
    qty: 500,
    size: '90 × 50 мм',
    material: 'Картон',
    stage: 'Заявка',
    price: 0,
    paid: 0,
    due: shift(dayOf(Date.now(), settings.timezone), 1),
    notes: '',
  })
  assert.match(jobs[0].history[0].changes[0], /Telegram/)
  assert.deepEqual(await rows(db, 'SELECT * FROM orders'), [])
  await send('/orders', 23002)
  assert.doesNotMatch(await last(), /Визитки|№1/)
  await send('Мои заказы')
  assert.match(await last(), /№1.*Визитки.*Заявка/)
  await handleUpdate(db, update('/orders'), { ...settings, botId: 102 })
  assert.deepEqual(await drain(), [])
  assert.doesNotMatch((await drain(102))[0].text, /Визитки|№1/)
})

test('Stage notifications are private and transactional. CRM exposes the source only', async (t) => {
  const { db, send, drain, last } = await fixture(t)
  for (const text of ['/new', 'Баннер', 'Отмена', 'Отправить заявку']) await send(text)
  assert.deepEqual(await rows(db, 'SELECT * FROM print_jobs'), [])
  for (const text of [
    'Новая заявка',
    'Баннер',
    'Вывеска',
    '2',
    '2 м',
    'ПВХ',
    '20.12.2099',
    '+77071234567',
    'Отправить заявку',
  ])
    await send(text)
  await drain()
  const server = appFor(db, {
    demo: true,
    secure: false,
    telegram: { configured: true, botId: 101, username: 'Mango_demo_bot' },
  }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/jobs'
  const response = await (await fetch(url)).json()
  const [job] = response.jobs
  assert.equal(job?.fromTelegram, true)
  assert.equal(job.canNotify, true)
  assert.doesNotMatch(JSON.stringify(response), /23001|chat_id|botId|44000/)
  assert.equal(job.due, '2099-12-20')
  const edited = { ...job, notes: 'Внутренний комментарий', price: 15000 }
  await save(db, edited)
  assert.deepEqual(await drain(), [])
  await assert.rejects(save(db, { ...edited, stage: 'Готово' }), /изменён/)
  assert.deepEqual(await drain(), [])
  const result = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Flora': '1' },
    body: JSON.stringify({ ...edited, stage: 'Готово', revision: job.revision + 1 }),
  })
  assert.equal(result.status, 200)
  const sent = await drain()
  assert.equal(sent.length, 1)
  assert.equal(String(sent[0].chat_id), '23001')
  assert.match(sent[0].text, /№1.*[Гг]отов/)
  assert.doesNotMatch(sent[0].text, /Внутренний/)
  await send('/orders')
  assert.doesNotMatch(await last(), /Внутренний/)
  await save(db, { ...edited, id: undefined })
  const { id, revision, data } = (await rows(db, 'SELECT * FROM print_jobs ORDER BY id DESC'))[0]
  await save(db, { ...data, id, revision, stage: 'Готово' })
  assert.deepEqual(await drain(), [])
  await save(db, { ...edited, stage: 'Выдано', revision: job.revision + 2 }, 102)
  assert.deepEqual(await drain(), [])
})

test('Telegram transport sets the private CRM menu and ignores invalid optional manager IDs', async (t) => {
  const { db, update, drain } = await fixture(t)
  const controller = new AbortController()
  const settingsForBot = { configured: true }
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const method = url.split('/').pop()
    const params = JSON.parse(options.body)
    calls.push({ method, params })
    if (method === 'getUpdates') controller.abort()
    const result =
      method === 'getMe'
        ? { id: 101, username: 'print_test_bot' }
        : method === 'getUpdates'
          ? [
              '/new',
              'Баннер',
              'Плакат',
              '2',
              'А3',
              'Бумага',
              'Завтра',
              '+77071234567',
              'Отправить заявку',
            ].map((s) => update(s))
          : true
    return { json: async () => ({ ok: true, result }) }
  })
  await startBot(db, 'fake', '@notAnId', settingsForBot, controller.signal)
  assert.deepEqual(
    calls.map((c) => c.method),
    ['getMe', 'setMyCommands', 'getUpdates'],
  )
  assert.equal(calls[1].params.scope.type, 'all_private_chats')
  assert.deepEqual(
    calls[1].params.commands.map((c) => c.command),
    ['new', 'orders', 'contacts', 'cancel', 'help'],
  )
  assert.equal((await rows(db, 'SELECT * FROM print_jobs')).length, 1)
  assert.ok((await drain()).every((m) => String(m.chat_id) === '23001'))
})

test('A temporary Telegram failure preserves order for this chat without blocking others', async (t) => {
  const { db, send, drain } = await fixture(t)
  await send('/start')
  await send('/new')
  await send('/contacts', 23002)
  await deliver(
    db,
    async () => {
      throw { status: 429, retry: 40 }
    },
    101,
  )
  assert.deepEqual(
    (await drain()).map((m) => m.chat_id),
    ['23002'],
  )
  await db.query('UPDATE print_outbox SET available_at=now()')
  const sent = await drain()
  assert.match(sent[0].text, /Mango Print/)
  assert.match(sent[1].text, /услугу/)
})
