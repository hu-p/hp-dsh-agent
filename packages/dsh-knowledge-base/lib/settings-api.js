import { API_HEADER, API_PREFIX, KbError, errorPayload, isKbError } from './common.js'
import { knowledgeWebPageUrl } from './web-page.js'

const MAX_BODY_BYTES = 256 * 1024

function writeJson(res, status, payload) {
  if (res.writableEnded) return
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

function isTrustedRequest(req) {
  if (req.headers[API_HEADER] !== '1') return false
  const fetchSite = String(req.headers['sec-fetch-site'] || '')
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site' && fetchSite !== 'none') return false
  const origin = req.headers.origin
  if (origin) {
    try {
      if (new URL(origin).host !== req.headers.host) return false
    } catch {
      return false
    }
  }
  return true
}

async function readJsonBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) {
      throw new KbError('PAYLOAD_TOO_LARGE', '请求体超过 256KB 限制。')
    }
    chunks.push(chunk)
  }
  if (!chunks.length) return {}
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new KbError('INVALID_JSON', '请求体不是有效的 JSON。')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new KbError('INVALID_REQUEST', '请求体必须是 JSON 对象。')
  }
  return value
}

async function dispatch(service, action, payload, ctx) {
  switch (action) {
    case 'web_view_url':
      return { url: knowledgeWebPageUrl(ctx) }
    case 'snapshot':
      return service.buildSnapshot(payload.day)
    case 'test_connection':
      return service.testConnection(payload)
    case 'unbind':
      return service.unbind()
    case 'save_settings':
      return service.saveSettings(payload)
    case 'generate_summary':
      return service.generateSummary(payload)
    case 'edit_candidate':
      return service.editCandidate(payload)
    case 'knowledge_entry_get':
      return service.getKnowledgeEntry(payload)
    case 'knowledge_entry_save':
      return service.saveKnowledgeEntry(payload)
    case 'knowledge_entry_delete':
      return service.deleteKnowledgeEntry(payload)
    case 'knowledge_entry_changes':
      return service.listKnowledgeEntryChanges(payload)
    case 'knowledge_search':
      return service.searchKnowledge(payload)
    case 'knowledge_health':
      return service.knowledgeHealth()
    case 'developer_profile_list':
      return service.listDeveloperProfile()
    case 'developer_profile_save':
      return service.saveDeveloperProfileItem(payload)
    case 'developer_profile_delete':
      return service.deleteDeveloperProfileItem(payload)
    case 'developer_profile_document_save':
      return service.saveDeveloperProfileDocument(payload)
    case 'developer_profile_document_restore':
      return service.restoreDeveloperProfileDocument(payload)
    case 'developer_profile_draft_create':
      return service.createDeveloperProfileDraft(payload)
    case 'developer_profile_draft_confirm':
      return service.confirmDeveloperProfileDraft(payload)
    case 'developer_profile_draft_reject':
      return service.rejectDeveloperProfileDraft(payload)
    case 'knowledge_related':
      return service.relatedKnowledge(payload)
    case 'knowledge_create_entry':
      return service.createKnowledgeEntry(payload)
    case 'knowledge_entry_archive':
      return service.archiveKnowledgeEntry(payload)
    case 'knowledge_entry_restore':
      return service.restoreKnowledgeEntry(payload)
    case 'approve_candidate':
      return service.approveCandidate(payload)
    case 'approve_as_new':
      return service.approveAsNew(payload)
    case 'confirm_merge':
      return service.confirmMerge(payload)
    case 'retry_write':
      return service.retryWrite(payload)
    case 'reject_candidate':
      return service.rejectCandidate(payload)
    case 'ignore_candidate':
      return service.ignoreCandidate(payload)
    case 'bulk_reject_candidates':
      return service.bulkRejectCandidates(payload)
    case 'defer_candidate':
      return service.deferCandidate(payload)
    case 'refresh_index':
      return service.refreshKnowledgeIndex()
    case 'tick_scheduler':
      return service.tickScheduler()
    default:
      throw new KbError('UNKNOWN_ACTION', `未知操作：${action}`)
  }
}

export function registerSettingsApi(ctx, service) {
  const webServer = typeof ctx.get === 'function' ? ctx.get('webServer') : ctx.webServer
  if (!webServer || typeof webServer.register !== 'function') {
    return () => {}
  }
  return ctx.effect(
    () =>
      webServer.register({
        auth: 'anonymous',
        kind: 'prefix',
        path: API_PREFIX,
        handler: async (req, res) => {
          if (!isTrustedRequest(req)) {
            writeJson(res, 403, { ok: false, error: { code: 'FORBIDDEN', message: '请求来源校验失败。' } })
            return
          }
          if (req.method !== 'POST') {
            writeJson(res, 405, { ok: false, error: { code: 'METHOD_NOT_ALLOWED', message: '只支持 POST。' } })
            return
          }
          try {
            const body = await readJsonBody(req)
            const action = String(body.action || '')
            if (!action) throw new KbError('INVALID_REQUEST', '缺少 action 参数。')
            const data = await dispatch(service, action, body, ctx)
            writeJson(res, 200, { ok: true, data })
          } catch (error) {
            const payload = isKbError(error)
              ? errorPayload(error)
              : { code: 'INTERNAL_ERROR', message: error?.message || String(error) }
            writeJson(res, isKbError(error) && error.code === 'FORBIDDEN' ? 403 : 200, { ok: false, error: payload })
          }
        },
      }),
    'knowledge-base: settings API',
  )
}
