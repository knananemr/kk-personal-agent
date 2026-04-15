import { google } from 'googleapis'
import { getAuthClient } from './auth'

function getCalendar() {
  return google.calendar({ version: 'v3', auth: getAuthClient() })
}

export async function getEvents(days = 1): Promise<string> {
  const calendar = getCalendar()
  const now = new Date()
  const end = new Date(now)
  end.setDate(end.getDate() + days)

  const res = await calendar.events.list({
    calendarId: 'primary',
    timeMin: now.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: true,
    orderBy: 'startTime',
    maxResults: 20,
  })

  const events = res.data.items
  if (!events || events.length === 0) {
    return `No events in the next ${days === 1 ? 'day' : `${days} days`}.`
  }

  return events.map((e) => {
    const start = e.start?.dateTime || e.start?.date || 'Unknown time'
    const time = e.start?.dateTime
      ? new Date(e.start.dateTime).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
      : 'All day'
    return `• ${time} — ${e.summary || 'No title'}${e.location ? ` @ ${e.location}` : ''}`
  }).join('\n')
}

export async function createEvent(params: {
  title: string
  start: string  // ISO 8601
  end: string    // ISO 8601
  description?: string
  location?: string
}): Promise<string> {
  const calendar = getCalendar()

  const res = await calendar.events.insert({
    calendarId: 'primary',
    requestBody: {
      summary: params.title,
      description: params.description,
      location: params.location,
      start: { dateTime: params.start, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
      end: { dateTime: params.end, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone },
    },
  })

  return `Created: "${res.data.summary}" on ${new Date(params.start).toLocaleString()}`
}
