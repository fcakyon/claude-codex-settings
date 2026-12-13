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

const NO_UI = 'RUN go build -tags no_ui -o /app .\n'

const pbauthApp = (version) => ({
  'go.mod': `module example.com/app\n\ngo 1.26\n\nrequire (\n\tgithub.com/fcakyon/pbauth ${version}\n\tgithub.com/pocketbase/pocketbase v0.40.6\n)\n`,
  'main.go': 'package main\n\nimport "github.com/fcakyon/pbauth"\n\nfunc main() { pbauth.Register(nil, pbauth.Config{}) }\n',
})

test('a pbauth app before v0.7.0 keeps the new-location alert and is flagged at its pbauth require', (t) => {
  assert.deepEqual(findings(fixture(t, pbauthApp('v0.6.1'))), ['go.mod:6:pocketbase-auth-alert'])
  assert.deepEqual(findings(fixture(t, pbauthApp('v0.7.0-0.20261201000000-abcdef123456'))), ['go.mod:6:pocketbase-auth-alert'])
})

test('pbauth counts only where the app applies it', (t) => {
  const oauthOnly = 'package main\n\nfunc main() { apis.RecordAuthResponse(e, r, "oauth2", nil) }\n'
  const registerInTest = 'package main\n\nimport "github.com/fcakyon/pbauth"\n\nfunc TestX() { pbauth.Register(nil, pbauth.Config{}) }\n'
  const result = audit({ paths: [fixture(t, { ...pbauthApp('v0.7.0'), 'main.go': oauthOnly, 'docs.html': '<pre>pbauth.Register(app, cfg)</pre>', 'main_test.go': registerInTest, 'testdata/x.go': registerInTest })] })
  assert.deepEqual(result.findings.map((f) => `${f.line}:${f.rule}`), ['7:pocketbase-auth-alert'])
  assert.match(result.findings[0].fix, /^Turn it off in a migration/)
  const applyOnly = 'package main\n\nimport "github.com/fcakyon/pbauth"\n\nfunc main() { pbauth.ApplySettings(nil, pbauth.Config{}) }\n'
  const linkOnly = audit({ paths: [fixture(t, { ...pbauthApp('v0.7.0'), 'main.go': applyOnly, Dockerfile: NO_UI })] }).findings
  assert.deepEqual(linkOnly.map((f) => `${f.line}:${f.rule}`), ['1:stock-pocketbase-template'])
  assert.match(linkOnly[0].fix, /^Call pbauth\.Register/)
  const aliased = 'package main\n\nimport auth "github.com/fcakyon/pbauth"\n\nfunc main() { auth.Register(nil, auth.Config{}) }\n'
  assert.deepEqual(findings(fixture(t, { ...pbauthApp('v0.7.0'), 'main.go': aliased, Dockerfile: NO_UI })), [])
})

test('a pbauth app on v0.7.0 or later is clean', (t) => {
  assert.deepEqual(findings(fixture(t, pbauthApp('v0.7.0'))), [])
  assert.deepEqual(findings(fixture(t, pbauthApp('v0.10.2'))), [])
  assert.deepEqual(findings(fixture(t, pbauthApp('v0.7.1-0.20261201000000-abcdef123456'))), [])
})

test('each path is its own project, so a clean app does not clear another app in the same run', (t) => {
  const stale = fixture(t, pbauthApp('v0.6.1'))
  const clean = fixture(t, { ...pbauthApp('v0.6.1'), 'migrations.go': 'package main\n\nfunc off(users *core.Collection) { users.AuthAlert.Enabled = false }\n' })
  assert.deepEqual(
    audit({ paths: [stale, clean] }).findings.map((f) => [f.file, f.rule]),
    [[path.join(stale, 'go.mod'), 'pocketbase-auth-alert']],
  )
})

test('a JS migration that turns the alert off clears a Go app elsewhere in the repo, a comment does not', (t) => {
  const app = {
    'backend/go.mod': 'module example.com/app\n\nrequire github.com/pocketbase/pocketbase v0.40.6\n',
    'backend/auth.go': 'package main\n\nconst signIn = "/api/collections/users/auth-with-oauth2"\n',
  }
  const migration = (body) => `migrate((app) => {\n${body}\n}, (app) => {\n  const users = app.findCollectionByNameOrId("users")\n  users.authAlert.enabled = true\n  app.save(users)\n})\n`
  const off = 'const users = app.findCollectionByNameOrId("users")\nusers.authAlert.enabled = false\napp.save(users)'
  assert.deepEqual(findings(fixture(t, { ...app, 'pocketbase/pb_migrations/1_users_auth_alert.js': migration(off) })), [])
  assert.deepEqual(findings(fixture(t, { ...app, 'pocketbase/pb_migrations/1_users_auth_alert.js': migration('// users.authAlert.enabled = false') })), [
    'backend/go.mod:3:pocketbase-auth-alert',
  ])
  const snapshot = '{"name": "users", "type": "auth", "authAlert": {"emailTemplate": {"body": "<p>{ALERT_INFO}</p>", "subject": "Login from a new location"}, "enabled": false}}'
  assert.deepEqual(findings(fixture(t, { 'pb_migrations/1_init.js': `migrate((app) => app.importCollections([${snapshot}]))\n` })), [])
})

test('stock PocketBase template text and a no_ui build with stock links are flagged without repeating as filler', (t) => {
  const root = fixture(t, {
    'go.mod': 'module example.com/app\n\ngo 1.26\n\nrequire github.com/pocketbase/pocketbase v0.40.6\n',
    'main.go': 'package main\n\nfunc setup() {\n\tusers := core.NewAuthCollection("users")\n\tusers.AuthAlert.Enabled = false\n}\n',
    Dockerfile: 'FROM golang\nRUN go build -tags no_ui,nodynamic -o /app .\n',
    'mail.go': [
      'package main',
      '',
      'func templates(users *core.Collection) {',
      '\tusers.VerificationTemplate = core.EmailTemplate{',
      '\t\tSubject: "Verify your {APP_NAME} email",',
      '\t\tBody: `<p>Hello,</p>',
      '<p><a href="{APP_URL}/_/#/auth/confirm-verification/{TOKEN}">Verify</a></p>',
      '<p>',
      '  Thanks,<br/>',
      '  {APP_NAME} team',
      '</p>`,',
      '\t}',
      '}',
      '',
    ].join('\n'),
  })
  const found = audit({ paths: [root] }).findings
  assert.deepEqual(
    found.map((f) => `${path.relative(root, f.file)}:${f.line}:${f.rule}`),
    ['Dockerfile:2:stock-pocketbase-template', 'mail.go:7:stock-pocketbase-template'],
  )
  assert.match(found[0].message, /verification, password reset and email change mails/)
})

test('sign-in alerts, codes in subjects, HTML-only sends, filler and documents without color-scheme are flagged', (t) => {
  const root = fixture(t, {
    'server/mailer.js': [
      'export async function sendSignIn(transport, to, code) {',
      '  await transport.sendMail({ to, subject: `Your code is ${code}`, html: "<p>Hi there, use the code below.</p>" })',
      '  await transport.sendMail({ to, subject: "New sign-in to your Acme account", html: alertHtml, text: alertText })',
      '  await transport.sendMail({ to, subject: "Your new sign-in code", html, text })',
      '  await transport.sendMail({ to, subject, html })',
      '}',
      'const alertHtml = `<!doctype html><html><head><title>Alert</title></head><body><p>If this was you, you may disregard this email.</p></body></html>`',
      '',
    ].join('\n'),
  })
  assert.deepEqual(findings(root), [
    'server/mailer.js:2:code-in-subject',
    'server/mailer.js:2:filler-copy',
    'server/mailer.js:2:missing-text-part',
    'server/mailer.js:3:sign-in-alert-mail',
    'server/mailer.js:5:missing-text-part',
    'server/mailer.js:7:filler-copy',
    'server/mailer.js:7:missing-color-scheme',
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
  const root = fixture(t, { 'emails/verify.html': '<p>Hello,</p>\n' })
  for (const target of ['emails', 'emails/verify.html']) {
    assert.deepEqual(
      audit({ paths: [path.join(root, target)] }).findings.map((f) => [f.file, f.line, f.rule]),
      [[path.join(root, 'emails/verify.html'), 1, 'filler-copy']],
    )
  }
})

test('a themed template from the layout asset with a text part passes', (t) => {
  const fill = { locale: 'en', subject: 'Verify your email', heading: 'Verify your email', body: 'Enter this code in Acme.', code: '{{.Code}}', note: 'If you didn’t ask for this, you can ignore this email.' }
  const html = LAYOUT.replace(/\{\{(\w+)\}\}/g, (_, key) => fill[key] ?? '#111111')
  const root = fixture(t, {
    'emails/verify.html': html,
    'mail.go': 'package main\n\nfunc send(app core.App, html, text string) error {\n\treturn app.NewMailClient().Send(&mailer.Message{Subject: "Verify your email", HTML: html, Text: text})\n}\n',
    'web/src/EmailAuth.tsx': 'export const greeting = "Hello,"\n',
  })
  assert.deepEqual(findings(root), [])
})

test('email-audit-ignore skips its rule on the next line only', (t) => {
  const root = fixture(t, {
    'mail.go': [
      'package main',
      '',
      'func templates(users *core.Collection) {',
      '\t// email-audit-ignore sign-in-alert-mail',
      '\tusers.AuthAlert.EmailTemplate = core.EmailTemplate{Subject: "New sign-in to Acme"}',
      '',
      '',
      '',
      '',
      '',
      '\tusers.OTP.EmailTemplate = core.EmailTemplate{Subject: "New login to Acme"}',
      '}',
      '',
    ].join('\n'),
  })
  assert.deepEqual(findings(root), ['mail.go:11:sign-in-alert-mail'])
})

test('the CLI prints JSON, filters rules and exits 1 on findings, 0 when clean and 2 on usage errors', (t) => {
  const root = fixture(t, pbauthApp('v0.6.1'))
  const log = t.mock.method(console, 'log', () => {})
  assert.equal(main([root, '--json']), 1)
  assert.equal(JSON.parse(log.mock.calls[0].arguments[0]).findings[0].rule, 'pocketbase-auth-alert')
  assert.equal(main([root, '--rule', 'filler-copy']), 0)
  assert.equal(spawnSync(process.execPath, [CLI, root, '--rule', 'no-such-rule']).status, 2)
})
