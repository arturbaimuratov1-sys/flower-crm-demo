// Separate entry point. Never opens a network database or connects to Telegram.
import { PGlite } from '@electric-sql/pglite'
import { migrate } from './database.mjs'
import { appFor } from './app.mjs'
import { shift, dayOf } from '../shared.js'
const db = new PGlite()
await migrate(db)
import { save, saveInTransaction } from './print.mjs'
import { services, stages } from '../print.js'
const timezone = 'Asia/Aqtobe'
const today = dayOf(new Date(), timezone)
for (const [client, title, s, size, material, qty, price, d, status] of [
  ['Qala', 'Брелоки с логотипом', 4, '5 см', 'Акрил', 100, 65000, -1, 4],
  ['Арман', 'Макет здания', 5, '20 × 16 × 8 см', 'PLA', 1, 0, 4, 0],
  ['Dala Fit', 'Вывеска на фасад', 1, '4 × 1 м', 'Композит', 1, 145000, -1, 1],
  ['Aru Studio', 'Визитки', 3, '90 × 50 мм', 'Картон 350 г/м²', 500, 18000, 0, 3],
  ['Orda', 'Световые буквы', 2, 'Высота 45 см', 'Акрил, LED', 8, 240000, 2, 2],
  ['Tary Coffee', 'Кружки для команды', 4, '330 мл', 'Керамика', 24, 72000, 1, 2],
  ['Aspan Market', 'Баннер к открытию', 0, '3 × 2 м', 'Frontlit 440 г/м²', 2, 36000, 0, 1],
]) {
  const job = {
    client,
    title,
    service: services[s],
    size,
    material,
    qty,
    price,
    paid: status >= 3 ? price : status ? price / 2 : 0,
    due: shift(today, d),
    stage: stages[status],
    phone: '',
    notes: s ? '' : 'Люверсы через 50 см, усиление по периметру.',
  }
  if (s === 0) {
    const { id } = await save(db, {
      ...job,
      size: '3 × 1,5 м',
      stage: stages[0],
      message: 'WhatsApp · Нужно два баннера к открытию. Логотип слева.',
    })
    await save(db, {
      ...job,
      id,
      revision: 2,
      message:
        'WhatsApp · Меняем высоту на 2 м. Добавьте дату открытия и пришлите макет на согласование.',
    })
  } else if (client === 'Арман') {
    await db.transaction((tx) => saveInTransaction(tx, job, { botId: 1, chat: 1 }))
  } else await save(db, job)
}
appFor(db, { demo: true, secure: false, timezone }).listen(
  Number(process.env.PORT || 3000),
  '0.0.0.0',
  () => console.log('Demo ready · in-memory data only'),
)
