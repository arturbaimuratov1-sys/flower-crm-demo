import test from 'node:test'
import assert from 'node:assert/strict'
import { PGlite } from '@electric-sql/pglite'
import { migrate } from '../server/database.mjs'
import { appFor } from '../server/app.mjs'
test('Print jobs preserve revisions and original artwork', async (t) => {
  const db = new PGlite()
  await migrate(db)
  const server = appFor(db, { demo: true, secure: false }).listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(async () => {
    server.close()
    await db.close()
  })
  const url = 'http://127.0.0.1:' + server.address().port + '/api/'
  const post = (body) =>
    fetch(url + 'jobs', {
      method: 'POST',
      headers: { 'X-Flora': '1', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const first = async () => (await (await fetch(url + 'jobs')).json()).jobs[0]
  const data = {
    client: 'Aspan',
    title: 'Вывеска',
    service: 'Баннер',
    stage: 'Заявка',
    price: 32000,
    paid: 0,
    phone: '',
    qty: 2,
    due: '2027-01-01',
    size: '3 × 1 м',
    material: 'ПВХ',
    notes: '',
  }
  assert.equal((await post({ ...data, paid: 50000 })).status, 400)
  assert.equal((await post(data)).status, 200)
  const { version } = await (await fetch(url + 'jobs')).json()
  const poll = async () => (await fetch(url + 'jobs?since=' + version)).json()
  assert.deepEqual(await poll(), { unchanged: true })
  const job = await first()
  const update = {
    ...job,
    size: '3 × 2 м',
    message: 'Новая высота',
    file: { name: 'макет.pdf', base64: 'YWJj' },
  }
  assert.equal((await post(update)).status, 200)
  assert.equal((await poll()).jobs[0].size, '3 × 2 м')
  assert.equal((await post(update)).status, 409)
  const { history } = await first()
  assert.equal(history.length, 2)
  assert.match(history[0].changes[0], /3 × 1 м → 3 × 2 м/)
  assert.equal(await (await fetch(url + 'files/' + history[0].attachment.id)).text(), 'abc')
})
