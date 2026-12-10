const api = require('../../services/api')
const { applyTheme, errorMessage, formatDate, showProfile } = require('../../services/ui')

Page({
  data: { upcoming: [], past: [], loading: true },
  onShow() {
    applyTheme(this)
    return this.load()
  },
  async onPullDownRefresh() {
    await this.load()
    wx.stopPullDownRefresh()
  },
  async load() {
    this.setData({ loading: true, error: '' })
    try {
      const { status, statusLabel } = await api.call('session')
      const eligible = status === 'member' || status === 'admin'
      if (!eligible) {
        this.setData({ statusLabel, eligible, admin: false, upcoming: [], past: [] })
        return
      }
      const events = (await api.call('events')).map(item => ({ ...item, when: formatDate(item.startsAt) }))
      const now = Date.now()
      this.setData({
        statusLabel, eligible, admin: status === 'admin',
        upcoming: events.filter(item => item.startsAt > now).reverse(),
        past: events.filter(item => item.startsAt <= now)
      })
    } catch (error) {
      this.setData({ error: errorMessage(error) })
    } finally {
      this.setData({ loading: false })
    }
  },
  showProfile,
  publish() {
    if (this.data.admin) wx.navigateTo({ url: '/pages/manage/index?mode=publish' })
  }
})
