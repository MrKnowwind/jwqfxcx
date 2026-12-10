const api = require('../../services/api')
const { ROSTER_TEAMS, JOB_BRANCHES, JOBS, BATTLE_DIVISIONS, BATTLE_CAPACITY, SQUAD_SIZE, validatePresets } = require('../../services/guild')
const { applyTheme, errorMessage, toast, JOB_ICONS } = require('../../services/ui')
const { ROSTER_WEB_URL } = require('../../config')
const drag = require('./drag')

Page({
  ...drag,
  data: { participants: [], teams: ROSTER_TEAMS, filters: ['全部队伍', ...ROSTER_TEAMS],
    filterIndex: 0, groups: [], jobIcons: JOB_ICONS, jobBranches: JOB_BRANCHES, loading: true,
    candidateFilters: ['全部职业', ...JOBS], jobFilter: 0, divisionIndex: 0,
    capacity: BATTLE_CAPACITY, squadSize: SQUAD_SIZE, candidatesOpen: true,
    dragTarget: -1, dragDivision: -1, presets: [], presetNames: [], rosterWebUrl: ROSTER_WEB_URL },
  onLoad(query) { this.id = query.id },
  onShow() {
    applyTheme(this)
    return this.load()
  },
  async onPullDownRefresh() {
    await this.load()
    wx.stopPullDownRefresh()
  },
  async load() {
    if (this.data.dirty) return
    try {
      const { event, managerial, participants, leaves, rosterRevision } = await api.call('event', { id: this.id })
      if (!managerial) throw new Error('需要管理权限')
      this.setData({
        event, participants, onLeave: leaves.length, rosterRevision, error: '',
        assigned: participants.filter(item => item.team > 0).length
      })
      if (event.type === '帮战') {
        this.setPresets(await api.call('rosterPresets', { full: true }))
        this.updateBoard()
      }
      else this.updateGroups()
    } catch (error) {
      this.setData({ error: errorMessage(error) })
    } finally {
      this.setData({ loading: false })
    }
  },
  filter(event) {
    this.setData({ filterIndex: Number(event.detail.value) })
    this.updateGroups()
  },
  updateGroups() {
    const { participants, filterIndex } = this.data
    const groups = ROSTER_TEAMS.map((name, team) => ({
      name, team, members: participants.filter(item => item.team === team)
    })).filter(group => filterIndex ? group.team === filterIndex - 1 : group.members.length)
    this.setData({ groups })
  },
  updateBoard() {
    const { participants, selectedId, divisionIndex, jobFilter } = this.data
    const bySlot = new Map(participants.filter(player => player.slot).map(player => [player.slot, player]))
    const candidates = participants.filter(player => !player.slot)
    const divisions = BATTLE_DIVISIONS.map(division => ({
      name: division.name,
      capacity: division.squads.length * SQUAD_SIZE,
      count: participants.filter(player => division.squads.includes(player.team)).length
    }))
    const squads = BATTLE_DIVISIONS[divisionIndex].squads.map((team, index) => {
      const slots = Array.from({ length: SQUAD_SIZE }, (_, offset) => {
        const number = (team - 1) * SQUAD_SIZE + offset + 1
        return { number, seat: offset + 1, player: bySlot.get(number) || null }
      })
      return { team, name: ROSTER_TEAMS[index + 1], count: slots.filter(slot => slot.player).length, slots }
    })
    const selected = participants.find(player => player.userId === selectedId) || null
    this.setData({ divisions, squads, selected, selectedId: selected?.userId || '', candidateCount: candidates.length,
      assigned: participants.length - candidates.length,
      candidates: jobFilter ? candidates.filter(player => player.job === JOBS[jobFilter - 1]) : candidates,
      selectedBranches: JOB_BRANCHES[selected?.job] || [] })
  },
  toggleCandidates() {
    this.setData({ candidatesOpen: !this.data.candidatesOpen })
  },
  filterCandidates(event) {
    this.setData({ jobFilter: Number(event.detail.value) })
    this.updateBoard()
  },
  switchDivision(event) {
    this.setData({ divisionIndex: Number(event.currentTarget.dataset.index) })
    this.updateBoard()
  },
  pickCandidate(event) {
    if (this.data.busy || Date.now() < this.ignoreTapUntil) return
    this.setData({ selectedId: event.currentTarget.dataset.id, candidatesOpen: false })
    this.updateBoard()
    wx.pageScrollTo({ scrollTop: 0, duration: 0 })
  },
  clearSelection() {
    this.setData({ selectedId: '' })
    this.updateBoard()
  },
  tapSlot(event) {
    if (this.data.busy || Date.now() < this.ignoreTapUntil) return
    const { id, number } = event.currentTarget.dataset
    if (id && id === this.data.selectedId) return this.clearSelection()
    if (this.data.selected) return this.moveSelected(Number(number))
    if (id) {
      this.setData({ selectedId: id })
      this.updateBoard()
    }
  },
  returnToCandidates() {
    return this.moveSelected(0)
  },
  async moveSelected(slot) {
    if (this.data.selected) await this.movePlayer(this.data.selected, slot)
  },
  async movePlayer(player, slot) {
    if (this.data.busy || player.slot === slot) return
    const participants = this.data.participants.map(item => {
      if (item.userId === player.userId) return this.withSlot(item, slot)
      if (slot && item.slot === slot) return this.withSlot(item, player.slot)
      return item
    })
    this.setData({ participants, selectedId: '', dirty: true })
    this.updateBoard()
  },
  withSlot(player, slot) {
    const team = Math.ceil(slot / SQUAD_SIZE)
    const division = BATTLE_DIVISIONS.find(item => item.squads.includes(team))
    return { ...player, slot, team, teamLabel: division ? division.name + ' · ' + ROSTER_TEAMS[division.squads.indexOf(team) + 1] : '候选区' }
  },
  async togglePresets() {
    this.setData({ presetsOpen: !this.data.presetsOpen })
  },
  setPresets(presets) {
    this.setData({ presets, presetNames: presets.map(item => item.name + ' · ' + item.seats.length + ' 席') })
  },
  async savePreset() {
    if (this.data.busy) return
    const result = await wx.showModal({ title: '保存当前阵容', content: '', editable: true, placeholderText: '输入预设名称' })
    const name = result.content?.trim()
    if (!result.confirm || !name) return
    if (this.data.presets.some(item => item.name === name)) {
      const { confirm } = await wx.showModal({ title: '覆盖同名预设', content: name })
      if (!confirm) return
    }
    const seats = this.data.participants.filter(item => item.slot).map(({ slot, job, branch }) => ({ slot, job, branch }))
    try {
      this.setPresets(validatePresets([...this.data.presets.filter(item => item.name !== name), { name, seats }]))
      this.setData({ dirty: true })
      toast('预设已加入草稿')
    } catch (error) { toast(errorMessage(error)) }
  },
  async applyPreset(event) {
    const preset = this.data.presets[Number(event.detail.value)]
    if (!preset || this.data.busy) return
    const { confirm } = await wx.showModal({ title: '套用阵容预设', content: '按职业和分支填补空位，保留已安排的成员。' })
    if (!confirm) return
    const participants = this.data.participants.slice()
    const seats = preset.seats.slice().sort((a, b) => Number(Boolean(b.branch)) - Number(Boolean(a.branch)) || a.slot - b.slot)
    let filled = 0
    for (const { slot, job, branch } of seats) {
      if (participants.some(player => player.slot === slot)) continue
      const index = participants.findIndex(player => !player.slot && player.job === job && (!branch || player.branch === branch))
      if (index < 0) continue
      participants[index] = this.withSlot(participants[index], slot)
      filled++
    }
    if (filled) {
      this.setData({ participants, selectedId: '', dirty: true })
      this.updateBoard()
    }
    toast('已填入 ' + filled + ' 人')
  },
  toggleDesktop() { this.setData({ desktopOpen: !this.data.desktopOpen }) },
  copyDesktopUrl() { if (this.data.rosterWebUrl) wx.setClipboardData({ data: this.data.rosterWebUrl }) },
  rosterCode() {
    const { event, rosterRevision, participants, presets } = this.data
    return { format: 'jwqf-roster-v1', eventId: this.id, title: event.title, rosterRevision, presets,
      players: participants.map(({ key, name, job, branch, revision, slot }) => ({ key, name, job, branch, revision, slot })) }
  },
  exportDesktop() {
    wx.setClipboardData({ data: JSON.stringify(this.rosterCode()) })
  },
  editDesktopPlan(event) { this.setData({ desktopPlan: event.detail.value }) },
  async importDesktop() {
    if (this.data.busy) return
    let plan
    try { plan = JSON.parse(this.data.desktopPlan || '') }
    catch { return toast('请粘贴电脑端导出的排表配置') }
    if (plan?.eventId !== this.id || !['jwqf-roster-v1', 'jwqf-roster-plan-v1'].includes(plan.format)) return toast('请选择当前帮战的排表码')
    try {
      const rows = plan.format === 'jwqf-roster-v1' ? plan.players : plan.assignments
      if (!Array.isArray(rows)) throw new Error('排表码缺少名单')
      const current = new Map(this.data.participants.map(player => [player.key, player]))
      const incoming = new Map()
      const slots = new Set()
      for (const row of rows) {
        const member = current.get(row?.key)
        if (!member || row.revision !== member.revision || incoming.has(row.key)) throw new Error('报名名单已变更，请重新导出')
        if (!Number.isInteger(row.slot) || row.slot < 0 || row.slot > BATTLE_CAPACITY || (row.slot && slots.has(row.slot))) throw new Error('排表存在无效或重复席位')
        if (row.branch && !JOB_BRANCHES[member.job]?.includes(row.branch)) throw new Error('职业分支无效')
        incoming.set(row.key, row)
        if (row.slot) slots.add(row.slot)
      }
      const presets = validatePresets(plan.presets ?? [])
      const names = new Set(presets.map(item => item.name))
      const merged = validatePresets([...this.data.presets.filter(item => !names.has(item.name)), ...presets])
      const participants = this.data.participants.map(player => {
        const row = incoming.get(player.key)
        return this.withSlot({ ...player, branch: row?.branch ?? player.branch }, row?.slot || 0)
      })
      this.setPresets(merged)
      this.setData({ participants, selectedId: '', desktopPlan: '', desktopOpen: false, dirty: true })
      this.updateBoard()
      toast('已导入草稿，请提交排表')
    } catch (error) { toast(errorMessage(error)) }
  },
  async submitRoster() {
    if (!this.data.dirty || this.data.busy) return
    this.setData({ busy: true })
    try {
      await api.call('submitRoster', { ...this.rosterCode(), id: this.id })
      this.setData({ dirty: false, selectedId: '' })
      await this.load()
      if (!this.data.error) toast('排表已提交', 'success')
    } catch (error) { toast(errorMessage(error)) }
    finally { this.setData({ busy: false }) }
  },
  async chooseBranch(event) {
    const { selected, selectedBranches } = this.data
    if (!selected) return
    const branch = selectedBranches[Number(event.detail.value)]
    if (!branch || selected.branch === branch || this.data.busy) return
    this.setData({ participants: this.data.participants.map(item => item.userId === selected.userId ? { ...item, branch } : item), dirty: true })
    this.updateBoard()
  },
  async assign(event) {
    const { participant, revision } = event.currentTarget.dataset
    await this.saveChange('assignTeam', { participant, revision: Number(revision), team: Number(event.detail.value) }, '分队已保存')
  },
  async saveChange(action, payload, message, clearSelection = false) {
    if (this.data.busy) return
    this.setData({ busy: true })
    try {
      const result = await api.call(action, { id: this.id, ...payload })
      if (clearSelection) this.setData({ selectedId: '' })
      await this.load()
      if (!this.data.error) toast(typeof message === 'function' ? message(result) : message, 'success')
      return true
    } catch (error) {
      toast(errorMessage(error))
      await this.load()
    } finally {
      this.setData({ busy: false })
    }
  }
})
