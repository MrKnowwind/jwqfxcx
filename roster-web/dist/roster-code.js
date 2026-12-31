const rosterCodec = (() => {
  const prefix = 'JWQF1:'
  const jobs = ['铁衣', '血河', '碎梦', '神相', '九灵', '素问', '龙吟', '玄机', '鸿音', '潮光', '沧澜']
  const branches = ['', '奶', '御', '攻']

  function encode({ eventId, title, eventType, rosterRevision, players, presets = [], deletedPresets = [] }) {
    return prefix + JSON.stringify([
      eventId, title, rosterRevision,
      players.map(({ key, name, job, branch, revision, slot, signupOrder }) =>
        [key, name, jobs.indexOf(job), branches.indexOf(branch), revision, slot, ...(signupOrder ? [signupOrder] : [])]),
      presets.map(({ name, seats }) => [name, seats.map(({ slot, job, branch }) =>
        [slot, jobs.indexOf(job), branches.indexOf(branch || '')])]),
      deletedPresets,
      ...(eventType ? [eventType] : [])
    ])
  }

  function decode(input) {
    const text = input.trim()
    if (!text.startsWith(prefix)) return JSON.parse(text)
    const [eventId, title, rosterRevision, members, templates, deletedPresets = [], eventType] = JSON.parse(text.slice(prefix.length))
    const players = members.map(([key, name, job, branch, revision, slot, signupOrder]) =>
      ({ key, name, job: jobs[job], branch: branches[branch], revision, slot, ...(signupOrder ? { signupOrder } : {}) }))
    const presets = templates.map(([name, seats]) => ({ name, seats: seats.map(([slot, job, branch]) =>
      ({ slot, job: jobs[job], branch: branches[branch] })) }))
    if (players.some(item => !item.job || item.branch === undefined) ||
        presets.some(item => item.seats.some(seat => !seat.job || seat.branch === undefined))) throw new Error('排表码中有无效职业或分支')
    return { format: 'jwqf-roster-v1', eventId, title, rosterRevision, players, presets, deletedPresets,
      ...(eventType ? { eventType } : {}) }
  }

  return { encode, decode }
})()

if (typeof module !== 'undefined') module.exports = rosterCodec
