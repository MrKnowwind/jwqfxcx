const api = require('../../services/api')
const { applyTheme, errorMessage, showProfile } = require('../../services/ui')
const { GUILD_NAME, SERVER_NAME } = require('../../config')
const pigPixels = require('./pixel-pig')

const steps = [
  { title: '填写角色资料', detail: '保存角色名和职业后提交申请', art: 'form' },
  { title: '等待管理审核', detail: '可在「我的」查看申请进度', art: 'wait' },
  { title: '加入剑舞秋枫', detail: '审核通过后即可报名帮会活动', art: 'welcome' }
]

Page({
  data: { guild: GUILD_NAME, server: SERVER_NAME, steps, demo: api.demo, status: '', action: '填写资料并申请',
    pigPixels, pigBounce: 0, pigBlush: false, windowHeight: 0 },
  onLoad() {
    this.setData({ windowHeight: wx.getWindowInfo().windowHeight })
  },
  onResize({ size }) {
    this.setData({ windowHeight: size.windowHeight })
  },
  onShow() {
    applyTheme(this)
    return this.load()
  },
  async onPullDownRefresh() {
    await this.load()
    wx.stopPullDownRefresh()
  },
  async load() {
    try {
      const { status, statusLabel } = await api.call('session')
      const action = {
        guest: '填写资料并申请', denied: '查看申请结果', pending: '查看申请进度',
        member: '查看帮会活动', admin: '查看帮会活动'
      }[status]
      this.setData({ status, statusLabel, action, error: '' })
    } catch (error) {
      this.setData({ error: errorMessage(error) })
    }
  },
  next() {
    if (this.data.status === 'member' || this.data.status === 'admin') {
      wx.switchTab({ url: '/pages/activities/index' })
    } else {
      showProfile()
    }
  },
  tapPig() {
    this.pigTaps = (this.pigTaps || 0) + 1
    this.setData({ pigBounce: this.data.pigBounce === 1 ? 2 : 1, pigBlush: this.pigTaps >= 3 })
    clearTimeout(this.pigTimer)
    this.pigTimer = setTimeout(() => {
      this.pigTaps = 0
      this.setData({ pigBlush: false })
    }, 5000)
  },
  onUnload() { clearTimeout(this.pigTimer) }
})
