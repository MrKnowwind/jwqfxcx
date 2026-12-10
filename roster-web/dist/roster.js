const divisions = [
  { name: '进攻一团', teams: 3 },
  { name: '进攻二团', teams: 3 },
  { name: '防守团', teams: 4 }
]
const teamNames = ['一队', '二队', '三队', '四队']
const jobColors = new Map([
  ['铁衣', '#bc7b48'], ['血河', '#c56458'], ['碎梦', '#60a0a8'], ['神相', '#7184db'],
  ['九灵', '#ad7bdb'], ['素问', '#df86a5'], ['龙吟', '#59ad90'], ['玄机', '#9b9771'],
  ['鸿音', '#ccad56'], ['潮光', '#70aede'], ['沧澜', '#8883db']
])
const seatCount = 60
const presetLimit = 48
const branches = { 素问: ['奶', '攻'], 鸿音: ['奶', '攻'], 铁衣: ['御', '攻'], 沧澜: ['御', '攻'] }
const byId = id => document.getElementById(id)
const exportButton = byId('open-export')
const jobFilter = byId('job-filter')
const status = byId('status')
let roster
let selected = ''

function node(tag, className, label) {
  const element = document.createElement(tag)
  element.className = className
  if (label !== undefined) element.textContent = label
  return element
}

function parseRoster(input) {
  const data = rosterCodec.decode(input)
  if (data?.format !== 'jwqf-roster-v1' || typeof data.eventId !== 'string' ||
      typeof data.title !== 'string' || !Number.isSafeInteger(data.rosterRevision) ||
      !Array.isArray(data.players)) throw new Error('请粘贴从剑舞秋枫小程序复制的活动名单。')
  const keys = new Set()
  const seats = new Set()
  for (const player of data.players) {
    if (!player || typeof player.key !== 'string' || !player.key || keys.has(player.key) ||
        typeof player.name !== 'string' || !jobColors.has(player.job) || typeof player.branch !== 'string' ||
        !Number.isSafeInteger(player.revision) || player.revision < 0 ||
        !Number.isInteger(player.slot) || player.slot < 0 || player.slot > seatCount ||
        (player.slot && seats.has(player.slot))) throw new Error('名单中存在无效成员或重复席位，请重新复制。')
    keys.add(player.key)
    if (player.slot) seats.add(player.slot)
  }
  data.presets ??= []
  data.deletedPresets ??= []
  if (!Array.isArray(data.deletedPresets) || data.deletedPresets.some(name =>
    typeof name !== 'string' || !name || name.length > 20 || name.trim() !== name)) throw new Error('排表码包含无效的预设名称。')
  const names = new Set()
  if (!Array.isArray(data.presets) || data.presets.length > presetLimit || data.presets.some(preset => {
    if (!preset?.name || typeof preset.name !== 'string' || preset.name.length > 20 ||
        names.has(preset.name) || !Array.isArray(preset.seats) || !preset.seats.length) return true
    names.add(preset.name)
    const used = new Set()
    return preset.seats.some(seat => {
      if (!seat || !Number.isInteger(seat.slot) || seat.slot < 1 || seat.slot > seatCount ||
          used.has(seat.slot) || !jobColors.has(seat.job) || (seat.branch && !branches[seat.job]?.includes(seat.branch))) return true
      used.add(seat.slot)
      return false
    })
  })) throw new Error('阵容预设无效，请重新复制排表码。')
  return data
}

function move(key, slot) {
  const player = roster?.players.find(item => item.key === key)
  if (!player || player.slot === slot) return
  const other = slot ? roster.players.find(item => item.slot === slot) : null
  if (other) other.slot = player.slot
  player.slot = slot
  selected = ''
  status.textContent = other ? '已更新 ' + player.name + ' 与 ' + other.name + ' 的席位。' :
    slot ? player.name + ' 已入队。' : player.name + ' 已退回候选区。'
  render()
}

function card(player, slot, seat) {
  const el = node('button', player ? 'player drop' : 'empty drop', player ? undefined : seat + ' 号空位')
  el.type = 'button'
  if (slot) el.dataset.slot = slot
  if (!player) {
    el.disabled = !roster
    return el
  }
  el.draggable = true
  el.dataset.player = player.key
  el.setAttribute('aria-pressed', String(selected === player.key))
  el.style.setProperty('--job', jobColors.get(player.job))
  el.append(node('strong', 'player-name', player.name), node('span', 'player-job',
    player.job + (player.branch ? ' · ' + player.branch : '')))
  return el
}

function render() {
  const players = roster?.players || []
  const candidates = players.filter(player => !player.slot)
  const occupied = new Map(players.filter(player => player.slot).map(player => [player.slot, player]))
  byId('registered-count').textContent = players.length
  byId('assigned-count').textContent = occupied.size + ' / ' + seatCount
  byId('candidate-count').textContent = candidates.length
  exportButton.disabled = !roster
  jobFilter.disabled = !roster
  byId('return-target').disabled = !roster
  byId('presets').hidden = !roster
  if (roster) {
    const select = byId('preset-select')
    const previous = select.value
    select.replaceChildren(new Option('选择预设', ''), ...roster.presets.map(preset => new Option(preset.name, preset.name)))
    select.value = roster.presets.some(preset => preset.name === previous) ? previous : ''
    byId('apply-preset').disabled = !select.value
    byId('delete-preset').disabled = !select.value
  }
  const filtered = candidates.filter(player => !jobFilter.value || player.job === jobFilter.value)
  byId('candidates').replaceChildren(...(filtered.length ? filtered.map(player => card(player)) :
    [node('p', 'help', roster ? '没有符合筛选条件的候选成员。' : '暂无导入名单。')]))
  let slot = 0
  byId('divisions').replaceChildren(...divisions.map(division => {
    const section = node('section', 'division')
    const capacity = division.teams * 6
    const populated = players.filter(player => player.slot > slot && player.slot <= slot + capacity).length
    const header = node('div', 'panel-title')
    header.append(node('h3', '', division.name), node('span', 'pill', populated + ' / ' + capacity))
    const grid = node('div', 'squads')
    for (let team = 0; team < division.teams; team++) {
      const squad = node('div', 'squad')
      squad.append(node('h4', '', teamNames[team]))
      for (let seat = 1; seat <= 6; seat++) {
        slot++
        squad.append(card(occupied.get(slot), slot, seat))
      }
      grid.append(squad)
    }
    section.append(header, grid)
    return section
  }))
}

for (const job of jobColors.keys()) jobFilter.add(new Option(job, job))
jobFilter.addEventListener('change', render)
byId('preset-select').addEventListener('change', event => {
  byId('apply-preset').disabled = !event.target.value
  byId('delete-preset').disabled = !event.target.value
})
byId('preset-form').addEventListener('submit', event => {
  event.preventDefault()
  if (!roster) return
  const input = byId('preset-name')
  const name = input.value.trim()
  const seats = roster.players.filter(player => player.slot).map(({ slot, job, branch }) => ({ slot, job, branch }))
  if (!name || !seats.length) {
    status.textContent = '请输入名称并至少安排一名成员。'
    return
  }
  const existing = roster.presets.find(preset => preset.name === name)
  if (existing && !window.confirm('覆盖同名阵容预设？')) return
  if (!existing && roster.presets.length >= presetLimit) {
    status.textContent = '最多保存 ' + presetLimit + ' 个阵容预设。'
    return
  }
  roster.presets = [...roster.presets.filter(preset => preset !== existing), { name, seats }]
  roster.deletedPresets = roster.deletedPresets.filter(item => item !== name)
  input.value = ''
  status.textContent = '预设已加入当前排表码。'
  render()
})
byId('apply-preset').addEventListener('click', () => {
  const preset = roster?.presets.find(item => item.name === byId('preset-select').value)
  if (!preset) return
  let filled = 0
  const seats = preset.seats.slice().sort((a, b) => Number(Boolean(b.branch)) - Number(Boolean(a.branch)) || a.slot - b.slot)
  for (const { slot, job, branch } of seats) {
    if (roster.players.some(player => player.slot === slot)) continue
    const player = roster.players.find(item => !item.slot && item.job === job && (!branch || item.branch === branch))
    if (!player) continue
    player.slot = slot
    filled++
  }
  status.textContent = '已填入 ' + filled + ' 人。'
  render()
})
byId('delete-preset').addEventListener('click', () => {
  const name = byId('preset-select').value
  if (!roster || !name || !window.confirm('从当前排表码删除「' + name + '」？')) return
  roster.presets = roster.presets.filter(item => item.name !== name)
  if (!roster.deletedPresets.includes(name)) roster.deletedPresets.push(name)
  status.textContent = '已删除预设。导回小程序并提交后生效。'
  render()
})
byId('open-import').addEventListener('click', () => {
  byId('import-error').textContent = ''
  byId('import-dialog').showModal()
})
byId('import-dialog').querySelector('form').addEventListener('submit', event => {
  event.preventDefault()
  try {
    roster = parseRoster(byId('import-text').value)
    selected = ''
    jobFilter.value = ''
    byId('event-title').textContent = roster.title
    byId('roster-heading').textContent = roster.eventType === '约战' ? '约战排表' : roster.eventType === '帮战' ? '帮战排表' : '活动排表'
    status.textContent = '已导入 ' + roster.players.length + ' 名报名成员。'
    byId('import-text').value = ''
    byId('import-dialog').close()
    render()
  } catch (error) {
    byId('import-error').textContent = error instanceof SyntaxError ? '请粘贴完整的名单配置。' : error.message
  }
})

document.querySelectorAll('[data-close]').forEach(button => button.addEventListener('click', () => byId(button.dataset.close).close()))
const workspace = document.querySelector('.workspace')
workspace.addEventListener('click', event => {
  const target = event.target.closest('.drop')
  if (!target || !roster) return
  const key = target.dataset.player
  if (selected && target.dataset.slot !== undefined && selected !== key) return move(selected, Number(target.dataset.slot))
  if (!key) return
  selected = selected === key ? '' : key
  workspace.querySelectorAll('[data-player]').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.player === selected)))
  status.textContent = selected ? '已选中 ' + roster.players.find(player => player.key === selected).name + '。请选择席位。' : '已取消选择。'
})
workspace.addEventListener('dragstart', event => {
  const player = event.target.closest('[data-player]')
  if (!player) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', player.dataset.player)
})
workspace.addEventListener('dragover', event => {
  const target = event.target.closest('[data-slot]')
  if (!target || !roster) return
  event.preventDefault()
  event.dataTransfer.dropEffect = 'move'
  workspace.querySelector('.over')?.classList.remove('over')
  target.classList.add('over')
})
workspace.addEventListener('dragleave', event => {
  const target = event.target.closest('[data-slot]')
  if (target && !target.contains(event.relatedTarget)) target.classList.remove('over')
})
workspace.addEventListener('dragend', () => workspace.querySelector('.over')?.classList.remove('over'))
workspace.addEventListener('drop', event => {
  const target = event.target.closest('[data-slot]')
  if (!target) return
  event.preventDefault()
  target.classList.remove('over')
  move(event.dataTransfer.getData('text/plain'), Number(target.dataset.slot))
})
exportButton.addEventListener('click', () => {
  byId('export-text').value = rosterCodec.encode(roster)
  byId('copy-status').textContent = ''
  byId('export-dialog').showModal()
})
byId('copy-export').addEventListener('click', async () => {
  const input = byId('export-text')
  input.select()
  try {
    await navigator.clipboard.writeText(input.value)
    byId('copy-status').textContent = '已复制方案。'
  } catch {
    byId('copy-status').textContent = '文本已选中，按 Ctrl+C 或 ⌘C 复制。'
  }
})
render()
