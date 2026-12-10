const cloud = require('wx-server-sdk')
const { createHash } = require('node:crypto')
const { createGuild, GuildError } = require('./guild')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const PAGE_SIZE = 100
const collection = name => db.collection('guild_' + name)

const repo = {
  async list(name, filter = {}) {
    const query = collection(name).where(filter)
    if (filter._id) return (await query.limit(1).get()).data
    const rows = []
    let page
    do {
      page = (await query.orderBy('_id', 'asc').skip(rows.length).limit(PAGE_SIZE).get()).data
      rows.push(...page)
    } while (page.length === PAGE_SIZE)
    return rows
  },
  async insert(name, data) {
    await collection(name).add({ data })
  },
  async change(name, filter, data) {
    const conditions = Object.fromEntries(Object.entries(filter)
      .map(([key, value]) => [key, value === undefined ? db.command.exists(false) : value]))
    const result = await collection(name).where(conditions).update({ data })
    return result.stats.updated > 0
  }
}

const dispatch = createGuild(repo, {
  rosterKey(entry) {
    return createHash('sha256').update(entry._id).digest('hex').slice(0, 24)
  },
  validateAvatar(id, file) {
    if (!file) return true
    const match = /^cloud:\/\/[^/]+\/avatars\/([^/]+)\/\d+\.(png|webp|jpg|jpeg)$/i.exec(file)
    return Boolean(match && match[1] === id)
  }
})

exports.main = async ({ action, payload } = {}) => {
  const { OPENID } = cloud.getWXContext()
  try {
    const data = await dispatch(OPENID, action, payload && typeof payload === 'object' ? payload : {})
    return { ok: true, data }
  } catch (error) {
    if (error instanceof GuildError) return { ok: false, error: error.message }
    console.error('Guild request failed', action, error.code || error.errCode || error.name)
    return { ok: false, error: '服务暂时不可用，请稍后重试' }
  }
}
