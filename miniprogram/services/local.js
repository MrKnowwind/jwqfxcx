const { createGuild } = require('./guild')

const KEY = 'jwqf.demo.data.v1'
const ACTOR_KEY = 'jwqf.demo.actor'
const PLAYER = 'demo-player'
const MANAGER = 'demo-manager'

function createSeed() {
  const tomorrow = Date.now() + 24 * 60 * 60 * 1000
  return {
    admins: [{ _id: MANAGER, role: 'owner' }],
    users: [
      { _id: MANAGER, memberKey: 'manager', name: '枫间管事', jobs: ['铁衣'], contact: '', position: '', team: [], avatar: '', status: 'member' },
      { _id: 'demo-leaf', memberKey: 'leaf', name: '一叶听秋', jobs: ['素问', '玄机'], contact: '', status: 'member' },
      { _id: 'demo-moon', memberKey: 'moon', name: '月下归舟', jobs: ['神相'], contact: '', status: 'member' },
      { _id: 'demo-wind', memberKey: 'wind', name: '长风入梦', jobs: ['血河'], contact: '', status: 'member' }
    ],
    events: [
      { _id: 'demo-battle', title: '秋枫集结 · 帮战', type: '帮战', startsAt: tomorrow, description: '请在开战前确认出战职业，进队后听从指挥安排。' },
      { _id: 'demo-past', title: '上一场帮战', type: '帮战', startsAt: tomorrow - 48 * 60 * 60 * 1000, description: '本场活动已开始，已报名的帮众可提交实战录屏。' }
    ],
    enrollments: [{ _id: 'demo-past_' + PLAYER, userId: PLAYER, eventId: 'demo-past',
      active: true, name: '演示角色', job: '铁衣', link: '', note: '', grade: '', submittedAt: 0 }]
  }
}

function read() {
  const saved = wx.getStorageSync(KEY)
  if (saved) {
    const manager = saved.admins.find(record => record._id === MANAGER)
    if (manager && !manager.role) {
      manager.role = 'owner'
      wx.setStorageSync(KEY, saved)
    }
    return saved
  }
  const seed = createSeed()
  wx.setStorageSync(KEY, seed)
  return seed
}

function matches(row, filter) {
  return Object.keys(filter).every(key => row[key] === filter[key])
}

const invoke = createGuild({
  async list(collection, filter = {}) {
    return read()[collection].filter(row => matches(row, filter))
  },
  async insert(collection, row) {
    const data = read()
    if (data[collection].some(item => item._id === row._id)) throw new Error('记录已存在，请刷新')
    data[collection].push(row)
    wx.setStorageSync(KEY, data)
  },
  async change(collection, filter, patch) {
    const data = read()
    const row = data[collection].find(item => matches(item, filter))
    if (!row) return false
    Object.assign(row, patch)
    wx.setStorageSync(KEY, data)
    return true
  }
})

function actor() {
  return wx.getStorageSync(ACTOR_KEY) === MANAGER ? MANAGER : PLAYER
}

function toggleRole() {
  wx.setStorageSync(ACTOR_KEY, actor() === MANAGER ? PLAYER : MANAGER)
}

module.exports = { call: (action, payload) => invoke(actor(), action, payload), toggleRole }
