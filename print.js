import { normalizePhone } from './shared.js'

export const services = [
  'Баннер',
  'Наружная реклама',
  'Световая реклама',
  'Полиграфия',
  'Сувениры',
  '3D-печать',
]
export const stages = ['Заявка', 'Согласование', 'В производстве', 'Готово', 'Выдано', 'Отменено']
export const labels = {
  client: 'Клиент',
  phone: 'Телефон',
  service: 'Услуга',
  title: 'Изделие',
  size: 'Размеры',
  material: 'Материал',
  qty: 'Количество',
  due: 'Срок',
  stage: 'Этап',
  price: 'Сумма, ₸',
  paid: 'Оплачено, ₸',
  notes: 'Техническое задание',
}

export const active = (job) => stages.slice(0, 4).includes(job.stage)

export function jobGroups(jobs, today) {
  const open = jobs.filter(active)
  return {
    all: jobs,
    new: jobs.filter((j) => j.stage === stages[0]),
    late: open.filter((j) => j.due < today),
    telegram: jobs.filter((j) => j.fromTelegram),
    folder: open,
    clock: open.filter((j) => j.due === today),
    printer: jobs.filter((j) => j.stage === stages[2]),
    wallet: jobs.filter((j) => j.stage !== stages[5] && j.price > j.paid),
  }
}

export function matchesJob(j, input) {
  const q = input.trim().toLowerCase()
  if (!q) return true
  if (/^[№#]\s*\d+$/.test(q)) return Number(q.replace(/\D/g, '')) === j.id
  if (
    /^[+\d()\s-]+$/.test(q) &&
    /\d/.test(q) &&
    normalizePhone(j.phone || '').includes(normalizePhone(q).slice(1))
  )
    return true
  return [j.id, j.client, j.title, j.material, j.service].join(' ').toLowerCase().includes(q)
}
