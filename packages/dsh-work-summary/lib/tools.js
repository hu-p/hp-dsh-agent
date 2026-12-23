import { isWorkSummaryError } from './common.js';

const EMPTY_OBJECT_SCHEMA = { type: 'object', additionalProperties: true };

function textRender(_args, value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }];
}

function toParameterSchema(parameters = {}) {
  const properties = {}; const required = [];
  for (const [name, definition] of Object.entries(parameters)) {
    const { required: isRequired, ...schema } = definition;
    properties[name] = schema;
    if (isRequired === true) required.push(name);
  }
  return { type: 'object', properties, ...(required.length ? { required } : {}) };
}

function registerTool(ctx, spec, disposers) {
  disposers.push(ctx.tools.register({ ...spec, parameters: toParameterSchema(spec.parameters), output: { schema: EMPTY_OBJECT_SCHEMA, render: textRender } }));
}

function failOf(error) {
  return { ok: false, code: error?.code || 'ERROR', message: String(error?.message || error), ...(error?.details !== undefined ? { details: error.details } : {}) };
}

async function wrap(fn) {
  try { return await fn(); } catch (error) { if (isWorkSummaryError(error)) return failOf(error); throw error; }
}

export function registerTools(ctx, service) {
  const disposers = [];

  registerTool(ctx, {
    name: 'work_summary_generate',
    description: '生成或再次生成指定日期的工作纪要：采集 DWS 的 AI 听记、私聊与群聊记录，产出 总览.xlsx、总结.md、明细.md。date 省略为今天；窗口是前一日 18:30 至当日 18:30（Asia/Shanghai）。',
    parameters: { date: { type: 'string', description: '可选，YYYY-MM-DD，默认今天。' } },
    execute: async (args = {}) => wrap(() => service.generate({ date: args.date })),
  }, disposers);

  registerTool(ctx, {
    name: 'work_summary_status',
    description: '查看工作纪要插件设置、最近生成结果和已有纪要文件列表。只读。',
    parameters: {},
    execute: async () => wrap(() => service.getStatus()),
  }, disposers);

  registerTool(ctx, {
    name: 'work_summary_board_list',
    description: '查询工作纪要看板（历史合计）：读取根目录所有日期的总览.xlsx，计算未完成事项的顺延与逾期。可按日期、状态、来源类别、事项类型、优先级、关键词过滤。',
    parameters: {
      date: { type: 'string', description: '可选，看板基准日期 YYYY-MM-DD，默认今天。' },
      status: { type: 'string', description: '可选：待处理/进行中/已完成/已忽略/未完成/已逾期。' },
      category: { type: 'string', description: '可选：会议/私聊/群聊/手动。' },
      itemType: { type: 'string', description: '可选：待办/关注/知悉。' },
      priority: { type: 'string', description: '可选：高/中/低。' },
      q: { type: 'string', description: '可选关键词。' },
      onlyAccumulatedToday: { type: 'boolean', description: '可选，true 时只看截至 date 的未完成累计。' },
    },
    execute: async (args = {}) => wrap(() => {
      const board = service.getBoard(args);
      return { ok: true, date: board.date, counts: board.counts, dates: board.dates, items: board.items, errors: board.errors, notice: board.notice };
    }),
  }, disposers);

  registerTool(ctx, {
    name: 'work_summary_item_add',
    description: '在看板中手动新增一条事项（来源类别=手动，默认所属日期=今天）。',
    parameters: {
      title: { type: 'string', required: true, description: '事项标题（必填）。' },
      detail: { type: 'string', description: '事项详情。' },
      type: { type: 'string', enum: ['待办', '关注', '知悉'], description: '事项类型，默认待办。' },
      priority: { type: 'string', enum: ['高', '中', '低'], description: '优先级，默认中。' },
      due: { type: 'string', description: '截止时间，可空，格式 YYYY-MM-DD HH:mm。' },
      people: { type: 'string', description: '相关人。' },
      date: { type: 'string', description: '所属日期 YYYY-MM-DD，默认今天。' },
      remark: { type: 'string', description: '备注。' },
    },
    execute: async (args = {}) => wrap(() => service.itemAdd(args)),
  }, disposers);

  registerTool(ctx, {
    name: 'work_summary_item_update',
    description: '修改看板事项：可改状态（关闭/重开/忽略）以及标题、详情、类型、优先级、截止、相关人、备注。所有修改写总览并留操作记录。',
    parameters: {
      id: { type: 'string', required: true, description: '事项ID，如 WS-20261222-001。' },
      status: { type: 'string', enum: ['待处理', '进行中', '已完成', '已忽略'], description: '可选，新状态。' },
      title: { type: 'string', description: '可选，新标题。' },
      detail: { type: 'string', description: '可选，新详情。' },
      type: { type: 'string', enum: ['待办', '关注', '知悉'], description: '可选，新事项类型。' },
      priority: { type: 'string', enum: ['高', '中', '低'], description: '可选，新优先级。' },
      due: { type: 'string', description: '可选，新截止时间。' },
      people: { type: 'string', description: '可选，新相关人。' },
      remark: { type: 'string', description: '可选，新备注。' },
    },
    execute: async (args = {}) => wrap(() => {
      const patch = {};
      for (const key of ['status', 'title', 'detail', 'priority', 'due', 'people', 'remark']) if (args[key] !== undefined) patch[key] = args[key];
      if (args.type !== undefined) patch.itemType = args.type;
      return service.itemUpdate(args.id, patch);
    }),
  }, disposers);

  registerTool(ctx, {
    name: 'work_summary_supplement',
    description: '跨日补充：把一段补充内容追加到目标日期的 明细.md「补充记录」，可关联目标日事项；同时写两日操作记录和当日总结变更记录。',
    parameters: {
      date: { type: 'string', required: true, description: '目标日期 YYYY-MM-DD。' },
      text: { type: 'string', required: true, description: '补充内容。' },
      itemId: { type: 'string', description: '可选，目标日期中的关联事项 ID。' },
      summary: { type: 'string', description: '可选，总结中使用的摘要。' },
    },
    execute: async (args = {}) => wrap(() => service.supplement(args)),
  }, disposers);

  return () => { for (const dispose of disposers) { try { dispose(); } catch {} } };
}
