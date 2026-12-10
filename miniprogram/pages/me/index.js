const api = require('../../services/api')
const { applyTheme, toast, errorMessage, openPrivacy, JOB_ICONS } = require('../../services/ui')
const { JOBS, POSITIONS, TEAM_LIMIT } = require('../../services/guild')

const help = {
  guest: '保存角色名和职业后即可提交申请。',
  pending: '已提交申请。审核通过后即可参与帮会活动。',
  denied: '本次申请未通过。你可以更新资料后重新提交。',
  member: '已加入剑舞秋枫，可以报名帮会活动。',
  admin: '可审核入帮申请、发布活动和评定录屏。'
}

Page({
  data: {
    profile: { name: '', nickname: '', jobs: [], contact: '', position: '', team: [], avatar: '' },
    positions: POSITIONS, jobIcons: JOB_ICONS, teamLimit: TEAM_LIMIT, demo: api.demo, draftAvatar: '',
    dropdown: '', modal: false, query: '', chosen: [], results: [], searched: false
  },
  onShow() {
    applyTheme(this)
    return this.load()
  },
  onHide() {
    this.closeTeam()
  },
  applySession(current, reset = false) {
    const patch = { status: current.status, statusLabel: current.statusLabel, owner: Boolean(current.owner),
      actor: current.id, help: current.owner ? '可设置管理员、审核入帮申请和管理活动。' : help[current.status],
      canApply: Boolean(current.profile.name) && ['guest', 'denied'].includes(current.status), loadError: '' }
    if (reset || !this.dirty || this.data.actor !== current.id) {
      patch.profile = current.profile
      patch.draftAvatar = ''
      this.dirty = false
    }
    this.setData(patch)
    this.updateJobs()
  },
  async load() {
    try {
      this.applySession(await api.call('session'))
    } catch (error) {
      this.setData({ loadError: errorMessage(error) })
    }
  },
  edit(event) {
    const field = event.currentTarget.dataset.field
    this.dirty = true
    this.setData({ ['profile.' + field]: event.detail.value, error: '' })
  },
  chooseAvatar(event) {
    if (!event.detail.avatarUrl) return
    this.dirty = true
    this.setData({ draftAvatar: event.detail.avatarUrl, error: '' })
  },
  toggleDropdown(event) {
    const field = event.currentTarget.dataset.field
    this.setData({ dropdown: this.data.dropdown === field ? '' : field })
  },
  updateJobs() {
    this.setData({ jobOptions: JOBS.map(name => ({ name, index: this.data.profile.jobs.indexOf(name) })) })
  },
  toggleJob(event) {
    const job = event.currentTarget.dataset.job
    const jobs = this.data.profile.jobs.slice()
    const index = jobs.indexOf(job)
    if (index >= 0) jobs.splice(index, 1)
    else if (jobs.length < 2) jobs.push(job)
    else return toast('最多选择两个职业')
    this.dirty = true
    this.setData({ 'profile.jobs': jobs, error: '' })
    this.updateJobs()
  },
  choosePosition(event) {
    const position = event.currentTarget.dataset.position
    this.dirty = true
    this.setData({ 'profile.position': this.data.profile.position === position ? '' : position, dropdown: '' })
  },
  openTeam() {
    this.setData({ modal: true, chosen: this.data.profile.team.slice(), query: '', results: [], searched: false, teamError: '' })
  },
  closeTeam() {
    this.searchVersion = (this.searchVersion || 0) + 1
    this.setData({ modal: false, searching: false })
  },
  noop() {},
  editQuery(event) { this.setData({ query: event.detail.value, teamError: '' }) },
  async search() {
    if (this.data.searching) return
    const query = this.data.query.trim()
    if (!query) return this.setData({ teamError: '请输入昵称或角色名' })
    const version = this.searchVersion = (this.searchVersion || 0) + 1
    this.setData({ searching: true, teamError: '', searched: false, results: [] })
    try {
      const results = await api.call('searchTeam', { query })
      if (version !== this.searchVersion) return
      this.setData({ results, searched: true })
      this.markResults()
    } catch (error) {
      if (version === this.searchVersion) this.setData({ teamError: errorMessage(error) })
    } finally {
      if (version === this.searchVersion) this.setData({ searching: false })
    }
  },
  markResults() {
    const ids = this.data.chosen.map(item => item.id)
    this.setData({ results: this.data.results.map(item => ({ ...item, selected: ids.includes(item.id) })) })
  },
  pickMember(event) {
    const id = event.currentTarget.dataset.id
    const chosen = this.data.chosen.slice()
    const index = chosen.findIndex(item => item.id === id)
    if (index >= 0) chosen.splice(index, 1)
    else if (chosen.length < TEAM_LIMIT) {
      const member = this.data.results.find(item => item.id === id)
      if (member) chosen.push({ id: member.id, name: member.name, jobs: member.jobs })
    } else return toast('最多选择 ' + TEAM_LIMIT + ' 位同队角色')
    this.setData({ chosen })
    this.markResults()
  },
  confirmTeam() {
    this.dirty = true
    this.setData({ 'profile.team': this.data.chosen })
    this.closeTeam()
  },
  async save() {
    if (!this.data.actor || this.data.busy) return
    const { profile, actor, draftAvatar } = this.data
    if (!profile.name.trim()) return this.setData({ error: '请填写角色名' })
    if (!profile.jobs.length) return this.setData({ error: '请至少选择一个职业' })
    this.setData({ busy: 'save', error: '' })
    try {
      const avatar = draftAvatar ? await api.storeAvatar(actor, draftAvatar) : profile.avatar
      const current = await api.call('saveProfile', { ...profile, avatar, team: profile.team.map(item => item.id) })
      this.applySession(current, true)
      toast('资料已保存', 'success')
    } catch (error) {
      this.setData({ error: errorMessage(error) })
    } finally {
      this.setData({ busy: '' })
    }
  },
  async apply() {
    if (this.data.busy || !this.data.canApply) return
    if (this.dirty) return toast('请先保存修改后的资料')
    this.setData({ busy: 'apply' })
    try {
      this.applySession(await api.call('apply'))
      toast('申请已提交', 'success')
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      this.setData({ busy: '' })
    }
  },
  changeTheme(event) {
    wx.setStorageSync('jwqf.dark', event.detail.value)
    applyTheme(this)
  },
  openPrivacy,
  copyOpenId() {
    if (!api.demo && this.data.actor) wx.setClipboardData({ data: this.data.actor })
  },
  manage() { wx.navigateTo({ url: '/pages/manage/index' }) },
  manageAdmins() { wx.navigateTo({ url: '/pages/manage/index?mode=admins' }) },
  async switchDemo() {
    if (!api.demo || this.data.busy) return
    api.toggleRole()
    await this.load()
    toast(this.data.status === 'admin' ? '已切到演示管理' : '已切到我的角色')
  }
})
