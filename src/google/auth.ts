import { google } from 'googleapis'
import * as fs from 'fs'
import * as path from 'path'
import * as readline from 'readline'
import 'dotenv/config'

const SCOPES = [
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/gmail.modify',
]

const TOKEN_PATH = path.join(process.cwd(), 'google-token.json')
const CREDENTIALS_PATH = path.join(process.cwd(), 'google-credentials.json')

export function getAuthClient() {
  // Support cloud deployment: token stored as env var
  if (process.env.GOOGLE_TOKEN_JSON && !fs.existsSync(TOKEN_PATH)) {
    fs.writeFileSync(TOKEN_PATH, process.env.GOOGLE_TOKEN_JSON)
  }

  const clientId = process.env.GOOGLE_CLIENT_ID!
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET!
  const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret, 'http://localhost')

  if (!fs.existsSync(TOKEN_PATH)) {
    throw new Error('No google-token.json found. Run: npm run auth')
  }

  const token = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf-8'))
  oAuth2Client.setCredentials(token)

  // Auto-save refreshed tokens
  oAuth2Client.on('tokens', (tokens) => {
    const existing = JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf-8'))
    fs.writeFileSync(TOKEN_PATH, JSON.stringify({ ...existing, ...tokens }))
  })

  return oAuth2Client
}

// Run once to authorize — npm run auth
async function authorize() {
  const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf-8'))
  const { client_secret, client_id } = credentials.installed
  const oAuth2Client = new google.auth.OAuth2(
    client_id,
    client_secret,
    'urn:ietf:wg:oauth:2.0:oob'
  )

  const authUrl = oAuth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: SCOPES,
    prompt: 'consent',
  })

  console.log('\n=== Google Authorization ===')
  console.log('\nOpen this URL in your browser:\n')
  console.log(authUrl)
  console.log('\nAfter approving, paste the code here:')

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  rl.question('\nCode: ', async (code) => {
    rl.close()
    try {
      const { tokens } = await oAuth2Client.getToken(code.trim())
      fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2))
      console.log('\nSuccess! google-token.json saved.')
      console.log('Now start the bot: npm run dev')
    } catch (err) {
      console.error('Failed to get token:', err)
    }
  })
}

// Only run when called directly: npm run auth
if (process.argv[1] === __filename) {
  authorize()
}
