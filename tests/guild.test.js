const { test } = require('node:test')
const assert = require('node:assert/strict')
const { createGuild } = require('../miniprogram/services/guild')
const { createMemoryRepository } = require('../tests/memory-repository')

test('a saved template fills matching vacant seats from candidates without displacing players', async () => {
  const guild = createGuild(createMemoryRepository({
    admins: [{ _id: 'manager' }],
    events: [{ _id: 'from', type: '帮战' }, { _id: 'to', type: '帮战' }],
    enrollments: [
      { _id: 'old-a', eventId: 'from', userId: 'old-a', active: true, team: 1, job: '素问', branch: '奶' },
      { _id: 'old-b', eventId: 'from', userId: 'old-b', active: true, team: 1, job: '铁衣', branch: '御' },
      { _id: 'at-seat', eventId: 'to', userId: 'at-seat', active: true, team: 1, name: '已安排', job: '神相' },
      { _id: 'can-heal', eventId: 'to', userId: 'can-heal', active: true, name: '治疗', job: '素问', branch: '奶' },
      { _id: 'can-tank', eventId: 'to', userId: 'can-tank', active: true, name: '坦克', job: '铁衣', branch: '御' },
      { _id: 'wrong-branch', eventId: 'to', userId: 'wrong-branch', active: true, name: '输出', job: '铁衣', branch: '攻' }
    ]
  }))
  await guild('manager', 'saveRosterPreset', { id: 'from', name: '常用阵容', rosterRevision: 0 })
  const [preset] = await guild('manager', 'rosterPresets')
  const result = await guild('manager', 'applyRosterPreset', { id: 'to', name: preset.name, rosterRevision: 0 })
  assert.deepEqual(result, { filled: 1, occupied: 1, unmatched: 0 })
  const details = await guild('manager', 'event', { id: 'to' })
  assert.equal(details.participants.find(item => item.name === '坦克').slot, 2)
  assert.equal(details.participants.find(item => item.name === '治疗').slot, 0)
  await assert.rejects(guild('manager', 'applyRosterPreset', { id: 'to', name: preset.name, rosterRevision: 0 }), /排表已更新/)
})

test('desktop exports only roster data and imports changes under the current event revision', async () => {
  const id = 'battle'
  const guild = createGuild(createMemoryRepository({
    admins: [{ _id: 'manager' }],
    events: [{ _id: id, type: '帮战', title: '帮战' }],
    enrollments: [{ _id: 'private_entry', eventId: id, userId: 'private-user', name: '一叶',
      active: true, job: '素问', branch: '奶', revision: 1, note: 'private', link: 'https://example.com/private' }]
  }), { rosterKey: () => 'opaque-key' })
  await assert.rejects(guild('guest', 'exportRoster', { id }), /管理权限/)
  const exportData = await guild('manager', 'exportRoster', { id })
  assert.deepEqual(exportData.players, [{ key: 'opaque-key', revision: 1, name: '一叶', job: '素问', branch: '奶', slot: 0 }])
  const assignments = [{ key: 'opaque-key', revision: 1, slot: 60 }]
  const plan = { id, eventId: id, format: 'jwqf-roster-plan-v1', rosterRevision: exportData.rosterRevision, assignments }
  await assert.rejects(guild('manager', 'importRoster', { ...plan, assignments: [...assignments, ...assignments] }), /重复/)
  await guild('manager', 'importRoster', plan)
  assert.equal((await guild('manager', 'event', { id })).participants[0].slot, 60)
  await assert.rejects(guild('manager', 'importRoster', plan), /排表已更新/)
})

test('a full roster code round-trips candidates and presets and the latest submission replaces the previous layout', async () => {
  const id = 'battle'
  const guild = createGuild(createMemoryRepository({
    admins: [{ _id: 'manager' }],
    events: [{ _id: id, type: '帮战', title: '帮战' }],
    enrollments: [
      { _id: 'a', eventId: id, userId: 'a', active: true, name: '青枫', job: '素问', branch: '奶' },
      { _id: 'b', eventId: id, userId: 'b', active: true, name: '山月', job: '铁衣', branch: '御' }
    ]
  }))
  const code = await guild('manager', 'exportRoster', { id })
  code.players[0].slot = 60
  code.players[0].branch = '攻'
  code.presets = [{ name: '防守', seats: [{ slot: 60, job: '素问', branch: '攻' }] }]
  const submission = { ...code, id }
  await assert.rejects(guild('guest', 'submitRoster', submission), /管理权限/)
  await guild('manager', 'submitRoster', submission)
  const exported = await guild('manager', 'exportRoster', { id })
  assert.deepEqual(exported.players, code.players)
  assert.deepEqual(exported.presets, code.presets)
  code.players[0].slot = 1
  await guild('manager', 'submitRoster', submission)
  assert.equal((await guild('manager', 'event', { id })).participants[0].slot, 1)
  assert.equal((await guild('manager', 'event', { id })).participants[0].branch, '攻')
})

test('battle lineup uses 60 seats, swaps occupants and ignores withdrawn entries', async () => {
  const guild = createGuild(createMemoryRepository({
    admins: [{ _id: 'manager' }],
    users: [
      { _id: 'first', name: '霜叶', jobs: ['铁衣'], status: 'member' },
      { _id: 'second', name: '山月', jobs: ['鸿音'], status: 'member' },
      { _id: 'third', name: '松风', jobs: ['素问'], status: 'member' }
    ],
    events: [{ _id: 'battle', title: '帮战', type: '帮战', startsAt: 2000 }]
  }), { now: () => 1000 })
  const id = 'battle'
  await assert.rejects(guild('first', 'enroll', { id, job: '铁衣', branch: '奶' }), /分支/)
  await guild('first', 'enroll', { id, job: '铁衣', branch: '御' })
  await guild('second', 'enroll', { id, job: '鸿音', branch: '奶' })
  await guild('third', 'enroll', { id, job: '素问' })
  const move = (participant, slot, rosterRevision) => guild('manager', 'moveRoster', { id, participant, slot, revision: 1, rosterRevision })
  await assert.rejects(move('first', 61, 0), /席位/)
  await assert.rejects(guild('first', 'moveRoster', { id, slot: 60 }), /管理权限/)
  await move('first', 60, 0)
  await assert.rejects(move('second', 1, 0), /排表已更新/)
  await move('second', 1, 1)
  await move('second', 60, 2)
  await move('third', 60, 3)
  await guild('manager', 'setRosterBranch', { id, participant: 'third', revision: 1, branch: '攻' })
  const view = await guild('first', 'event', { id })
  assert.equal(view.participants.find(item => item.name === '霜叶').teamLabel, '进攻一团 · 一队')
  assert.equal(view.participants.find(item => item.name === '山月').slot, 0)
  assert.equal(view.participants.find(item => item.name === '松风').teamLabel, '防守团 · 四队')
  assert.equal(view.participants.find(item => item.name === '松风').branch, '攻')
  assert.equal(view.event.lineup, undefined)
  await guild('third', 'withdraw', { id })
  await guild('third', 'enroll', { id, job: '素问', branch: '奶' })
  assert.equal((await guild('manager', 'event', { id })).participants.find(item => item.name === '松风').slot, 0)
})

test('legacy squad assignments fit up to six players per squad when opening the new board', async () => {
  const enrollments = Array.from({ length: 7 }, (_, index) => ({
    _id: 'battle_' + index, userId: String(index), eventId: 'battle', team: 2, active: true, name: '成员' + index, job: '龙吟'
  }))
  const guild = createGuild(createMemoryRepository({
    admins: [{ _id: 'manager' }], events: [{ _id: 'battle', title: '帮战', type: '帮战', startsAt: 2000 }], enrollments
  }))
  const result = await guild('manager', 'event', { id: 'battle' })
  assert.deepEqual(result.participants.map(item => item.slot), [7, 8, 9, 10, 11, 12, 0])
})

test('guild presets are shared by admins across battles and practice matches', async () => {
  const guild = createGuild(createMemoryRepository({
    admins: [{ _id: 'first', rosterPresets: [{ name: '旧阵容', seats: [{ slot: 1, job: '铁衣', branch: '御' }] }] }, { _id: 'second' }],
    events: [{ _id: 'battle', type: '帮战' }, { _id: 'practice', type: '约战',
      lineup: [{ participant: 'player', revision: 0, team: 2 }] }],
    enrollments: [{ _id: 'player', userId: 'player', eventId: 'practice', active: true, name: '霜叶', job: '铁衣', branch: '御' }]
  }))
  assert.equal((await guild('second', 'rosterPresets', { full: true }))[0].name, '旧阵容')
  assert.equal((await guild('second', 'event', { id: 'practice' })).participants[0].slot, 7)
  await guild('second', 'submitRoster', {
    id: 'practice', eventId: 'practice', format: 'jwqf-roster-v1',
    players: [{ key: 'player', revision: 0, slot: 60 }],
    presets: [{ name: '练习阵容', seats: [{ slot: 60, job: '铁衣', branch: '御' }] }],
    deletedPresets: ['旧阵容']
  })
  assert.equal((await guild('second', 'event', { id: 'practice' })).participants[0].slot, 60)
  const code = await guild('second', 'exportRoster', { id: 'practice' })
  assert.equal(code.players[0].slot, 60)
  assert.equal(code.eventType, '约战')
  assert.deepEqual((await guild('first', 'exportRoster', { id: 'battle' })).presets.map(item => item.name), ['练习阵容'])
  await assert.rejects(guild('guest', 'rosterPresets'), /管理权限/)
})

test('only guild owners can appoint and remove admins without changing membership', async () => {
  const guild = createGuild(createMemoryRepository({
    admins: [{ _id: 'owner', role: 'owner' }, { _id: 'legacy-admin' }],
    users: [
      { _id: 'owner', memberKey: 'own', name: '所有者', jobs: ['铁衣'], status: 'member' },
      { _id: 'member', memberKey: 'selected', name: '候选帮众', jobs: ['素问'], status: 'member' },
      { _id: 'guest', memberKey: 'pending', name: '待入帮', jobs: ['神相'], status: 'pending' }
    ]
  }))
  const grant = { id: 'selected', enabled: true }
  assert.equal((await guild('owner', 'session')).statusLabel, '所有者')
  assert.equal((await guild('legacy-admin', 'session')).status, 'admin')
  assert.deepEqual(await guild('owner', 'adminMembers'), [{ id: 'selected', name: '候选帮众', jobs: ['素问'], admin: false }])
  await assert.rejects(guild('legacy-admin', 'setAdmin', grant), /所有者/)
  await assert.rejects(guild('owner', 'setAdmin', { id: 'pending', enabled: true }), /已入帮/)
  await assert.rejects(guild('owner', 'setAdmin', { id: 'own', enabled: false }), /自己的权限/)
  await guild('owner', 'setAdmin', grant)
  await guild('owner', 'setAdmin', grant)
  assert.equal((await guild('member', 'session')).status, 'admin')
  assert.equal((await guild('owner', 'adminMembers'))[0].admin, true)
  await guild('owner', 'setAdmin', { ...grant, enabled: false })
  assert.equal((await guild('member', 'session')).status, 'member')
  await assert.rejects(guild('member', 'applications'), /管理权限/)
  await guild('owner', 'setAdmin', grant)
  assert.equal((await guild('member', 'session')).status, 'admin')
})

test('a guest saves their character, applies, and becomes a member after review', async () => {
  const repository = createMemoryRepository({ admins: [{ _id: 'manager' }] })
  const guild = createGuild(repository)
  await assert.rejects(guild('visitor', 'apply'), /先保存角色名和职业/)
  await guild('visitor', 'saveProfile', { name: '霜叶', jobs: ['铁衣', '素问'] })
  await guild('visitor', 'apply')
  assert.equal((await guild('visitor', 'session')).status, 'pending')
  await assert.rejects(guild('visitor', 'review', { id: 'visitor', approve: true }), /管理权限/)
  await guild('manager', 'review', { id: 'visitor', approve: true })
  assert.equal((await guild('visitor', 'session')).status, 'member')
  await assert.rejects(guild('visitor', 'apply'), /当前身份无法申请/)
})

test('teammate search only returns guild members and keeps contact information private', async () => {
  const guild = createGuild(createMemoryRepository({ users: [
    { _id: 'member-openid', memberKey: 'member', name: '霜叶', nickname: '小枫', jobs: ['铁衣'], contact: 'private', status: 'member' },
    { _id: 'guest-openid', memberKey: 'guest', name: '霜花', jobs: ['玄机'], status: 'guest' }
  ] }))
  const results = await guild('visitor', 'searchTeam', { query: '霜' })
  assert.deepEqual(results, [{ id: 'member', name: '霜叶', jobs: ['铁衣'] }])
  assert.deepEqual(await guild('visitor', 'searchTeam', { query: '小枫' }), results)
  const profile = (await guild('visitor', 'saveProfile', { name: '山月', jobs: ['神相'], team: ['member'] })).profile
  assert.deepEqual(profile.team, results)
  await assert.rejects(guild('visitor', 'saveProfile', { name: '山月', jobs: ['神相'], team: ['guest'] }), /不在帮会内/)
})

test('members register before a guild battle and submit recordings after it starts', async () => {
  let time = 1000
  const guild = createGuild(createMemoryRepository({ users: [
    { _id: 'member', name: '霜叶', jobs: ['铁衣'], status: 'member' }
  ], admins: [{ _id: 'manager' }] }), { now: () => time, eventId: () => 'battle' })
  const input = { title: '周五帮战', type: '帮战', startsAt: 2000 }
  await assert.rejects(guild('member', 'publish', input), /管理权限/)
  const id = await guild('manager', 'publish', input)
  await assert.rejects(guild('visitor', 'enroll', { id, job: '铁衣' }), /申请通过/)
  await guild('member', 'enroll', { id, job: '铁衣' })
  await guild('member', 'withdraw', { id })
  assert.equal((await guild('member', 'event', { id })).enrollment, null)
  await guild('member', 'enroll', { id, job: '铁衣' })
  const link = 'https://example.com/recording'
  await assert.rejects(guild('member', 'submitRecording', { id, link }), /开始后/)
  time = 2100
  await assert.rejects(guild('member', 'withdraw', { id }), /已截止/)
  await guild('member', 'submitRecording', { id, link })
  await guild('manager', 'grade', { id, participant: 'member', grade: 'A' })
  const data = await guild('member', 'recordings')
  assert.equal(data.grade, 'A')
  assert.equal(data.items[0].link, link)
})

test('a practice match accepts leave changes and only a manager can assign registered players', async () => {
  let time = 1000
  const guild = createGuild(createMemoryRepository({
    users: [
      { _id: 'player', name: '霜叶', jobs: ['铁衣'], position: '保镖', status: 'member' },
      { _id: 'viewer', name: '晚风', jobs: ['素问'], status: 'member' }
    ],
    admins: [{ _id: 'manager' }]
  }), { now: () => time, eventId: () => 'practice' })
  const id = await guild('manager', 'publish', { title: '周五约战', type: '约战', startsAt: 2000 })
  await guild('player', 'leave', { id, reason: '工作' })
  const publicDetails = await guild('viewer', 'event', { id })
  assert.equal(publicDetails.leaves[0].name, '霜叶')
  assert.equal(publicDetails.leaves[0].reason, undefined)
  assert.equal((await guild('manager', 'event', { id })).leaves[0].reason, '工作')
  await assert.rejects(guild('manager', 'assignTeam', { id, participant: 'player', team: 1 }), /已报名/)

  await guild('player', 'enroll', { id, job: '铁衣' })
  const [registered] = (await guild('manager', 'event', { id })).participants
  assert.equal(registered.position, '保镖')
  const placement = { id, participant: 'player', team: 2, revision: registered.revision }
  await assert.rejects(guild('viewer', 'assignTeam', placement), /管理权限/)
  await guild('manager', 'assignTeam', placement)
  assert.equal((await guild('viewer', 'event', { id })).participants[0].team, 2)
  await guild('player', 'leave', { id })
  assert.equal((await guild('viewer', 'event', { id })).participants.length, 0)
  await guild('player', 'cancelLeave', { id })
  await guild('player', 'enroll', { id, job: '铁衣' })
  assert.equal((await guild('viewer', 'event', { id })).participants[0].team, 0)
  await assert.rejects(guild('manager', 'assignTeam', placement), /报名已变更/)
  time = 2000
  await assert.rejects(guild('player', 'leave', { id }), /已截止/)
})
