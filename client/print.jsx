import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  Search,
  ArrowUpRight,
  Clock3,
  Printer,
  Wallet,
  Layers,
  Paperclip,
  X,
  PenLine,
  LogOut,
  MessageCircle,
  MapPin,
} from 'lucide-react'
import '@fontsource-variable/onest'
import './print.css'
import { labels, services, stages } from '../print'
import { dayOf, shift } from '../shared'
const zone = 'Asia/Aqtobe'
const money = (n) => n.toLocaleString('ru-RU') + ' ₸'
const date = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString('ru', { day: 'numeric', month: 'long', timeZone: zone })
const active = (j) => stages.indexOf(j.stage) < 4
async function api(path, body) {
  const r = await fetch(
    '/api/' + path,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Flora': '1' },
          body: JSON.stringify(body),
        }
      : {},
  )
  const json = await r.json()
  if (!r.ok) {
    if (r.status === 401 && path !== 'login') return null
    throw Error(json.error)
  }
  return json
}
function Badge({ job }) {
  return <span className={'badge b' + stages.indexOf(job.stage)}>{job.stage}</span>
}
function Editor({ job, close, save }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    setBusy(true)
    try {
      for (const k of ['qty', 'price', 'paid']) data[k] = Number(data[k])
      if (data.paid > data.price) throw Error('Оплата превышает сумму заказа')
      const { upload, ...values } = data
      if (upload.size > 10 * 1024 * 1024) throw Error('Макет больше 10 МБ')
      if (upload.size) {
        const reader = new FileReader()
        const base64 = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result.split(',')[1])
          reader.onerror = () => reject(Error('Не удалось прочитать файл'))
          reader.readAsDataURL(upload)
        })
        values.file = { name: upload.name, base64 }
      }
      await save({ ...values, id: job.id, revision: job.revision })
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal()
      }}
      onCancel={close}
    >
      <form onSubmit={submit}>
        <header>
          <h2>{job.id ? 'Заказ №' + job.id : 'Новый заказ'}</h2>
          <button type="button" aria-label="Закрыть" onClick={close}>
            <X />
          </button>
        </header>
        <div className="grid">
          {Object.entries(labels).map(([k, title]) => {
            const choices = k === 'service' ? services : k === 'stage' ? stages : null
            const num = ['qty', 'price', 'paid'].includes(k)
            return (
              <label key={k} className={k === 'notes' ? 'wide' : ''}>
                {title}
                {choices ? (
                  <select name={k} defaultValue={job[k]}>
                    {choices.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                ) : k === 'notes' ? (
                  <textarea name={k} defaultValue={job[k]} maxLength={4000} />
                ) : (
                  <input
                    name={k}
                    type={num ? 'number' : k === 'due' ? 'date' : k === 'phone' ? 'tel' : 'text'}
                    min={num ? (k === 'qty' ? 1 : 0) : undefined}
                    required={k !== 'phone'}
                    defaultValue={job[k]}
                    maxLength={k === 'phone' ? 30 : 200}
                  />
                )}
              </label>
            )
          })}
        </div>
        <label>
          Сообщение клиента или правка
          <textarea name="message" placeholder="Вставьте текст из переписки" maxLength={3000} />
        </label>
        <label>
          Новая версия макета · до 10 МБ
          <input type="file" name="upload" />
        </label>
        <footer>
          <strong>{error}</strong>
          <button className="primary" disabled={busy}>
            {busy ? 'Сохранение…' : 'Сохранить заказ'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
function Detail({ j, edit, close }) {
  const phone = j.phone.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7')
  return (
    <aside>
      <header>
        <b>Заказ №{j.id}</b>
        <button onClick={close} aria-label="Закрыть">
          <X size={18} />
        </button>
      </header>
      <h2>{j.title}</h2>
      <p>
        {j.client}{' '}
        {phone && (
          <a href={'https://wa.me/' + phone} target="_blank" rel="noreferrer">
            <MessageCircle size={15} /> {j.phone}
          </a>
        )}
      </p>
      <Badge job={j} />
      <dl>
        {['service', 'size', 'material', 'qty', 'due'].map((k) => (
          <div key={k}>
            <dt>{labels[k]}</dt>
            <dd>{k === 'due' ? date(j.due) + ' ' + j.due.slice(0, 4) : j[k]}</dd>
          </div>
        ))}
      </dl>
      {j.notes && <p className="note">{j.notes}</p>}
      <header>
        <span>Оплачено {money(j.paid)}</span>
        <b>Осталось {money(j.price - j.paid)}</b>
      </header>
      <button className="edit" onClick={edit}>
        <PenLine size={16} />
        Изменить заказ
      </button>
      <h3>Переписка и макеты</h3>
      {j.history.map(({ at, changes, message, attachment }, i) => (
        <article key={i}>
          <small>
            {new Date(at).toLocaleString('ru', {
              timeZone: zone,
              dateStyle: 'short',
              timeStyle: 'short',
            })}
          </small>
          {message && <p>{message}</p>}
          {attachment && (
            <p>
              <a href={'/api/files/' + attachment.id}>
                <Paperclip size={15} />
                {attachment.name}
              </a>
            </p>
          )}
          {changes.map((c) => (
            <div key={c}>{c}</div>
          ))}
        </article>
      ))}
    </aside>
  )
}
function App() {
  const [state, set] = useState(),
    [error, err] = useState(''),
    [selected, pick] = useState(),
    [editing, edit] = useState(),
    [query, search] = useState(''),
    [filter, choose] = useState('Все')
  async function refresh() {
    set(await api('jobs'))
    err('')
  }
  useEffect(() => {
    refresh().catch((e) => err(e.message))
  }, [])
  if (!state)
    return (
      <main className="login">
        <h2>
          <img src="/logo.svg" /> Mango Print
        </h2>
        {state === null && (
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await api('login', { password: e.target.password.value })
                await refresh()
              } catch (e) {
                err(e.message)
              }
            }}
          >
            <input type="password" name="password" placeholder="Пароль CRM" required />
            <button className="primary">Войти</button>
          </form>
        )}
        {error}
      </main>
    )
  const { jobs, demo } = state,
    today = dayOf(Date.now(), zone)
  const open = jobs.filter(active)
  const stats = [
    [Layers, 'В работе', open.length],
    [Clock3, 'Сдать сегодня', open.filter((j) => j.due === today).length],
    [Printer, 'В производстве', jobs.filter((j) => j.stage === stages[2]).length],
    [
      Wallet,
      'К оплате',
      money(jobs.reduce((n, j) => n + (j.stage === stages[5] ? 0 : j.price - j.paid), 0)),
    ],
  ]
  const list = jobs.filter(
    (j) =>
      (filter === 'Все' || j.stage === filter) &&
      [j.id, j.client, j.phone, j.title, j.material, j.service]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const current = selected === null ? null : list.find((j) => j.id === selected) || list[0]
  return (
    <>
      <nav>
        <h2>
          <img src="/logo.svg" />
          Mango Print
        </h2>
        <a href="https://2gis.kz/aktobe/firm/70000001032675841">
          <MapPin size={16} />
          Актобе, ул. Атамура, 7
        </a>
        <a href="https://instagram.com/mango_print">@mango_print</a>
        <a href="https://wa.me/77073295587">
          <MessageCircle size={16} />
          +7 707 329 55 87
        </a>
        {demo ? (
          <small>Демо</small>
        ) : (
          <button
            aria-label="Выйти"
            onClick={async () => {
              await api('logout', {})
              location.reload()
            }}
          >
            <LogOut />
          </button>
        )}
      </nav>
      <main>
        <header>
          <h1>Заказы</h1>
          <button
            className="primary"
            onClick={() => edit({ due: shift(today, 1), qty: 1, paid: 0, price: 0 })}
          >
            <Plus size={19} />
            Новый заказ
          </button>
        </header>
        <section>
          {stats.map(([Icon, name, value]) => (
            <div key={name}>
              <Icon size={21} />
              {name}
              <strong>{value}</strong>
            </div>
          ))}
        </section>
        <div className="layout">
          <div className="panel">
            <header>
              <label className="search">
                <Search size={18} />
                <input
                  placeholder="Заказ, клиент, материал"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                />
              </label>
              <select aria-label="Этап" value={filter} onChange={(e) => choose(e.target.value)}>
                <option value="Все">Все этапы</option>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </header>
            <div className="row head">
              <span>Заказ / клиент</span>
              <span>Срок</span>
              <span>Этап</span>
              <span>Сумма</span>
            </div>
            {list.map((j) => (
              <button
                key={j.id}
                className={'row ' + (current === j ? 'selected' : '')}
                onClick={() => {
                  pick(j.id)
                  if (innerWidth < 960)
                    requestAnimationFrame(() => document.querySelector('aside')?.scrollIntoView())
                }}
              >
                <div>
                  <b>{j.title}</b>
                  <small>
                    №{j.id} · {j.client}
                  </small>
                </div>
                <span className={active(j) && j.due < today ? 'late' : ''}>
                  {j.due === today ? 'Сегодня' : j.due === shift(today, 1) ? 'Завтра' : date(j.due)}
                </span>
                <Badge job={j} />
                <b>{money(j.price)}</b>
                <ArrowUpRight size={16} />
              </button>
            ))}
            {!list.length && <p className="empty">Нет заказов по выбранным условиям</p>}
          </div>
          {current && <Detail j={current} close={() => pick(null)} edit={() => edit(current)} />}
        </div>
        {editing && (
          <Editor
            job={editing}
            close={() => edit()}
            save={async (body) => {
              const result = await api('jobs', body)
              if (!result) {
                set(null)
                edit()
                return
              }
              await refresh()
              search('')
              choose('Все')
              pick(result.id)
              edit()
            }}
          />
        )}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
