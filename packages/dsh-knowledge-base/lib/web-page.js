import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { KbError } from './common.js'

export const WEB_PAGE_PATH = '/dsh-knowledge-base-web'

const PACKAGE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const ASSETS = new Map([
  ['/', { file: 'web/index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'web/index.html', type: 'text/html; charset=utf-8' }],
  ['/standalone.css', { file: 'web/standalone.css', type: 'text/css; charset=utf-8' }],
  ['/boot.js', { file: 'web/boot.js', type: 'text/javascript; charset=utf-8' }],
  ['/mount.js', { file: 'web/mount.js', type: 'text/javascript; charset=utf-8' }],
  ['/client.js', { file: 'client.js', type: 'text/javascript; charset=utf-8' }],
  ['/vendor/react.production.min.js', { file: 'web/vendor/react.production.min.js', type: 'text/javascript; charset=utf-8' }],
  ['/vendor/react-dom.production.min.js', { file: 'web/vendor/react-dom.production.min.js', type: 'text/javascript; charset=utf-8' }],
  ['/vendor/LICENSE-react.txt', { file: 'web/vendor/LICENSE-react.txt', type: 'text/plain; charset=utf-8' }],
  ['/icon.svg', { file: 'icon.svg', type: 'image/svg+xml; charset=utf-8' }],
])

const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

function webServerOf(ctx) {
  return typeof ctx.get === 'function' ? ctx.get('webServer') : ctx.webServer
}

/** 独立浏览器页面的完整地址；DSH 未启用 Web 服务时抛出可读错误。 */
export function knowledgeWebPageUrl(ctx) {
  const webServer = webServerOf(ctx)
  if (!webServer || typeof webServer.getOrigin !== 'function') {
    throw new KbError('WEB_UNAVAILABLE', '当前 DSH 环境未启用 Web 服务，无法在浏览器中打开知识库。')
  }
  let origin
  try {
    origin = webServer.getOrigin()
  } catch (error) {
    throw new KbError('WEB_UNAVAILABLE', `当前 DSH Web 服务尚未就绪：${error?.message || String(error)}`)
  }
  return `${String(origin).replace(/\/+$/, '')}${WEB_PAGE_PATH}/`
}

function sendText(res, status, text, extra = {}) {
  if (res.writableEnded) return
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', ...extra })
  res.end(text)
}

/**
 * 注册知识库独立页面。页面外壳匿名可访问（与 DSH 桌面 Web 服务相同），
 * 只提供白名单静态资源；数据操作仍走 /dsh-knowledge-base/api。
 */
export function registerWebPage(ctx) {
  const webServer = webServerOf(ctx)
  if (!webServer || typeof webServer.register !== 'function') return () => {}
  return ctx.effect(
    () =>
      webServer.register({
        auth: 'anonymous',
        kind: 'prefix',
        path: WEB_PAGE_PATH,
        handler: async (req, res) => {
          if (req.method !== 'GET' && req.method !== 'HEAD') {
            sendText(res, 405, 'Method Not Allowed', { allow: 'GET, HEAD' })
            return
          }
          let pathname
          try {
            pathname = new URL(req.url ?? '/', 'http://localhost').pathname
          } catch {
            sendText(res, 400, 'Bad Request')
            return
          }
          if (pathname !== WEB_PAGE_PATH && !pathname.startsWith(`${WEB_PAGE_PATH}/`)) {
            sendText(res, 404, 'Not Found')
            return
          }
          const relative = pathname === WEB_PAGE_PATH ? '/' : pathname.slice(WEB_PAGE_PATH.length) || '/'
          const asset = ASSETS.get(relative)
          if (!asset) {
            sendText(res, 404, 'Not Found')
            return
          }
          let content
          try {
            content = await readFile(join(PACKAGE_ROOT, asset.file))
          } catch {
            sendText(res, 500, `静态资源不可用：${asset.file}`)
            return
          }
          if (res.writableEnded || res.destroyed) return
          const headers = {
            'content-type': asset.type,
            'content-length': content.byteLength,
            'cache-control': relative === '/' || relative === '/index.html' ? 'no-store' : 'no-cache',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'no-referrer',
          }
          if (asset.type.startsWith('text/html')) headers['content-security-policy'] = PAGE_CSP
          res.writeHead(200, headers)
          res.end(req.method === 'HEAD' ? undefined : content)
        },
      }),
    'knowledge-base: web page',
  )
}
