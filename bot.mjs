import { setTimeout as wait } from 'node:timers/promises';

const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
if (!token) {
  console.error('Missing TELEGRAM_BOT_TOKEN');
  process.exit(1);
}

async function api(method, data = {}) {
  const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(40000)
  });
  const result = await response.json();
  if (!result.ok) throw Object.assign(new Error(method), {
    status: result.error_code, retry: result.parameters?.retry_after
  });
  return result.result;
}

let offset = 0;
let ready = false;
while (true) {
  try {
    if (!ready) {
      const me = await api('getMe');
      console.log('Connected @' + me.username);
      ready = true;
    }
    const updates = await api('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] });
    for (const update of updates) {
      const message = update.message;
      if (message?.chat.type === 'private' && message.text) {
        const text = message.text === '/start'
          ? '🌷 Бот цветочного магазина на связи! Для проверки отправьте /ping.'
          : message.text === '/ping' ? 'На связи ✅' : 'Тестовый режим. Заказы пока не принимаем.';
        try {
          await api('sendMessage', { chat_id: message.chat.id, text });
        } catch (error) {
          if (![400, 403].includes(error.status)) throw error;
        }
      }
      offset = update.update_id + 1;
    }
  } catch (error) {
    console.error('Telegram API:', error.status ?? 'network error');
    await wait(1000 * (error.retry ?? 5));
  }
}
