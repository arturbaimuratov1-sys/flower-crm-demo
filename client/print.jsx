import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  Search,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
  List,
  LayoutGrid,
  CalendarDays,
  Flag,
  PanelsTopLeft,
  Lightbulb,
  Files,
  Gift,
  Box,
  StickyNote,
  ImageUp,
  LockKeyhole,
  UserRound,
  Ruler,
  Layers,
  Hash,
  Tag,
  ArrowRight,
  Eye,
  EyeOff,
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
  const tone = ['blue', 'amber', 'purple', 'green', 'neutral', 'red'][stages.indexOf(job.stage)]
  return (
    <span className="badge" data-tone={tone}>
      <i />
      {job.stage}
    </span>
  )
}
function Modal({ close, children, label, className }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      className={className}
      aria-label={label}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget && className === 'sheet') close()
      }}
    >
      {children}
    </dialog>
  )
}

function Editor({ job, close, save }) {
  const [uploadName, setUploadName] = useState('')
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
    <Modal close={close} label={job.id ? 'Изменить заказ' : 'Новый заказ'} className="editor">
      <form onSubmit={submit}>
        <header>
          <h2>{job.id ? 'Заказ №' + job.id : 'Новый заказ'}</h2>
          <button className="icon" type="button" aria-label="Закрыть" onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div className="fields">
          <div className="grid">
            {Object.entries(labels).map(([k, title]) => {
              const choices = k === 'service' ? services : k === 'stage' ? stages : null
              const num = ['qty', 'price', 'paid'].includes(k)
              return (
                <label key={k} data-field={k}>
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
            <span className="upload">
              <ImageUp size={19} />
              {uploadName || 'Прикрепить макет'} <small>до 10 МБ</small>
              <input
                aria-label="Новая версия макета"
                type="file"
                name="upload"
                onChange={(e) => setUploadName(e.target.files[0]?.name || '')}
              />
            </span>
          </label>
        </div>
        <footer>
          <strong role="alert">{error}</strong>
          <button className="primary" disabled={busy}>
            {busy ? 'Сохранение…' : 'Сохранить заказ'}
          </button>
        </footer>
      </form>
    </Modal>
  )
}
const serviceIcons = [Flag, PanelsTopLeft, Lightbulb, Files, Gift, Box]
function ServiceIcon({ service }) {
  const Icon = serviceIcons[services.indexOf(service)] || Tag
  return (
    <span className="service" aria-hidden="true">
      <Icon size={20} />
    </span>
  )
}
function Brand() {
  return (
    <div className="brand">
      <img src="/logo.svg" alt="" />
      Mango Print
    </div>
  )
}
function Login({ refresh, state, error, err }) {
  const [shown, toggle] = useState(false)
  if (state === undefined && !error)
    return (
      <main className="loading" role="status" aria-label="Загрузка заказов">
        <Brand />
      </main>
    )
  return (
    <main className="login">
      <section>
        <Brand />
        <div className="credentials">
          {state === null ? (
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
              <h1>Вход в CRM</h1>
              <div className="password">
                <LockKeyhole size={18} />
                <input
                  autoComplete="current-password"
                  type={shown ? 'text' : 'password'}
                  name="password"
                  aria-label="Пароль CRM"
                  placeholder="Пароль CRM"
                  required
                />
                <button
                  type="button"
                  className="icon"
                  aria-label={shown ? 'Скрыть пароль' : 'Показать пароль'}
                  onClick={() => toggle(!shown)}
                >
                  {shown ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <button className="primary">
                Войти <ArrowRight size={18} />
              </button>
            </form>
          ) : (
            <button className="edit" onClick={() => refresh().catch((e) => err(e.message))}>
              Повторить
            </button>
          )}
          {error && <p role="alert">{error}</p>}
        </div>
        <a href="https://2gis.kz/aktobe/firm/70000001032675841" target="_blank" rel="noreferrer">
          <MapPin size={16} />
          Актобе, ул. Атамура, 7
        </a>
      </section>
      <div className="artwork">
        <img src="/print/posters.svg" alt="" />
      </div>
    </main>
  )
}

function Detail({ j, edit, close }) {
  const phone = j.phone.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7')
  return (
    <aside aria-label="Детали заказа">
      <header>
        <span>Заказ №{j.id}</span>
        <Badge job={j} />
        <button className="icon" onClick={close} aria-label="Закрыть">
          <X size={18} />
        </button>
      </header>
      <div className="detail-content" key={j.id}>
        <h2>{j.title}</h2>
        <p className="customer">
          <UserRound size={16} />
          {j.client}
          {phone && (
            <a href={'https://wa.me/' + phone} target="_blank" rel="noreferrer">
              <MessageCircle size={15} /> {j.phone}
            </a>
          )}
        </p>
        <dl>
          {Object.entries({
            service: Tag,
            size: Ruler,
            material: Layers,
            qty: Hash,
            due: CalendarDays,
          }).map(([k, Icon]) => (
            <div key={k}>
              <dt>
                <Icon size={16} />
                {labels[k]}
              </dt>
              <dd>{k === 'due' ? date(j.due) + ' ' + j.due.slice(0, 4) : j[k]}</dd>
            </div>
          ))}
        </dl>
        {j.notes && (
          <div className="note">
            <StickyNote size={16} />
            <p>{j.notes}</p>
          </div>
        )}
        <div className="payment">
          <div>
            <small>Оплачено</small>
            <b>{money(j.paid)}</b>
          </div>
          <div>
            <small>Осталось</small>
            <b>{money(j.price - j.paid)}</b>
          </div>
          <div className="meter" aria-hidden="true">
            <i style={{ transform: 'scaleX(' + (j.price ? j.paid / j.price : 0) + ')' }} />
          </div>
        </div>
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
      </div>
    </aside>
  )
}

function Navigation({ demo }) {
  return (
    <nav>
      <div className="container">
        <Brand />
        {demo && <small className="demo">Демо</small>}
        <div className="contacts">
          <a
            href="https://2gis.kz/aktobe/firm/70000001032675841"
            aria-label="Актобе, ул. Атамура, 7"
            target="_blank"
            rel="noreferrer"
          >
            <MapPin size={17} />
            <span>Актобе, ул. Атамура, 7</span>
          </a>
          <a
            href="https://instagram.com/mango_print"
            aria-label="Instagram @mango_print"
            target="_blank"
            rel="noreferrer"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="2.7" y="2.7" width="18.6" height="18.6" rx="5" />
              <circle cx="12" cy="12" r="4.3" />
              <circle cx="17.5" cy="6.5" r=".6" />
            </svg>
            <span>@mango_print</span>
          </a>
          <a
            href="https://wa.me/77073295587"
            aria-label="WhatsApp +7 707 329 55 87"
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle size={17} />
            <span>+7 707 329 55 87</span>
          </a>
        </div>
        {!demo && (
          <button
            className="icon"
            aria-label="Выйти"
            onClick={async () => {
              await api('logout', {})
              location.reload()
            }}
          >
            <LogOut size={18} />
          </button>
        )}
      </div>
    </nav>
  )
}
// Adapted from affectUI Kbd Clean for the single search shortcut.
function SearchShortcut() {
  const mac = /Mac/.test(navigator.platform)
  return (
    <kbd>
      <span aria-hidden="true">{mac ? '⌘' : 'Ctrl'} K</span>
      <span className="sr-only">{mac ? 'Command' : 'Control'} K</span>
    </kbd>
  )
}
function Toolbar({ query, search, filter, choose, grid, setGrid }) {
  const input = useRef(null)
  useEffect(() => {
    function shortcut(e) {
      if (
        (e.code === 'KeyK' || e.key.toLowerCase() === 'k') &&
        (e.ctrlKey || e.metaKey) &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        input.current.focus()
        input.current.select()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  return (
    <header className="toolbar">
      <div className="search">
        <Search size={18} />
        <input
          ref={input}
          aria-label="Поиск по заказам"
          aria-keyshortcuts="Control+k Meta+k"
          placeholder="Поиск по заказам"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') search('')
          }}
        />
        {query ? (
          <button
            className="icon"
            aria-label="Очистить поиск"
            onClick={() => {
              search('')
              input.current.focus()
            }}
          >
            <X size={15} />
          </button>
        ) : (
          <SearchShortcut />
        )}
      </div>
      <label className="filter">
        <SlidersHorizontal size={16} />
        <span>{filter === 'Все' ? 'Все этапы' : filter}</span>
        <ChevronDown size={15} />
        <select aria-label="Этап" value={filter} onChange={(e) => choose(e.target.value)}>
          <option value="Все">Все этапы</option>
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <div className="view" role="group" aria-label="Вид заказов">
        {[List, LayoutGrid].map((Icon, i) => (
          <button
            key={i}
            aria-label={i ? 'Плитка' : 'Список'}
            aria-pressed={grid === Boolean(i)}
            onClick={() => setGrid(Boolean(i))}
          >
            <Icon size={17} />
          </button>
        ))}
      </div>
    </header>
  )
}
function useCompact() {
  const [media] = useState(() => window.matchMedia('(max-width: 1000px)'))
  const [compact, setCompact] = useState(media.matches)
  useEffect(() => {
    const change = () => setCompact(media.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [media])
  return compact
}
function App() {
  const compact = useCompact()
  const [grid, setGrid] = useState(false)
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

  if (!state) return <Login state={state} refresh={refresh} error={error} err={err} />
  const { jobs, demo } = state,
    today = dayOf(Date.now(), zone)
  const open = jobs.filter(active)
  const stats = [
    ['folder', 'В работе', open.length],
    ['clock', 'Сдать сегодня', open.filter((j) => j.due === today).length],
    ['printer', 'В производстве', jobs.filter((j) => j.stage === stages[2]).length],
    [
      'wallet',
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

  const current =
    selected === null ? null : list.find((j) => j.id === selected) || (compact ? null : list[0])
  const close = () => pick(null)
  const detail = current && <Detail j={current} close={close} edit={() => edit(current)} />
  return (
    <>
      <Navigation demo={demo} />
      <main className="container workspace">
        <header className="page-title">
          <h1>Заказы</h1>
          <time dateTime={today}>
            <CalendarDays size={16} />
            {new Date(today + 'T12:00Z').toLocaleDateString('ru', {
              timeZone: zone,
              weekday: 'long',
              day: 'numeric',
              month: 'long',
            })}
          </time>
          <button
            className="primary"
            onClick={() => edit({ due: shift(today, 1), qty: 1, paid: 0, price: 0 })}
          >
            <Plus size={19} />
            Новый заказ
          </button>
        </header>
        <section className="stats" aria-label="Сводка по заказам">
          {stats.map(([art, name, value]) => (
            <div key={art} className={art} data-long={String(value).length > 9 || undefined}>
              <span>{name}</span>
              <strong>{value}</strong>
              <img src={'/print/' + art + '.svg'} alt="" />
            </div>
          ))}
        </section>
        <div className="layout">
          <div className="panel">
            <Toolbar {...{ query, search, filter, choose, grid, setGrid }} />
            <div className={grid ? 'tiles' : 'table'}>
              {!grid && (
                <div className="row head">
                  <span>Заказ / Клиент</span>
                  <span>Срок</span>
                  <span>Этап</span>
                  <span>Сумма</span>
                </div>
              )}
              {list.map((j) => (
                <button
                  key={j.id}
                  className="row"
                  aria-pressed={current === j}
                  onClick={() => pick(j.id)}
                >
                  <span className="identity">
                    <ServiceIcon service={j.service} />
                    <span>
                      <b>{j.title}</b>
                      <small>
                        №{j.id} · {j.client}
                      </small>
                    </span>
                  </span>
                  <span className={'due ' + (active(j) && j.due < today ? 'late' : '')}>
                    {j.due === today ? 'Сегодня' : j.due === shift(today, 1) ? 'Завтра' : date(j.due)}
                  </span>
                  <Badge job={j} />
                  <b className="amount">{money(j.price)}</b>
                  <ChevronRight size={16} className="arrow" />
                </button>
              ))}
            </div>
            {!list.length && (
              <div className="empty" role="status">
                <Search size={24} />
                <h3>{jobs.length ? 'Заказы не найдены' : 'Заказов пока нет'}</h3>
                {jobs.length > 0 && (
                  <button
                    onClick={() => {
                      search('')
                      choose('Все')
                    }}
                  >
                    Сбросить фильтры
                  </button>
                )}
              </div>
            )}
          </div>
          {compact
            ? detail && (
                <Modal close={close} className="sheet" label="Карточка заказа">
                  {detail}
                </Modal>
              )
            : detail}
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
