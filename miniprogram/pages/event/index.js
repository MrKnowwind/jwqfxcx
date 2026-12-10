const api = require('../../services/api')
const { GRADES, JOB_BRANCHES } = require('../../services/guild')
const { applyTheme, toast, errorMessage, formatDate, showProfile, JOB_ICONS } = require('../../services/ui')

Page({
  data: { jobs: [], grades: GRADES, jobIcons: JOB_ICONS, jobBranches: JOB_BRANCHES, branches: [], branch: '',
    link: '', note: '', participants: [], leaves: [], listMode: 'registered', loading: true },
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
    this.setData({ loading: true, error: '' })
    try {
      const [details, current] = await Promise.all([api.call('event', { id: this.id }), api.call('session')])
      const { event, enrollment, leave } = details
      const jobs = current.profile.jobs
      const started = event.startsAt <= Date.now()
      const job = enrollment?.job || (jobs.includes(this.data.job) ? this.data.job : jobs[0])
      const branches = JOB_BRANCHES[job] || []
      const branch = enrollment?.branch || (job === this.data.job && branches.includes(this.data.branch) ? this.data.branch : '')
      const participants = event.type === '帮战' ? details.participants.slice().sort((a, b) =>
        (a.slot || Infinity) - (b.slot || Infinity)) : details.participants
      this.setData({ ...details, participants, jobs, job, branches, branch, started, when: formatDate(event.startsAt),
        canSubmit: Boolean(enrollment) && started && event.type === '帮战',
        attendanceMode: leave ? 'leave' : 'enroll', reason: leave?.reason || '',
        link: enrollment?.link || '', note: enrollment?.note || ''
      })
    } catch (error) {
      this.setData({ error: errorMessage(error) })
    } finally {
      this.setData({ loading: false })
    }
  },
  chooseJob(event) {
    const job = event.currentTarget.dataset.job
    if (job !== this.data.job) this.setData({ job, branches: JOB_BRANCHES[job] || [], branch: '' })
  },
  chooseBranch(event) { this.setData({ branch: event.currentTarget.dataset.branch }) },
  switchAttendance(event) { this.setData({ attendanceMode: event.currentTarget.dataset.mode }) },
  switchList(event) { this.setData({ listMode: event.currentTarget.dataset.mode }) },
  edit(event) { this.setData({ [event.currentTarget.dataset.field]: event.detail.value }) },
  async change(action, payload, success) {
    if (this.data.busy) return
    this.setData({ busy: action })
    try {
      await api.call(action, { id: this.id, ...payload })
      toast(success, 'success')
      await this.load()
    } catch (error) {
      toast(errorMessage(error))
    } finally {
      this.setData({ busy: '' })
    }
  },
  enroll() {
    const { job, branch, branches } = this.data
    if (branches.length && !branches.includes(branch)) return toast('请先选择职业分支')
    return this.change('enroll', { job, branch }, '报名成功')
  },
  withdraw() { return this.change('withdraw', {}, '已取消报名') },
  leave() { return this.change('leave', { reason: this.data.reason }, '请假已提交') },
  cancelLeave() { return this.change('cancelLeave', {}, '已撤销请假') },
  roster() {
    if (this.data.managerial) wx.navigateTo({ url: '/pages/roster/index?id=' + this.id })
  },
  submit() {
    return this.change('submitRecording', { link: this.data.link, note: this.data.note }, '录屏已提交')
  },
  rate(event) {
    const { participant, submittedAt } = event.currentTarget.dataset
    return this.change('grade', { participant, submittedAt: Number(submittedAt), grade: GRADES[Number(event.detail.value)] }, '已更新评级')
  },
  copyLink(event) { wx.setClipboardData({ data: event.currentTarget.dataset.link }) },
  showProfile
})
