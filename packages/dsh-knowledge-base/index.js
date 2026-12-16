import { KnowledgeService } from './lib/service.js'
import { openKnowledgeStore } from './lib/store.js'
import { registerSettingsApi } from './lib/settings-api.js'

export const name = 'dsh-knowledge-base'
export const inject = ['tools', 'credentials', 'storage', 'sessionQuery', 'llm']

const EMPTY_OBJECT_SCHEMA = { type: 'object', additionalProperties: true }

function textRender(_args, value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }]
}

function compactCandidate(candidate) {
  return {
    candidate_id: candidate.candidate_id,
    day: candidate.day,
    title: candidate.title,
    category: candidate.category,
    summary: candidate.summary,
    status: candidate.status,
    revision: candidate.revision,
    updated_at: candidate.updated_at,
    path: candidate.path || null,
  }
}

function toParameterSchema(parameters = {}) {
  const properties = {}
  const required = []

  for (const [name, definition] of Object.entries(parameters)) {
    const { required: isRequired, ...schema } = definition
    properties[name] = schema
    if (isRequired === true) required.push(name)
  }

  return {
    type: 'object',
    properties,
    ...(required.length ? { required } : {}),
  }
}

function registerTool(ctx, spec, disposers) {
  disposers.push(
    ctx.tools.register({
      ...spec,
      parameters: toParameterSchema(spec.parameters),
      output: { schema: EMPTY_OBJECT_SCHEMA, render: textRender },
    }),
  )
}

export async function apply(ctx, config = {}) {
  const store = await openKnowledgeStore(ctx, config)
  const service = new KnowledgeService({ store, ctx, config })
  const disposers = []

  registerTool(
    ctx,
    {
      name: 'knowledge_status',
      description: '查看知识库插件的 GitHub 连接状态、待审批候选数量和当日汇总批次。',
      parameters: { day: { type: 'string', description: '可选，YYYY-MM-DD；不传按设置的时区取今天。' } },
      execute: async (args = {}) => {
        const snapshot = await service.buildSnapshot(args.day)
        return {
          day: snapshot.day,
          connected: Boolean(snapshot.connection),
          repository: snapshot.connection ? `${snapshot.connection.owner}/${snapshot.connection.repo}` : null,
          branch: snapshot.connection?.branch || null,
          rootDir: snapshot.connection?.rootDir || '',
          canWrite: snapshot.connection?.canWrite || false,
          counts: snapshot.counts,
          latestBatch: snapshot.latestBatch
            ? {
                batch_id: snapshot.latestBatch.batch_id,
                revision: snapshot.latestBatch.revision,
                summary: snapshot.latestBatch.summary,
                candidate_ids: snapshot.latestBatch.candidate_ids,
                created_at: snapshot.latestBatch.created_at,
              }
            : null,
          pending: snapshot.candidates
            .filter((candidate) => ['pending_review', 'merge_pending', 'write_failed', 'conflict'].includes(candidate.status))
            .slice(0, 30)
            .map(compactCandidate),
          llm: snapshot.llm.selected,
          scheduler: snapshot.scheduler,
        }
      },
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_generate',
      description: '汇总指定日期来自普通用户对话的消息，生成待审批知识候选。只创建候选，不写入 GitHub。',
      parameters: { day: { type: 'string', description: '可选，YYYY-MM-DD；不传按设置的时区取今天。' } },
      execute: async (args = {}) => {
        const result = await service.generateSummary(args)
        if (result.empty) return result
        return {
          empty: false,
          day: result.day,
          batch: result.batch,
          candidates: (result.candidates || []).map(compactCandidate),
          messageCount: result.messageCount,
          sessionCount: result.sessionCount,
          warnings: result.warnings || [],
        }
      },
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_candidates',
      description: '列出待审批或已有知识候选，可按日期和状态筛选。',
      parameters: {
        day: { type: 'string', description: '可选，YYYY-MM-DD。' },
        status: { type: 'string', description: '可选，如 pending_review、merge_pending、written、rejected。' },
      },
      execute: async (args = {}) => {
        const snapshot = await service.buildSnapshot(args.day)
        let candidates = snapshot.candidates
        if (args.status) candidates = candidates.filter((candidate) => candidate.status === args.status)
        return { day: snapshot.day, counts: snapshot.counts, candidates: candidates.map(compactCandidate) }
      },
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_review',
      description: '读取一个知识候选的完整内容、来源、相似命中与合并建议差异，供用户审批。只读。',
      parameters: { candidate_id: { type: 'string', required: true, description: '候选条目 ID。' } },
      execute: async (args = {}) => {
        const snapshot = await service.buildSnapshot()
        const candidate = snapshot.candidates.find((item) => item.candidate_id === args.candidate_id)
        if (!candidate) return { found: false, message: `找不到候选条目：${args.candidate_id || '空'}` }
        return { found: true, candidate }
      },
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_apply',
      description:
        '对候选作审批决定。decision=approve 进入审核：可能直接写为新条目，也可能返回 merge_pending 等待用户确认合并；decision=reject/ignore 结束候选。写入 GitHub 前必须先获得用户明确确认。',
      parameters: {
        candidate_id: { type: 'string', required: true, description: '候选条目 ID。' },
        decision: { type: 'string', required: true, enum: ['approve', 'reject', 'ignore'], description: '审批决定。' },
        reason: { type: 'string', description: '可选，拒绝或忽略原因。' },
      },
      execute: async (args = {}) => {
        if (args.decision === 'approve') return service.approveCandidate(args)
        if (args.decision === 'reject') return service.rejectCandidate(args)
        if (args.decision === 'ignore') return service.ignoreCandidate(args)
        throw new Error('decision 必须是 approve、reject 或 ignore。')
      },
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_confirm_merge',
      description: '确认已生成的「只增不改」合并建议，将合并后的内容写入 GitHub 现有条目。仅在用户已看过 diff 并明确确认后调用。',
      parameters: { candidate_id: { type: 'string', required: true, description: '处于 merge_pending 状态的候选条目 ID。' } },
      execute: async (args = {}) => service.confirmMerge(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_save_as_new',
      description: '对无法合并的候选（冲突、合并建议无效或写入失败）改按新条目保存。写入 GitHub 前须有用户明确确认。',
      parameters: { candidate_id: { type: 'string', required: true, description: '候选条目 ID。' } },
      execute: async (args = {}) => service.approveAsNew(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_edit_candidate',
      description: '修改待审批候选的标题、摘要、正文或分类。修改后候选回到 pending_review。',
      parameters: {
        candidate_id: { type: 'string', required: true, description: '候选条目 ID。' },
        title: { type: 'string', description: '可选，标题。' },
        summary: { type: 'string', description: '可选，摘要。' },
        body: { type: 'string', description: '可选，正文。' },
        category: { type: 'string', description: '可选，personal、procedure 或 wiki。' },
      },
      execute: async (args = {}) => service.editCandidate(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_retry_write',
      description: '重试一个 write_failed 候选的同一步骤写入。',
      parameters: { candidate_id: { type: 'string', required: true, description: '处于 write_failed 状态的候选条目 ID。' } },
      execute: async (args = {}) => service.retryWrite(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_refresh_index',
      description: '重新读取 GitHub 仓库的 Markdown 文件列表和 frontmatter 摘要，刷新相似度索引。只读 GitHub。',
      parameters: {},
      execute: async () => service.refreshKnowledgeIndex(),
    },
    disposers,
  )

  disposers.push(registerSettingsApi(ctx, service))

  let disposed = false
  const timer = setInterval(() => {
    if (disposed) return
    service.tickScheduler().catch(() => {})
  }, 60_000)
  if (typeof timer.unref === 'function') timer.unref()
  const bootTimer = setTimeout(() => {
    if (disposed) return
    service.tickScheduler().catch(() => {})
  }, 1500)
  if (typeof bootTimer.unref === 'function') bootTimer.unref()
  disposers.push(() => clearInterval(timer))
  disposers.push(() => clearTimeout(bootTimer))

  return () => {
    disposed = true
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // 插件卸载时忽略单个清理器的错误。
      }
    }
    store.close().catch(() => {})
  }
}
