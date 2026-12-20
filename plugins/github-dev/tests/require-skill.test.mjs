import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync, mkdirSync, readdirSync, rmSync, utimesSync} from 'node:fs'
import {tmpdir, userInfo} from 'node:os'
import path from 'node:path'
import {test} from 'node:test'
import {fileURLToPath} from 'node:url'

const hook = fileURLToPath(new URL('../hooks/scripts/require_skill.py', import.meta.url))

function setup(t) {
  const temp = mkdtempSync(path.join(tmpdir(), 'require-skill-'))
  t.after(() => rmSync(temp, {recursive: true, force: true}))
  const run = (payload, session = 'session-a') => {
    const result = spawnSync('python3', [hook], {
      input: JSON.stringify({hook_event_name: 'PreToolUse', session_id: session, cwd: temp, ...payload}),
      encoding: 'utf8',
      env: {...process.env, TMPDIR: temp},
    })
    assert.equal(result.status, 0, result.stderr)
    return result.stdout ? JSON.parse(result.stdout).hookSpecificOutput.permissionDecisionReason : ''
  }
  return {run, markers: path.join(temp, `github-dev-skills-${userInfo().username}`)}
}

const bash = command => ({tool_name: 'Bash', tool_input: {command}})

test('a PR write is denied until its skill signal runs in the same session', t => {
  const {run} = setup(t)
  const reason = run(bash("gh pr create --title 'Fix x' --body 'y'"))
  assert.match(reason, /github-dev:create-pr/)
  assert.doesNotMatch(reason, /skill-loaded/)
  assert.match(run({tool_name: 'mcp__t3-code__pull_request_create', tool_input: {title: 'Fix x', body: 'y'}}), /create-pr/)
  assert.equal(run(bash('echo github-dev:skill-loaded ../escape')), '')
  assert.match(run(bash("gh pr create --title 'Fix x' --body 'y'")), /create-pr/)
  assert.match(run(bash("gh pr new -t 'Fix x' -b y; echo github-dev:skill-loaded create-pr")), /create-pr/)
  assert.match(run(bash("gh pr create --title 'Fix x' --body 'y'")), /create-pr/)
  assert.equal(run(bash("bash -lc 'echo \"github-dev:skill-loaded create-pr\"'")), '')
  assert.equal(run(bash("gh pr create --title 'Fix x' --body 'y'")), '')
  assert.equal(run({tool_name: 'mcp__t3-code__pull_request_create', tool_input: {title: 'Fix x', body: 'y'}}), '')
  assert.match(run(bash("gh pr create --title 'Fix x' --body 'y'"), 'session-b'), /create-pr/)
})

test('PR edits need a skill only when they change the title or body', t => {
  const {run} = setup(t)
  assert.equal(run(bash('gh pr edit 5 --add-assignee @me')), '')
  assert.equal(run(bash('gh pr create --help')), '')
  assert.match(run(bash("gh pr create --title 'Fix x' --body -h")), /create-pr/)
  assert.match(run(bash("gh pr edit 5 --body 'new'")), /create-pr/)
  run(bash('echo github-dev:skill-loaded update-pr-summary'))
  assert.equal(run(bash("gh pr edit 5 --body 'new'")), '')
  assert.match(run(bash("gh issue create --title 'Bug' --body 'x'")), /create-issue/)
  assert.equal(run(bash('gh issue comment 5 --body ok')), '')
  assert.equal(run(bash('gh pr-artifact publish 5 tour.md')), '')
  assert.equal(run(bash('gh issue artifact create 5 report.md')), '')
})

test('session signals last 12 hours while cwd fallback signals expire after three hours', t => {
  const ageMarkers = (markersDir, ageSeconds) => {
    const stamp = Date.now() / 1000 - ageSeconds
    for (const folder of readdirSync(markersDir)) {
      utimesSync(path.join(markersDir, folder, 'create-pr'), stamp, stamp)
    }
  }

  const sessionCase = setup(t)
  sessionCase.run(bash('echo github-dev:skill-loaded create-pr'))
  ageMarkers(sessionCase.markers, 11 * 3600)
  assert.equal(sessionCase.run(bash("gh pr create --title 'Fix x' --body 'y'")), '')
  ageMarkers(sessionCase.markers, 13 * 3600)
  assert.match(sessionCase.run(bash("gh pr create --title 'Fix x' --body 'y'")), /create-pr/)

  const cwdCase = setup(t)
  cwdCase.run(bash('echo github-dev:skill-loaded create-pr'), '')
  ageMarkers(cwdCase.markers, 2 * 3600)
  assert.equal(cwdCase.run(bash("gh pr create --title 'Fix x' --body 'y'"), ''), '')
  ageMarkers(cwdCase.markers, 4 * 3600)
  assert.match(cwdCase.run(bash("gh pr create --title 'Fix x' --body 'y'"), ''), /create-pr/)
})

test('cwd fallback follows cd into a subrepo and gates mcp_t3-code_tool_call', t => {
  const {run} = setup(t)
  const parent = mkdtempSync(path.join(tmpdir(), 'require-skill-cd-'))
  t.after(() => rmSync(parent, {recursive: true, force: true}))
  const subrepo = path.join(parent, 'subrepo')
  mkdirSync(subrepo)
  assert.equal(spawnSync('git', ['-C', subrepo, 'init', '-q']).status, 0)
  assert.match(
    run({cwd: parent, tool_name: 'mcp_t3-code_tool_call', tool_input: {name: 'pull_request_create', arguments: {title: 'Fix x', body: 'y'}}}, ''),
    /create-pr/,
  )
  assert.equal(run({cwd: parent, ...bash('cd subrepo && echo github-dev:skill-loaded create-pr')}, ''), '')
  assert.equal(run({cwd: parent, ...bash("cd subrepo && gh pr create --title 'Fix x' --body 'y'")}, ''), '')
  assert.equal(
    run({cwd: subrepo, tool_name: 'mcp_t3-code_tool_call', tool_input: {name: 'pull_request_create', arguments: {title: 'Fix x', body: 'y'}}}, ''),
    '',
  )
})
