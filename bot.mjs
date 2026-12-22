import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import { one, rows } from './server/database.mjs'
import { phone } from './server/store.mjs'
import { saveInTransaction } from './server/print.mjs'
import { services, stages } from './print.js'
import { dayOf, shift } from './shared.js'
import * as shop from './server/shop-bot.mjs'

const commands = [
  { command: 'new', description: 'Оформить заявку на печать' },
  { command: 'orders', description: 'Мои заказы и их статус' },
  { command: 'contacts', description: 'Контакты Mango Print' },
  { command: 'cancel', description: 'Отменить заполнение заявки' },
  { command: 'help', description: 'Как оформить заказ' },
]
const menu = { keyboard: [['Новая заявка', 'Мои заказы'], ['Контакты']], resize_keyboard: true }
const choices = (...buttons) => ({
  keyboard: [...buttons.map((label) => (Array.isArray(label) ? label : [label])), ['Отмена']],
  resize_keyboard: true,
})
const servicesMenu = choices(services.slice(0, 2), services.slice(2, 4), services.slice(4))
const share = choices({ text: 'Поделиться телефоном', request_contact: true })
const days = choices(['Сегодня', 'Завтра'])
const confirm = choices('Отправить заявку', 'Начать заново')
const unknown = 'Уточнить с менеджером'
const duePrompt =
  'К какому дню нужен заказ? Укажите желаемую дату в формате ДД.ММ.ГГГГ или выберите день ниже. Срок подтвердит менеджер.'
const welcome =
  'Mango Print · Актобе\n\nЗдесь можно оставить заявку на печать или проверить статус заказа. Выберите «Новая заявка», чтобы рассказать, что вам нужно. Менеджер согласует цену и срок.'
const contacts =
  'Mango Print\nАктобе, ул. Атамура, 7\nWhatsApp +7 707 329 55 87\nhttps://wa.me/77073295587'
const dateLabel = (iso) => iso.split('-').reverse().join('.')
function requestedDate(value, today) {
  if (value.toLowerCase() === 'сегодня') return today
  if (value.toLowerCase() === 'завтра') return shift(today, 1)
  const iso = value.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, '$3-$2-$1')
  return z.iso.date().safeParse(iso).success && iso >= today ? iso : null
}
function enqueue(tx, botId, chat, message, keyboard) {
  return tx.query('INSERT INTO print_outbox(bot_id,chat_id,message,keyboard) VALUES($1,$2,$3,$4)', [
    botId,
    chat,
    message,
    keyboard ? JSON.stringify(keyboard) : null,
  ])
}

async function respond(tx, msg, { botId, admin, timezone }) {
  const chat = msg.chat.id
  const text = msg.text?.replaceAll('\0', '').trim() || ''
  const today = dayOf(Date.now(), timezone)
  const previous = await one(
    tx,
    "SELECT state FROM print_conversations WHERE bot_id=$1 AND chat_id=$2 AND updated_at>now()-interval '1 hour'",
    [botId, chat],
  )
  const state = previous?.state || {}
  async function send(message, keyboard = menu, next) {
    if (next)
      await tx.query(
        'INSERT INTO print_conversations(bot_id,chat_id,state) VALUES($1,$2,$3) ON CONFLICT(bot_id,chat_id) DO UPDATE SET state=excluded.state,updated_at=now()',
        [botId, chat, JSON.stringify(next)],
      )
    else await tx.query('DELETE FROM print_conversations WHERE bot_id=$1 AND chat_id=$2', [botId, chat])
    await enqueue(tx, botId, chat, message, keyboard)
  }
  if (/^\/start(?:\s|$)/.test(text) || text === '/help') return send(welcome)
  if (['Отмена', '/cancel'].includes(text))
    return send(state.step ? 'Заявка не отправлена.' : 'Нет незавершённых заявок.')
  if (['Контакты', '/contacts'].includes(text)) return send(contacts)
  if (['Мои заказы', '/orders'].includes(text)) {
    const jobs = await rows(
      tx,
      'SELECT j.id,j.data FROM print_jobs j JOIN print_job_chats c ON c.job=j.id WHERE c.bot_id=$1 AND c.chat_id=$2 ORDER BY j.id DESC LIMIT 10',
      [botId, chat],
    )
    return send(
      jobs.length
        ? 'Последние заказы из этого чата\n\n' +
            jobs
              .map(
                ({ id, data }) =>
                  '№' +
                  id +
                  ' · ' +
                  data.title +
                  ' · ' +
                  data.stage +
                  ' · ' +
                  (data.price ? data.price.toLocaleString('ru-RU') + ' ₸' : 'цена уточняется'),
              )
              .join('\n')
        : 'В этом чате пока нет заказов. Нажмите «Новая заявка», чтобы оформить первый.',
    )
  }
  if (['Новая заявка', 'Начать заново', '/new', '/catalog'].includes(text))
    return send('Что хотите заказать? Выберите услугу.', servicesMenu, { step: 'service' })
  if (text.startsWith('/'))
    return enqueue(tx, botId, chat, 'Выберите действие на клавиатуре. Для выхода нажмите /cancel.')
  switch (state.step) {
    case 'service':
      if (!services.includes(text)) return send('Выберите услугу из списка.', servicesMenu, state)
      return send(
        'Что нужно изготовить? Например, визитки с логотипом или баннер для магазина.',
        choices(),
        { service: text, step: 'title' },
      )
    case 'title':
      if (!text || text.length > 200)
        return send('Напишите название изделия текстом, до 200 символов.', choices(), state)
      return send('Сколько штук нужно? Введите число.', choices(), {
        ...state,
        title: text,
        step: 'qty',
      })
    case 'qty':
      if (!/^\d{1,7}$/.test(text) || +text < 1 || +text > 1000000)
        return send('Введите количество от 1 до 1 000 000 целым числом.', choices(), state)
      return send('Какой размер нужен? Например, 90 × 50 мм.', choices(unknown), {
        ...state,
        qty: Number(text),
        step: 'size',
      })
    case 'size':
    case 'material': {
      if (!text || text.length > 200)
        return send('Напишите ответ до 200 символов или выберите кнопку ниже.', choices(unknown), state)
      if (state.step === 'size')
        return send('Какой материал использовать? Например, картон или акрил.', choices(unknown), {
          ...state,
          size: text,
          step: 'material',
        })
      return send(duePrompt, days, { ...state, material: text, step: 'due' })
    }
    case 'due': {
      const due = requestedDate(text, today)
      if (!due)
        return send(
          'Проверьте дату. Подойдёт сегодня или любой следующий день. ' + duePrompt,
          days,
          state,
        )
      return send(
        'Поделитесь своим телефоном или введите номер с кодом страны. Сохраним его в заявке для связи с вами.',
        share,
        { ...state, due, step: 'phone' },
      )
    }
    case 'phone': {
      const number = phone.safeParse(
        msg.contact ? msg.contact.user_id === chat && msg.contact.phone_number : text,
      )
      if (!number.success)
        return send('Отправьте свой контакт кнопкой или напишите номер с кодом страны.', share, state)
      const client =
        [msg.from?.first_name, msg.from?.last_name]
          .filter(Boolean)
          .join(' ')
          .replaceAll('\0', '')
          .trim()
          .slice(0, 200) || 'Клиент Telegram'
      return send(
        [
          'Проверьте заявку',
          state.service + ' · ' + state.title + ' × ' + state.qty + ' шт.',
          'Размер — ' + state.size,
          'Материал — ' + state.material,
          'Желаемая дата — ' + dateLabel(state.due),
          client + ' · ' + number.data,
          '',
          'После отправки менеджер согласует с вами стоимость и срок.',
        ].join('\n'),
        confirm,
        { ...state, client, phone: number.data, step: 'confirm' },
      )
    }
    case 'confirm': {
      if (text !== 'Отправить заявку')
        return send('Чтобы передать заявку менеджеру, нажмите «Отправить заявку».', confirm, state)
      if (state.due < today) return send(duePrompt, days, { ...state, step: 'due' })
      const { id } = await saveInTransaction(
        tx,
        { ...state, stage: stages[0], price: 0, paid: 0, notes: '' },
        { botId, chat },
      )
      if (admin)
        await enqueue(
          tx,
          botId,
          admin,
          'Новая заявка №' +
            id +
            ' · ' +
            state.service +
            ' × ' +
            state.qty +
            ' шт.\nЖелаемая дата — ' +
            dateLabel(state.due) +
            '. Откройте заявку в Mango Print CRM.',
        )
      return send(
        'Заявка №' +
          id +
          ' передана менеджеру. Цена и срок пока не подтверждены. Об изменениях сообщим в этом чате. Статус можно посмотреть в «Мои заказы».',
      )
    }
    default:
      return send(welcome)
  }
}

// Commit the cursor, draft, new job and outgoing messages together.
export function handleUpdate(db, update, settings) {
  return db.transaction(async (tx) => {
    const { botId } = settings
    await tx.query('INSERT INTO print_bots(bot_id) VALUES($1) ON CONFLICT DO NOTHING', [botId])
    const { bot_offset } = await one(
      tx,
      'SELECT bot_offset FROM print_bots WHERE bot_id=$1 FOR UPDATE',
      [botId],
    )
    if (Number(bot_offset) > update.update_id) return
    const msg = update.message
    if (msg?.chat?.type === 'private' && msg.from?.id === msg.chat.id && !msg.from.is_bot)
      await respond(tx, msg, settings)
    await tx.query('UPDATE print_bots SET bot_offset=$2 WHERE bot_id=$1', [botId, update.update_id + 1])
  })
}

// Lease one message without holding a DB connection during the Telegram request.
// A retry in one chat must not block other chats or reorder its own messages.
export async function deliver(db, api, botId) {
  const job = await one(
    db,
    `
    UPDATE print_outbox SET available_at=now()+interval '60 seconds'
    WHERE id=(
      SELECT m.id FROM print_outbox m
      WHERE bot_id=$1 AND available_at<=now() AND created_at>now()-interval '1 day'
      AND NOT EXISTS(SELECT 1 FROM print_outbox p
        WHERE p.bot_id=m.bot_id AND p.chat_id=m.chat_id AND p.id<m.id)
      ORDER BY m.id LIMIT 1 FOR UPDATE SKIP LOCKED
    ) RETURNING *`,
    [botId],
  )
  if (!job) return false
  try {
    await api('sendMessage', {
      chat_id: String(job.chat_id),
      text: job.message,
      reply_markup: job.keyboard || undefined,
    })
  } catch (error) {
    if (![400, 403].includes(error.status) && job.attempts < 8) {
      const delay = error.retry || Math.min(300, 2 ** (job.attempts + 1))
      await db.query(
        "UPDATE print_outbox SET attempts=attempts+1,available_at=now()+$2*interval '1 second' WHERE id=$1",
        [job.id, delay],
      )
      return false
    }
    console.warn('Telegram message undeliverable', job.id, error.status)
  }
  await db.query('DELETE FROM print_outbox WHERE id=$1', [job.id])
  return true
}

export function startBot(db, token, admin, info, signal, timezone = 'Asia/Aqtobe') {
  if (!info.legacy && admin && !/^-?[1-9]\d{0,15}$/.test(admin)) {
    console.warn('Ignoring invalid TELEGRAM_ADMIN_CHAT_ID')
    info.notifications = false
    admin = undefined
  }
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
          if (!info.botId) {
            const me = await api('getMe')
            info.botId = me.id
            info.username = me.username
            if (!info.legacy)
              await api('setMyCommands', { commands, scope: { type: 'all_private_chats' } }).catch(
                (error) => console.warn('Telegram menu', error.status || 'unavailable'),
              )
          }
          const cursor = info.legacy
            ? await one(db, 'SELECT bot_offset FROM shop')
            : await one(db, 'SELECT bot_offset FROM print_bots WHERE bot_id=$1', [info.botId])
          const updates = await api('getUpdates', {
            offset: Number(cursor?.bot_offset || 0),
            timeout: 25,
            allowed_updates: ['message'],
          })
          for (const update of updates) {
            if (info.legacy) await shop.handleUpdate(db, update, admin)
            else await handleUpdate(db, update, { botId: info.botId, admin, timezone })
          }
          info.error = null
        } else if (
          !info.botId ||
          !(await (info.legacy ? shop.deliver(db, api) : deliver(db, api, info.botId)))
        )
          await sleep(1000)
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
