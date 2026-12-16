// Separate entry point. Never opens a network database or connects to Telegram.
import { PGlite } from '@electric-sql/pglite'
import { migrate } from './database.mjs'
import { appFor } from './app.mjs'
import { saveProduct, createOrder } from './store.mjs'
import { photos, shift, dayOf } from '../shared.js'
const db = new PGlite()
await migrate(db)
const timezone = 'Europe/Moscow'
const today = dayOf(new Date(), timezone)
const bouquets = [
  ['Пионовый сад', 'Пионы, розы и зелень', 5200, 18],
  ['Дыхание лета', 'Розы, гиперикум и астильба', 3800, 9],
  ['Нежное утро', 'Пионовидные розы, эвкалипт', 4500, 12],
  ['Розовые тюльпаны', '15 тюльпанов', 2700, 3],
  ['Ред Наоми', '25 красных роз', 6100, 6],
  ['Солнечный день', '7 подсолнухов', 2900, 8],
  ['Цветочный микс', 'Сезонные цветы в коробке', 3500, 5],
  ['Ирис', 'Розовые ирисы', 2300, 2],
  ['Сара Бернар', '9 розовых пионов', 4700, 10],
  ['Кармен', 'Кустовые гвоздики', 2400, 0],
]
const names = [
  'Анна Смирнова',
  'Михаил Орлов',
  'Елена Волкова',
  'Дарья Соколова',
  'Александр Белов',
  'Кира Лебедева',
  'Мария Козлова',
  'Виктория Жук',
  'Максим Котов',
  'Софья Миронова',
  'Алёна Сергеева',
  'Игорь Иванов',
  'Ольга Соловьёва',
  'Вера Фролова',
  'Вероника Попова',
  'Дмитрий Алексеев',
  'Татьяна Белова',
  'Инна Морозова',
  'Юлия Новикова',
  'Ксения Зорина',
  'Кристина Соболева',
  'Николай Давыдов',
  'Андрей Ковалёв',
  'Павел Тимофеев',
  'Полина Тимофеева',
  'Светлана Полякова',
  'Даниил Лисов',
  'Владислав Карпов',
  'Екатерина Цветкова',
  'Арсений Громов',
  'Олег Романов',
  'Василиса Соколова',
  'Олеся Руднева',
  'Руслан Фомин',
  'Антон Зайцев',
  'Анна Попова',
  'Евгения Андреева',
  'Иван Орлов',
  'Ксения Гусева',
  'Ирина Власова',
]
await db.transaction(async (tx) => {
  await tx.query("UPDATE shop SET address='ул. Цветочная, 12',contact='+7 000 000-00-01'")
  for (const [i, [name, description, price]] of bouquets.entries()) {
    await saveProduct(tx, { name, description, price, stock: 500, photo: photos[i] })
  }
  await tx.query('ALTER SEQUENCE orders_id_seq RESTART WITH 1051')
  let n = 0
  for (let d = 29; d >= 0; d--) {
    const count = [12, 7, 10, 6, 8, 4, 6, 7, 9, 6, 8, 5, 7, 5][d] || 3 + (d % 5)
    for (let i = count - 1; i >= 0; i--, n++) {
      const person = d === 0 && i < 4 ? i : d === 1 && i < 3 ? 36 + i : 4 + (n % 32)
      const status =
        d === 0
          ? [
              'new',
              'making',
              'ready',
              'shipping',
              'making',
              'new',
              'ready',
              'done',
              'done',
              'done',
              'done',
              'done',
            ][i]
          : d < 5 && i < 3
            ? ['making', 'shipping', 'ready'][i]
            : i === 4 && d % 2
              ? 'cancelled'
              : 'done'
      const delivery = status === 'shipping' || i % 3 !== 1
      const paid = status !== 'cancelled' && status !== 'new' && !(i === 4 && !d)
      const scheduled =
        shift(today, Math.max(-d, d < 5 && i < 3 ? d % 3 : -d)) +
        'T' +
        String(10 + i).padStart(2, '0') +
        ':30'
      const { id } = await createOrder(tx, {
        customer: { name: names[person], phone: '+700012345' + (10 + person) },
        source: ['telegram', 'shop', 'phone', 'web'][i % 4],
        paid,
        delivery,
        scheduled,
        address: delivery ? 'ул. Садовая, ' + (person + 1) : '',
        items: [{ product_id: 1 + (d ? Math.floor((n * 7 + d) % 9) : i % 9), qty: 1 }],
      })
      const created = new Date(Date.now() - i * 20 * 60000)
      const time = d
        ? shift(today, -d) + 'T' + (19 - i).toString().padStart(2, '0') + ':00:00+03'
        : dayOf(created, timezone) === today
          ? created.toISOString()
          : today + 'T00:00:00+03'
      await tx.query(
        'UPDATE orders SET status=$1,created_at=$2,paid_at=case when paid then $2::timestamptz end WHERE id=$3',
        [status, time, id],
      )
      await tx.query('UPDATE events SET created_at=$1 WHERE order_id=$2', [time, id])
    }
  }
  await tx.query(
    'UPDATE customers c SET created_at=(SELECT min(created_at) FROM orders o WHERE o.customer_id=c.id)',
  )
  for (const [i, p] of bouquets.entries())
    await tx.query('UPDATE products SET stock=$1 WHERE id=$2', [p[3], i + 1])
})
appFor(db, { demo: true, secure: false, timezone }).listen(
  Number(process.env.PORT || 3000),
  '0.0.0.0',
  () => console.log('Demo ready · in-memory data only'),
)
