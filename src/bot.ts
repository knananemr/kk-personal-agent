import { Telegraf } from 'telegraf'
import { chat } from './claude'
import { loadMemoryContext, saveDailySummary } from './memory'

const bot = new Telegraf(process.env.TELEGRAM_BOT_TOKEN!)
const ALLOWED_USER_ID = parseInt(process.env.ALLOWED_TELEGRAM_USER_ID || '0')

type Message = { role: 'user' | 'assistant'; content: string }
const conversations = new Map<number, Message[]>()

function isAllowed(userId: number): boolean {
  if (!ALLOWED_USER_ID) {
    console.log(`[INFO] First message from user ID: ${userId}`)
    console.log(`[INFO] Set ALLOWED_TELEGRAM_USER_ID=${userId} in .env to restrict access`)
    return true
  }
  return userId === ALLOWED_USER_ID
}

bot.command('start', (ctx) => {
  ctx.reply('KK Agent ready.\n\nTry:\n• "What\'s on my calendar today?"\n• "Check my unread emails"\n• "Schedule a meeting tomorrow at 3pm"')
})

bot.command('clear', (ctx) => {
  conversations.delete(ctx.from?.id!)
  ctx.reply('Conversation cleared.')
})

bot.on('text', async (ctx) => {
  const userId = ctx.from?.id!

  if (!isAllowed(userId)) {
    return ctx.reply('Unauthorized.')
  }

  if (!conversations.has(userId)) {
    conversations.set(userId, [])
  }
  const history = conversations.get(userId)!

  await ctx.sendChatAction('typing')

  const userMessage = ctx.message.text
  history.push({ role: 'user', content: userMessage })

  try {
    const memoryContext = loadMemoryContext()
    const response = await chat(history, memoryContext)

    history.push({ role: 'assistant', content: response })

    // Keep last 20 messages only
    if (history.length > 20) history.splice(0, history.length - 20)

    // Save a brief summary to Brain after every assistant response
    saveDailySummary(`User: ${userMessage}\nAgent: ${response.slice(0, 200)}`)

    await ctx.reply(response, { parse_mode: 'Markdown' }).catch(() => ctx.reply(response))
  } catch (err) {
    console.error('Error:', err)
    await ctx.reply('Something went wrong. Check the logs.')
  }
})

export { bot }
