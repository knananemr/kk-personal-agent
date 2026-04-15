import { google } from 'googleapis'
import { getAuthClient } from './auth'

function getGmail() {
  return google.gmail({ version: 'v1', auth: getAuthClient() })
}

function decodeBody(encoded: string): string {
  return Buffer.from(encoded, 'base64url').toString('utf-8')
}

export async function getEmails(query = 'is:unread', maxResults = 5): Promise<string> {
  const gmail = getGmail()

  const list = await gmail.users.messages.list({
    userId: 'me',
    q: query,
    maxResults,
  })

  const messages = list.data.messages
  if (!messages || messages.length === 0) return 'No emails found.'

  const results: string[] = []
  for (const msg of messages) {
    const full = await gmail.users.messages.get({ userId: 'me', id: msg.id! })
    const headers = full.data.payload?.headers || []
    const subject = headers.find((h) => h.name === 'Subject')?.value || '(no subject)'
    const from = headers.find((h) => h.name === 'From')?.value || 'Unknown'
    const date = headers.find((h) => h.name === 'Date')?.value || ''
    results.push(`• From: ${from}\n  Subject: ${subject}\n  Date: ${date}`)
  }

  return results.join('\n\n')
}

export async function sendEmail(params: {
  to: string
  subject: string
  body: string
}): Promise<string> {
  const gmail = getGmail()

  const raw = Buffer.from(
    `To: ${params.to}\r\nSubject: ${params.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${params.body}`
  ).toString('base64url')

  await gmail.users.messages.send({ userId: 'me', requestBody: { raw } })
  return `Email sent to ${params.to} — Subject: "${params.subject}"`
}

export async function draftEmail(params: {
  to: string
  subject: string
  body: string
}): Promise<string> {
  const gmail = getGmail()

  const raw = Buffer.from(
    `To: ${params.to}\r\nSubject: ${params.subject}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${params.body}`
  ).toString('base64url')

  await gmail.users.drafts.create({ userId: 'me', requestBody: { message: { raw } } })
  return `Draft saved to ${params.to} — Subject: "${params.subject}"`
}
