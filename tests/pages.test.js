const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { resolve } = require('node:path')

test('a reviewed member can switch leave to registration and a manager can publish and arrange a roster', async t => {
  const api = require('../miniprogram/services/api')
  t.mock.method(api, 'call', require('../miniprogram/services/local').call)
  t.mock.property(require('../miniprogram/services/api'), 'demo', true)
  const storage = new Map()
  const navigations = []
  let dropZones = []
  global.wx = {
    getStorageSync: key => structuredClone(storage.get(key)),
    setStorageSync: (key, value) => storage.set(key, structuredClone(value)),
    setNavigationBarColor() {},
    setNavigationBarTitle() {},
    setBackgroundColor() {},
    setTabBarStyle() {},
    pageScrollTo() {},
    getWindowInfo: () => ({ windowHeight: 780 }),
    createSelectorQuery() {
      return {
        selectAll() { return this },
        fields() { return this },
        exec(callback) { callback([dropZones]) }
      }
    },
    showToast() {},
    showModal: async () => ({ confirm: true }),
    switchTab: options => navigations.push(options.url),
    navigateTo: options => navigations.push(options.url),
    redirectTo: options => navigations.push(options.url)
  }
  function page(name) {
    const route = 'pages/' + name + '/index'
    let definition
    global.Page = options => { definition = options }
    require('../miniprogram/' + route)
    return {
      ...definition, route,
      setData(patch) {
        for (const [key, value] of Object.entries(patch)) {
          const path = key.split('.')
          const target = path.slice(0, -1).reduce((object, part) => object[part], this.data)
          target[path.at(-1)] = value
        }
      }
    }
  }
  const activities = page('activities')
  await activities.onShow()
  assert.equal(activities.data.eligible, false)
  const activityMarkup = readFileSync(resolve(__dirname, '../miniprogram/pages/activities/index.wxml'), 'utf8')
  assert.match(activityMarkup, /bindtap="showProfile">查看我的身份/)
  activities.showProfile()
  assert.deepEqual(navigations, ['/pages/me/index'])

  const me = page('me')
  await me.onShow()
  me.edit({ currentTarget: { dataset: { field: 'name' } }, detail: { value: '试剑' } })
  me.toggleJob({ currentTarget: { dataset: { job: '铁衣' } } })
  me.toggleJob({ currentTarget: { dataset: { job: '素问' } } })
  me.toggleJob({ currentTarget: { dataset: { job: '血河' } } })
  assert.deepEqual(me.data.profile.jobs, ['铁衣', '素问'])
  me.openTeam()
  me.editQuery({ detail: { value: '听秋' } })
  await me.search()
  me.pickMember({ currentTarget: { dataset: { id: me.data.results[0].id } } })
  me.confirmTeam()
  await me.save()
  await me.apply()
  assert.equal(me.data.statusLabel, '待审核')

  await me.switchDemo()
  const manage = page('manage')
  await manage.onShow()
  const [application] = manage.data.applications
  assert.equal(application.name, '试剑')
  await manage.review({ currentTarget: { dataset: { id: application.id, approve: true } } })
  await me.switchDemo()
  assert.equal(me.data.statusLabel, '帮众')
  assert.equal(me.data.profile.team[0].name, '一叶听秋')
  await activities.onShow()
  assert.equal(activities.data.eligible, true)
  assert.equal(activities.data.upcoming.length, 1)
  const event = page('event')
  event.onLoad({ id: activities.data.upcoming[0]._id })
  await event.onShow()
  await event.leave()
  assert.equal(event.data.leaves[0].name, '试剑')
  event.chooseBranch({ currentTarget: { dataset: { branch: '御' } } })
  await event.enroll()
  assert.equal(event.data.participants[0].job, '铁衣')
  assert.equal(event.data.participants[0].branch, '御')

  await me.switchDemo()
  await activities.onShow()
  activities.publish()
  assert.equal(navigations.at(-1), '/pages/manage/index?mode=publish')
  manage.onLoad({ mode: 'publish' })
  await manage.onShow()
  manage.edit({ currentTarget: { dataset: { field: 'title' } }, detail: { value: '周末约战' } })
  manage.edit({ currentTarget: { dataset: { field: 'typeIndex' } }, detail: { value: 1 } })
  await manage.publish()
  assert.match(navigations.at(-1), /^\/pages\/event\/index\?id=[\w-]+$/)
  await activities.onShow()
  assert.ok(activities.data.upcoming.some(item => item.title === '周末约战' && item.type === '约战'))
  await event.onShow()
  event.roster()
  assert.equal(navigations.at(-1), '/pages/roster/index?id=demo-battle')
  const roster = page('roster')
  roster.onLoad({ id: 'demo-battle' })
  await roster.onShow()
  const [player] = roster.data.participants
  roster.switchDivision({ currentTarget: { dataset: { index: 2 } } })
  assert.equal(roster.data.squads.length, 4)
  dropZones = [{ left: 10, right: 100, top: 450, bottom: 500, dataset: { slot: 60 } }]
  roster.beginDrag({ currentTarget: { dataset: { player: player.userId } }, touches: [{ clientX: 45, clientY: 220 }] })
  assert.equal(roster.data.dragPlayer.name, '试剑')
  await new Promise(resolve => {
    const move = roster.movePlayer.bind(roster)
    roster.movePlayer = async (...args) => {
      await move(...args)
      resolve()
    }
    roster.finishDrag({ changedTouches: [{ clientX: 45, clientY: 475 }] })
  })
  assert.equal(roster.data.dragPlayer, null)
  assert.equal(roster.data.squads[3].slots[5].player.name, '试剑')
  assert.equal((await api.call('event', { id: 'demo-battle' })).participants[0].slot, 0)
  await roster.submitRoster()
  assert.equal((await api.call('event', { id: 'demo-battle' })).participants[0].slot, 60)
  const { encode } = require('../miniprogram/services/roster-code')
  const code = roster.rosterCode()
  code.presets = [
    { name: '防守预设', seats: [{ slot: 60, job: player.job, branch: player.branch }] },
    { name: '约战预设', seats: [{ slot: 60, job: player.job, branch: player.branch }] }
  ]
  global.wx.getClipboardData = ({ success }) => success({ data: encode(code) })
  roster.pasteDesktop()
  assert.equal(roster.data.presets[0].name, '防守预设')
  await roster.submitRoster()
  const practiceId = activities.data.upcoming.find(item => item.type === '约战')._id
  await me.switchDemo()
  await api.call('enroll', { id: practiceId, job: player.job, branch: player.branch })
  await me.switchDemo()
  roster.onLoad({ id: practiceId })
  await roster.onShow()
  await roster.applyPreset({ currentTarget: { dataset: { name: '约战预设' } } })
  assert.equal(roster.data.participants[0].slot, 60)
  assert.equal((await api.call('event', { id: practiceId })).participants[0].slot, 0)
  assert.equal(require('../miniprogram/services/roster-code').decode(encode(roster.rosterCode())).eventType, '约战')
  await roster.submitRoster()
  assert.equal((await api.call('event', { id: practiceId })).participants[0].slot, 60)
  await roster.deletePreset({ currentTarget: { dataset: { name: '防守预设' } } })
  assert.equal((await api.call('rosterPresets')).length, 2)
  await roster.submitRoster()
  assert.deepEqual((await api.call('rosterPresets')).map(item => item.name), ['约战预设'])

  assert.equal(me.data.statusLabel, '所有者')
  me.manageAdmins()
  assert.equal(navigations.at(-1), '/pages/manage/index?mode=admins')
  manage.onLoad({ mode: 'admins' })
  await manage.onShow()
  manage.searchMembers({ detail: { value: '试剑' } })
  const [selected] = manage.data.visibleMembers
  assert.equal(selected.name, '试剑')
  await manage.setAdmin({ currentTarget: { dataset: { id: selected.id } } })
  assert.equal(manage.data.visibleMembers[0].admin, true)

  await me.switchDemo()
  assert.equal(me.data.statusLabel, '管理')
  assert.equal(me.data.owner, false)
  await event.onShow()
  assert.equal(event.data.participants[0].teamLabel, '防守团 · 四队')
})

test('the cloud function uses the same rules as the demo', () => {
  const read = file => readFileSync(resolve(__dirname, '..', file), 'utf8')
  assert.equal(read('cloudfunctions/guild/guild.js'), read('miniprogram/services/guild.js'))
})
