const api = require('../../services/api')
const { applyTheme, errorMessage, showProfile } = require('../../services/ui')
const { GUILD_NAME, SERVER_NAME } = require('../../config')

const steps = [
  { title: '填写角色资料', detail: '保存角色名和职业后提交申请', art: 'form' },
  { title: '等待管理审核', detail: '可在「我的」查看申请进度', art: 'wait' },
  { title: '加入剑舞秋枫', detail: '审核通过后即可报名帮会活动', art: 'welcome' }
]

Page({
  data: { guild: GUILD_NAME, server: SERVER_NAME, steps, demo: api.demo, status: '', action: '填写资料并申请' },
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
  }
})
