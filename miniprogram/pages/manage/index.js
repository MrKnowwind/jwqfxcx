const api = require('../../services/api')
const { EVENT_TYPES } = require('../../services/guild')
const { applyTheme, formatDate, toast, errorMessage } = require('../../services/ui')

Page({
  data: { types: EVENT_TYPES, typeIndex: 0, title: '', description: '', applications: [],
    adminMembers: [], visibleMembers: [], memberQuery: '', loading: true },
  onLoad(query) {
    const publishing = query.mode === 'publish'
    const managingAdmins = query.mode === 'admins'
    this.setData({ publishing, managingAdmins })
    if (publishing) wx.setNavigationBarTitle({ title: '发布活动' })
    if (managingAdmins) wx.setNavigationBarTitle({ title: '管理员设置' })
  },
  onShow() {
    applyTheme(this)
    if (this.data.publishing && !this.data.date) {
      const [date, time] = formatDate(Date.now() + 3600000).split(' ')
      this.setData({ date, time, today: formatDate(Date.now()).slice(0, 10) })
    }
    return this.load()
  },
  async onPullDownRefresh() {
    await this.load()
    wx.stopPullDownRefresh()
  },
  async load() {
    this.setData({ loading: true, error: '' })
    try {
      if (this.data.managingAdmins) {
        this.setData({ adminMembers: await api.call('adminMembers') })
        this.filterMembers(this.data.memberQuery)
      } else if (this.data.publishing) {
        const { status } = await api.call('session')
        if (status !== 'admin') throw new Error('需要管理权限')
      } else {
        this.setData({ applications: await api.call('applications') })
      }
    } catch (error) {
      this.setData({ error: errorMessage(error) })
    } finally {
      this.setData({ loading: false })
    }
  },
  edit(event) { this.setData({ [event.currentTarget.dataset.field]: event.detail.value }) },
  searchMembers(event) { this.filterMembers(event.detail.value) },
  filterMembers(value) {
    const query = value.trim().toLowerCase()
    this.setData({ memberQuery: value, visibleMembers: this.data.adminMembers.filter(item => item.name.toLowerCase().includes(query)) })
  },
  async setAdmin(event) {
    if (this.data.busy) return
    const { id } = event.currentTarget.dataset
    const target = this.data.adminMembers.find(item => item.id === id)
    if (!target) return
    const enabled = !target.admin
    this.setData({ busy: id })
    try {
      const { confirm } = await wx.showModal({
        title: enabled ? '设为管理员' : '取消管理员',
        content: enabled ? target.name + ' 将可以审核申请、发布活动和排表。' : target.name + ' 将恢复为普通帮众。'
      })
      if (confirm) {
        await api.call('setAdmin', { id, enabled })
        toast(enabled ? '已设为管理员' : '已取消管理员', 'success')
        await this.load()
      }
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      this.setData({ busy: '' })
    }
  },
  async review(event) {
    const { id, approve } = event.currentTarget.dataset
    if (this.data.busy) return
    this.setData({ busy: id })
    try {
      const { confirm } = await wx.showModal({
        title: approve ? '通过入帮申请' : '拒绝入帮申请',
        content: approve ? '通过后，该角色可以报名帮会活动。' : '该角色可以修改资料后重新申请。'
      })
      if (confirm) {
        await api.call('review', { id, approve })
        toast('申请已处理', 'success')
        await this.load()
      }
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      this.setData({ busy: '' })
    }
  },
  async publish() {
    if (this.data.busy) return
    const { title, description, typeIndex, date, time } = this.data
    this.setData({ busy: 'publish', publishError: '' })
    try {
      const id = await api.call('publish', { title, description, type: EVENT_TYPES[typeIndex], startsAt: new Date(date + 'T' + time + ':00+08:00').getTime() })
      this.setData({ title: '', description: '' })
      wx.redirectTo({ url: '/pages/event/index?id=' + id })
    } catch (error) {
      this.setData({ publishError: errorMessage(error) })
    } finally {
      this.setData({ busy: '' })
    }
  }
})
