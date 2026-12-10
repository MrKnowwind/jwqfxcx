const api = require('../../services/api')
const { applyTheme, errorMessage } = require('../../services/ui')

Page({
  data: { grade: '', items: [], loading: true },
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
      this.setData(await api.call('recordings'))
    } catch (error) {
      this.setData({ error: errorMessage(error) })
    } finally {
      this.setData({ loading: false })
    }
  },
  copyLink(event) {
    wx.setClipboardData({ data: event.currentTarget.dataset.link })
  }
})
