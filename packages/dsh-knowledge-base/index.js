import { KnowledgeService } from './lib/service.js'
import { openKnowledgeStore } from './lib/store.js'
import { registerSettingsApi } from './lib/settings-api.js'
import { registerWebPage } from './lib/web-page.js'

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
      description: '查看知识库插件的存储连接状态（GitHub 仓库或本地目录）、待审批候选数量和当日汇总批次。',
      parameters: { day: { type: 'string', description: '可选，YYYY-MM-DD；不传按设置的时区取今天。' } },
      execute: async (args = {}) => {
        const snapshot = await service.buildSnapshot(args.day)
        return {
          day: snapshot.day,
          connected: Boolean(snapshot.connection),
          provider: snapshot.connection ? (snapshot.connection.provider || 'github') : null,
          repository: snapshot.connection && snapshot.connection.provider !== 'local'
            ? `${snapshot.connection.owner}/${snapshot.connection.repo}`
            : null,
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
                dialogue_overview: snapshot.latestBatch.dialogue_overview || [],
                open_questions: snapshot.latestBatch.open_questions || [],
                context_counts: snapshot.latestBatch.context_counts || null,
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
      description: '汇总指定日期来自普通用户对话的消息，生成待审批知识候选。只创建候选，不写入知识库。',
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
          contextCounts: result.contextCounts || null,
          dialogueOverview: result.dialogue_overview || [],
          openQuestions: result.open_questions || [],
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
        status: {
          type: 'string',
          enum: [
            'pending_review',
            'merge_pending',
            'write_pending',
            'write_failed',
            'conflict',
            'written',
            'merged',
            'rejected',
            'ignored',
            'superseded',
            'deleted',
          ],
          description: '可选，按候选状态筛选。',
        },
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
        '对候选作审批决定。decision=approve 进入审核：可能直接写为新条目，也可能返回 merge_pending 等待用户确认合并；decision=reject/ignore 结束候选。写入知识库前必须先获得用户明确确认。',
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
      description: '确认已生成的「只增不改」合并建议，将合并后的内容写入知识库现有条目。仅在用户已看过 diff 并明确确认后调用。',
      parameters: { candidate_id: { type: 'string', required: true, description: '处于 merge_pending 状态的候选条目 ID。' } },
      execute: async (args = {}) => service.confirmMerge(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_save_as_new',
      description: '对无法合并的候选（冲突、合并建议无效或写入失败）改按新条目保存。写入知识库前须有用户明确确认。',
      parameters: { candidate_id: { type: 'string', required: true, description: '候选条目 ID。' } },
      execute: async (args = {}) => service.approveAsNew(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_edit_candidate',
      description: '修改待审批候选的标题、摘要、正文或分类。除 candidate_id 外，至少提供一个要修改的字段；修改后候选回到 pending_review。',
      parameters: {
        candidate_id: { type: 'string', required: true, description: '候选条目 ID。' },
        title: { type: 'string', description: '可选，标题。' },
        summary: { type: 'string', description: '可选，摘要。' },
        body: { type: 'string', description: '可选，正文。' },
        category: { type: 'string', enum: ['personal', 'procedure', 'wiki'], description: '可选分类。' },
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
      name: 'knowledge_search',
      description: '检索知识库条目。返回独立的标题、摘要、正文片段与路径；知识条目本身自包含，不依赖原会话。只读。',
      parameters: {
        query: { type: 'string', required: true, description: '要查的知识主题或关键词。' },
        limit: { type: 'integer', description: '最多返回条数，默认 10，最大 50。' },
        type: { type: 'string', enum: ['personal', 'procedure', 'wiki'], description: '可选分类。' },
      },
      execute: async (args = {}) => service.searchKnowledge(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_entry_get',
      description: '读取知识库中一个已写入条目的完整正文、frontmatter、Sources 与 blob sha，供在插件内查看或编辑。',
      parameters: { path: { type: 'string', required: true, description: '知识条目的仓库路径，如 wiki/example.md。' } },
      execute: async (args = {}) => service.getKnowledgeEntry(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_entry_save',
      description: '保存对已写入知识条目的编辑：用读取时的 base_sha 做乐观锁，写入存储（GitHub commit 或本地文件）、EntryChange 和审计。写入前须经用户明确确认。',
      parameters: {
        path: { type: 'string', required: true, description: '知识条目的仓库路径。' },
        base_sha: { type: 'string', required: true, description: '读取时拿到的 blob sha。' },
        name: { type: 'string', required: true, description: '条目标题，1-60 字。' },
        description: { type: 'string', required: true, description: '条目摘要，1-120 字。' },
        body: { type: 'string', required: true, description: '条目正文，1-12000 字。' },
        category: { type: 'string', enum: ['personal', 'procedure', 'wiki'], description: '可选分类。' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选标签数组，最多 12 个。' },
      },
      execute: async (args = {}) => service.saveKnowledgeEntry(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_entry_delete',
      description: '删除一个已写入知识条目：用读取时的 base_sha 做乐观锁，从 GitHub 删除（写一条 commit）或从本地目录删除文件，并从本地知识索引移除、记录审计。删除前须经用户明确确认。',
      parameters: {
        path: { type: 'string', required: true, description: '知识条目的仓库路径。' },
        base_sha: { type: 'string', required: true, description: '读取时拿到的 blob sha。' },
      },
      execute: async (args = {}) => service.deleteKnowledgeEntry(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_entry_archive',
      description: '归档一个知识条目（本地隐藏，不删除存储中的文件）。可在知识库中恢复。',
      parameters: {
        path: { type: 'string', required: true, description: '知识条目的仓库路径。' },
        reason: { type: 'string', description: '可选归档原因。' },
      },
      execute: async (args = {}) => service.archiveKnowledgeEntry(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_entry_restore',
      description: '恢复一个已归档的知识条目。',
      parameters: { path: { type: 'string', required: true, description: '知识条目的仓库路径。' } },
      execute: async (args = {}) => service.restoreKnowledgeEntry(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_entry_changes',
      description: '查看已写入知识条目的 EntryChange 修改历史（修改前后内容、sha 与 commit）。只读。',
      parameters: { path: { type: 'string', description: '可选，知识条目路径；不传返回全部。' } },
      execute: async (args = {}) => service.listKnowledgeEntryChanges(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_health',
      description: '查看知识库体检：条目总数、分类分布、高频标签、缺摘要/缺标签/长期未更新数量。只读。',
      parameters: {},
      execute: async () => service.knowledgeHealth(),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_list',
      description: '查看已确认的用户长期画像：组件使用偏好、业务逻辑与不总结边界。只读。',
      parameters: {},
      execute: async () => service.listDeveloperProfile(),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_save',
      description: '新增或编辑一条用户长期画像（用户确认后）。编辑时传 item_id，可只更新要修改的字段；新增时必须提供 kind、title 和 content。',
      parameters: {
        item_id: { type: 'string', description: '可选；编辑已有画像时传它的 item_id。' },
        kind: {
          type: 'string',
          enum: ['component_preference', 'business_logic', 'summary_exclusion'],
          description: '画像类型；新增时必填。',
        },
        title: { type: 'string', description: '画像标题，1-120 字。' },
        content: { type: 'string', description: '画像内容，1-2000 字。' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选标签数组，最多 12 个。' },
        status: { type: 'string', enum: ['active', 'archived'], description: '可选画像状态，默认 active。' },
      },
      execute: async (args = {}) => service.saveDeveloperProfileItem(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_delete',
      description: '删除一条用户长期画像。会写审计记录。',
      parameters: { item_id: { type: 'string', required: true, description: '要删除的画像 item_id。' } },
      execute: async (args = {}) => service.deleteDeveloperProfileItem(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_document_save',
      description: '保存用户画像 Markdown 文档（覆盖式）；只在用户明确确认后调用。保存前一个版本进入历史。',
      parameters: {
        document: { type: 'string', required: true, description: '用户画像 Markdown 文档，1-20000 字。' },
      },
      execute: async (args = {}) => service.saveDeveloperProfileDocument(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_document_restore',
      description: '恢复用户画像文档的一个历史版本（用户确认后调用）。',
      parameters: { history_id: { type: 'string', required: true, description: '画像文档历史版本 ID。' } },
      execute: async (args = {}) => service.restoreDeveloperProfileDocument(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_draft_create',
      description: '从用户对话中明确表达的长期偏好创建一条待确认的用户画像草稿。传 candidate_id 时可复用候选内容，否则必须提供 kind、title 和 content。只创建草稿，不写入正式画像，须由用户在「用户画像」页确认。',
      parameters: {
        kind: {
          type: 'string',
          enum: ['component_preference', 'business_logic', 'summary_exclusion'],
          description: '画像类型；传 candidate_id 时可省略。',
        },
        title: { type: 'string', description: '画像标题，1-120 字。' },
        content: { type: 'string', description: '画像内容，1-2000 字。' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选标签数组，最多 12 个。' },
        candidate_id: { type: 'string', description: '可选：从候选详情沉淀时传候选 ID，由服务端复用候选内容。' },
      },
      execute: async (args = {}) => service.createDeveloperProfileDraft(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_draft_confirm',
      description: '确认一条待确认的用户画像草稿，并转成正式画像。须用户在界面中明确确认后由 UI 调用。',
      parameters: { draft_id: { type: 'string', required: true, description: '画像草稿 ID。' } },
      execute: async (args = {}) => service.confirmDeveloperProfileDraft(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'developer_profile_draft_reject',
      description: '拒绝一条待确认的用户画像草稿。',
      parameters: { draft_id: { type: 'string', required: true, description: '画像草稿 ID。' } },
      execute: async (args = {}) => service.rejectDeveloperProfileDraft(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_related',
      description: '基于本地知识索引查找一个知识条目的相关条目（共享关键词与评分）。只读、不联网。',
      parameters: {
        path: { type: 'string', required: true, description: '知识条目路径。' },
        limit: { type: 'integer', description: '最多返回条数，默认 5，最大 20。' },
      },
      execute: async (args = {}) => service.relatedKnowledge(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_create_entry',
      description: '在知识库（GitHub 仓库或本地目录）中手动新建一个知识条目。写入前须经用户明确确认；会记一条 EntryChange 与审计。',
      parameters: {
        name: { type: 'string', required: true, description: '条目标题，1-60 字。' },
        description: { type: 'string', required: true, description: '条目摘要，1-120 字。' },
        body: { type: 'string', required: true, description: 'Markdown 正文，1-12000 字。' },
        category: { type: 'string', enum: ['personal', 'procedure', 'wiki'], description: '可选分类，默认 wiki。' },
        tags: { type: 'array', items: { type: 'string' }, description: '可选标签数组，最多 12 个。' },
      },
      execute: async (args = {}) => service.createKnowledgeEntry(args),
    },
    disposers,
  )

  registerTool(
    ctx,
    {
      name: 'knowledge_refresh_index',
      description: '重新读取知识库（GitHub 仓库或本地目录）的 Markdown 文件列表和 frontmatter 摘要，刷新相似度索引。',
      parameters: {},
      execute: async () => service.refreshKnowledgeIndex(),
    },
    disposers,
  )

  disposers.push(registerSettingsApi(ctx, service))
  disposers.push(registerWebPage(ctx))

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
