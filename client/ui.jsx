import React, { useEffect, useRef, useState, createContext, useContext } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Check,
  X,
  Flower2,
  Truck,
  Store,
  Send,
  Phone,
  Globe,
} from 'lucide-react'
import { photoUrl, sources, statuses, money } from '../shared'
export const Context = createContext(null)
export const useStore = () => useContext(Context)
export async function api(path, method = 'GET', payload = {}) {
  const response = await fetch('/api/' + path, {
    method,
    headers: { 'X-Flora': '1', 'Content-Type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(payload),
  })
  const json = await response.json().catch(() => null)
  if (!response.ok || !json) {
    if (response.status === 401 && method !== 'GET' && path !== 'login') location.reload()
    throw Object.assign(new Error(json?.error || 'Сервер недоступен'), { status: response.status })
  }
  return json
}
export function Logo() {
  return (
    <span className="logo">
      <img src="/logo.svg" alt="" />
      Flora<small>CRM</small>
    </span>
  )
}
export function Empty({ children }) {
  return (
    <div className="empty">
      <Flower2 />
      {children}
    </div>
  )
}
export function Select({ children, ...props }) {
  return (
    <span className="select">
      <select {...props}>{children}</select>
      <ChevronDown size={15} />
    </span>
  )
}
export function DateInput({ value, onChange, ...props }) {
  const input = useRef()
  return (
    <span className="dateInput">
      <CalendarDays size={17} />
      <input
        ref={input}
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClick={() => input.current.showPicker?.()}
        {...props}
      />
    </span>
  )
}
export function Status({ status }) {
  return <span className={'badge ' + status}>{statuses[status]}</span>
}
export function Avatar({ name }) {
  return (
    <span className="avatar" style={{ '--tone': (name.charCodeAt(0) * 47) % 360 }}>
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase()}
    </span>
  )
}
export function Modal({ title, children, close }) {
  const ref = useRef()
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button type="button" onClick={close} aria-label="Закрыть">
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function SaveForm({ submit, children, button = 'Сохранить', disabled = false }) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const { changed } = useStore()
  async function save(e) {
    e.preventDefault()
    if (busy || disabled) return
    setBusy(true)
    try {
      await submit()
      await changed()
      setError('')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={save}>
      {children}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!disabled && (
        <footer>
          <button className="primary" disabled={busy}>
            <Check />
            {busy ? 'Сохраняем…' : button}
          </button>
        </footer>
      )}
    </form>
  )
}
export const fmtDay = (day, opts = { day: 'numeric', month: 'short' }) =>
  new Date(day + 'T12:00').toLocaleDateString('ru-RU', opts).replace(/\.$/, '')
export function stamp(at, timeZone) {
  return new Date(at).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  })
}
export function PanelTitle({ children, link, action }) {
  return (
    <div className="panelTitle">
      <h2>{children}</h2>
      {link && (
        <button className="link" onClick={action}>
          {link}
          <ArrowUpRight />
        </button>
      )}
    </div>
  )
}
export function OrderTable({ orders, compact = false }) {
  const { open, today } = useStore()
  const [limit, setLimit] = useState(40)
  if (!orders.length) return <Empty>Заказов пока нет</Empty>
  return (
    <>
      <div className="scroll">
        <table className="orders">
          <thead>
            <tr>
              <th>Заказ</th>
              <th>Клиент</th>
              <th>Состав заказа</th>
              <th>Получение</th>
              <th>Сумма</th>
              {!compact && <th>Оплата</th>}
              <th>Статус</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {orders.slice(0, limit).map((o) => {
              const Source = { shop: Store, phone: Phone, telegram: Send, web: Globe }[o.source]
              const Delivery = o.delivery ? Truck : Store
              const qty = o.items.reduce((a, b) => a + b.qty, 0)
              return (
                <tr key={o.id} onClick={() => open('order', o)}>
                  <td>
                    <button className="orderNo">#{o.id}</button>
                  </td>
                  <td>
                    <div className="inline">
                      <span title={sources[o.source]} className={'origin ' + o.source}>
                        <Source size={14} />
                      </span>
                      <span className="truncate">{o.customer.name}</span>
                    </div>
                  </td>
                  <td>
                    <div className="inline">
                      <img className="thumb" alt="" src={photoUrl(o.items[0].photo)} />
                      <span className="truncate">{o.items[0].name}</span>
                      {qty > 1 && <small>+{qty - 1}</small>}
                    </div>
                  </td>
                  <td>
                    <div className="inline slot">
                      <Delivery size={16} />
                      {o.scheduled
                        ? (o.scheduled.startsWith(today)
                            ? 'Сегодня'
                            : fmtDay(o.scheduled.slice(0, 10))) +
                          ', ' +
                          o.scheduled.slice(-5)
                        : 'Уточнить'}
                    </div>
                  </td>
                  <td>
                    <strong>{money(o.total)}</strong>
                  </td>
                  {!compact && (
                    <td className={o.paid ? 'green' : 'muted'}>{o.paid ? 'Оплачен' : 'Не оплачен'}</td>
                  )}
                  <td>
                    <Status status={o.status} />
                  </td>
                  <td>
                    <ChevronDown className="chev" size={16} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {limit < orders.length && (
        <button className="more" onClick={() => setLimit(limit + 40)}>
          Показать ещё
        </button>
      )}
    </>
  )
}
