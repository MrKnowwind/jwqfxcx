const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { encode, decode } = require('../miniprogram/services/roster-code')

test('a compact code preserves a full lineup, extra candidates, presets and explicit deletions', () => {
  const roster = {
    format: 'jwqf-roster-v1', eventId: 'event', title: '周五帮战', rosterRevision: 12,
    players: Array.from({ length: 75 }, (_, index) => ({
      key: index.toString(16).padStart(24, '0'), name: '山月' + index, job: '沧澜',
      branch: '御', revision: 1, slot: index < 60 ? index + 1 : 0
    })),
    presets: [{ name: '常用阵容', seats: [{ slot: 1, job: '沧澜', branch: '御' }] }],
    deletedPresets: ['旧阵容']
  }
  const code = encode(roster)
  assert.ok(code.length < JSON.stringify(roster).length * 0.5)
  assert.deepEqual(decode(code), roster)
  assert.deepEqual(decode(JSON.stringify(roster)), roster)
  assert.throws(() => decode(code.slice(0, -5)))
  assert.equal(readFileSync('miniprogram/services/roster-code.js', 'utf8'),
    readFileSync('roster-web/dist/roster-code.js', 'utf8'))
})
