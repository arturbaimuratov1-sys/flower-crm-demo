import React, { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Plus,
  Send,
  ArrowUpRight,
  Check,
  CircleAlert,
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
import { labels, services, stages, active, jobGroups, matchesJob } from '../print'
import { dayOf, shift } from '../shared'
const zone = 'Asia/Aqtobe'
const money = (n) => n.toLocaleString('ru-RU') + ' ₸'
const date = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString('ru', { day: 'numeric', month: 'long', timeZone: zone })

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

const hints = {
  client: 'Имя или компания',
  phone: '+7 700 000 00 00',
  title: 'Например, визитки',
  size: '90 × 50 мм',
  material: 'Картон',
  notes: 'Цвета, отделка, требования к печати',
  price: 'Пока не рассчитано',
  paid: '0',
}
const fieldNames = {
  phone: 'Телефон (по желанию)',
  qty: 'Тираж, шт.',
  due: 'Срок сдачи',
  price: 'За весь тираж, ₸',
  paid: 'Уже оплачено, ₸',
}
const sections = [
  ['Контакты', ['client', 'phone']],
  ['Что изготовить', ['service', 'title', 'size', 'material', 'qty', 'due', 'stage']],
  ['Оплата', ['price', 'paid']],
  ['Детали и макеты', ['notes']],
]
function notifyText(job, demo) {
  if (!job.fromTelegram) return null
  if (demo) return 'В демо сообщения клиенту не отправляются.'
  return job.canNotify
    ? 'Бот отправит клиенту новый этап в Telegram.'
    : 'Бот этого заказа не подключён. Сообщите клиенту об изменении вручную.'
}
function Editor({ job, demo, close, save }) {
  const [stage, setStage] = useState(job.stage || stages[0])
  const [price, setPrice] = useState(job.price || '')
  const [paid, setPaid] = useState(job.paid || '')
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
          {sections.map(([title, fields]) => (
            <fieldset key={title}>
              <legend>{title}</legend>
              <div className="grid">
                {fields.map((k) => {
                  const choices = k === 'service' ? services : k === 'stage' ? stages : null
                  const num = ['qty', 'price', 'paid'].includes(k)
                  return (
                    <label key={k} data-field={k}>
                      {fieldNames[k] || labels[k]}
                      {choices ? (
                        <select
                          name={k}
                          defaultValue={job[k]}
                          onChange={k === 'stage' ? (e) => setStage(e.target.value) : undefined}
                        >
                          {choices.map((x) => (
                            <option key={x}>{x}</option>
                          ))}
                        </select>
                      ) : k === 'notes' ? (
                        <textarea
                          name={k}
                          placeholder={hints[k]}
                          defaultValue={job[k]}
                          maxLength={4000}
                        />
                      ) : (
                        <input
                          name={k}
                          type={num ? 'number' : k === 'due' ? 'date' : k === 'phone' ? 'tel' : 'text'}
                          min={num ? (k === 'qty' ? 1 : 0) : undefined}
                          required={!['phone', 'price', 'paid'].includes(k)}
                          max={num ? (k === 'qty' ? 1000000 : 1e10) : undefined}
                          placeholder={hints[k]}
                          defaultValue={
                            k === 'price' ? job.price || '' : k === 'paid' ? job.paid || '' : job[k]
                          }
                          onChange={
                            k === 'price'
                              ? (e) => setPrice(e.target.value)
                              : k === 'paid'
                                ? (e) => setPaid(e.target.value)
                                : undefined
                          }
                          maxLength={k === 'phone' ? 30 : 200}
                        />
                      )}
                    </label>
                  )
                })}
              </div>
              {fields.includes('price') && (
                <small className={Number(paid) > Number(price) ? 'late' : ''}>
                  {Number(paid) > Number(price)
                    ? 'Оплата превышает сумму заказа'
                    : price
                      ? 'Осталось оплатить ' + money(price - paid)
                      : 'Если цена пока неизвестна, оставьте сумму пустой.'}
                </small>
              )}
              {fields.includes('notes') && (
                <>
                  <label>
                    Сообщение клиента или правка
                    <textarea
                      name="message"
                      placeholder="Вставьте текст из переписки"
                      maxLength={3000}
                    />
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
                </>
              )}
            </fieldset>
          ))}
        </div>
        <footer>
          {error ? (
            <strong role="alert">{error}</strong>
          ) : (
            <small aria-live="polite">
              {job.id && stage !== job.stage ? notifyText(job, demo) : ''}
            </small>
          )}
          <button className="primary" disabled={busy}>
            {busy ? 'Сохранение…' : job.id ? 'Сохранить изменения' : 'Создать заказ'}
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

const actions = ['На согласование', 'В производство', 'Отметить готовым', 'Выдать заказ']

function Advance({ job, demo, close, save }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const step = stages.indexOf(job.stage)
  const next = {
    ...Object.fromEntries(Object.keys(labels).map((k) => [k, job[k]])),
    id: job.id,
    revision: job.revision,
    stage: stages[step + 1],
  }
  async function advance() {
    setBusy(true)
    try {
      await save(next)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <Modal label="Сменить этап" className="editor step-dialog" close={close}>
      <header>
        <h2>Заказ №{job.id}</h2>
        <button className="icon" onClick={close} aria-label="Закрыть">
          <X size={18} />
        </button>
      </header>
      <section>
        <h3>
          {job.title} · {job.client}
        </h3>
        <div className="transition">
          <Badge job={job} />
          <ArrowRight size={16} />
          <Badge job={next} />
        </div>
        {step === 3 && job.price > job.paid && (
          <p className="late">
            Осталось оплатить {money(job.price - job.paid)}. Выдача не изменит сумму оплаты.
          </p>
        )}
        {!job.price && <p>Стоимость пока не указана.</p>}
        {job.fromTelegram && (
          <p className="telegram-info">
            <Send size={16} />
            {notifyText(job, demo)}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      <footer>
        <button onClick={close} disabled={busy}>
          Отмена
        </button>
        <button className="primary" onClick={advance} disabled={busy}>
          {busy ? 'Сохранение…' : actions[step]}
        </button>
      </footer>
    </Modal>
  )
}
function Detail({ j, edit, close, advance, today }) {
  const step = stages.indexOf(j.stage)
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
          {j.fromTelegram && (
            <span className="tg-label">
              <Send size={13} />
              Telegram
            </span>
          )}
          {phone && (
            <a
              aria-label={'Написать в WhatsApp ' + j.phone}
              title="Открыть WhatsApp"
              href={'https://wa.me/' + phone}
              target="_blank"
              rel="noreferrer"
            >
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
                {k === 'due' && j.fromTelegram && step === 0 ? 'Желаемая дата' : labels[k]}
              </dt>
              <dd className={k === 'due' && active(j) && j.due < today ? 'late' : ''}>
                {k === 'due'
                  ? date(j.due) + ' ' + j.due.slice(0, 4)
                  : k === 'qty'
                    ? j.qty + ' шт.'
                    : j[k]}
              </dd>
            </div>
          ))}
        </dl>
        {j.notes && (
          <div className="note">
            <StickyNote size={16} />
            <p>{j.notes}</p>
          </div>
        )}
        {!j.price ? (
          <p className="estimate">Стоимость ещё не рассчитана</p>
        ) : (
          <div className="payment">
            <div>
              <small>Оплачено</small>
              <b>{money(j.paid)}</b>
            </div>
            <div>
              <small>{j.paid === j.price ? 'Оплата' : 'Осталось'}</small>
              <b>
                {j.paid === j.price ? (
                  <span className="settled">
                    <Check size={16} />
                    Полностью
                  </span>
                ) : (
                  money(j.price - j.paid)
                )}
              </b>
            </div>
            <div className="meter" aria-hidden="true">
              <i style={{ transform: 'scaleX(' + (j.price ? j.paid / j.price : 0) + ')' }} />
            </div>
          </div>
        )}
        {active(j) && (
          <button className="edit" onClick={advance}>
            {actions[step]}
            <ArrowRight size={16} />
          </button>
        )}
        <button className={active(j) ? 'edit secondary' : 'edit'} onClick={edit}>
          <PenLine size={16} />
          Изменить заказ
        </button>
        <h3>История и макеты</h3>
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
function Toolbar({ query, search, filter, choose, grid, setGrid, compact }) {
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
          aria-label="Поиск по клиенту, номеру заказа или телефону"
          aria-keyshortcuts="Control+k Meta+k"
          placeholder={compact ? 'Поиск' : 'Клиент, № заказа, телефон'}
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
const summaries = [
  ['folder', 'В работе'],
  ['clock', 'Сдать сегодня'],
  ['printer', 'В производстве'],
  ['wallet', 'К оплате'],
]
const shortcuts = [
  ['all', 'Все'],
  ['new', 'Новые'],
  ['late', 'Просрочено'],
  ['telegram', 'Telegram'],
]

function TelegramInfo({ demo, telegram }) {
  if (demo)
    return (
      <div className="telegram-info">
        <Send size={15} />В демо показана тестовая заявка. Бот не отправляет сообщения.
      </div>
    )
  if (telegram.username && !telegram.error)
    return (
      <div className="telegram-info">
        <Send size={15} />
        Ссылка для клиентов
        <a target="_blank" rel="noreferrer" href={'https://t.me/' + telegram.username}>
          @{telegram.username}
          <ArrowUpRight size={14} />
        </a>
      </div>
    )
  if (telegram.configured && !telegram.error)
    return (
      <div className="telegram-info" role="status">
        Подключаем бота…
      </div>
    )
  return (
    <details className="telegram-info">
      <summary>
        {telegram.error ? 'Нет связи с ботом. Что проверить?' : 'Как подключить Telegram?'}
      </summary>
      <p>
        В Railway откройте сервис CRM и раздел Variables. {telegram.error ? 'Проверьте' : 'Добавьте'}{' '}
        переменную TELEGRAM_BOT_TOKEN с токеном от @BotFather. Если есть LEGACY_SHOP, уберите её.
        Примените изменения и отправьте боту /start.
      </p>
      {telegram.error && (
        <p>Проверьте, что этот бот запущен только в одном месте и у него нет активного вебхука.</p>
      )}
    </details>
  )
}

function App() {
  const compact = useCompact()
  const [grid, setGrid] = useState(false)
  const [state, set] = useState(),
    [error, err] = useState(''),
    [selected, pick] = useState(),
    [editing, edit] = useState(),
    [advancing, advance] = useState(),
    [query, search] = useState(''),
    [group, setGroup] = useState('all'),
    [filter, choose] = useState('Все')
  const request = useRef(0)
  const today = dayOf(Date.now(), zone)
  const { jobs = [], demo, telegram } = state || {}
  const groups = jobGroups(jobs, today)
  const list = groups[group].filter(
    (j) => (filter === 'Все' || j.stage === filter) && matchesJob(j, query),
  )
  const current =
    selected === null ? null : list.find((j) => j.id === selected) || (compact ? null : list[0])
  async function refresh(version) {
    const id = ++request.current
    const result = await api(version ? 'jobs?since=' + encodeURIComponent(version) : 'jobs')
    if (id !== request.current) return
    err('')
    if (result?.unchanged) {
      if (dayOf(Date.now(), zone) !== today) set((previous) => ({ ...previous }))
      return
    }
    if (version && current) pick((previous) => (previous === undefined ? current.id : previous))
    set(result)
    if (!result) {
      edit()
      advance()
      pick()
    }
  }
  const autoRefresh = Boolean(state && !editing && !advancing)
  useEffect(() => {
    refresh().catch((e) => err(e.message))
  }, [])
  useEffect(() => {
    if (!autoRefresh) return
    const sync = () => {
      if (document.visibilityState === 'visible')
        refresh(state.version).catch(() =>
          err('Не удалось обновить список. Показаны последние загруженные заказы.'),
        )
    }
    document.addEventListener('visibilitychange', sync)
    const timer = setInterval(sync, 30000)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [autoRefresh, state?.version, today, current?.id])

  function showGroup(key) {
    setGroup(key)
    search('')
    choose('Все')
    pick()
  }
  async function save(body) {
    const result = await api('jobs', body)
    edit()
    advance()
    if (!result) {
      set(null)
      return
    }
    const updated = { ...current, ...body }
    if (
      !body.id ||
      !jobGroups([updated], today)[group].length ||
      (filter !== 'Все' && filter !== body.stage) ||
      !matchesJob(updated, query)
    )
      showGroup('all')
    pick(result.id)
    await refresh().catch(() => err('Заказ сохранён. Обновите список, чтобы увидеть изменения.'))
  }

  if (!state) return <Login state={state} refresh={refresh} error={error} err={err} />
  const summary = summaries.find(([key]) => key === group)
  const close = () => pick(null)
  const detail = current && (
    <Detail
      j={current}
      today={today}
      close={close}
      edit={() => edit(current)}
      advance={() => advance(current)}
    />
  )
  const newJob = () => edit({ due: shift(today, 1), qty: 1 })
  const reset = () => showGroup('all')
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
          <button className="primary" onClick={newJob}>
            <Plus size={19} />
            Новый заказ
          </button>
        </header>
        <section className="stats" aria-label="Сводка по заказам">
          {summaries.map(([art, name]) => {
            const value =
              art === 'wallet'
                ? money(groups.wallet.reduce((sum, j) => sum + j.price - j.paid, 0))
                : groups[art].length
            return (
              <button
                type="button"
                key={art}
                className={art}
                data-long={String(value).length > 9 || undefined}
                onClick={() => showGroup(group === art ? 'all' : art)}
                aria-pressed={group === art}
              >
                <span>
                  {name}
                  <ChevronRight size={14} />
                </span>
                <strong>{value}</strong>
                <img src={'/print/' + art + '.svg'} alt="" />
              </button>
            )
          })}
        </section>
        {error && (
          <div role="alert" className="sync-error">
            <CircleAlert size={16} />
            {error}
            <button onClick={() => refresh().catch(() => err(error))}>Обновить</button>
          </div>
        )}
        <div className="layout">
          <div className="panel">
            <div className="shortcuts" role="group" aria-label="Быстрые фильтры">
              {summary ? (
                <>
                  <button className="summary-filter" onClick={reset} aria-label="Сбросить фильтр">
                    {summary[1]} <span>{groups[group].length}</span>
                    <X size={14} />
                  </button>
                  <button className="back-all" onClick={reset}>
                    Все заказы
                  </button>
                </>
              ) : (
                shortcuts.map(([key, name]) => (
                  <button
                    key={key}
                    className={key}
                    aria-pressed={group === key}
                    onClick={() => showGroup(key)}
                  >
                    {key === 'telegram' && <Send size={15} />}
                    {name}
                    <span>{groups[key].length}</span>
                  </button>
                ))
              )}
            </div>
            {group === 'telegram' && <TelegramInfo demo={demo} telegram={telegram} />}
            <Toolbar {...{ query, search, filter, choose, grid, setGrid, compact }} />
            {(query || filter !== 'Все') && list.length > 0 && (
              <div className="results">
                <span role="status">
                  Найдено {list.length} из {groups[group].length}
                </span>
                <button onClick={reset}>
                  Сбросить всё <X size={14} />
                </button>
              </div>
            )}
            <div className={grid ? 'tiles' : 'table'}>
              {!grid && (
                <div className="row head">
                  <span>Заказ / Клиент</span>
                  <span>Срок</span>
                  <span>Этап</span>
                  <span>{group === 'wallet' ? 'Остаток' : 'Сумма'}</span>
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
                        {j.fromTelegram && <Send size={13} className="tg-icon" aria-label="Telegram" />}№
                        {j.id} · {j.client}
                      </small>
                    </span>
                  </span>
                  <span className={'due ' + (active(j) && j.due < today ? 'late' : '')}>
                    {j.due === today ? 'Сегодня' : j.due === shift(today, 1) ? 'Завтра' : date(j.due)}
                    {active(j) && j.due < today && <small>Просрочено</small>}
                  </span>
                  <Badge job={j} />
                  <b className="amount">
                    {j.price ? (
                      money(group === 'wallet' ? j.price - j.paid : j.price)
                    ) : (
                      <span className="no-price">Уточнить</span>
                    )}
                  </b>
                  <ChevronRight size={16} className="arrow" />
                </button>
              ))}
            </div>
            {!list.length && (
              <div className="empty" role="status">
                {jobs.length ? <Search size={24} /> : <Files size={24} />}
                <h3>
                  {!jobs.length
                    ? 'Заказов пока нет'
                    : query || filter !== 'Все'
                      ? 'Заказы не найдены'
                      : group === 'late'
                        ? 'Нет просроченных заказов'
                        : group === 'telegram'
                          ? 'Заявок из Telegram пока нет'
                          : group === 'new'
                            ? 'Новых заявок пока нет'
                            : group === 'wallet'
                              ? 'Неоплаченных заказов нет'
                              : 'Здесь пока нет заказов'}
                </h3>
                {jobs.length ? (
                  <button onClick={reset}>Показать все заказы</button>
                ) : (
                  <button onClick={newJob}>Создать первый заказ</button>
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
        {editing && <Editor job={editing} demo={demo} close={() => edit()} save={save} />}
        {advancing && <Advance job={advancing} demo={demo} close={() => advance()} save={save} />}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
