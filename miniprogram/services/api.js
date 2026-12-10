const { CLOUD_ENV } = require('../config')
const local = require('./local')

async function call(action, payload = {}) {
  if (!CLOUD_ENV) return local.call(action, payload)
  if (!wx.cloud) throw new Error('请更新微信后再试')
  const { result } = await wx.cloud.callFunction({ name: 'guild', data: { action, payload } })
  if (!result || !result.ok) throw new Error(result?.error || '请求失败，请稍后重试')
  return result.data
}

async function storeAvatar(id, path) {
  if (CLOUD_ENV) {
    const suffix = path.match(/\.(png|webp|jpg|jpeg)$/i)?.[1] || 'jpg'
    const cloudPath = 'avatars/' + id + '/' + Date.now() + '.' + suffix
    return (await wx.cloud.uploadFile({ cloudPath, filePath: path })).fileID
  }
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().saveFile({ tempFilePath: path, success: result => resolve(result.savedFilePath), fail: reject })
  })
}

module.exports = { call, storeAvatar, demo: !CLOUD_ENV, toggleRole: local.toggleRole }
