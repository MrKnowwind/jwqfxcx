const { CLOUD_ENV } = require('./config')

App({
  onLaunch() {
    if (CLOUD_ENV && wx.cloud) wx.cloud.init({ env: CLOUD_ENV })
  }
})
