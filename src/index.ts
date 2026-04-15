import 'dotenv/config'
import { bot } from './bot'

const required = ['TELEGRAM_BOT_TOKEN', 'ANTHROPIC_API_KEY', 'GOOGLE_CLIENT_ID']
const missing = required.filter((k) => !process.env[k])
if (missing.length) {
  console.error('Missing env vars:', missing.join(', '))
  process.exit(1)
}

console.log('KK Personal Agent starting...')

bot.launch()
console.log('Bot running. Open Telegram and send a message.')

process.once('SIGINT', () => bot.stop('SIGINT'))
process.once('SIGTERM', () => bot.stop('SIGTERM'))
