import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { audit, main } from '../skills/email-design/scripts/audit-emails.mjs'

const CLI = fileURLToPath(new URL('../skills/email-design/scripts/audit-emails.mjs', import.meta.url))
const LAYOUT = fs.readFileSync(new URL('../skills/email-design/assets/email.html', import.meta.url), 'utf8')

function fixture(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'email-audit-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
    fs.writeFileSync(path.join(root, rel), content)
  }
  return root
}

const findings = (root) => audit({ paths: [root] }).findings.map((f) => `${path.relative(root, f.file)}:${f.line}:${f.rule}`)

test('flags exposed codes and HTML-only sends while allowing greetings and notification subjects', (t) => {
  const root = fixture(t, {
    'notify.go': 'm := mailer.Message{Subject: "Code " + code, Text: body}',
    'settings.go': 'emailTemplate.Subject = "Your code is {OTP}"',
    'server/mailer.js': [
      'export async function sendSignIn(transport, to, code) {',
      '  await transport.sendMail({ to, subject: `Your code is ${code}`, html: "<p>Hi there, use the code below.</p>" })',
      '  await transport.sendMail({ to, subject: "Suspicious sign-in blocked", html: alertHtml, text: alertText })',
      '  await transport.sendMail({ to, subject: "New device available for preorder", html, text })',
      '  await transport.sendMail({ to, subject, html })',
      '}',
      'const alertHtml = `<!doctype html><html><head><title>Alert</title></head><body><p>If this was you, you may disregard this email.</p></body></html>`',
      '',
    ].join('\n'),
  })
  assert.deepEqual(findings(root), [
    'notify.go:1:code-in-subject',
    'server/mailer.js:2:code-in-subject',
    'server/mailer.js:2:missing-text-part',
    'server/mailer.js:5:missing-text-part',
    'server/mailer.js:7:missing-color-scheme',
    'settings.go:1:code-in-subject',
  ])
})

test('a Python send with the code in an f-string subject is flagged, and a hex color in its HTML is not a comment', (t) => {
  const root = fixture(t, {
    'app/send.py': [
      'import smtplib',
      '',
      'def send(msg, code):',
      '    msg["Subject"] = f"Your Acme code is {code}"',
      '    msg.set_content(f"Enter {code} in Acme.")',
      '    msg.add_alternative("""<html>',
      '<head><style>body{background:#ffffff}</style><meta name="color-scheme" content="light only"></head>',
      '<body><p>Enter {code} in Acme.</p></body></html>""", subtype="html")',
      '',
    ].join('\n'),
  })
  assert.deepEqual(findings(root), ['app/send.py:4:code-in-subject'])
})

test('a template named on the command line or inside a mail folder root is audited', (t) => {
  const root = fixture(t, { 'emails/verify.html': '<html><body>Hello,</body></html>\n' })
  for (const target of ['emails', 'emails/verify.html']) {
    assert.deepEqual(
      audit({ paths: [path.join(root, target)] }).findings.map((f) => [f.file, f.line, f.rule]),
      [[path.join(root, 'emails/verify.html'), 1, 'missing-color-scheme']],
    )
  }
})

test('a themed template from the layout asset with a text part passes', (t) => {
  const fill = { locale: 'en', subject: 'Verify your email', heading: 'Verify your email', body: 'Enter this code in Acme.', code: '{{.Code}}', note: 'If you didn’t ask for this, you can ignore this email.' }
  const html = LAYOUT.replace(/\{\{(\w+)\}\}/g, (_, key) => fill[key] ?? '#111111')
  const root = fixture(t, {
    'emails/verify.html': html,
    'mail.js': 'sendMail({ subject: "Verify your email", html, text })',
    'web/src/EmailAuth.tsx': 'export const greeting = "Hello,"\n',
  })
  assert.deepEqual(findings(root), [])
})

test('an exception covers only the following send', (t) => {
  const root = fixture(t, {
    'mail.js': ['// email-audit-ignore missing-text-part', 'sendMail({ html })', 'sendMail({ html })'].join('\n'),
  })
  assert.deepEqual(findings(root), ['mail.js:3:missing-text-part'])
})

test('the CLI fails on errors, allows advice alone and rejects unknown rules', (t) => {
  const root = fixture(t, { 'emails/order.html': '<html><body>Order</body></html>', 'send.js': 'sendMail({ html })' })
  const log = t.mock.method(console, 'log', () => {})
  assert.equal(main([root, '--json']), 1)
  assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]).findings.map(f => f.severity), ['advice', 'error'])
  assert.equal(main([root, '--rule', 'missing-color-scheme']), 0)
  assert.equal(spawnSync(process.execPath, [CLI, root, '--rule', 'no-such-rule']).status, 2)
})
