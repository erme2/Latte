// Browser test against a local Pane: `npm run test:browser` (see docs/browser-test.md).
// It signs in with `php artisan pane:test-session`, so Pane must run locally with
// PANE_TEST_LOGIN=true and Latte's dev server must proxy to it.
import { execSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'

const latteUrl = process.env.LATTE_URL ?? 'http://localhost:5173'
// The Pane checkout comes from `--pane-dir=<path>` or PANE_DIR.
const paneDirArgument = process.argv.find((argument) => argument.startsWith('--pane-dir='))
const paneDir = paneDirArgument?.slice('--pane-dir='.length) ?? process.env.PANE_DIR
const sessionCommand = process.env.PANE_SESSION_COMMAND ?? 'php artisan pane:test-session --role=admin'
const outputDir = process.env.BROWSER_TEST_OUTPUT ?? 'browser-test-output'

if (!paneDir) {
  console.error('Set PANE_DIR to the local Pane checkout (or PANE_SESSION_COMMAND to a command that prints the session cookie JSON).')
  process.exit(2)
}

function sessionCookie() {
  const output = execSync(sessionCommand, { cwd: paneDir, encoding: 'utf8', env: { ...process.env, PANE_TEST_LOGIN: 'true' } })
  const line = output.trim().split('\n').filter((entry) => entry.startsWith('{')).pop()
  if (!line) throw new Error('pane:test-session printed no cookie JSON.')
  const { name, value } = JSON.parse(line)
  return { name, value, url: latteUrl }
}

mkdirSync(outputDir, { recursive: true })
const browser = await chromium.launch()
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
await context.addCookies([sessionCookie()])
// The shipped config expects Latte's Docker origin; point it at the origin under test.
await context.route('**/latte-config.json', async (route) => {
  const response = await route.fetch()
  const config = await response.json()
  await route.fulfill({ response, json: { ...config, expectedOrigin: new URL(latteUrl).origin } })
})

const consoleErrors = []
const failures = []

function watch(page) {
  page.on('console', (message) => {
    // The conflict test makes Pane answer 412 on purpose.
    if (message.type() === 'error' && !message.text().includes('412')) consoleErrors.push(message.text())
  })
  page.on('pageerror', (error) => consoleErrors.push(error.message))
}

async function test(name, run) {
  try {
    await run()
    console.log(`ok   ${name}`)
  } catch (error) {
    failures.push(name)
    console.log(`FAIL ${name}: ${error.message.split('\n').slice(0, 3).join(' | ')}`)
  }
}

await test('signed-in admin reaches the dashboard', async () => {
  const page = await context.newPage()
  watch(page)
  await page.goto(`${latteUrl}/dashboard`)
  try {
    await page.getByRole('button', { name: 'Sign out' }).waitFor({ timeout: 15000 })
  } finally {
    await page.screenshot({ path: `${outputDir}/dashboard.png`, fullPage: true })
    await page.close()
  }
})

await test('settings: the second save from a stale tab shows the conflict message', async () => {
  const first = await context.newPage()
  const second = await context.newPage()
  watch(first)
  watch(second)
  await first.goto(`${latteUrl}/settings`)
  await second.goto(`${latteUrl}/settings`)
  await first.getByRole('heading', { name: 'Settings' }).waitFor({ timeout: 15000 })
  // Target the declared test setting (scripts/browser-test-settings.json), not whatever comes first.
  const field = (page) => page.getByLabel('Site title', { exact: true })
  const save = (page) => page.locator('.setting-row').filter({ has: field(page) }).getByRole('button', { name: 'Save' })
  await field(first).waitFor({ timeout: 10000 }).catch(() => {
    throw new Error('the local Pane declares no "Site title" setting (run settings:declare with scripts/browser-test-settings.json)')
  })
  // Both tabs must hold the same version before the first one saves.
  await field(second).waitFor({ timeout: 10000 })
  const original = await field(first).inputValue()
  const stamp = Date.now()
  try {
    await field(first).fill(`first ${stamp}`)
    await save(first).click()
    await first.getByRole('status').waitFor()
    await field(second).fill(`second ${stamp}`)
    await save(second).click()
    await second.getByRole('alert').filter({ hasText: 'Someone else changed this setting' }).waitFor({ timeout: 10000 })
  } finally {
    // Put the original value back so the run leaves the test data as it found it.
    await first.reload()
    await field(first).waitFor({ timeout: 10000 })
    if ((await field(first).inputValue()) !== original) {
      await field(first).fill(original)
      await save(first).click()
      await first.getByRole('status').waitFor()
    }
  }
  await second.screenshot({ path: `${outputDir}/settings-conflict.png`, fullPage: true })
  await first.close()
  await second.close()
})

await test('records: the second save from a stale tab shows the conflict message', async () => {
  const first = await context.newPage()
  const second = await context.newPage()
  watch(first)
  watch(second)
  // The fixture table comes from scripts/browser-test-data (app:install); its first row is "Browser test note".
  const listUrl = `${latteUrl}/records/install/notes`
  // The required marker is part of the label's text, so match the accessible name instead of the label.
  const title = (page) => page.getByRole('textbox', { name: 'Title' })
  const openFirstRecord = async (page) => {
    await page.getByRole('button', { name: 'Edit' }).first().waitFor({ timeout: 15000 }).catch(() => {
      throw new Error('the local Pane has no "notes" records (run app:install with scripts/browser-test-data)')
    })
    await page.getByRole('button', { name: 'Edit' }).first().click()
    await title(page).waitFor({ timeout: 10000 })
  }
  await first.goto(listUrl)
  await second.goto(listUrl)
  // Both tabs open the record, and so read the same version, before the first one saves.
  await openFirstRecord(first)
  await openFirstRecord(second)
  const original = await title(first).inputValue()
  const stamp = Date.now()
  try {
    await title(first).fill(`first ${stamp}`)
    await first.getByRole('button', { name: 'Save changes' }).click()
    await first.getByRole('button', { name: 'New record' }).waitFor({ timeout: 10000 })
    await title(second).fill(`second ${stamp}`)
    await second.getByRole('button', { name: 'Save changes' }).click()
    await second.getByRole('alert').filter({ hasText: 'Someone else changed this record' }).waitFor({ timeout: 10000 })
    await second.screenshot({ path: `${outputDir}/records-conflict.png`, fullPage: true })
    // A fresh read still shows the first tab's value: the stale save changed nothing.
    await second.goto(listUrl)
    await openFirstRecord(second)
    const stored = await title(second).inputValue()
    if (stored !== `first ${stamp}`) throw new Error(`the fresh read shows "${stored}", not the first save`)
  } finally {
    // Put the original title back so the run leaves the fixture as it found it, even when an assertion failed.
    await first.goto(listUrl)
    await openFirstRecord(first)
    if ((await title(first).inputValue()) !== original) {
      await title(first).fill(original)
      await first.getByRole('button', { name: 'Save changes' }).click()
      await first.getByRole('button', { name: 'New record' }).waitFor({ timeout: 10000 })
    }
    await first.close()
    await second.close()
  }
})

await browser.close()

if (consoleErrors.length > 0) {
  console.log(`console errors (${consoleErrors.length}):`)
  for (const message of consoleErrors) console.log(`  ${message}`)
}
console.log(`screenshots: ${outputDir}/`)
process.exit(failures.length > 0 ? 1 : 0)
