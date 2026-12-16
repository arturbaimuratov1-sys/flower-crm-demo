import React, { useState, useEffect, useRef, useCallback } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  ShoppingBag,
  Flower2,
  Users,
  Truck,
  ChartNoAxesCombined,
  Settings2,
  Plus,
  Bell,
  Search,
  Menu,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  LogOut,
  Store,
  Check,
  ArrowRight,
  X,
} from 'lucide-react'
import '@fontsource-variable/onest'
import './style.css'
import {
  Context,
  useStore,
  api,
  Logo,
  Avatar,
  Empty,
  Select,
  DateInput,
  OrderTable,
  Status,
  fmtDay,
} from './ui'
import { Editor, Settings } from './forms'
import { Analytics, Dashboard } from './dashboard'
import { dayOf, shift, money, photoUrl, statuses, sources } from '../shared'

const pages = {
  home: ['Обзор', LayoutDashboard],
  orders: ['Заказы', ShoppingBag],
  schedule: ['Доставки', Truck],
  customers: ['Клиенты', Users],
  products: ['Каталог', Flower2],
  analytics: ['Аналитика', ChartNoAxesCombined],
  settings: ['Настройки', Settings2],
}
function Login({ refresh }) {
  const [error, setError] = useState(''),
    [password, set] = useState('')
  return (
    <div className="login">
      <aside>
        <Logo />
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            try {
              await api('login', 'POST', { password })
              await refresh()
            } catch (e) {
              setError(e.message)
            }
          }}
        >
          <h1>Вход в CRM</h1>
          <label>
            Пароль
            <input
              required
              autoComplete="current-password"
              type="password"
              value={password}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="primary">
            Войти
            <ArrowRight />
          </button>
        </form>
      </aside>
      <div />
    </div>
  )
}

function Catalog() {
  const { products, open } = useStore()
  const [filter, set] = useState('active'),
    [q, search] = useState('')
  const items = products.filter(
    (p) =>
      (filter === 'low' ? p.active && p.stock <= 3 : p.active === (filter === 'active')) &&
      matches(q, p.name, p.description),
  )
  return (
    <>
      <div className="filters">
        <input
          type="search"
          value={q}
          onChange={(e) => search(e.target.value)}
          placeholder="Найти букет"
        />
        <Select value={filter} onChange={(e) => set(e.target.value)}>
          <option value="active">В продаже</option>
          <option value="low">Заканчиваются</option>
          <option value="hidden">Архив</option>
        </Select>
      </div>
      <div className="catalog">
        {items.map((p) => (
          <button key={p.id} className="panel product" onClick={() => open('product', p)}>
            <img src={photoUrl(p.photo)} alt="" />
            <div>
              <h3>{p.name}</h3>
              <small className="truncate">{p.description || 'Без описания'}</small>
              <div className="between">
                <b>{money(p.price)}</b>
                <span className={p.stock < 4 ? 'red' : 'green'}>{p.stock} шт.</span>
              </div>
            </div>
          </button>
        ))}
      </div>
      {!items.length && <Empty>Букеты не найдены</Empty>}
    </>
  )
}
function matches(q, ...fields) {
  return fields.join(' ').toLowerCase().includes(q.trim().toLowerCase())
}
function personMatches(q, c) {
  return (
    matches(q, c.name, c.phone) ||
    (/^[+()\d -]*\d[()\d -]*$/.test(q) && c.phone.includes(q.replace(/\D/g, '')))
  )
}
function orderMatches(q, o) {
  return (
    matches(q, '#' + o.id, o.address, o.items.map((i) => i.name).join(' ')) ||
    personMatches(q, o.customer)
  )
}
function Customers() {
  const { customers, orders, open } = useStore()
  const [q, set] = useState('')
  const totals = new Map()
  for (const o of orders.filter((o) => o.status !== 'cancelled')) {
    const stats = totals.get(o.customer_id) || { paid: 0, count: 0 }
    stats.count++
    if (o.paid) stats.paid += o.total
    totals.set(o.customer_id, stats)
  }
  const people = customers.filter((c) => personMatches(q, c))
  return (
    <section className="panel">
      <div className="filters">
        <input
          type="search"
          placeholder="Имя или телефон"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <small>Найдено · {people.length}</small>
      </div>
      {!people.length ? (
        <Empty>Нет клиентов</Empty>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Клиент</th>
                <th>Телефон</th>
                <th>Заказы</th>
                <th>Оплачено</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {people.map((c) => (
                <tr key={c.id} onClick={() => open('customer', c)}>
                  <td>
                    <button className="inline">
                      <Avatar name={c.name} />
                      {c.name}
                    </button>
                  </td>
                  <td>{c.phone}</td>
                  <td>{totals.get(c.id)?.count || 0}</td>
                  <td>{money(totals.get(c.id)?.paid || 0)}</td>
                  <td>
                    <button
                      className="link"
                      onClick={(e) => {
                        e.stopPropagation()
                        open('order', null, c)
                      }}
                    >
                      <Plus />
                      Заказ
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
function Orders({ filter }) {
  const { orders } = useStore()
  const [status, setStatus] = useState(filter || ''),
    [q, set] = useState(''),
    [source, from] = useState(''),
    [paid, payment] = useState(''),
    [date, setDate] = useState('')
  const items = orders.filter(
    (o) =>
      (!status || (status === 'active' ? o.active : o.status === status)) &&
      (!date || date === o.day) &&
      (!source || o.source === source) &&
      (!paid || o.paid === (paid === 'paid')) &&
      orderMatches(q, o),
  )
  return (
    <section className="panel">
      <div className="filters">
        <input
          type="search"
          value={q}
          placeholder="Номер, букет, клиент"
          onChange={(e) => set(e.target.value)}
        />
        <Select aria-label="Статус" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Все статусы</option>
          <option value="active">В работе</option>
          {Object.entries(statuses).map(([s, v]) => (
            <option key={s} value={s}>
              {v}
            </option>
          ))}
        </Select>
        <Select aria-label="Канал" value={source} onChange={(e) => from(e.target.value)}>
          <option value="">Все каналы</option>
          {Object.entries(sources).map(([s, v]) => (
            <option key={s} value={s}>
              {v}
            </option>
          ))}
        </Select>
        <Select aria-label="Оплата" value={paid} onChange={(e) => payment(e.target.value)}>
          <option value="">Любая оплата</option>
          <option value="paid">Оплачен</option>
          <option value="due">Не оплачен</option>
        </Select>
        <DateInput aria-label="Дата создания" title="Дата создания" value={date} onChange={setDate} />
        {date && (
          <button onClick={() => setDate('')} aria-label="Сбросить дату">
            <X size={16} />
          </button>
        )}
      </div>
      <OrderTable orders={items} />
    </section>
  )
}

function Schedule() {
  const { today, orders, open } = useStore()
  const [date, setDate] = useState(today),
    [method, set] = useState('all')
  const list = orders
    .filter((o) => o.active && (method === 'all' || o.delivery === (method === 'delivery')))
    .sort((a, b) => (a.scheduled || '').localeCompare(b.scheduled || ''))
  return (
    <>
      <div className="filters">
        <button className="square" aria-label="Предыдущий день" onClick={() => setDate(shift(date, -1))}>
          <ChevronLeft />
        </button>
        <DateInput value={date} onChange={(d) => setDate(d || today)} />
        <button className="square" aria-label="Следующий день" onClick={() => setDate(shift(date, 1))}>
          <ChevronRight />
        </button>
        <button className="secondary" onClick={() => setDate(today)}>
          Сегодня
        </button>
        <Select value={method} onChange={(e) => set(e.target.value)}>
          <option value="all">Все способы</option>
          <option value="delivery">Доставка</option>
          <option value="pickup">Самовывоз</option>
        </Select>
      </div>
      {[
        [
          fmtDay(date, { day: 'numeric', month: 'long' }),
          list.filter((o) => o.scheduled?.startsWith(date)),
        ],
        ['Согласовать время', list.filter((o) => !o.scheduled)],
        ['Пропущенные дни', list.filter((o) => o.scheduled && o.scheduled < today && date === today)],
      ].map(([title, items], i) =>
        i && !items.length ? null : (
          <section className="panel schedule" key={title}>
            <h2>{title}</h2>
            {!items.length && <Empty>Активных заказов на эту дату нет</Empty>}
            {items.map((o) => (
              <button key={o.id} onClick={() => open('order', o)}>
                <b>{i === 2 ? fmtDay(o.scheduled.slice(0, 10)) : o.scheduled?.slice(-5) || '—'}</b>
                {o.delivery ? <Truck /> : <Store />}
                <div>
                  #{o.id} · {o.customer.name}
                  <small>
                    {o.delivery ? o.address : 'Самовывоз'} · {o.customer.phone}
                  </small>
                </div>
                <Status status={o.status} />
              </button>
            ))}
          </section>
        ),
      )}
    </>
  )
}
function Navbar({ page, mobile, setMobile }) {
  const { orders, go, demo, shop, telegram } = useStore()
  const count = orders.filter((o) => o.status === 'new').length
  return (
    <>
      {mobile && <div className="scrim" onClick={() => setMobile(false)} />}
      <aside className={'sidebar ' + (mobile ? 'visible' : '')}>
        <button onClick={() => go('home')}>
          <Logo />
        </button>
        <nav>
          {Object.entries(pages).map(([key, [title, Icon]]) => (
            <button key={key} className={page === key ? 'selected' : ''} onClick={() => go(key)}>
              <Icon />
              {title}
              {key === 'orders' && count > 0 && <b>{count}</b>}
            </button>
          ))}
        </nav>
        <div className="art" />
        <button className="shop" onClick={() => go('settings')}>
          <span className="square">
            <Store size={18} />
          </span>
          <div className="truncate">
            {shop.name}
            <small>
              {demo ? 'Демо-магазин' : telegram.username ? '@' + telegram.username : 'Мой магазин'}
            </small>
          </div>
          <ChevronRight size={16} />
        </button>
      </aside>
    </>
  )
}
function Topbar({ setMobile }) {
  const { open, products, customers, orders, demo, logout, go } = useStore()
  const [popup, show] = useState(''),
    [q, set] = useState('')
  const ref = useRef(),
    input = useRef()
  useEffect(() => {
    const hide = (e) => {
      if (!ref.current.contains(e.target)) show('')
    }
    const key = (e) => {
      if (e.key === 'Escape') show('')
      if (e.key === '/' && !e.target.closest('input, textarea, select, dialog')) {
        e.preventDefault()
        input.current.focus()
      }
    }
    document.addEventListener('pointerdown', hide)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', hide)
      document.removeEventListener('keydown', key)
    }
  }, [])
  const alerts = [
    ...orders
      .filter((o) => o.active && (!o.scheduled || o.status === 'new'))
      .map((o) => [
        'order',
        o,
        '#' + o.id + ' · ' + o.customer.name,
        o.scheduled ? 'Новый заказ' : 'Уточнить время',
      ]),
    ...products
      .filter((p) => p.active && p.stock <= 3)
      .map((p) => ['product', p, p.name, 'Остаток · ' + p.stock + ' шт.']),
  ]
  const results =
    popup === 'search' && q.trim()
      ? [
          ...orders
            .filter((o) => orderMatches(q, o))
            .slice(0, 4)
            .map((o) => ['order', o, '#' + o.id + ' · ' + o.customer.name, money(o.total)]),
          ...customers
            .filter((c) => personMatches(q, c))
            .slice(0, 4)
            .map((c) => ['customer', c, c.name, c.phone]),
          ...products
            .filter((p) => matches(q, p.name))
            .slice(0, 4)
            .map((p) => ['product', p, p.name, 'Букет']),
        ]
      : alerts
  return (
    <header className="topbar" ref={ref}>
      <button
        className="hamburger"
        aria-label="Меню"
        onClick={() => {
          setMobile(true)
          show('')
        }}
      >
        <Menu />
      </button>
      <div className="search">
        <Search size={19} />
        <input
          type="search"
          ref={input}
          aria-label="Поиск"
          value={q}
          onChange={(e) => {
            set(e.target.value)
            show('search')
          }}
          onFocus={() => show('search')}
          placeholder="Поиск заказов, клиентов, букетов…"
        />
        <kbd>/</kbd>
      </div>
      <button
        className="bell"
        aria-label="Уведомления"
        onClick={() => show(popup === 'bell' ? '' : 'bell')}
      >
        <Bell size={21} />
        {alerts.length > 0 && <i />}
      </button>
      <button className="profile" onClick={() => show(popup === 'user' ? '' : 'user')}>
        <span className="userIcon">А</span>
        <div>
          Администратор<small>{demo ? 'Демо-режим' : 'Владелец'}</small>
        </div>
        <ChevronDown size={16} />
      </button>
      {(popup === 'bell' || (popup === 'search' && !!q.trim())) && (
        <div className={'popover ' + popup}>
          <h3>{popup === 'bell' ? 'Требуют внимания' : 'Результаты поиска'}</h3>
          {!results.length && <small>Ничего не найдено</small>}
          {results.map(([type, item, title, sub]) => (
            <button
              key={type + item.id}
              onClick={() => {
                open(type, item)
                show('')
                set('')
              }}
            >
              <span className="truncate">{title}</span>
              <small>{sub}</small>
            </button>
          ))}
        </div>
      )}
      {popup === 'user' && (
        <div className="popover user">
          <button
            onClick={() => {
              go('settings')
              show('')
            }}
          >
            Настройки
            <Settings2 />
          </button>
          {!demo && (
            <button onClick={logout}>
              Выйти
              <LogOut />
            </button>
          )}
        </div>
      )}
    </header>
  )
}
function Shell({ data, refresh, logout }) {
  const [modal, setModal] = useState(null),
    [mobile, setMobile] = useState(false),
    [toast, say] = useState('')
  const [route, setRoute] = useState(location.hash)
  const [page, filter] = route.slice(1).split('/')
  const current = Object.hasOwn(pages, page) ? page : 'home'
  const [period, setPeriod] = useState(current === 'analytics' ? 30 : 1)
  const { timezone, customers } = data
  const today = dayOf(new Date(), timezone)
  const people = new Map(customers.map((c) => [c.id, { ...c, day: dayOf(c.created_at, timezone) }]))
  const orders = data.orders.map((o) => ({
    ...o,
    customer: people.get(o.customer_id),
    active: !['done', 'cancelled'].includes(o.status),
    day: dayOf(o.created_at, timezone),
    paidDay: o.paid && dayOf(o.paid_at, timezone),
  }))
  useEffect(() => {
    const update = () => {
      setRoute(location.hash)
      setPeriod(location.hash === '#analytics' ? 30 : 1)
      setModal(null)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => {
    const t = setTimeout(() => say(''), 2800)
    return () => clearTimeout(t)
  }, [toast])
  const go = (key, filter = '') => {
    location.hash = key + (filter ? '/' + filter : '')
    setMobile(false)
  }
  const open = (type, item, customer) => setModal({ type, item, customer })
  async function changed() {
    setModal(null)
    say('Изменения сохранены')
    await refresh()
  }
  const [action, kind] =
    current === 'products'
      ? ['Новый букет', 'product']
      : current === 'customers'
        ? ['Новый клиент', 'customer']
        : ['Новый заказ', 'order']
  const Page = {
    home: Dashboard,
    orders: Orders,
    customers: Customers,
    products: Catalog,
    settings: Settings,
    schedule: Schedule,
    analytics: Analytics,
  }[current]
  return (
    <Context.Provider
      value={{ ...data, today, orders, customers: [...people.values()], go, open, changed, logout }}
    >
      <Navbar page={current} mobile={mobile} setMobile={setMobile} />
      <main>
        <Topbar setMobile={setMobile} />
        <div className="content">
          <div className="heading">
            <h1>{pages[current][0]}</h1>
            {['home', 'analytics'].includes(current) && (
              <div className="period">
                <CalendarDays size={17} />
                <Select
                  value={period}
                  onChange={(e) => setPeriod(+e.target.value)}
                  aria-label="Период показателей"
                >
                  <option value="1">Сегодня, {fmtDay(today, { day: 'numeric', month: 'long' })}</option>
                  <option value="7">Последние 7 дней</option>
                  <option value="30">Последние 30 дней</option>
                </Select>
              </div>
            )}
            {current !== 'settings' && (
              <button className="primary" onClick={() => open(kind)}>
                <Plus />
                {action}
              </button>
            )}
          </div>
          <Page key={route} period={period} filter={filter} />
        </div>
      </main>
      {modal && <Editor modal={modal} key={modal.type} close={() => setModal(null)} />}
      {toast && (
        <div className="toast" role="status">
          <Check size={18} />
          {toast}
        </div>
      )}
    </Context.Provider>
  )
}

function App() {
  const [data, set] = useState(),
    [error, fail] = useState(false)
  const seq = useRef(0)
  const refresh = useCallback(async () => {
    const n = ++seq.current
    try {
      const value = await api('state')
      if (n === seq.current) {
        set(value)
        fail(false)
      }
    } catch (e) {
      if (n === seq.current) {
        if (e.status === 401) {
          set(null)
          fail(false)
        } else fail(true)
      }
    }
  }, [])
  useEffect(() => {
    if (data === undefined) refresh()
    const timer = setInterval(() => {
      if (!document.hidden && data) refresh()
    }, 30000)
    return () => clearInterval(timer)
  }, [!!data])
  async function logout() {
    await api('logout', 'POST')
    seq.current++
    set(null)
    location.hash = ''
  }
  if (error && !data)
    return (
      <div className="empty">
        Нет связи с CRM<button onClick={refresh}>Повторить</button>
      </div>
    )
  if (data === undefined)
    return (
      <div className="empty">
        <Logo />
        Загрузка…
      </div>
    )
  if (data === null) return <Login refresh={refresh} />
  return (
    <>
      {error && (
        <button className="toast" onClick={refresh}>
          Связь потеряна · Обновить
        </button>
      )}
      <Shell data={data} refresh={refresh} logout={logout} />
    </>
  )
}
createRoot(document.getElementById('root')).render(<App />)
