const { toast } = require('../../services/ui')

function touchPoint(event) {
  const touch = event.touches?.[0] || event.changedTouches?.[0]
  return touch && { x: touch.clientX, y: touch.clientY }
}

function areaAt(areas, point) {
  return areas.find(area => point.x >= area.left && point.x <= area.right && point.y >= area.top && point.y <= area.bottom)
}

function dropAreas(callback) {
  wx.createSelectorQuery().selectAll('.drop-zone').fields({ rect: true, dataset: true }).exec(([areas]) => callback(areas || []))
}

module.exports = {
  onPageScroll(event) { this.rosterScroll = event.scrollTop },
  onHide() { this.cancelDrag() },
  onUnload() { this.cancelDrag(false) },
  stopTap() {},
  beginDrag(event) {
    if (this.data.busy || this.dragGesture) return
    const participant = this.data.participants.find(item => item.userId === event.currentTarget.dataset.player)
    const point = touchPoint(event)
    if (!participant || !point) return
    const height = wx.getWindowInfo().windowHeight
    this.dragGesture = { participant, point, origin: point, height, hoverSince: 0 }
    this.setData({ dragPlayer: participant, dragX: point.x, dragY: point.y, dragTarget: -1, dragDivision: -1 })
    this.dragTimer = setInterval(() => this.trackDrop(), 110)
  },
  dragMove(event) {
    const gesture = this.dragGesture
    const point = touchPoint(event)
    if (!gesture || !point) return
    gesture.point = point
    if (Math.hypot(gesture.origin.x - point.x, gesture.origin.y - point.y) >= 5) gesture.moved = true
    if (Date.now() - (gesture.lastFrame || 0) < 24) return
    gesture.lastFrame = Date.now()
    this.setData({ dragX: point.x, dragY: point.y })
  },
  trackDrop() {
    const gesture = this.dragGesture
    if (!gesture) return
    const { height, point } = gesture
    const scroll = this.rosterScroll || 0
    if (point.y < 45 && scroll > 0) wx.pageScrollTo({ scrollTop: Math.max(0, scroll - 45), duration: 0 })
    if (point.y > height - 60) wx.pageScrollTo({ scrollTop: scroll + 45, duration: 0 })
    dropAreas(areas => {
      if (this.dragGesture !== gesture) return
      const target = areaAt(areas, gesture.point)?.dataset
      const division = Number(target?.division ?? -1)
      const seat = Number(target?.slot ?? -1)
      if (division !== this.data.dragDivision) gesture.hoverSince = Date.now()
      if (division !== this.data.dragDivision || seat !== this.data.dragTarget) this.setData({ dragDivision: division, dragTarget: seat })
      if (division >= 0 && division !== this.data.divisionIndex && Date.now() - gesture.hoverSince >= 350) {
        this.switchDivision({ currentTarget: { dataset: { index: division } } })
      }
    })
  },
  finishDrag(event) {
    const gesture = this.dragGesture
    if (!gesture) return
    const point = touchPoint(event) || gesture.point
    const moved = gesture.moved || Math.hypot(gesture.origin.x - point.x, gesture.origin.y - point.y) >= 5
    this.cancelDrag()
    if (!moved) return
    this.ignoreTapUntil = Date.now() + 350
    dropAreas(areas => {
      const target = areaAt(areas, point)?.dataset
      if (target?.slot === undefined) return toast('请拖到席位或候选区')
      this.movePlayer(gesture.participant, Number(target.slot))
    })
  },
  cancelDrag(refresh = true) {
    clearInterval(this.dragTimer)
    if (!this.dragGesture) return
    this.dragGesture = null
    if (refresh !== false) this.setData({ dragPlayer: null, dragTarget: -1, dragDivision: -1 })
  }
}
