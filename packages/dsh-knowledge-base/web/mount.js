(function () {
  'use strict'

  try {
    window.__DSH_KB_BOOT__.mount()
  } catch (error) {
    var rootElement = document.getElementById('root')
    if (rootElement) {
      var box = document.createElement('div')
      box.className = 'kb-boot kb-boot--err'
      box.textContent = '知识库页面加载失败：' + (error && error.message ? error.message : String(error))
      rootElement.textContent = ''
      rootElement.appendChild(box)
    }
    throw error
  }
})()
