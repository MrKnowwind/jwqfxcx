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
const jobIcons = new Map([
  ['铁衣', 'tieyi'], ['血河', 'xuehe'], ['碎梦', 'suimeng'], ['神相', 'shenxiang'],
  ['九灵', 'jiuling'], ['素问', 'suwen'], ['龙吟', 'longyin'], ['玄机', 'xuanji'],
  ['鸿音', 'hongyin'], ['潮光', 'chaoguang'], ['沧澜', 'canglan']
])
const presetLimit = 48
const branches = { 素问: ['奶', '攻'], 鸿音: ['奶', '攻'], 铁衣: ['御', '攻'], 沧澜: ['御', '攻'] }
const byId = id => document.getElementById(id)
const exportButton = byId('open-export')
const jobFilter = byId('job-filter')
const status = byId('status')
const closedDivisions = new Set()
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

const undoSeat = byId('undo-seat')
const search = byId('candidate-search')
const orderButtons = document.querySelectorAll('.order-toggle')
let lastMove
for (const button of orderButtons) button.onclick = () => {
  const visible = document.body.classList.toggle('show-order')
  for (const toggle of orderButtons) toggle.setAttribute('aria-pressed', String(visible))
}
undoSeat.onclick = () => {
  if (!lastMove) return
  roster.players.forEach((player, index) => { player.slot = lastMove[index] })
  lastMove = null
  selected = ''
  status.textContent = '已撤销上次席位调整。'
  render()
}

function move(key, slot) {
  const player = roster?.players.find(item => item.key === key)
  if (!player || player.slot === slot) return
  lastMove = roster.players.map(item => item.slot)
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
  fillPlayer(el, player)
  return el
}

const roles = new Map([
  ['攻', ['输出', 'M6 15 17 4l4-1-1 5L9 18M4 12l8 8M3 21l5-5']],
  ['御', ['防御', 'M12 2 3.5 6v5c0 5 4 9 8.5 11 4.5-2 8.5-6 8.5-11V6ZM12 7v9']],
  ['奶', ['治疗', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z']]
])

function roleIcon(branch) {
  const [label, path] = roles.get(branch)
  const badge = node('span', 'player-branch')
  badge.dataset.branch = branch
  badge.title = label
  badge.setAttribute('role', 'img')
  badge.setAttribute('aria-label', label)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  const shape = document.createElementNS(svg.namespaceURI, 'path')
  shape.setAttribute('d', path)
  svg.append(shape)
  badge.append(svg)
  return badge
}

for (const target of document.querySelectorAll('.workspace .help, .overview-toolbar h2')) {
  const legend = node('span', 'legend')
  for (const [branch, [label]] of roles) legend.append(roleIcon(branch), label)
  target.append(legend)
}

function fillPlayer(element, player) {
  element.title = [player.name, player.job, roles.get(player.branch)?.[0] || player.branch].filter(Boolean).join(' · ')
  element.style.setProperty('--job', jobColors.get(player.job))
  const icon = node('img', 'player-icon')
  icon.src = './jobs/' + jobIcons.get(player.job) + '.png'
  icon.alt = player.job
  icon.draggable = false
  if (Number.isSafeInteger(player.signupOrder) && player.signupOrder > 0) {
    const order = node('span', 'signup-order', '#' + player.signupOrder)
    order.title = '报名顺序 ' + player.signupOrder
    element.append(order)
  }
  element.append(icon, node('strong', 'player-name', player.name))
  if (roles.has(player.branch)) element.append(roleIcon(player.branch))
}

function buildDivisions(occupied, overview = false) {
  let slot = 0
  return divisions.map(division => {
    const section = node(overview ? 'section' : 'details', 'division')
    const capacity = division.teams * 6
    const populated = Array.from({ length: capacity }, (_, index) => occupied.has(slot + index + 1)).filter(Boolean).length
    const header = node(overview ? 'div' : 'summary', 'panel-title division-title')
    header.append(node('h3', '', division.name), node('span', 'pill', populated + ' / ' + capacity))
    if (!overview) {
      section.open = !closedDivisions.has(division.name)
      header.addEventListener('click', event => {
        event.preventDefault()
        section.open = !section.open
        if (section.open) closedDivisions.delete(division.name)
        else closedDivisions.add(division.name)
      })
    }
    section.style.setProperty('--teams', division.teams)
    const grid = node('div', 'squads')
    for (let team = 0; team < division.teams; team++) {
      const squad = node('div', 'squad')
      squad.append(node('h4', '', teamNames[team]))
      for (let seat = 1; seat <= 6; seat++) {
        const player = occupied.get(++slot)
        if (overview) {
          const row = node('div', player ? 'player overview-seat' : 'overview-seat empty', player ? undefined : '空位')
          if (player) fillPlayer(row, player)
          squad.append(row)
        } else squad.append(card(player, slot, seat))
      }
      grid.append(squad)
    }
    section.append(header, grid)
    return section
  })
}

byId('open-overview').addEventListener('click', () => {
  const occupied = new Map(roster.players.filter(player => player.slot).map(player => [player.slot, player]))
  const candidates = roster.players.filter(player => !player.slot)
  const heading = node('div', 'panel-title overview-heading')
  heading.append(node('h2', '', roster.title || '活动排表'),
    node('span', '', '已编队 ' + occupied.size + ' / ' + seatCount + ' · 候选 ' + candidates.length))
  const grid = node('div', 'overview-divisions')
  grid.append(...buildDivisions(occupied, true))
  const board = byId('overview-board')
  board.replaceChildren(heading, grid)
  if (candidates.length) {
    const waiting = node('div', 'overview-waiting')
    waiting.append(...candidates.map(player => {
      const row = node('div', 'player overview-seat')
      fillPlayer(row, player)
      return row
    }))
    board.append(node('h3', '', '候选区'), waiting)
  }
  byId('overview-dialog').showModal()
})


function render() {
  const players = roster?.players || []
  const candidates = players.filter(player => !player.slot)
  const occupied = new Map(players.filter(player => player.slot).map(player => [player.slot, player]))
  byId('registered-count').textContent = players.length
  byId('assigned-count').textContent = occupied.size + ' / ' + seatCount
  byId('candidate-count').textContent = candidates.length
  exportButton.disabled = !roster
  byId('open-overview').disabled = !roster
  undoSeat.disabled = !lastMove
  search.disabled = jobFilter.disabled = !roster
  const ranked = players.some(player => player.signupOrder)
  for (const toggle of orderButtons) {
    toggle.disabled = !ranked
    toggle.title = ranked ? '显示或隐藏报名序号' : '暂无报名顺序，请从新版小程序复制含报名序号的名单'
  }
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
  const query = search.value.trim().toLowerCase()
  const filtered = candidates.filter(player => (!jobFilter.value || player.job === jobFilter.value) &&
    player.name.toLowerCase().includes(query))
  byId('candidates').replaceChildren(...(filtered.length ? filtered.map(player => card(player)) :
    [node('p', 'help', roster ? '没有符合筛选条件的候选成员。' : '暂无导入名单。')]))
  byId('divisions').replaceChildren(...buildDivisions(occupied))
}

for (const job of jobColors.keys()) jobFilter.add(new Option(job, job))
jobFilter.addEventListener('change', render)
search.addEventListener('input', render)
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
  lastMove = null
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
    lastMove = null
    search.value = ''
    roster.players.sort((a, b) => (a.signupOrder || 0) - (b.signupOrder || 0))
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
const jobDialog = byId('job-dialog')
let pendingSwap
let editingPlayer
let draftJob
let draftBranch
// Finish a queued seat swap before exporting or switching tools.
document.addEventListener('click', event => {
  if (pendingSwap && !event.target.closest('[data-player]')) pendingSwap()
}, true)

function cancelSwap() {
  clearTimeout(pendingSwap?.timer)
  pendingSwap = null
}

function selectJob(job) {
  draftJob = job
  draftBranch = job === editingPlayer.job ? editingPlayer.branch : ''
  for (const button of byId('job-options').children) {
    button.setAttribute('aria-pressed', String(button.dataset.job === job))
  }
  const options = branches[job] || []
  const group = byId('branch-options')
  group.replaceChildren()
  byId('save-job').disabled = options.length > 0 && !draftBranch
  for (const branch of options) {
    const button = node('button', '', roles.get(branch)[0])
    button.prepend(roleIcon(branch))
    button.type = 'button'
    button.setAttribute('aria-pressed', String(branch === draftBranch))
    button.onclick = () => {
      draftBranch = branch
      for (const item of group.children) item.setAttribute('aria-pressed', String(item === button))
      byId('save-job').disabled = false
    }
    group.append(button)
  }
}

function editJob(target) {
  cancelSwap()
  editingPlayer = roster.players.find(player => player.key === target.dataset.player)
  byId('job-player').textContent = target.title
  const group = byId('job-options')
  group.replaceChildren()
  for (const [job, icon] of jobIcons) {
    const button = node('button', '', job)
    button.type = 'button'
    button.dataset.job = job
    button.style.setProperty('--job', jobColors.get(job))
    const image = node('img', 'player-icon')
    image.src = './jobs/' + icon + '.png'
    image.alt = ''
    button.prepend(image)
    button.onclick = () => selectJob(job)
    group.append(button)
  }
  selectJob(editingPlayer.job)
  jobDialog.showModal()
  group.querySelector('[aria-pressed=true]').focus()
}

byId('job-form').addEventListener('submit', event => {
  event.preventDefault()
  if (branches[draftJob] && !branches[draftJob].includes(draftBranch)) return
  editingPlayer.job = draftJob
  editingPlayer.branch = draftBranch
  if (!editingPlayer.slot && jobFilter.value !== draftJob) jobFilter.value = ''
  selected = ''
  jobDialog.close()
  render()
  status.textContent = editingPlayer.name + ' 已调整为 ' + draftJob + (draftBranch ? ' · ' + draftBranch : '')
})

workspace.addEventListener('dblclick', event => {
  const target = event.target.closest('[data-player]')
  if (target) editJob(target)
})
workspace.addEventListener('keydown', event => {
  if (event.key === 'F2' && event.target.dataset.player) {
    event.preventDefault()
    editJob(event.target)
  }
})
workspace.addEventListener('click', event => {
  const target = event.target.closest('.drop')
  if (!target || !roster) return
  const key = target.dataset.player
  cancelSwap()
  if (selected && target.dataset.slot !== undefined && selected !== key) {
    const source = selected
    const slot = Number(target.dataset.slot)
    if (!key || !event.detail) return move(source, slot)
    // Wait for a possible double click before swapping two occupied seats.
    pendingSwap = () => {
      cancelSwap()
      move(source, slot)
    }
    pendingSwap.timer = setTimeout(pendingSwap, 400)
    return
  }
  if (!key) return
  selected = selected === key ? '' : key
  workspace.querySelectorAll('[data-player]').forEach(item => item.setAttribute('aria-pressed', String(item.dataset.player === selected)))
  status.textContent = selected ? '已选中 ' + roster.players.find(player => player.key === selected).name + '。请选择席位。' : '已取消选择。'
})
workspace.addEventListener('dragstart', event => {
  cancelSwap()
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
  if (target.classList.contains('over')) return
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
