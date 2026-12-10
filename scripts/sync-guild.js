const { copyFileSync } = require('node:fs')
const { resolve } = require('node:path')

copyFileSync(
  resolve(__dirname, '../miniprogram/services/guild.js'),
  resolve(__dirname, '../cloudfunctions/guild/guild.js')
)
copyFileSync(
  resolve(__dirname, '../miniprogram/services/roster-code.js'),
  resolve(__dirname, '../roster-web/dist/roster-code.js')
)
