const api = require('../../services/api')
const { ROSTER_TEAMS, JOB_BRANCHES, JOBS, BATTLE_DIVISIONS, BATTLE_CAPACITY, SQUAD_SIZE,
  validatePresets, validatePresetDeletions, mergeRosterPresets } = require('../../services/guild')
const { applyTheme, errorMessage, toast, JOB_ICONS } = require('../../services/ui')
const { ROSTER_WEB_URL } = require('../../config')
const drag = require('./drag')
const rosterCodec = require('../../services/roster-code')

Page({
  ...drag,
  data: { participants: [], teams: ROSTER_TEAMS, filters: ['全部队伍', ...ROSTER_TEAMS],
    filterIndex: 0, groups: [], jobIcons: JOB_ICONS, jobBranches: JOB_BRANCHES, loading: true,
    candidateFilters: ['全部职业', ...JOBS], jobFilter: 0, divisionIndex: 0,
    capacity: BATTLE_CAPACITY, squadSize: SQUAD_SIZE, candidatesOpen: true,
    dragTarget: -1, dragDivision: -1, presets: [], deletedPresets: [], rosterWebUrl: ROSTER_WEB_URL },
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
  openTools(event) {
    this.setData({ toolPanel: event.currentTarget.dataset.panel, transferError: '' })
  },
  closeTools() { this.setData({ toolPanel: '' }) },
  setPresets(presets, deletedPresets = []) {
    this.setData({ presets, deletedPresets })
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
      this.setPresets(validatePresets([...this.data.presets.filter(item => item.name !== name), { name, seats }]),
        this.data.deletedPresets.filter(item => item !== name))
      this.setData({ dirty: true })
      toast('预设已加入草稿')
    } catch (error) { toast(errorMessage(error)) }
  },
  async applyPreset(event) {
    const preset = this.data.presets.find(item => item.name === event.currentTarget.dataset.name)
    if (!preset || this.data.busy) return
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
      this.closeTools()
    }
    toast('已填入 ' + filled + ' 人')
  },
  async deletePreset(event) {
    const { name } = event.currentTarget.dataset
    if (this.data.busy || !this.data.presets.some(item => item.name === name)) return
    const { confirm } = await wx.showModal({ title: '删除阵容预设', content: '提交排表后将删除「' + name + '」。' })
    if (!confirm) return
    this.setPresets(this.data.presets.filter(item => item.name !== name), [...this.data.deletedPresets, name])
    this.setData({ dirty: true })
    toast('已从草稿删除')
  },
  copyDesktopUrl() { if (this.data.rosterWebUrl) wx.setClipboardData({ data: this.data.rosterWebUrl }) },
  rosterCode() {
    const { event, rosterRevision, participants, presets, deletedPresets } = this.data
    return { format: 'jwqf-roster-v1', eventId: this.id, title: event.title, rosterRevision, presets, deletedPresets,
      players: participants.map(({ key, name, job, branch, revision, slot }) => ({ key, name, job, branch, revision, slot })) }
  },
  exportDesktop() {
    wx.setClipboardData({ data: rosterCodec.encode(this.rosterCode()) })
  },
  editDesktopPlan(event) { this.setData({ desktopPlan: event.detail.value, transferError: '' }) },
  toggleManualPaste() { this.setData({ manualPaste: !this.data.manualPaste, transferError: '' }) },
  pasteDesktop() {
    wx.getClipboardData({
      success: ({ data }) => this.importCode(data),
      fail: () => this.setData({ manualPaste: true, transferError: '无法读取剪贴板，可以手动粘贴排表码。' })
    })
  },
  importDesktop() { this.importCode(this.data.desktopPlan || '') },
  importCode(code) {
    if (this.data.busy) return
    let plan
    try { plan = rosterCodec.decode(code) }
    catch { return this.setData({ transferError: '排表码无效，请从电脑端重新复制。' }) }
    if (plan?.eventId !== this.id || !['jwqf-roster-v1', 'jwqf-roster-plan-v1'].includes(plan.format)) {
      return this.setData({ transferError: '请使用当前帮战的排表码。' })
    }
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
      const deleted = validatePresetDeletions(plan.deletedPresets ?? [])
      const restored = new Set(presets.map(item => item.name))
      const deletions = validatePresetDeletions([...this.data.deletedPresets.filter(name => !restored.has(name)), ...deleted])
      const merged = mergeRosterPresets(this.data.presets, presets, deletions)
      const participants = this.data.participants.map(player => {
        const row = incoming.get(player.key)
        return this.withSlot({ ...player, branch: row?.branch ?? player.branch }, row?.slot || 0)
      })
      this.setPresets(merged, deletions)
      this.setData({ participants, selectedId: '', desktopPlan: '', toolPanel: '', manualPaste: false, transferError: '', dirty: true })
      this.updateBoard()
      toast('已导入草稿，请提交排表')
    } catch (error) { this.setData({ transferError: errorMessage(error) }) }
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
