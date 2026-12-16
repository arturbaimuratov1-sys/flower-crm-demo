import React, { useEffect, useState } from 'react'
import { Minus, Plus, Trash2, Send } from 'lucide-react'
import { api, useStore, Modal, SaveForm, Select, stamp, Status } from './ui'
import { money, photos, photoUrl, sources, statuses, normalizePhone } from '../shared'

function useDraft(initial) {
  const [data, set] = useState(initial)
  const patch = (changes) => set((d) => ({ ...d, ...changes }))
  const field = (k) => ({ value: data[k] ?? '', onChange: (e) => patch({ [k]: e.target.value }) })
  const numeric = (k) => ({
    type: 'number',
    required: true,
    ...field(k),
    onChange: (e) => patch({ [k]: e.target.value === '' ? '' : Number(e.target.value) }),
  })
  const toggle = (k) => ({
    type: 'checkbox',
    checked: data[k],
    onChange: (e) => patch({ [k]: e.target.checked }),
  })
  return { data, patch, field, numeric, toggle }
}
function CustomerFields({ draft }) {
  return (
    <div className="pair">
      <label>
        Имя клиента
        <input {...draft.field('name')} required maxLength="100" placeholder="Имя и фамилия" />
      </label>
      <label>
        Телефон
        <input
          {...draft.field('phone')}
          required
          maxLength="30"
          type="tel"
          placeholder="+7 900 000-00-00"
        />
      </label>
    </div>
  )
}
function CustomerForm({ item }) {
  const { orders, open } = useStore()
  const draft = useDraft(item || { name: '', phone: '', notes: '' })
  const history = item && orders.filter((o) => o.customer_id === item.id)
  return (
    <>
      <SaveForm
        submit={() =>
          api(item ? 'customers/' + item.id : 'customers', item ? 'PUT' : 'POST', draft.data)
        }
      >
        <CustomerFields draft={draft} />
        <label>
          Заметки
          <textarea
            placeholder="Любимые цветы, важные даты"
            maxLength="1000"
            {...draft.field('notes')}
          />
        </label>
      </SaveForm>
      {item && (
        <div className="history">
          <h3>Заказы · {history.length}</h3>
          {history.map((o) => (
            <button key={o.id} onClick={() => open('order', o)}>
              #{o.id}
              <span className="truncate">{o.items[0].name}</span>
              <Status status={o.status} />
              <strong>{money(o.total)}</strong>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

function ProductForm({ item }) {
  const draft = useDraft(
    item || { name: '', description: '', price: '', stock: 1, photo: photos[0], active: true },
  )
  const [error, fail] = useState(''),
    [loading, busy] = useState(false)
  async function upload(e) {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 8 * 1024 * 1024) return fail('Файл больше 8 МБ')
    busy(true)
    try {
      const response = await fetch('/api/images', {
        method: 'POST',
        headers: { 'X-Flora': '1' },
        body: file,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      draft.patch({ photo: result.id })
      fail('')
    } catch (e) {
      fail(e.message)
    } finally {
      busy(false)
    }
  }
  return (
    <SaveForm
      disabled={loading}
      submit={() => api(item ? 'products/' + item.id : 'products', item ? 'PUT' : 'POST', draft.data)}
    >
      <label>
        Название букета
        <input required maxLength="100" {...draft.field('name')} />
      </label>
      <label>
        Состав и описание
        <textarea maxLength="1000" {...draft.field('description')} />
      </label>
      <div className="pair">
        <label>
          Цена, ₽<input {...draft.numeric('price')} min="1" max="10000000" />
        </label>
        <label>
          Остаток, шт.
          <input {...draft.numeric('stock')} min="0" max="100000" />
        </label>
      </div>
      <label>
        {loading ? 'Обработка…' : 'Своя фотография · до 8 МБ'}
        <input
          type="file"
          accept="image/jpeg,image/webp,image/png"
          disabled={loading}
          onChange={upload}
        />
      </label>
      {error && <div className="error">{error}</div>}
      {!photos.includes(draft.data.photo) && (
        <img className="preview" src={photoUrl(draft.data.photo)} alt="Выбранное фото" />
      )}
      <small>Или выберите из галереи</small>
      <div className="photos">
        {photos.map((id, i) => (
          <button
            key={id}
            type="button"
            aria-pressed={draft.data.photo === id}
            onClick={() => draft.patch({ photo: id })}
          >
            <img src={photoUrl(id)} alt={'Фото ' + (i + 1)} />
          </button>
        ))}
      </div>
      <label className="check">
        <input {...draft.toggle('active')} />
        Показывать в каталоге
      </label>
    </SaveForm>
  )
}

function OrderForm({ item, customer }) {
  const { customers, products, timezone, open } = useStore()
  const draft = useDraft(
    item || {
      customer: customer || { name: '', phone: '' },
      source: 'shop',
      paid: false,
      delivery: false,
      scheduled: null,
      address: '',
      notes: '',
      items: [],
      request_id: crypto.randomUUID(),
    },
  )
  const { data, patch, field, toggle } = draft
  const [events, setEvents] = useState([])
  const [search, setSearch] = useState('')
  const [selecting, setSelecting] = useState(false)
  useEffect(() => {
    if (item)
      api('orders/' + item.id + '/events')
        .then(setEvents)
        .catch(() => setEvents([{ label: 'Не удалось загрузить историю' }]))
  }, [item])
  const closed = item?.status === 'cancelled'
  const known = customers.find((c) => c.phone === normalizePhone(data.customer.phone))
  const filtered = customers
    .filter(
      (c) =>
        c.name.toLowerCase().includes(search.trim().toLowerCase()) ||
        c.phone.includes(search.replace(/[() +\-]/g, '')),
    )
    .slice(0, 6)
  const available = products.filter(
    (p) => p.active && p.stock > 0 && !data.items.some((i) => i.product_id === p.id),
  )
  const total = data.items.reduce((s, i) => s + i.price * i.qty, 0)
  function adjust(id, qty) {
    patch({
      items: data.items.map((i) => (i.product_id === id ? { ...i, qty } : i)).filter((i) => i.qty > 0),
    })
  }
  function save() {
    if (!data.items.length) throw new Error('Добавьте хотя бы один букет')
    if (data.status === 'cancelled' && data.paid)
      throw new Error('После возврата средств снимите отметку об оплате.')
    if (
      data.status === 'cancelled' &&
      !window.confirm('Отменить заказ и вернуть товары на склад? Отмену нельзя будет изменить.')
    )
      return Promise.reject(new Error('Изменения не сохранены'))
    return api(item ? 'orders/' + item.id : 'orders', item ? 'PATCH' : 'POST', {
      ...data,
      scheduled: data.scheduled || null,
      items: data.items.map(({ product_id, qty, price }) => ({ product_id, qty, price })),
    })
  }
  return (
    <SaveForm submit={save} disabled={closed} button={item ? 'Сохранить изменения' : 'Создать заказ'}>
      {item ? (
        <div className="between">
          <button type="button" className="contact" onClick={() => open('customer', item.customer)}>
            {item.customer.name}
            <small>{item.customer.phone}</small>
          </button>
          <div className="right">
            {sources[item.source]}
            <small>{stamp(item.created_at, timezone)}</small>
          </div>
        </div>
      ) : (
        <>
          <div className="between">
            <h3>Клиент</h3>
            {!!customers.length && (
              <button className="link" type="button" onClick={() => setSelecting(!selecting)}>
                {selecting ? 'Ввести вручную' : 'Выбрать из базы'}
              </button>
            )}
          </div>
          {selecting ? (
            <div className="picks">
              <input
                type="search"
                placeholder="Имя или номер"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {filtered.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => {
                    patch({ customer: c })
                    setSelecting(false)
                  }}
                >
                  {c.name}
                  <small>{c.phone}</small>
                </button>
              ))}
            </div>
          ) : (
            <CustomerFields
              draft={{
                field: (k) => ({
                  value: data.customer[k],
                  onChange: (e) => patch({ customer: { ...data.customer, [k]: e.target.value } }),
                }),
              }}
            />
          )}
          {known && known.name !== data.customer.name && (
            <small>Заказ будет привязан к клиенту с этим номером — {known.name}</small>
          )}
        </>
      )}
      <fieldset disabled={closed}>
        <div className="between">
          <h3>Состав заказа</h3>
          <b>{money(total)}</b>
        </div>
        {data.items.map((i) => (
          <div key={i.product_id} className="line">
            <img src={photoUrl(i.photo)} className="thumb" alt="" />
            <span className="truncate">{i.name}</span>
            {item ? (
              <small>× {i.qty}</small>
            ) : (
              <div className="stepper">
                <button
                  type="button"
                  aria-label="Уменьшить"
                  onClick={() => adjust(i.product_id, i.qty - 1)}
                >
                  {i.qty === 1 ? <Trash2 /> : <Minus />}
                </button>
                {i.qty}
                <button
                  type="button"
                  aria-label="Увеличить"
                  disabled={i.qty >= Math.min(999, i.stock)}
                  onClick={() => adjust(i.product_id, i.qty + 1)}
                >
                  <Plus />
                </button>
              </div>
            )}
            <strong>{money(i.price * i.qty)}</strong>
          </div>
        ))}
        {!item && (
          <Select
            aria-label="Добавить букет"
            value=""
            onChange={(e) => {
              const p = available.find((p) => p.id === Number(e.target.value))
              if (p) patch({ items: [...data.items, { ...p, product_id: p.id, qty: 1 }] })
            }}
          >
            <option value="">
              {available.length ? '+ Добавить букет' : 'Нет других букетов в наличии'}
            </option>
            {available.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {money(p.price)} · {p.stock} шт.
              </option>
            ))}
          </Select>
        )}
        <div className="pair">
          {item ? (
            <label>
              Статус
              <Select {...field('status')}>
                {Object.entries(statuses).map(([k, v]) => (
                  <option key={k} value={k} disabled={k === 'shipping' && !data.delivery}>
                    {v}
                  </option>
                ))}
              </Select>
            </label>
          ) : (
            <label>
              Источник
              <Select {...field('source')}>
                {Object.entries(sources).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <label>
            Получение
            <Select
              value={data.delivery ? 'delivery' : 'pickup'}
              onChange={(e) => patch({ delivery: e.target.value === 'delivery' })}
            >
              <option value="pickup">Самовывоз</option>
              <option value="delivery">Доставка</option>
            </Select>
          </label>
        </div>
        {data.delivery && (
          <label>
            Адрес доставки
            <input required maxLength="300" {...field('address')} />
          </label>
        )}
        <label>
          Дата и время ({timezone})<input type="datetime-local" {...field('scheduled')} />
        </label>
        <label>
          Комментарий
          <textarea
            {...field('notes')}
            maxLength="1000"
            placeholder="Текст открытки, пожелания по доставке…"
          />
        </label>
        <label className="check">
          <input {...toggle('paid')} />
          Заказ оплачен
        </label>
      </fieldset>
      {item && (
        <details>
          <summary>История заказа</summary>
          {events.map((e, i) => (
            <p key={i}>
              {e.label} <small>{e.created_at && stamp(e.created_at, timezone)}</small>
            </p>
          ))}
        </details>
      )}
    </SaveForm>
  )
}

export function Settings() {
  const { shop, timezone, telegram: t, demo, logout } = useStore()
  const draft = useDraft(shop)
  return (
    <div className="chartRow settings">
      <section className="panel">
        <h2>Магазин</h2>
        <SaveForm submit={() => api('settings', 'PUT', draft.data)}>
          <label>
            Название
            <input required maxLength="100" {...draft.field('name')} />
          </label>
          <label>
            Адрес самовывоза
            <input {...draft.field('address')} maxLength="300" />
          </label>
          <label>
            Контакт для связи
            <input {...draft.field('contact')} maxLength="100" />
          </label>
          <label className="check">
            <input {...draft.toggle('accepting')} />
            Принимать заказы в Telegram
          </label>
          <small>Время магазина · {timezone}</small>
        </SaveForm>
      </section>
      <section className="panel">
        <h2 className="inline">
          <Send size={20} />
          Telegram
        </h2>
        <p>
          {demo
            ? 'В демо бот отключён'
            : !t.configured
              ? 'Токен не задан'
              : t.error
                ? 'Ошибка подключения · ' + t.error
                : t.username
                  ? 'Подключён · @' + t.username
                  : 'Подключение…'}
        </p>
        <p>
          Для подключения задайте <code>TELEGRAM_BOT_TOKEN</code> в переменных Railway и перезапустите
          сервис. После запуска отправьте боту /start.
        </p>
        <p>Уведомления о новых заказах · {t.notifications ? 'включены' : 'отключены'}</p>
        <p>
          Для уведомлений укажите <code>TELEGRAM_ADMIN_CHAT_ID</code> чата магазина.
        </p>
        {!demo && (
          <button className="secondary" onClick={logout}>
            Выйти из CRM
          </button>
        )}
      </section>
    </div>
  )
}
export function Editor({ modal, close }) {
  const { type, item, customer } = modal
  const [title, Form] = {
    product: [item ? 'Карточка букета' : 'Новый букет', ProductForm],
    order: [item ? 'Заказ #' + item.id : 'Новый заказ', OrderForm],
    customer: [item ? 'Карточка клиента' : 'Новый клиент', CustomerForm],
  }[type]
  return (
    <Modal title={title} close={close}>
      <Form item={item} customer={customer} />
    </Modal>
  )
}
