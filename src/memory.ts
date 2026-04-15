import * as fs from 'fs'
import * as path from 'path'

const BRAIN_PATH = path.join(process.env.HOME!, 'Documents/Brain')
const DAILY_PATH = path.join(BRAIN_PATH, 'Daily')
const MEMORY_INDEX = path.join(BRAIN_PATH, 'MEMORY.md')

function readFileSafe(filePath: string): string {
  try {
    return fs.readFileSync(filePath, 'utf-8')
  } catch {
    return ''
  }
}

function getRecentDailyNotes(count = 2): string {
  try {
    if (!fs.existsSync(DAILY_PATH)) return ''
    const files = fs.readdirSync(DAILY_PATH)
      .filter((f) => f.match(/^\d{4}-\d{2}-\d{2}\.md$/))
      .sort()
      .reverse()
      .slice(0, count)

    return files.map((f) => {
      const content = readFileSafe(path.join(DAILY_PATH, f))
      const date = f.replace('.md', '')
      return `### ${date}\n${content.trim()}`
    }).join('\n\n')
  } catch {
    return ''
  }
}

export function loadMemoryContext(): string {
  const index = readFileSafe(MEMORY_INDEX)
  const daily = getRecentDailyNotes(2)

  const parts: string[] = []
  if (index) parts.push(`## Memory Index\n${index.trim()}`)
  if (daily) parts.push(`## Recent Activity\n${daily}`)

  return parts.join('\n\n')
}

export function saveDailySummary(summary: string): void {
  try {
    if (!fs.existsSync(DAILY_PATH)) fs.mkdirSync(DAILY_PATH, { recursive: true })
    const today = new Date().toISOString().split('T')[0]
    const filePath = path.join(DAILY_PATH, `${today}.md`)

    const existing = readFileSafe(filePath)
    const timestamp = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
    const entry = `\n### ${timestamp}\n${summary.trim()}\n`

    fs.writeFileSync(filePath, existing + entry)
  } catch (err) {
    console.error('Failed to save daily summary:', err)
  }
}
