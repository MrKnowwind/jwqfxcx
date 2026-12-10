(() => {
  const key = 'jwqf.theme'
  const root = document.documentElement
  let theme = 'dark'
  try {
    if (localStorage.getItem(key) === 'light') theme = 'light'
  } catch {}
  root.dataset.theme = theme

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.getElementById('theme-toggle')
    function update() {
      root.dataset.theme = theme
      button.setAttribute('aria-pressed', String(theme === 'dark'))
      button.textContent = theme === 'dark' ? '切换白天' : '切换黑夜'
    }
    button.addEventListener('click', () => {
      theme = theme === 'dark' ? 'light' : 'dark'
      try { localStorage.setItem(key, theme) } catch {}
      update()
    })
    update()
  })
})()
