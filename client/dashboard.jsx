import React, { useState } from 'react'
import {
  Wallet,
  ShoppingBag,
  Users,
  ReceiptText,
  TrendingUp,
  TrendingDown,
  ArrowRight,
} from 'lucide-react'
import { shift, money, sources, photoUrl } from '../shared'
import { useStore, Select, OrderTable, PanelTitle, Empty, fmtDay } from './ui'

function sum(items) {
  return items.reduce((s, o) => s + o.total, 0)
}
function metrics(orders, customers, start, end) {
  const inside = (date) => date >= start && date <= end
  const created = orders.filter((o) => inside(o.day) && o.status !== 'cancelled')
  return [
    sum(orders.filter((o) => o.paid && inside(o.paidDay))),
    created.length,
    Math.round(sum(created) / (created.length || 1)),
    customers.filter((c) => inside(c.day)).length,
  ]
}
function Metrics({ period }) {
  const { orders, customers, today } = useStore()
  const current = metrics(orders, customers, shift(today, 1 - period), today)
  const prev = metrics(orders, customers, shift(today, 1 - 2 * period), shift(today, -period))
  return (
    <div className="metrics">
      {[
        [Wallet, 'Выручка', 'rose'],
        [ShoppingBag, 'Заказы', 'purple'],
        [ReceiptText, 'Средний чек', 'orange'],
        [Users, 'Новые клиенты', 'blue'],
      ].map(([Icon, label, color], i) => {
        const delta = prev[i] ? Math.round((current[i] / prev[i] - 1) * 100) : null
        const Trend = delta < 0 ? TrendingDown : TrendingUp
        return (
          <section className="panel metric" key={label}>
            <div className="inline">
              <span className={'icon ' + color}>
                <Icon size={20} />
              </span>
              {label}
            </div>
            <div className="number">{i % 2 ? current[i] : money(current[i])}</div>
            <div className="change" title="Сравнение с предыдущим периодом той же длины">
              {delta === null ? (
                'Нет данных для сравнения'
              ) : (
                <>
                  <b className={delta < 0 ? 'red' : 'green'}>
                    <Trend size={15} />
                    {Math.abs(delta)}%
                  </b>{' '}
                  {period === 1 ? 'за день' : 'за период'}
                </>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}

function curve(points) {
  return points
    .map(([x, y], i) => {
      if (!i) return 'M' + x + ',' + y
      const [prevX, prevY] = points[i - 1],
        k = (x - prevX) * 0.45
      return 'C' + (prevX + k) + ',' + prevY + ' ' + (x - k) + ',' + y + ' ' + x + ',' + y
    })
    .join(' ')
}
function Chart({ range, setRange }) {
  const { orders, today } = useStore()
  const [focus, setFocus] = useState(null)
  const days = Array.from({ length: range }, (_, i) => shift(today, 1 - range + i))
  const totals = days.map((day) => sum(orders.filter((o) => o.paidDay === day)))
  const max = Math.max(400, ...totals)
  const step = 10 ** Math.floor(Math.log10(max / 4))
  const unit = (Math.ceil((max * 1.04) / step) * step) / 4
  const points = totals.map((v, i) => [(i * 600) / (days.length - 1), 160 - (v * 40) / unit])
  const path = curve(points)
  const selected = focus !== null && points[focus] ? focus : null
  return (
    <section className="panel chart">
      <div className="panelTitle">
        <h2>Динамика выручки</h2>
        <Select
          aria-label="Период графика"
          value={range}
          onChange={(e) => {
            setRange(+e.target.value)
            setFocus(null)
          }}
        >
          {[7, 14, 30].map((n) => (
            <option value={n} key={n}>
              {n} дней
            </option>
          ))}
        </Select>
      </div>
      <div
        className="plot"
        onPointerLeave={() => setFocus(null)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          setFocus(
            Math.min(range - 1, Math.max(0, Math.round(((e.clientX - r.x) / r.width) * (range - 1)))),
          )
        }}
      >
        {[4, 3, 2, 1, 0].map((n) => (
          <div key={n} className="gridline" style={{ bottom: n * 25 + '%' }}>
            <span>
              {n * unit >= 1000 ? ((n * unit) / 1000).toLocaleString('ru-RU') + ' тыс.' : n * unit}
            </span>
          </div>
        ))}
        <svg viewBox="0 0 600 160" preserveAspectRatio="none">
          <defs>
            <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="#ed709b" stopOpacity=".28" />
              <stop offset="100%" stopColor="#fdf1f6" stopOpacity=".1" />
            </linearGradient>
          </defs>
          <path d={path + ' L600,160 H0 Z'} fill="url(#area)" />
          <path
            d={path}
            fill="none"
            stroke="#e35788"
            strokeWidth="2.8"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {points.map(([x, y], i) => (
          <React.Fragment key={i}>
            {(range === 7 || i === selected) && (
              <span className="point" style={{ left: x / 6 + '%', top: y / 1.6 + '%' }} />
            )}
            {(range === 7 || i % (range === 14 ? 3 : 6) === 0 || (i === range - 1 && range === 30)) && (
              <span className="tick" style={{ left: x / 6 + '%' }}>
                {fmtDay(days[i])}
              </span>
            )}
          </React.Fragment>
        ))}
        {selected !== null && (
          <div
            className="tip"
            style={{
              left: Math.min(88, Math.max(12, points[selected][0] / 6)) + '%',
              bottom: 104 - points[selected][1] / 1.6 + '%',
            }}
          >
            {fmtDay(days[selected])} · {money(totals[selected])}
          </div>
        )}
      </div>
    </section>
  )
}
const active = ['new', 'making', 'ready', 'shipping']
const colors = ['#ed80a5', '#a38ae5', '#6ac6a4', '#f6bd68']
function Donut() {
  const { orders, go } = useStore()
  const counts = active.map((s) => orders.filter((o) => o.status === s).length)
  const total = counts.reduce((a, b) => a + b, 0)
  let offset = 0
  return (
    <section className="panel donut">
      <div className="panelTitle">
        <h2>Заказы в работе</h2>
        <button aria-label="Все активные заказы" onClick={() => go('orders', 'active')}>
          <ArrowRight size={19} />
        </button>
      </div>
      <div className="ringContent">
        <div className="ring">
          <svg viewBox="0 0 100 100">
            {!total && <circle cx="50" cy="50" r="43" fill="none" stroke="#edecef" strokeWidth="11" />}
            {!!total &&
              counts.map((n, i) => {
                const pct = (n / total) * 100,
                  begin = offset
                offset += pct
                return (
                  n > 0 && (
                    <circle
                      key={i}
                      cx="50"
                      cy="50"
                      r="43"
                      fill="none"
                      stroke={colors[i]}
                      strokeWidth="11"
                      pathLength="100"
                      strokeDasharray={Math.max(0.15, pct - (pct === 100 ? 0 : 1)) + ' 100'}
                      strokeDashoffset={-begin}
                    />
                  )
                )
              })}
          </svg>
          <div>
            <b>{total}</b>Всего
          </div>
        </div>
        <div className="legend">
          {['Новые', 'В сборке', 'Готовы', 'В пути'].map((s, i) => (
            <button key={s} onClick={() => go('orders', active[i])}>
              <i style={{ background: colors[i] }} />
              {s}
              <strong>{counts[i]}</strong>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
export function Dashboard({ period }) {
  const { orders, go } = useStore()
  const [range, setRange] = useState(7)
  return (
    <>
      <Metrics period={period} />
      <div className="chartRow">
        <Chart range={range} setRange={setRange} />
        <Donut />
      </div>
      <section className="panel">
        <PanelTitle link="Все заказы" action={() => go('orders')}>
          Последние заказы
        </PanelTitle>
        <OrderTable orders={orders.slice(0, 6)} compact />
      </section>
    </>
  )
}

export function Analytics({ period }) {
  const { orders, today } = useStore()
  const [range, setRange] = useState(30)
  const paid = orders.filter(
    (o) => o.paid && o.paidDay >= shift(today, 1 - period) && o.paidDay <= today,
  )
  const items = new Map()
  for (const o of paid)
    for (const i of o.items) {
      const entry = items.get(i.product_id) || { ...i, count: 0, total: 0 }
      entry.count += i.qty
      entry.total += i.price * i.qty
      items.set(i.product_id, entry)
    }
  return (
    <>
      <Metrics period={period} />
      <div className="chartRow">
        <Chart range={range} setRange={setRange} />
        <section className="panel">
          <PanelTitle>Выручка по каналам</PanelTitle>
          <div className="breakdown">
            {Object.entries(sources).map(([key, label], i) => {
              const total = sum(paid.filter((o) => o.source === key))
              return (
                <div key={key}>
                  {label}
                  <strong>{money(total)}</strong>
                  <div>
                    <span
                      style={{ width: (100 * total) / (sum(paid) || 1) + '%', background: colors[i] }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
      <section className="panel">
        <PanelTitle>Продажи букетов</PanelTitle>
        {!items.size ? (
          <Empty>Нет оплаченных заказов за период</Empty>
        ) : (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Букет</th>
                  <th>Продано</th>
                  <th>Выручка</th>
                </tr>
              </thead>
              <tbody>
                {[...items.values()]
                  .sort((a, b) => b.total - a.total)
                  .map((i) => (
                    <tr key={i.product_id}>
                      <td>
                        <div className="inline">
                          <img className="thumb" src={photoUrl(i.photo)} alt="" />
                          {i.name}
                        </div>
                      </td>
                      <td>{i.count} шт.</td>
                      <td>{money(i.total)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <small>
        Выручка учитывает дату оплаты. Количество заказов и средний чек — по дате создания, без отмен.
        График имеет собственный период.
      </small>
    </>
  )
}
