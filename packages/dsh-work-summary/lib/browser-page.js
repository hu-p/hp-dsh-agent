// 生成「整个工作纪要页面」的独立浏览器版：与 DSH 插件页复用同一套样式与布局，数据来自同一快照。
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

function esc(value) {
  return String(value === undefined || value === null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function shiftDate(date, delta) {
  const d = new Date(String(date || '') + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return '';
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

function readSharedStyles() {
  try {
    const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8');
    const marker = '    const STYLES = `';
    const start = source.indexOf(marker);
    if (start < 0) return '';
    const bodyStart = start + marker.length;
    const end = source.indexOf('\n`', bodyStart);
    return end < 0 ? '' : source.slice(bodyStart, end);
  } catch { return ''; }
}

const SHARED_STYLES = readSharedStyles();
const PAGE_STYLE = `
html, body { height: 100%; margin: 0; }
body { background: #fff; color: #1f2329; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; }
#root { height: 100%; display: flex; flex-direction: column; }
${SHARED_STYLES}
/* 浏览器页专属：略放宽留白，窄窗口时把侧栏移到主栏下方，避免表格被挤窄换行 */
.ws-page { padding: 32px 40px 60px; }
.ws-hero { padding-top: 10px; padding-bottom: 20px; }
.ws-panel-head { padding: 18px 20px 8px; }
.ws-filters { padding: 12px 20px 16px; }
.ws-thead, .ws-row { padding-top: 12px; padding-bottom: 12px; }
@media (max-width: 1360px) { .ws-page { padding: 24px 24px 48px; } }
@container ws-page (max-width: 1310px) {
  .ws-scrollhint { display: none; }
  .ws-layout { grid-template-columns: minmax(0, 1fr); }
  .ws-aside { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .ws-aside > .ws-panel { height: 100%; box-sizing: border-box; }
  .ws-thead, .ws-row { grid-template-columns: 52px minmax(320px, 1fr) 120px 96px 70px 50px 90px 166px; min-width: 1020px; }
  .ws-th { white-space: nowrap; }
}
@container ws-page (max-width: 1067px) { .ws-scrollhint { display: block; } }
@media (max-width: 760px) { .ws-aside { grid-template-columns: minmax(0, 1fr); } }
`;

const TYPE_CLASS = { 待办: 'ws-type--todo', 关注: 'ws-type--watch', 知悉: 'ws-type--info' };
const STATUS_CLASS = { 待处理: 'ws-status--pending', 进行中: 'ws-status--progress', 已完成: 'ws-status--done', 已忽略: 'ws-status--muted' };
const PRIORITY_CLASS = { 高: 'ws-priority--high', 中: 'ws-priority--mid', 低: 'ws-priority--low' };

export function buildWorkSummaryBrowserPage(snapshot) {
  const s = snapshot || {};
  const board = s.board || {};
  const counts = board.counts || {};
  const items = Array.isArray(board.items) ? board.items : [];
  const reports = Array.isArray(s.reports) ? s.reports : [];
  const settings = s.settings || {};
  const date = board.date || s.today || '';
  const prev = shiftDate(date, -1);
  const next = shiftDate(date, 1);
  const dws = s.dws || {};
  const llm = s.llm || {};
  const hasStorage = Boolean(settings.storageRoot);
  const hasReport = reports.some((r) => r.date === date && !r.error);

  const stat = (label, value, tone, hint) => `<div class="ws-stat${tone ? ' ws-stat--' + tone : ''}"><div class="ws-stat-value">${esc(value)}</div><div class="ws-stat-label">${esc(label)}</div>${hint ? `<div class="ws-stat-hint">${esc(hint)}</div>` : ''}</div>`;
  const stats = [
    stat('未完成（历史累计）', counts.unfinished || 0, 'primary', counts.carried ? `其中顺延 ${counts.carried} 条` : ''),
    stat('待处理', counts.pending || 0), stat('进行中', counts.inProgress || 0),
    stat('已逾期', counts.overdue || 0, counts.overdue ? 'danger' : ''), stat('今日新增', counts.todayNew || 0),
    stat('已完成', counts.completed || 0, 'ok'), stat('事项总数', counts.total || 0), stat('已忽略', counts.ignored || 0),
  ].join('');

  const rows = items.map((item) => {
    const id = esc(item.id);
    const tags = [
      item.isCarried ? `<span class="ws-tag ws-tag--carry">顺延 ${esc(item.carryDays || 0)} 天</span>` : '',
      item.isOverdue ? '<span class="ws-tag ws-tag--overdue">已逾期</span>' : '',
      item.date === date ? '<span class="ws-tag ws-tag--new">当日</span>' : '',
    ].join('');
    const ops = [
      `<button type="button" class="ws-smallbtn" onclick="editItem('${id}')">编辑</button>`,
      (item.status === '待处理' || item.status === '进行中') ? `<button type="button" class="ws-smallbtn" onclick="changeStatus('${id}','已完成')">完成</button><button type="button" class="ws-smallbtn" onclick="changeStatus('${id}','已忽略')">忽略</button>` : '',
      (item.status === '已完成' || item.status === '已忽略') ? `<button type="button" class="ws-smallbtn" onclick="changeStatus('${id}','待处理')">重开</button>` : '',
      `<button type="button" class="ws-smallbtn" onclick="supplementItem('${id}')">补充</button>`,
    ].join('');
    const detail = item.detail ? `<details class="ws-detail"><summary>${esc(item.detail.length > 70 ? item.detail.slice(0, 70) + '…' : item.detail)}</summary><div class="ws-detail-full">${esc(item.detail)}</div></details>` : '';
    const sourceLink = item.sourceLink ? `<a class="ws-srclink" href="${esc(item.sourceLink)}" target="_blank" rel="noopener noreferrer">查看来源 ↗</a>` : '';
    const operations = item.operations && item.operations.length ? `<details class="ws-ops"><summary>操作记录 ${item.operations.length} 条</summary><ul>${item.operations.slice(-6).map((op, i) => `<li key="${i}">${esc(op.time || '')} · ${esc(op.type || '')} · ${esc(op.content || '')}</li>`).join('')}</ul></details>` : '';
    return `<div class="ws-row" data-id="${id}" data-status="${esc(item.status)}" data-type="${esc(item.itemType)}" data-category="${esc(item.category)}" data-priority="${esc(item.priority)}" data-overdue="${item.isOverdue ? '1' : '0'}" data-firstdate="${esc(item.firstDate || item.date || '')}">
<div class="ws-cell"><span class="ws-type ${TYPE_CLASS[item.itemType] || ''}">${esc(item.itemType || '—')}</span></div>
<div class="ws-cell ws-cell--main"><div class="ws-rowtitle">${esc(item.title || '（无标题）')}${tags}</div>${detail}${sourceLink}${operations}</div>
<div class="ws-cell ws-cell--small"><div>${esc(item.people || '—')}</div><div class="ws-muted">${esc(item.source || '')}</div></div>
<div class="ws-cell ws-cell--small">${esc(item.firstDate || item.date || '—')}</div>
<div class="ws-cell"><span class="ws-status ${STATUS_CLASS[item.status] || ''}">${esc(item.status || '—')}</span></div>
<div class="ws-cell"><span class="ws-priority ${PRIORITY_CLASS[item.priority] || ''}">${esc(item.priority || '—')}</span></div>
<div class="ws-cell ws-cell--small">${esc(item.due || '—')}</div>
<div class="ws-cell ws-actions ws-cell--ops">${ops}</div></div>`;
  }).join('');

  const reportLinks = reports.length ? reports.map((r) => `<button type="button" class="ws-dateitem${r.date === date ? ' ws-dateitem--active' : ''}" onclick="location.href='?date=${encodeURIComponent(r.date)}'"><span class="ws-dateitem-date">${esc(r.date)}</span><span class="ws-dateitem-meta">${r.error ? '读取失败：' + esc(r.error) : `未完成 ${esc(r.unfinished)} · 共 ${esc(r.total)} 条`}</span><span class="ws-dateitem-sub">${esc(r.generatedAt ? `生成于 ${r.generatedAt} · ${r.generationStatus || ''}` : '')}</span></button>`).join('') : '<p class="ws-muted">还没有历史纪要。</p>';

  const fileButtons = hasStorage ? `<div class="ws-files" role="group" aria-label="当日总结文件"><span class="ws-files-title">当日总结文件</span>${[['overview', '总览.xlsx'], ['summary', '总结.md'], ['detail', '明细.md']].map(([k, label]) => `<button type="button" class="ws-filebtn" onclick="openFile('${k}')"${hasReport ? '' : ' disabled'}>${label}</button>`).join('')}${hasReport ? '' : '<span class="ws-files-hint">当日纪要尚未生成</span>'}</div>` : '';

  const last = s.lastResult ? `<div class="ws-lastresult"><div>${s.lastResult.ok ? '✓ 成功' : '✕ 失败'} · ${esc(s.lastResult.date || '')}</div><div class="ws-muted">${esc(s.lastResult.at || s.lastResult.error || '')}</div>${s.lastResult.ok ? `<div class="ws-muted">新增 ${esc(s.lastResult.newCount || 0)} · 共 ${esc(s.lastResult.total || 0)} 条 · ${esc(s.lastResult.mode || '')}</div>` : ''}</div>` : '<p class="ws-muted">本次会话还没有生成记录。</p>';

  const json = JSON.stringify(items).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const dateJson = JSON.stringify(date).replace(/</g, '\\u003c');
  const emptyBlock = hasStorage ? (items.length ? '' : '<div class="ws-empty"><div class="ws-empty-title">还没有事项</div><p>点击右上角「生成今日纪要」整理过去 24 小时的记录，或点「新增事项」手动记录。</p></div>') : `<div class="ws-empty ws-empty--big"><div class="ws-empty-icon">📁</div><div class="ws-empty-title">还没有选择存储目录</div><p>请先到「设置」里选择一个你指定的本地文件夹，工作纪要的三份文件会保存在那里。</p><button type="button" class="ws-btn ws-btn--primary" onclick="switchTab('settings')">去设置存储目录</button></div>`;

  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>工作纪要 · ${esc(date)}</title><style>${PAGE_STYLE}</style></head>
<body><div id="root"><div class="ws-page${hasStorage ? ' ws-page--board' : ''}" id="page">
<header class="ws-hero"><div class="ws-brand"><div class="ws-brand-mark"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="17" rx="3"></rect><path d="M8 3v3M16 3v3M3 9h18M8 13h8M8 17h5"></path><path d="M16.5 15.5l1.5 1.5 3-3"></path></svg></div><div><div class="ws-eyebrow">WORK SUMMARY</div><h1 class="ws-title">工作纪要</h1><p class="ws-sub">过去 24 小时的钉钉记录，自动整理成可回顾、可跟进、可沉淀的每日工作纪要。</p></div></div><div class="ws-hero-right"><span class="ws-pill ${dws.authenticated ? 'ws-pill--ok' : 'ws-pill--bad'}">${dws.authenticated ? 'DWS 已连接' : 'DWS 未连接'}</span><span class="ws-pill ${llm.available ? 'ws-pill--ok' : 'ws-pill--bad'}">${llm.available ? '模型可用' : '模型不可用'}</span><span class="ws-pill ws-pill--muted">当前 ${esc(s.now || '')}</span></div></header>
<div class="ws-tabs" role="tablist"><button type="button" role="tab" id="tab-board" aria-selected="true" class="ws-tab ws-tab--active" onclick="switchTab('board')">事项看板</button><button type="button" role="tab" id="tab-settings" aria-selected="false" class="ws-tab" onclick="switchTab('settings')">设置</button></div>
<div id="msg" class="ws-notice" style="display:none"></div>
<div class="ws-board" id="board-view">
<div class="ws-toolbar"><div class="ws-toolbar-left"><a class="ws-btn" href="?date=${encodeURIComponent(prev)}" title="前一天">‹</a><input class="ws-dateinput" type="date" value="${esc(date)}" onchange="location.href='?date='+encodeURIComponent(this.value)"><a class="ws-btn" href="?date=${encodeURIComponent(next)}" title="后一天">›</a><a class="ws-btn" href="?date=${encodeURIComponent(s.today || '')}">今天</a><a class="ws-btn" href="?date=${encodeURIComponent(date)}">刷新</a></div><div class="ws-toolbar-right"><button type="button" class="ws-btn" onclick="addItem()">＋ 新增事项</button><button type="button" class="ws-btn ws-btn--primary" onclick="generate()">生成今日纪要</button></div></div>
${fileButtons}
${hasStorage ? `<div class="ws-stats">${stats}</div><div class="ws-layout"><main class="ws-maincol"><section class="ws-panel"><div class="ws-panel-head"><div><h2 class="ws-section-title">我的事项 · ${esc(date)}</h2><p class="ws-muted">这里是与你相关的所有事项（待办 / 关注 / 知悉）。历史未完成会一直顺延显示，可手动关闭、重开或新增。</p></div><div class="ws-resultcount" id="visible-count">显示 ${items.length} / ${esc(counts.total || 0)}</div></div>
<div class="ws-filters"><input class="ws-input ws-search" id="f-q" oninput="applyFilters()" placeholder="搜索标题、详情、相关人、来源…"><select id="f-status" class="ws-select" onchange="applyFilters()"><option>未完成</option><option>全部</option><option>待处理</option><option>进行中</option><option>已完成</option><option>已忽略</option><option>已逾期</option></select><select id="f-type" class="ws-select" onchange="applyFilters()"><option value="">全部类型</option><option>待办</option><option>关注</option><option>知悉</option></select><select id="f-category" class="ws-select" onchange="applyFilters()"><option value="">全部来源</option><option>会议</option><option>私聊</option><option>群聊</option><option>手动</option></select><select id="f-priority" class="ws-select" onchange="applyFilters()"><option value="">全部优先级</option><option>高</option><option>中</option><option>低</option></select><label class="ws-checkline ws-checkline--small"><input id="f-acc" type="checkbox" checked onchange="applyFilters()"> 只看截至当日未完成</label><button type="button" class="ws-linkbtn" onclick="clearFilters()">重置筛选</button></div>
${items.length ? `<div class="ws-table" role="region" aria-label="事项列表，可左右滑动查看全部列" tabindex="0"><div class="ws-scrollhint">← 左右滑动查看完整表格 →</div><div class="ws-thead"><div class="ws-th">类型</div><div class="ws-th">事项</div><div class="ws-th">相关人 · 来源</div><div class="ws-th">所属日期</div><div class="ws-th">状态</div><div class="ws-th">优先级</div><div class="ws-th">截止</div><div class="ws-th ws-th--ops">操作</div></div>${rows}</div>` : ''}
${emptyBlock}<div class="ws-footnote">说明：操作记录会写入对应日期的 总览.xlsx 与 总结.md；跨日操作还会追加到今天的变更记录。状态：待处理 / 进行中 / 已完成 / 已忽略。</div></section></main>
<aside class="ws-aside"><section class="ws-panel ws-panel--pad"><h2 class="ws-section-title">历史纪要</h2>${reportLinks}<p class="ws-muted">${settings.storageRoot ? '存储根目录：' + esc(settings.storageRoot) : '尚未设置存储目录'}</p></section><section class="ws-panel ws-panel--pad"><h2 class="ws-section-title">最近生成</h2>${last}<button type="button" class="ws-linkbtn" onclick="generate()">重新生成今日纪要</button></section></aside></div>` : emptyBlock}
</div>
<section class="ws-settings" id="settings-view" style="display:none">
<div class="ws-panel ws-panel--pad"><h2 class="ws-section-title">存储与生成设置</h2><p class="ws-muted">工作纪要文件会保存在你选择的本地目录下的「工作纪要-YYYY-MM-DD」文件夹里。</p>
<div class="ws-formgrid"><label class="ws-field"><span class="ws-field-label">存储根目录 *</span><input class="ws-input" id="set-storageRoot" value="${esc(settings.storageRoot || '')}"><span class="ws-field-hint">必填；填本机已有且可读写的目录，支持 ~/ 开头。</span></label>
<div class="ws-formrow"><label class="ws-field"><span class="ws-field-label">时区</span><input class="ws-input" id="set-timeZone" value="${esc(settings.timeZone || '')}" placeholder="Asia/Shanghai"></label><label class="ws-field"><span class="ws-field-label">自动生成时间</span><input class="ws-input" id="set-scheduleTime" value="${esc(settings.scheduleTime || '')}" placeholder="18:30"></label></div>
<label class="ws-checkline"><input id="set-scheduleEnabled" type="checkbox" ${settings.scheduleEnabled ? 'checked' : ''}> 开启每日定时生成（到点后若当天尚未生成，则自动生成当天工作纪要）</label>
<div class="ws-formrow"><label class="ws-field"><span class="ws-field-label">模型提供方</span><input class="ws-input" id="set-llmProvider" value="${esc(settings.llmProvider || '')}" placeholder="留空则自动选择"></label><label class="ws-field"><span class="ws-field-label">模型</span><input class="ws-input" id="set-llmModel" value="${esc(settings.llmModel || '')}"></label></div>
<label class="ws-field"><span class="ws-field-label">DWS 命令路径</span><input class="ws-input" id="set-dwsPath" value="${esc(settings.dwsPath || '')}" placeholder="留空自动查找"></label>
<div class="ws-modal-actions ws-modal-actions--left"><button type="button" class="ws-btn ws-btn--primary" onclick="saveSettings()">保存设置</button></div>
<p class="ws-help">该页面为电脑浏览器版，与插件读取同一份数据与设置。目录选择器需在 DSH 插件页使用；此处可直接填写绝对路径。</p></div></div>
</section>
</div></div>
<script>
const ITEMS = ${json};
const DATE = ${dateJson};
const HAS_STORAGE = ${hasStorage ? 'true' : 'false'};
let busy = false;
function showMsg(text, bad) { const m=document.getElementById('msg'); m.style.display='block'; m.className='ws-notice'+(bad?' ws-notice--bad':''); m.textContent=text; }
function switchTab(name) { const board = name === 'board'; document.getElementById('board-view').style.display = board ? '' : 'none'; document.getElementById('settings-view').style.display = board ? 'none' : 'block'; document.getElementById('tab-board').className = 'ws-tab' + (board ? ' ws-tab--active' : ''); document.getElementById('tab-settings').className = 'ws-tab' + (board ? '' : ' ws-tab--active'); document.getElementById('tab-board').setAttribute('aria-selected', String(board)); document.getElementById('tab-settings').setAttribute('aria-selected', String(!board)); document.getElementById('page').classList.toggle('ws-page--board', board && HAS_STORAGE); }
async function api(action, payload) { const res=await fetch('/dsh-work-summary/api/'+action,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'content-type':'application/json','x-dsh-work-summary-request':'1'},body:JSON.stringify(payload||{})}); let j=null; try{j=await res.json()}catch(e){} if(!res.ok||!j||j.ok!==true) throw new Error((j&&j.error&&j.error.message)||('HTTP '+res.status)); return j.data; }
async function act(fn){ if(busy)return; busy=true; try{await fn()}catch(e){showMsg(e.message||String(e),true)}finally{busy=false} }
function generate(){ act(async()=>{ await api('generate',{date:DATE}); location.reload() }) }
function addItem(){ const title=prompt('事项标题'); if(!title)return; act(async()=>{ await api('item_add',{title,date:DATE,itemType:'待办',priority:'中',status:'待处理'}); location.reload() }) }
function changeStatus(id,status){ act(async()=>{ await api('item_status',{id,status,operator:'浏览器页'}); location.reload() }) }
function editItem(id){ const it=ITEMS.find(x=>x.id===id); if(!it)return; const title=prompt('事项标题',it.title||''); if(title===null)return; const detail=prompt('事项详情',it.detail||''); if(detail===null)return; act(async()=>{ await api('item_update',{id,patch:{title,detail}}); location.reload() }) }
function supplementItem(id){ const it=ITEMS.find(x=>x.id===id); if(!it)return; const text=prompt('补充内容'); if(!text)return; act(async()=>{ await api('supplement',{date:it.date||DATE,text,itemId:id}); location.reload() }) }
function openFile(kind){ act(async()=>{ await api('open_report_file',{date:DATE,kind}); showMsg('已打开 '+kind) }) }
async function saveSettings(){ act(async()=>{ const v=id=>document.getElementById(id).value; await api('settings',{storageRoot:v('set-storageRoot'),timeZone:v('set-timeZone'),scheduleTime:v('set-scheduleTime'),scheduleEnabled:document.getElementById('set-scheduleEnabled').checked,llmProvider:v('set-llmProvider'),llmModel:v('set-llmModel'),dwsPath:v('set-dwsPath')}); location.reload() }) }
function applyFilters(){ const q=(document.getElementById('f-q').value||'').toLowerCase(); const st=document.getElementById('f-status').value; const ty=document.getElementById('f-type').value; const ca=document.getElementById('f-category').value; const pr=document.getElementById('f-priority').value; const acc=document.getElementById('f-acc').checked; let n=0; document.querySelectorAll('.ws-row').forEach(tr=>{ const it=ITEMS.find(x=>x.id===tr.dataset.id)||{}; let show=true; if(st==='未完成'){ if(!(it.status==='待处理'||it.status==='进行中')) show=false } else if(st==='已逾期'){ if(!it.isOverdue) show=false } else if(st&&st!=='全部'&&it.status!==st) show=false; if(show&&ty&&it.itemType!==ty)show=false; if(show&&ca&&it.category!==ca)show=false; if(show&&pr&&it.priority!==pr)show=false; if(show&&acc){ if(!(it.status==='待处理'||it.status==='进行中'))show=false; if(String(it.firstDate||it.date||'')>DATE)show=false } if(show&&q&&![it.title,it.detail,it.people,it.source,it.remark].some(x=>String(x||'').toLowerCase().includes(q)))show=false; tr.style.display=show?'':'none'; if(show)n++ }); document.getElementById('visible-count').textContent='显示 '+n+' / '+ITEMS.length }
function clearFilters(){ document.getElementById('f-q').value=''; document.getElementById('f-status').value='全部'; document.getElementById('f-type').value=''; document.getElementById('f-category').value=''; document.getElementById('f-priority').value=''; document.getElementById('f-acc').checked=false; applyFilters() }
const INIT_TAB = new URLSearchParams(location.search).get('tab') === 'settings' ? 'settings' : (HAS_STORAGE ? 'board' : 'settings');
switchTab(INIT_TAB);
if(document.getElementById('board-view').style.display !== 'none') applyFilters();
</script></body></html>`;
}

export function buildWorkSummaryBrowserError(message) {
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>无法打开工作纪要</title></head><body style="font:14px/1.6 -apple-system,BlinkMacSystemFont,sans-serif;padding:40px;color:#475569"><h1 style="font-size:20px;color:#1f2937">无法打开工作纪要</h1><p>' + esc(message) + '</p></body></html>';
}
