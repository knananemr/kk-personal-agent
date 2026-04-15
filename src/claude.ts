import Anthropic from '@anthropic-ai/sdk'
import { getEvents, createEvent } from './google/calendar'
import { getEmails, sendEmail, draftEmail } from './google/gmail'
import { loadMemoryContext } from './memory'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

const TOOLS: Anthropic.Tool[] = [
  {
    name: 'get_calendar',
    description: 'Get upcoming calendar events. Use days=1 for today, days=7 for this week.',
    input_schema: {
      type: 'object',
      properties: {
        days: { type: 'number', description: 'Number of days ahead to fetch (default 1)' },
      },
      required: [],
    },
  },
  {
    name: 'create_event',
    description: 'Create a new calendar event.',
    input_schema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        start: { type: 'string', description: 'ISO 8601 datetime e.g. 2026-04-15T14:00:00' },
        end: { type: 'string', description: 'ISO 8601 datetime' },
        description: { type: 'string' },
        location: { type: 'string' },
      },
      required: ['title', 'start', 'end'],
    },
  },
  {
    name: 'get_emails',
    description: 'Fetch emails. Use Gmail search syntax for query (e.g. "is:unread", "from:boss@co.com").',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Gmail search query (default: is:unread)' },
        maxResults: { type: 'number', description: 'Max emails to return (default 5)' },
      },
      required: [],
    },
  },
  {
    name: 'send_email',
    description: 'Send an email immediately.',
    input_schema: {
      type: 'object',
      properties: {
        to: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
  {
    name: 'draft_email',
    description: 'Save an email as a draft (does not send).',
    input_schema: {
      type: 'object',
      properties: {
        to: { type: 'string' },
        subject: { type: 'string' },
        body: { type: 'string' },
      },
      required: ['to', 'subject', 'body'],
    },
  },
]

async function executeTool(name: string, input: Record<string, unknown>): Promise<string> {
  try {
    switch (name) {
      case 'get_calendar':
        return await getEvents((input.days as number) || 1)
      case 'create_event':
        return await createEvent(input as Parameters<typeof createEvent>[0])
      case 'get_emails':
        return await getEmails((input.query as string) || 'is:unread', (input.maxResults as number) || 5)
      case 'send_email':
        return await sendEmail(input as Parameters<typeof sendEmail>[0])
      case 'draft_email':
        return await draftEmail(input as Parameters<typeof draftEmail>[0])
      default:
        return `Unknown tool: ${name}`
    }
  } catch (err) {
    return `Error running ${name}: ${(err as Error).message}`
  }
}

function buildSystemPrompt(memoryContext: string): string {
  const timezone = process.env.TIMEZONE || 'UTC'
  const now = new Date()
  const dateStr = now.toLocaleDateString('en-US', {
    timeZone: timezone,
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  })
  const timeStr = now.toLocaleTimeString('en-US', {
    timeZone: timezone,
    hour: '2-digit', minute: '2-digit',
  })

  return `You are KK's personal assistant. Current local time: ${dateStr}, ${timeStr} (${timezone}).

## Rules
- Be concise and direct — no filler
- Always fetch real data before answering calendar or email questions
- For send_email: confirm the send first unless the user said "send it" explicitly
- For create_event: confirm details before creating unless clearly instructed
- Format times in a human-friendly way (e.g. "3:00 PM" not ISO strings)
- If a task requires multiple steps, do them all before responding
- User is in the ${timezone} timezone. When they say "5pm", they mean 5pm in ${timezone}. Always use ${timezone} when generating ISO 8601 datetimes for calendar events.

## KK's Context
${memoryContext || 'No memory context loaded.'}`
}

type Message = { role: 'user' | 'assistant'; content: string }

export async function chat(history: Message[], memoryContext: string): Promise<string> {
  const systemPrompt = buildSystemPrompt(memoryContext)
  const messages: Anthropic.MessageParam[] = history.map((m) => ({
    role: m.role,
    content: m.content,
  }))

  // Agentic loop — keep going until no more tool calls
  let response = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1024,
    system: systemPrompt,
    tools: TOOLS,
    messages,
  })

  while (response.stop_reason === 'tool_use') {
    const toolUseBlocks = response.content.filter(
      (b): b is Anthropic.ToolUseBlock => b.type === 'tool_use'
    )

    // Add assistant message with tool calls
    messages.push({ role: 'assistant', content: response.content as Anthropic.ContentBlock[] })

    // Execute all tools and collect results
    const toolResults: Anthropic.ToolResultBlockParam[] = await Promise.all(
      toolUseBlocks.map(async (block) => ({
        type: 'tool_result' as const,
        tool_use_id: block.id,
        content: await executeTool(block.name, block.input as Record<string, unknown>),
      }))
    )

    // Add tool results and continue
    messages.push({ role: 'user', content: toolResults })

    response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1024,
      system: systemPrompt,
      tools: TOOLS,
      messages,
    })
  }

  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === 'text')
  return textBlock?.text || 'No response.'
}
