import { loadImage } from './server/images.mjs'
import { setTimeout as sleep } from 'node:timers/promises'
import { one, rows } from './server/database.mjs'
import { createOrder, enqueue, phone } from './server/store.mjs'
import { money, statuses } from './shared.js'

const menu = { keyboard: [['🌷 Каталог', 'Мои заказы'], ['Контакты']], resize_keyboard: true }
const buttons = (...labels) => ({
  keyboard: [...labels.map((label) => [label]), ['Отмена']],
  resize_keyboard: true,
})
const cancel = 'Отмена'

async function respond(tx, msg, admin) {
  const chat = msg.chat.id
  const text = msg.text?.trim() || ''
  const shop = await one(tx, 'SELECT * FROM shop')
  const previous = await one(
    tx,
    "SELECT state FROM conversations WHERE chat_id=$1 AND updated_at>now()-interval '1 hour'",
    [chat],
  )
  const state = previous?.state || {}
  async function send(message, keyboard = menu, next, photo) {
    if (next)
      await tx.query(
        `INSERT INTO conversations(chat_id,state) VALUES($1,$2)
      ON CONFLICT(chat_id) DO UPDATE SET state=excluded.state,updated_at=now()`,
        [chat, JSON.stringify(next)],
      )
    else await tx.query('DELETE FROM conversations WHERE chat_id=$1', [chat])
    await enqueue(tx, chat, message, keyboard, photo)
  }
  if (text === '/ping') return enqueue(tx, chat, 'На связи ✅')
  if (text.startsWith('/start') || text === '/help')
    return send(
      '🌸 ' +
        shop.name +
        '\nВыберите букет в каталоге. После заявки флорист свяжется с вами для подтверждения стоимости и времени.',
    )
  if ([cancel, '/cancel'].includes(text)) return send('Оформление прервано.')
  if (text === 'Контакты')
    return send([shop.name, shop.address, shop.contact].filter(Boolean).join('\n'))
  if (['Мои заказы', '/orders'].includes(text)) {
    const orders = await rows(
      tx,
      'SELECT id,status,total FROM orders WHERE chat_id=$1 ORDER BY id DESC LIMIT 10',
      [chat],
    )
    return send(
      orders.map((o) => '№' + o.id + ' · ' + statuses[o.status] + ' · ' + money(o.total)).join('\n') ||
        'Заказов пока нет.',
    )
  }
  if (!shop.accepting) return send('Приём заказов временно приостановлен. ' + shop.contact)
  if (['🌷 Каталог', '/catalog', 'Ещё'].includes(text)) {
    const after = text === 'Ещё' ? state.after || 0 : 0
    const items = await rows(
      tx,
      'SELECT id,name,price FROM products WHERE active AND stock>0 AND id>$1 ORDER BY id LIMIT 9',
      [after],
    )
    if (!items.length) return send('Нет доступных букетов. ' + shop.contact)
    const choices = items.slice(0, 8).map((p) => '№' + p.id + ' ' + p.name + ' · ' + money(p.price))
    if (items.length > 8) choices.push('Ещё')
    return send('Выберите букет для заказа', buttons(...choices), { after: items.at(7)?.id })
  }
  const selection = text.match(/^№(\d{1,9}) /)
  if (selection) {
    const p = await one(tx, 'SELECT * FROM products WHERE id=$1 AND active AND stock>0', [
      Number(selection[1]),
    ])
    if (!p) return send('Букет закончился. Выберите другой в каталоге.')
    return send(
      [p.name, money(p.price), p.description, 'Как получить заказ?'].filter(Boolean).join('\n'),
      buttons('Самовывоз', 'Доставка'),
      { id: p.id, price: p.price, step: 'method' },
      p.photo,
    )
  }
  if (state.step === 'method' && ['Самовывоз', 'Доставка'].includes(text)) {
    const delivery = text === 'Доставка'
    return send(
      delivery
        ? 'Укажите адрес доставки (до 300 символов). Стоимость доставки уточнит флорист.'
        : 'Самовывоз · ' +
            (shop.address || 'адрес уточнит флорист') +
            '\nКогда заберёте букет? Укажите день и время.',
      buttons(),
      { ...state, delivery, step: delivery ? 'address' : 'time' },
    )
  }
  if (state.step === 'address') {
    if (!text || text.length > 300) return send('Введите адрес до 300 символов.', buttons(), state)
    return send('Укажите желаемые день и время доставки.', buttons(), {
      ...state,
      address: text,
      step: 'time',
    })
  }
  const share = buttons({ text: 'Поделиться телефоном', request_contact: true })
  if (state.step === 'time') {
    if (!text || text.length > 300)
      return send('Введите дату и время до 300 символов.', buttons(), state)
    return send(
      'Поделитесь своим номером через кнопку ниже. Он будет сохранён для связи по заказу.',
      share,
      { ...state, time: text, step: 'contact' },
    )
  }
  if (state.step === 'contact') {
    const number = phone.safeParse(msg.contact?.phone_number)
    if (!number.success || msg.contact?.user_id !== chat)
      return send('Отправьте свой контакт кнопкой ниже.', share, state)
    const p = await one(tx, 'SELECT * FROM products WHERE id=$1', [state.id])
    if (!p?.active || p.stock < 1 || p.price !== state.price)
      return send('Каталог изменился. Выберите букет заново.')
    return send(
      [
        p.name + ' · ' + money(p.price),
        state.delivery ? 'Доставка · ' + state.address : 'Самовывоз',
        state.time,
        number.data,
        'Отправить заявку?',
      ].join('\n'),
      buttons('Подтвердить заказ'),
      { ...state, phone: number.data, step: 'confirm' },
    )
  }
  if (state.step === 'confirm' && text === 'Подтвердить заказ') {
    const p = await one(tx, 'SELECT * FROM products WHERE id=$1 FOR UPDATE', [state.id])
    if (!p?.active || p.stock < 1 || p.price !== state.price)
      return send('Цена или наличие изменились. Выберите букет заново.')
    const name = msg.from?.first_name?.trim().slice(0, 100) || 'Telegram'
    const saved = await createOrder(
      tx,
      {
        customer: { phone: state.phone, name },
        delivery: state.delivery,
        address: state.address,
        source: 'telegram',
        items: [{ product_id: p.id, qty: 1 }],
        paid: false,
        scheduled: null,
        notes: 'Пожелания по времени — ' + state.time,
      },
      { admin, chat },
    )
    return send(
      'Спасибо! Заказ №' +
        saved.id +
        ' принят. Флорист уточнит детали. Статус доступен в разделе «Мои заказы».',
    )
  }
  return send('Выберите действие в меню. Для нового заказа нажмите «🌷 Каталог».')
}

// Commit the polling cursor together with the order and pending replies.
export function handleUpdate(db, update, admin) {
  return db.transaction(async (tx) => {
    const { bot_offset } = await one(tx, 'SELECT bot_offset FROM shop FOR UPDATE')
    if (Number(bot_offset) > update.update_id) return
    const msg = update.message
    if (msg?.chat?.type === 'private') await respond(tx, msg, admin)
    await tx.query('UPDATE shop SET bot_offset=$1', [update.update_id + 1])
  })
}
export async function deliver(db, api) {
  const job = await one(db, 'SELECT * FROM outbox WHERE available_at<=now() ORDER BY id LIMIT 1')
  if (!job) return false
  try {
    const { photo, ...payload } = job.payload
    if (photo) {
      const bytes = await loadImage(db, photo)
      const form = new FormData()
      form.set('photo', new Blob([bytes], { type: 'image/webp' }), 'bouquet.webp')
      form.set('chat_id', String(payload.chat_id))
      form.set('caption', payload.text.slice(0, 1024))
      form.set('reply_markup', JSON.stringify(payload.reply_markup))
      try {
        await api('sendPhoto', form)
      } catch (e) {
        if (e.status !== 400) throw e
        await api('sendMessage', payload)
      }
    } else await api('sendMessage', payload)
  } catch (error) {
    if (![400, 403].includes(error.status) && job.attempts < 8) {
      const delay = error.retry || Math.min(300, 2 ** (job.attempts + 1))
      await db.query(
        "UPDATE outbox SET attempts=attempts+1,available_at=now()+$2*interval '1 second' WHERE id=$1",
        [job.id, delay],
      )
      return false
    }
    console.warn('Telegram message undeliverable', job.id, error.status)
  }
  await db.query('DELETE FROM outbox WHERE id=$1', [job.id])
  return true
}

export function startBot(db, token, admin, info, signal) {
  async function api(method, data = {}) {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST',
      ...(data instanceof FormData
        ? { body: data }
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(40000)]),
    })
    const result = await response.json()
    if (!result.ok)
      throw Object.assign(new Error(method), {
        status: result.error_code,
        retry: result.parameters?.retry_after,
      })
    return result.result
  }
  async function loop(polling) {
    while (!signal.aborted) {
      try {
        if (polling) {
          if (!info.username) info.username = (await api('getMe')).username
          const { bot_offset } = await one(db, 'SELECT bot_offset FROM shop')
          const updates = await api('getUpdates', {
            offset: Number(bot_offset),
            timeout: 25,
            allowed_updates: ['message'],
          })
          for (const update of updates) await handleUpdate(db, update, admin)
          info.error = null
        } else if (!(await deliver(db, api))) await sleep(1000)
      } catch (error) {
        if (signal.aborted) break
        if (polling) info.error = error.status || 'network'
        console.error('Telegram API', error.status || error.code || 'unavailable')
        await sleep(1000 * (error.retry || 5), null, { signal }).catch(() => {})
      }
    }
  }
  return Promise.all([loop(true), loop(false)])
}
