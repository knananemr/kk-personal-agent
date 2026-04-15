import { Telegraf } from 'telegraf'
import { message } from 'telegraf/filters'
import { chat } from './claude'
import { loadMemoryContext, saveDailySummary } from './memory'
import OpenAI from 'openai'

const openai = process.env.OPENAI_API_KEY ? new OpenAI({ apiKey: process.env.OPENAI_API_KEY }) : null

async function transcribeVoice(fileUrl: string): Promise<string> {
  if (!openai) throw new Error('OPENAI_API_KEY not set — cannot transcribe voice messages.')
  const response = await fetch(fileUrl)
  const buffer = Buffer.from(await response.arrayBuffer())
  const file = new File([buffer], 'voice.ogg', { type: 'audio/ogg' })
  const transcription = await openai.audio.transcriptions.create({
    file,
    model: 'whisper-1',
  })
  return transcription.text
}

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

bot.on(message('voice'), async (ctx) => {
  const userId = ctx.from?.id!

  if (!isAllowed(userId)) {
    return ctx.reply('Unauthorized.')
  }

  await ctx.sendChatAction('typing')

  try {
    const fileId = ctx.message.voice.file_id
    const fileLink = await ctx.telegram.getFileLink(fileId)
    const userMessage = await transcribeVoice(fileLink.href)

    await ctx.reply(`_Heard: "${userMessage}"_`, { parse_mode: 'Markdown' }).catch(() => {})

    if (!conversations.has(userId)) conversations.set(userId, [])
    const history = conversations.get(userId)!
    history.push({ role: 'user', content: userMessage })

    const memoryContext = loadMemoryContext()
    const response = await chat(history, memoryContext)
    history.push({ role: 'assistant', content: response })

    if (history.length > 20) history.splice(0, history.length - 20)
    saveDailySummary(`User (voice): ${userMessage}\nAgent: ${response.slice(0, 200)}`)

    await ctx.reply(response, { parse_mode: 'Markdown' }).catch(() => ctx.reply(response))
  } catch (err) {
    console.error('Voice error:', err)
    await ctx.reply('Could not transcribe voice message. Check that OPENAI_API_KEY is set.')
  }
})

export { bot }
