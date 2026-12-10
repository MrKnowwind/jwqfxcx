const JOB_ICONS = {
  铁衣: 'tieyi', 血河: 'xuehe', 碎梦: 'suimeng', 神相: 'shenxiang', 九灵: 'jiuling',
  素问: 'suwen', 龙吟: 'longyin', 玄机: 'xuanji', 鸿音: 'hongyin', 潮光: 'chaoguang', 沧澜: 'canglan'
}

function applyTheme(page) {
  const dark = wx.getStorageSync('jwqf.dark') === true
  page.setData({ dark })
  wx.setNavigationBarColor({
    backgroundColor: dark ? '#231e1c' : '#f7f2eb',
    frontColor: dark ? '#ffffff' : '#000000'
  })
  wx.setBackgroundColor({ backgroundColor: dark ? '#231e1c' : '#f7f2eb' })
  if (['pages/home/index', 'pages/activities/index', 'pages/ascend/index', 'pages/me/index'].includes(page.route)) {
    wx.setTabBarStyle({
      color: dark ? '#d8c5bc' : '#6b5d56',
      selectedColor: dark ? '#ffaf9d' : '#9b392d',
      backgroundColor: dark ? '#292120' : '#fffaf3',
      borderStyle: dark ? 'black' : 'white'
    })
  }
}

function toast(title, icon = 'none') {
  wx.showToast({ title, icon })
}

function errorMessage(error) {
  return error?.message || '操作未完成，请重试'
}

function formatDate(timestamp) {
  const local = new Date(timestamp + 8 * 3600000)
  return local.toISOString().slice(0, 16).replace('T', ' ')
}

function showProfile() {
  wx.switchTab({ url: '/pages/me/index' })
}

function openPrivacy() {
  wx.navigateTo({ url: '/pages/privacy/index' })
}

module.exports = { applyTheme, toast, errorMessage, formatDate, showProfile, openPrivacy, JOB_ICONS }
