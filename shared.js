export const statuses = {
  new: 'Новый',
  making: 'В сборке',
  ready: 'Готов',
  shipping: 'В пути',
  done: 'Завершён',
  cancelled: 'Отменён',
}
export const sources = { shop: 'Магазин', phone: 'Телефон', telegram: 'Telegram', web: 'Сайт' }
export const photos = ['20', '18', '2', '3', '8', '14', '1', '7', '15', '22']
export const photoUrl = (id) => (photos.includes(id) ? '/flowers/' + id + '.webp' : '/api/images/' + id)
export const money = (n) => Math.round(n).toLocaleString('ru-RU') + ' ₽'
const calendars = new Map()
export function dayOf(instant, timeZone) {
  if (!calendars.has(timeZone))
    calendars.set(
      timeZone,
      new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }),
    )
  return calendars.get(timeZone).format(new Date(instant))
}
export function shift(day, n) {
  const date = new Date(day + 'T00:00Z')
  date.setUTCDate(date.getUTCDate() + n)
  return date.toISOString().slice(0, 10)
}
export function normalizePhone(s) {
  const digits = s.replace(/\D/g, '')
  return '+' + (digits.length === 11 && digits.startsWith('8') ? '7' + digits.slice(1) : digits)
}
