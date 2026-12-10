const JOBS = ['铁衣', '血河', '碎梦', '神相', '九灵', '素问', '龙吟', '玄机', '鸿音', '潮光', '沧澜']
const POSITIONS = ['防守神队', '防守碎队', '进攻', '保镖']
const EVENT_TYPES = ['帮战', '约战']
const ROSTER_TEAMS = ['未分队', '一队', '二队', '三队', '四队']
const JOB_BRANCHES = { 素问: ['奶', '攻'], 鸿音: ['奶', '攻'], 铁衣: ['御', '攻'], 沧澜: ['御', '攻'] }
const SQUAD_SIZE = 6
const BATTLE_DIVISIONS = [
  { name: '进攻一团', squads: [1, 2, 3] },
  { name: '进攻二团', squads: [4, 5, 6] },
  { name: '防守团', squads: [7, 8, 9, 10] }
]
const BATTLE_CAPACITY = BATTLE_DIVISIONS.flatMap(division => division.squads).length * SQUAD_SIZE
const ROSTER_EXPORT = 'jwqf-roster-v1'
const ROSTER_PLAN = 'jwqf-roster-plan-v1'
const PRESET_LIBRARY = 'shared_roster_presets'
const PRESET_LIMIT = 48
const GRADES = ['S', 'A', 'B', 'C']
const STATUS = { guest: '游客', pending: '待审核', denied: '未通过', member: '帮众', admin: '管理' }
const TEAM_LIMIT = 5

class GuildError extends Error {}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 12)
}

function requireValue(condition, message) {
  if (!condition) throw new GuildError(message)
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : ''
}

function hasAdminAccess(record) {
  return Boolean(record && record.role !== 'revoked')
}

function teamForSlot(slot) {
  return Math.ceil(slot / SQUAD_SIZE)
}

function battleTeamName(team) {
  const division = BATTLE_DIVISIONS.find(item => item.squads.includes(team))
  return division ? division.name + ' · ' + ROSTER_TEAMS[division.squads.indexOf(team) + 1] : ROSTER_TEAMS[0]
}

function publicEvent(event) {
  const { lineup, lineupRevision, lineupBranches, ...summary } = event
  return summary
}

function rosterBranch(entry, branches) {
  const change = branches.get(entry.userId)
  return change?.revision === (entry.revision || 0) && change?.original === (entry.branch || '')
    ? change.branch : entry.branch || ''
}

function validatePresets(presets) {
  requireValue(Array.isArray(presets) && presets.length <= PRESET_LIMIT, '最多保存 ' + PRESET_LIMIT + ' 个阵容预设')
  const names = new Set()
  return presets.map(preset => {
    const name = clean(preset?.name)
    requireValue(name && name.length <= 20 && !names.has(name), '预设名称无效或重复')
    names.add(name)
    requireValue(Array.isArray(preset.seats) && preset.seats.length > 0 && preset.seats.length <= BATTLE_CAPACITY, '预设席位无效')
    const slots = new Set()
    const seats = preset.seats.map(seat => {
      const { slot, job, branch = '' } = seat || {}
      requireValue(Number.isInteger(slot) && slot > 0 && slot <= BATTLE_CAPACITY && !slots.has(slot) &&
        JOBS.includes(job) && (!branch || JOB_BRANCHES[job]?.includes(branch)), '预设职业、分支或席位无效')
      slots.add(slot)
      return { slot, job, branch }
    })
    return { name, seats }
  })
}

function validatePresetDeletions(names) {
  requireValue(Array.isArray(names) && names.every(name => typeof name === 'string' && name.trim() === name &&
    name.length > 0 && name.length <= 20), '要删除的预设名称无效')
  return [...new Set(names)]
}

function mergeRosterPresets(existing, incoming, deleted = []) {
  const removed = new Set(validatePresetDeletions(deleted))
  const updates = validatePresets(incoming).filter(item => !removed.has(item.name))
  const replaced = new Set(updates.map(item => item.name))
  return validatePresets([...existing.filter(item => !removed.has(item.name) && !replaced.has(item.name)), ...updates])
}

function battleLineup(event, entries) {
  const active = new Map(entries.filter(entry => entry.active).map(entry => [entry.userId, entry]))
  if (Array.isArray(event.lineup)) {
    return event.lineup.filter(item => active.has(item.participant) &&
      (active.get(item.participant).revision || 0) === item.revision)
  }
  const counts = new Map()
  const lineup = []
  for (const entry of active.values()) {
    if (!entry.team || entry.team >= ROSTER_TEAMS.length) continue
    const count = counts.get(entry.team) || 0
    if (count >= SQUAD_SIZE) continue
    counts.set(entry.team, count + 1)
    lineup.push({ participant: entry.userId, revision: entry.revision || 0, slot: (entry.team - 1) * SQUAD_SIZE + count + 1 })
  }
  return lineup
}

function createGuild(repo, options = {}) {
  const now = options.now || Date.now
  const eventId = options.eventId || makeId
  const validateAvatar = options.validateAvatar || (() => true)
  const rosterKey = options.rosterKey || (entry => entry._id)

  async function find(collection, id) {
    return (await repo.list(collection, { _id: id }))[0]
  }

  async function sharedPresets(record) {
    if (record) return record.rosterPresets
    const legacy = await repo.list('admins')
    const byName = new Map()
    for (const admin of legacy) {
      for (const preset of admin.rosterPresets || []) {
        if (!byName.has(preset.name)) byName.set(preset.name, preset)
      }
    }
    return [...byName.values()]
  }

  async function updateSharedPresets(incoming, deleted) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const record = await find('admins', PRESET_LIBRARY)
      const presets = mergeRosterPresets(await sharedPresets(record), incoming, deleted)
      if (record) {
        if (await repo.change('admins', { _id: PRESET_LIBRARY, presetsRevision: record.presetsRevision }, {
          rosterPresets: presets, presetsRevision: record.presetsRevision + 1
        })) return
      } else {
        try {
          await repo.insert('admins', { _id: PRESET_LIBRARY, role: 'revoked', rosterPresets: presets, presetsRevision: 1 })
          return
        } catch (error) {
          if (!await find('admins', PRESET_LIBRARY)) throw error
        }
      }
    }
    throw new GuildError('预设已更新，请重试')
  }

  function publicMember(user) {
    return { id: user.memberKey, name: user.name, jobs: user.jobs }
  }

  function isMember(status) {
    return status === 'member' || status === 'admin'
  }

  async function session(id) {
    const [user, admin] = await Promise.all([find('users', id), find('admins', id)])
    const profile = user || { name: '', jobs: [], contact: '', position: '', team: [], avatar: '' }
    const status = hasAdminAccess(admin) ? 'admin' : user && user.status || 'guest'
    const owner = admin?.role === 'owner'
    return { id, status, statusLabel: owner ? '所有者' : STATUS[status], owner, profile: {
      name: profile.name, nickname: profile.nickname || '', jobs: profile.jobs, contact: profile.contact, position: profile.position,
      team: profile.team, avatar: profile.avatar
    } }
  }

  async function saveProfile(id, payload) {
    const name = clean(payload.name)
    const nickname = clean(payload.nickname)
    const jobs = Array.isArray(payload.jobs) ? [...new Set(payload.jobs)] : []
    const contact = clean(payload.contact)
    const position = clean(payload.position)
    const avatar = clean(payload.avatar)
    const ids = Array.isArray(payload.team) ? [...new Set(payload.team)] : []
    requireValue(name && name.length <= 20, '请填写 1–20 字的角色名')
    requireValue(nickname.length <= 20, '帮会昵称最多 20 字')
    requireValue(jobs.length && jobs.length <= 2 && jobs.every(job => JOBS.includes(job)), '请选择 1–2 个职业')
    requireValue(contact.length <= 60, '联系方式最多 60 字')
    requireValue(!position || POSITIONS.includes(position), '请选择有效的位置')
    requireValue(avatar.length <= 512 && validateAvatar(id, avatar), '头像无效，请重新选择')
    requireValue(ids.length <= TEAM_LIMIT && ids.every(memberId => typeof memberId === 'string' && memberId && memberId.length <= 64), '同队偏好无效')
    const team = await Promise.all(ids.map(async memberId => {
      const [user] = await repo.list('users', { memberKey: memberId, status: 'member' })
      requireValue(user && user._id !== id, '有角色已不在帮会内，请重新选择')
      return publicMember(user)
    }))
    const data = { name, nickname, jobs, contact, position, avatar, team }
    const existing = await find('users', id)
    if (existing) {
      await repo.change('users', { _id: id }, { ...data, memberKey: existing.memberKey || makeId() })
    } else {
      await repo.insert('users', { _id: id, ...data, memberKey: makeId(), status: 'guest' })
    }
    return session(id)
  }

  async function getEvent(id) {
    const event = typeof id === 'string' && /^[\w-]{1,64}$/.test(id) && await find('events', id)
    requireValue(event, '活动不存在')
    return event
  }

  async function enrollmentFor(id, event, activeOnly = true) {
    const entry = await find('enrollments', event._id + '_' + id)
    return entry && (!activeOnly || entry.active) ? entry : null
  }

  function attendanceFilter(entry) {
    const filter = { _id: entry._id, active: entry.active }
    if (entry.revision) filter.revision = entry.revision
    return filter
  }

  async function saveAttendance(id, event, entry, status) {
    const data = { team: 0, revision: (entry?.revision || 0) + 1, ...status }
    if (entry) {
      requireValue(await repo.change('enrollments', attendanceFilter(entry), data), '报名已变更，请刷新')
    } else {
      await repo.insert('enrollments', {
        _id: event._id + '_' + id, eventId: event._id, userId: id,
        link: '', note: '', grade: '', submittedAt: 0, ...data
      })
    }
    return true
  }

  async function saveRosterMove(event, lineup, entry, slot) {
    const participant = entry.userId
    const source = lineup.find(item => item.participant === participant)
    if ((source?.slot || 0) === slot) return true
    const target = lineup.find(item => item.slot === slot)
    const next = lineup.filter(item => item !== source && item !== target)
    if (slot) next.push({ participant, revision: entry.revision || 0, slot })
    if (source && target) next.push({ ...target, slot: source.slot })
    return saveLineup(event, next)
  }

  async function saveLineup(event, lineup) {
    const updated = await repo.change('events', { _id: event._id, lineupRevision: event.lineupRevision }, {
      lineup, lineupRevision: (event.lineupRevision || 0) + 1
    })
    requireValue(updated, '排表已更新，请刷新后重试')
    return true
  }

  return async function dispatch(id, action, payload = {}) {
    requireValue(typeof id === 'string' && id, '无法确认登录身份')
    const current = await session(id)
    const admin = () => requireValue(current.status === 'admin', '需要管理权限')
    const member = () => requireValue(isMember(current.status), '入帮申请通过后即可参与活动')

    switch (action) {
      case 'session':
        return current
      case 'saveProfile':
        return saveProfile(id, payload)
      case 'adminMembers': {
        requireValue(current.owner, '仅帮会所有者可以设置管理员')
        const [users, records] = await Promise.all([repo.list('users', { status: 'member' }), repo.list('admins')])
        const roles = new Map(records.map(record => [record._id, record]))
        return users.filter(user => user.memberKey && user._id !== id && roles.get(user._id)?.role !== 'owner')
          .map(user => ({ ...publicMember(user), admin: hasAdminAccess(roles.get(user._id)) }))
          .sort((a, b) => Number(b.admin) - Number(a.admin) || a.name.localeCompare(b.name))
      }
      case 'setAdmin': {
        requireValue(current.owner, '仅帮会所有者可以设置管理员')
        const key = clean(payload.id)
        requireValue(key && key.length <= 64 && typeof payload.enabled === 'boolean', '管理员参数无效')
        const [target] = await repo.list('users', { memberKey: key, status: 'member' })
        requireValue(target, '只能设置已入帮的成员')
        requireValue(target._id !== id, '不能修改自己的权限')
        const record = await find('admins', target._id)
        requireValue(record?.role !== 'owner', '不能修改其他所有者的权限')
        if (hasAdminAccess(record) === payload.enabled) return true
        const role = payload.enabled ? 'admin' : 'revoked'
        if (record) {
          const filter = { _id: target._id }
          if (record.role) filter.role = record.role
          const changed = await repo.change('admins', filter, { role })
          requireValue(changed || hasAdminAccess(await find('admins', target._id)) === payload.enabled, '权限已更新，请刷新')
        } else {
          try {
            await repo.insert('admins', { _id: target._id, role })
          } catch (error) {
            if (!hasAdminAccess(await find('admins', target._id))) throw error
          }
        }
        return true
      }
      case 'searchTeam': {
        const query = clean(payload.query).toLowerCase()
        requireValue(query && query.length <= 20, '请输入要搜索的昵称或角色名')
        return (await repo.list('users', { status: 'member' }))
          .filter(user => user.memberKey && user._id !== id &&
            [user.name, user.nickname].some(value => clean(value).toLowerCase().includes(query)))
          .slice(0, 25).map(publicMember)
      }
      case 'apply': {
        requireValue(current.profile.name && current.profile.jobs.length, '请先保存角色名和职业')
        requireValue(current.status === 'guest' || current.status === 'denied', '当前身份无法申请')
        const { name, jobs, contact, position } = current.profile
        const updated = await repo.change('users', { _id: id, status: current.status }, {
          status: 'pending', appliedAt: now(), application: { name, jobs, contact, position }
        })
        requireValue(updated, '身份已更新，请重试')
        return session(id)
      }
      case 'applications':
        admin()
        return (await repo.list('users', { status: 'pending' }))
          .sort((a, b) => a.appliedAt - b.appliedAt)
          .map(user => ({ id: user._id, ...user.application }))
      case 'review': {
        admin()
        requireValue(typeof payload.id === 'string' && typeof payload.approve === 'boolean', '申请参数无效')
        const updated = await repo.change('users', { _id: payload.id, status: 'pending' }, {
          status: payload.approve ? 'member' : 'denied'
        })
        requireValue(updated, '这份申请已处理')
        return true
      }
      case 'events':
        member()
        return (await repo.list('events')).sort((a, b) => b.startsAt - a.startsAt).map(publicEvent)
      case 'publish': {
        admin()
        const title = clean(payload.title)
        const description = clean(payload.description)
        const { type, startsAt } = payload
        requireValue(title && title.length <= 32, '请填写 1–32 字的活动名称')
        requireValue(description.length <= 300, '活动说明最多 300 字')
        requireValue(EVENT_TYPES.includes(type), '请选择活动类型')
        requireValue(Number.isSafeInteger(startsAt) && startsAt > now() && startsAt < 4102444800000, '请选择有效的未来时间')
        const _id = eventId()
        await repo.insert('events', { _id, title, type, startsAt, description, lineupRevision: 0 })
        return _id
      }
      case 'event': {
        member()
        const event = await getEvent(payload.id)
        const entries = await repo.list('enrollments', { eventId: event._id })
        const own = entries.find(entry => entry.userId === id)
        const managerial = current.status === 'admin'
        const isBattle = event.type === '帮战'
        const lineup = new Map(battleLineup(event, entries).map(item => [item.participant, item]))
        const branches = new Map((event.lineupBranches || []).map(item => [item.participant, item]))
        return {
          event: publicEvent(event), enrollment: own?.active ? own : null, leave: own?.onLeave ? { reason: own.reason } : null,
          managerial, rosterRevision: managerial ? event.lineupRevision || 0 : 0,
          participants: entries.filter(entry => entry.active).map((entry, index) => {
            const { _id, name, job, userId, link, note, grade, submittedAt, position, revision } = entry
            const slot = isBattle ? lineup.get(userId)?.slot || 0 : 0
            const team = isBattle ? teamForSlot(slot) : Array.isArray(event.lineup) ? lineup.get(userId)?.team || 0 : entry.team || 0
            const teamLabel = isBattle ? battleTeamName(team) : ROSTER_TEAMS[team]
            const row = { name, job, branch: rosterBranch(entry, branches), team, teamLabel, slot }
            return managerial ? { ...row, _id, userId, key: rosterKey(entry), link, note, grade, submittedAt, position: position || '', revision: revision || 0 }
              : { ...row, _id: index }
          }),
          leaves: entries.filter(entry => entry.onLeave).map(({ name, reason }, index) => (
            managerial ? { _id: index, name, reason } : { _id: index, name }
          ))
        }
      }
      case 'enroll': {
        member()
        const event = await getEvent(payload.id)
        requireValue(event.startsAt > now(), '报名已截止')
        requireValue(current.profile.name && current.profile.jobs.includes(payload.job), '请先保存资料并选择出战职业')
        const branch = clean(payload.branch)
        if (payload.branch !== undefined) {
          const branches = JOB_BRANCHES[payload.job] || ['']
          requireValue(branches.includes(branch), '请选择有效的职业分支')
        }
        const entry = await enrollmentFor(id, event, false)
        requireValue(!entry?.active, '你已报名')
        return saveAttendance(id, event, entry, {
          name: current.profile.name, job: payload.job, branch, position: current.profile.position || '',
          active: true, onLeave: false, reason: ''
        })
      }
      case 'leave': {
        member()
        const event = await getEvent(payload.id)
        requireValue(event.startsAt > now(), '报名已截止')
        const reason = clean(payload.reason)
        requireValue(current.profile.name, '请先保存角色资料')
        requireValue(reason.length <= 100, '请假原因最多 100 字')
        const entry = await enrollmentFor(id, event, false)
        return saveAttendance(id, event, entry, {
          name: current.profile.name, active: false, onLeave: true, reason
        })
      }
      case 'withdraw':
      case 'cancelLeave': {
        member()
        const event = await getEvent(payload.id)
        requireValue(event.startsAt > now(), '报名已截止')
        const entry = await enrollmentFor(id, event, false)
        requireValue(action === 'withdraw' ? entry?.active : entry?.onLeave, '没有可撤销的报名或请假')
        return saveAttendance(id, event, entry, { active: false, onLeave: false, reason: '' })
      }
      case 'assignTeam': {
        admin()
        const { participant, team, revision } = payload
        requireValue(typeof participant === 'string' && participant.length <= 128 &&
          Number.isInteger(team) && team >= 0 && team < ROSTER_TEAMS.length, '分队参数无效')
        const event = await getEvent(payload.id)
        const entry = await enrollmentFor(participant, event)
        requireValue(entry, '只能为已报名的成员排表')
        requireValue((entry.revision || 0) === revision, '报名已变更，请刷新')
        if (event.type === '帮战') {
          const lineup = battleLineup(event, await repo.list('enrollments', { eventId: event._id, active: true }))
          const existing = lineup.find(item => item.participant === participant)
          if (teamForSlot(existing?.slot || 0) === team) return true
          if (!team) return saveRosterMove(event, lineup, entry, 0)
          const first = (team - 1) * SQUAD_SIZE + 1
          const slot = Array.from({ length: SQUAD_SIZE }, (_, index) => first + index)
            .find(seat => !lineup.some(item => item.slot === seat))
          requireValue(slot, '这支队伍已满，请在排表页选择席位')
          return saveRosterMove(event, lineup, entry, slot)
        }
        if (Array.isArray(event.lineup)) {
          const lineup = battleLineup(event, await repo.list('enrollments', { eventId: event._id, active: true }))
            .filter(item => item.participant !== participant)
          if (team) lineup.push({ participant, revision, team })
          return saveLineup(event, lineup)
        }
        if ((entry.team || 0) === team) return true
        requireValue(await repo.change('enrollments', attendanceFilter(entry), { team }), '报名已变更，请刷新')
        return true
      }
      case 'moveRoster':
      case 'setRosterBranch': {
        admin()
        const { participant, revision, slot, rosterRevision } = payload
        requireValue(typeof participant === 'string' && participant && participant.length <= 128, '成员无效')
        const event = await getEvent(payload.id)
        const entry = await enrollmentFor(participant, event)
        requireValue(entry && (entry.revision || 0) === revision, '报名已变更，请刷新')
        if (action === 'setRosterBranch') {
          requireValue(JOB_BRANCHES[entry.job]?.includes(payload.branch), '请选择有效的职业分支')
          if (entry.branch === payload.branch) return true
          requireValue(await repo.change('enrollments', attendanceFilter(entry), { branch: payload.branch }), '报名已变更，请刷新')
          return true
        }
        requireValue(event.type === '帮战' && Number.isInteger(slot) && slot >= 0 && slot <= BATTLE_CAPACITY, '请选择有效的排表席位')
        requireValue((event.lineupRevision || 0) === rosterRevision, '排表已更新，请刷新后重试')
        const entries = await repo.list('enrollments', { eventId: event._id, active: true })
        requireValue(entries.some(item => item._id === entry._id && (item.revision || 0) === revision), '报名已变更，请刷新')
        return saveRosterMove(event, battleLineup(event, entries), entry, slot)
      }
      case 'rosterPresets':
        admin()
        {
          const presets = await sharedPresets(await find('admins', PRESET_LIBRARY))
          return payload.full ? presets : presets.map(preset => ({ name: preset.name, seats: preset.seats.length }))
        }
      case 'submitRoster': {
        admin()
        const event = await getEvent(payload.id)
        const isBattle = event.type === '帮战'
        requireValue(payload.format === ROSTER_EXPORT && payload.eventId === event._id &&
          Array.isArray(payload.players), '排表码无效或属于另一场活动')
        const entries = await repo.list('enrollments', { eventId: event._id, active: true })
        const byKey = new Map(entries.map(entry => [rosterKey(entry), entry]))
        const presets = validatePresets(payload.presets ?? [])
        const deleted = validatePresetDeletions(payload.deletedPresets ?? [])
        requireValue(payload.players.length <= entries.length, '报名名单已变更，请重新复制名单')
        const seen = new Set()
        const occupied = new Set()
        const lineup = []
        const lineupBranches = []
        for (const item of payload.players) {
          const entry = item && byKey.get(item.key)
          requireValue(entry && !seen.has(item.key) && item.revision === (entry.revision || 0), '报名名单已变更，请重新复制名单')
          seen.add(item.key)
          if (isBattle) requireValue(Number.isInteger(item.slot) && item.slot >= 0 && item.slot <= BATTLE_CAPACITY &&
            (!item.slot || !occupied.has(item.slot)), '排表存在无效或重复席位')
          else requireValue(Number.isInteger(item.team) && item.team >= 0 && item.team < ROSTER_TEAMS.length, '队伍无效')
          const member = { participant: entry.userId, revision: item.revision }
          const original = entry.branch || ''
          const branch = item.branch === undefined ? original : item.branch
          requireValue(branch === '' || JOB_BRANCHES[entry.job]?.includes(branch), '请选择有效的职业分支')
          if (branch !== original) lineupBranches.push({ ...member, original, branch })
          if (isBattle && item.slot) {
            occupied.add(item.slot)
            lineup.push({ ...member, slot: item.slot })
          }
          if (!isBattle && item.team) lineup.push({ ...member, team: item.team })
        }
        if (presets.length || deleted.length) await updateSharedPresets(presets, deleted)
        const updated = await repo.change('events', { _id: event._id }, {
          lineup, lineupBranches, lineupRevision: event.lineupRevision ? event.lineupRevision + 1 : 1
        })
        requireValue(updated, '活动已无法保存')
        return lineup.length
      }
      case 'saveRosterPreset':
      case 'applyRosterPreset':
      case 'exportRoster':
      case 'importRoster': {
        admin()
        const event = await getEvent(payload.id)
        requireValue(event.type === '帮战', '仅帮战支持阵容预设和电脑排表')
        const version = event.lineupRevision || 0
        if (action !== 'exportRoster') requireValue(version === payload.rosterRevision, '排表已更新，请刷新后重试')
        const entries = await repo.list('enrollments', { eventId: event._id, active: true })
        const lineup = battleLineup(event, entries)
        if (action === 'exportRoster') {
          const slots = new Map(lineup.map(item => [item.participant, item.slot]))
          const branches = new Map((event.lineupBranches || []).map(item => [item.participant, item]))
          return { format: ROSTER_EXPORT, eventId: event._id, title: event.title, rosterRevision: version,
            presets: await sharedPresets(await find('admins', PRESET_LIBRARY)),
            players: entries.map(entry => ({
              key: rosterKey(entry), revision: entry.revision || 0, name: entry.name, job: entry.job,
              branch: rosterBranch(entry, branches), slot: slots.get(entry.userId) || 0
            })) }
        }
        if (action === 'importRoster') {
          const { assignments } = payload
          requireValue(payload.format === ROSTER_PLAN && payload.eventId === event._id &&
            Array.isArray(assignments) && assignments.length <= BATTLE_CAPACITY, '排表配置无效或属于另一场活动')
          const players = new Map(entries.map(entry => [rosterKey(entry), entry]))
          const occupied = new Set()
          const placed = new Set()
          const next = assignments.map(item => {
            const entry = item && players.get(item.key)
            requireValue(entry && (entry.revision || 0) === item.revision, '有人已改报或请假，请重新导出名单')
            requireValue(Number.isInteger(item.slot) && item.slot >= 1 && item.slot <= BATTLE_CAPACITY, '席位无效')
            requireValue(!occupied.has(item.slot) && !placed.has(item.key), '排表存在重复席位或成员')
            occupied.add(item.slot)
            placed.add(item.key)
            return { participant: entry.userId, revision: item.revision, slot: item.slot }
          })
          await saveLineup(event, next)
          return next.length
        }

        const name = clean(payload.name)
        requireValue(name && name.length <= 20, '预设名称需要 1–20 字')
        const presets = await sharedPresets(await find('admins', PRESET_LIBRARY))
        const preset = presets.find(item => item.name === name)
        if (action === 'saveRosterPreset') {
          requireValue(lineup.length, '先安排至少一名成员再保存预设')
          const byId = new Map(entries.map(item => [item.userId, item]))
          const seats = lineup.map(({ slot, participant }) => {
            const { job, branch } = byId.get(participant)
            return { slot, job, branch: branch || '' }
          })
          await updateSharedPresets([{ name, seats }], [])
          return true
        }
        requireValue(preset, '阵容预设不存在')
        const occupied = new Set(lineup.map(item => item.slot))
        const assigned = new Set(lineup.map(item => item.participant))
        const next = lineup.slice()
        const counts = { filled: 0, occupied: 0, unmatched: 0 }
        const seats = preset.seats.slice().sort((a, b) => Number(Boolean(b.branch)) - Number(Boolean(a.branch)) || a.slot - b.slot)
        for (const seat of seats) {
          if (occupied.has(seat.slot)) {
            counts.occupied++
            continue
          }
          const entry = entries.find(item => !assigned.has(item.userId) && item.job === seat.job &&
            (!seat.branch || seat.branch === item.branch))
          if (!entry) {
            counts.unmatched++
            continue
          }
          next.push({ participant: entry.userId, revision: entry.revision || 0, slot: seat.slot })
          assigned.add(entry.userId)
          counts.filled++
        }
        if (counts.filled) await saveLineup(event, next)
        return counts
      }
      case 'submitRecording': {
        member()
        const event = await getEvent(payload.id)
        requireValue(event.type === '帮战' && event.startsAt <= now(), '帮战开始后可以提交录屏')
        const entry = await enrollmentFor(id, event)
        requireValue(entry, '仅已报名的帮众可提交')
        const link = clean(payload.link)
        const note = clean(payload.note)
        requireValue(link.length <= 512 && /^https:\/\/[a-z0-9][^\s]*$/i.test(link), '请填写有效的 HTTPS 录屏链接')
        requireValue(note.length <= 120, '录屏备注最多 120 字')
        requireValue(await repo.change('enrollments', { _id: entry._id, submittedAt: entry.submittedAt }, {
          link, note, grade: '', submittedAt: now()
        }), '录屏已更新，请重试')
        return true
      }
      case 'grade': {
        admin()
        requireValue(GRADES.includes(payload.grade) && typeof payload.participant === 'string', '评级参数无效')
        const event = await getEvent(payload.id)
        const entry = await enrollmentFor(payload.participant, event)
        requireValue(entry && entry.link, '该成员尚未提交录屏')
        if (payload.submittedAt !== undefined) requireValue(payload.submittedAt === entry.submittedAt, '录屏已更新，请刷新后再评级')
        if (entry.grade === payload.grade) return true
        requireValue(await repo.change('enrollments', { _id: entry._id, submittedAt: entry.submittedAt }, { grade: payload.grade }), '录屏已更新，请刷新后再评级')
        return true
      }
      case 'recordings': {
        if (!isMember(current.status)) return { grade: '', items: [] }
        const entries = (await repo.list('enrollments', { userId: id, active: true }))
          .filter(item => item.link).sort((a, b) => b.submittedAt - a.submittedAt)
        const items = await Promise.all(entries.map(async ({ _id, eventId, job, link, note, grade }) => (
          { _id, eventId, job, link, note, grade, title: (await find('events', eventId))?.title || '帮战录屏' }
        )))
        return { grade: items.find(item => item.grade)?.grade || '', items }
      }
      default:
        throw new GuildError('操作不存在')
    }
  }
}

module.exports = {
  createGuild, GuildError, JOBS, POSITIONS, EVENT_TYPES, GRADES, STATUS, TEAM_LIMIT,
  ROSTER_TEAMS, JOB_BRANCHES, BATTLE_DIVISIONS, BATTLE_CAPACITY, SQUAD_SIZE,
  validatePresets, validatePresetDeletions, mergeRosterPresets
}
