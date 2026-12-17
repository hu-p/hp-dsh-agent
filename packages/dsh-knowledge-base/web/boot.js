(function () {
  'use strict'

  var registrations = []

  window.__DSH_KB_STANDALONE__ = true
  window.__ModuleLoader__ = {
    load: function (registration) {
      registrations.push(registration)
    },
  }

  window.__DSH_KB_BOOT__ = {
    mount: function () {
      var React = window.React
      var ReactDOMClient = window.ReactDOM
      var rootElement = document.getElementById('root')
      var registration = null
      for (var i = 0; i < registrations.length; i += 1) {
        if (registrations[i] && registrations[i].id === '@sanqianyu/dsh-knowledge-base') {
          registration = registrations[i]
          break
        }
      }
      if (!registration) throw new Error('知识库客户端模块未加载。')
      if (!React || !ReactDOMClient || typeof ReactDOMClient.createRoot !== 'function') {
        throw new Error('React 运行时未加载。')
      }
      var client = registration.factory(function (name) {
        if (name === 'react') return React
        throw new Error('独立页面不支持模块：' + name)
      })
      if (!client || typeof client.KnowledgeBasePage !== 'function') {
        throw new Error('知识库页面组件不存在。')
      }
      ReactDOMClient.createRoot(rootElement).render(
        React.createElement(
          'div',
          { className: 'kb-standalone' },
          React.createElement(client.KnowledgeBasePage, { standalone: true }),
        ),
      )
    },
  }
})()
