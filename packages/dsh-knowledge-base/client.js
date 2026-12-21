window.__ModuleLoader__.load({
  id: '@sanqianyu/dsh-knowledge-base',
  factory(require) {
    const React = require('react')
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const h = React.createElement

    const API_BASE = '/dsh-knowledge-base/api'
    const API_HEADER = 'x-dsh-kb-request'
    const ACTIVE_STATUSES = ['pending_review', 'merge_pending', 'write_pending', 'write_failed', 'conflict']
    const CATEGORY_LABELS = { personal: '个人', procedure: '流程', wiki: '知识', unclassified: '未分类' }
    const ROLE_LABELS = { user: '用户提问', assistant: '助手回答', tool: '工具证据' }
    const STATUS_META = {
      pending_review: ['待审批', 'warn'],
      merge_pending: ['待确认合并', 'warn'],
      write_pending: ['写入中', 'info'],
      write_failed: ['写入失败', 'bad'],
      conflict: ['有冲突', 'bad'],
      written: ['已写入', 'ok'],
      merged: ['已合并', 'ok'],
      rejected: ['已拒绝', 'muted'],
      ignored: ['已忽略', 'muted'],
      superseded: ['已替换', 'muted'],
      deleted: ['已删除', 'muted'],
    }
    const FILTERS = [
      ['active', '待处理'],
      ['all', '全部'],
      ['pending_review', '待审批'],
      ['merge_pending', '待确认合并'],
      ['write_failed', '写入失败'],
      ['conflict', '有冲突'],
      ['written', '已写入'],
      ['merged', '已合并'],
      ['rejected', '已拒绝'],
      ['ignored', '已忽略'],
      ['deleted', '已删除'],
    ]
    const matchesCandidateFilter = (candidate, filter) => filter === 'all' || (filter === 'active' ? ACTIVE_STATUSES.includes(candidate.status) : candidate.status === filter)

    const CSS = `
.kb-page { width: 100%; max-width: 1120px; box-sizing: border-box; color: var(--dsw-alias-label-primary, #1f2329); font-size: 13px; line-height: 1.5; padding: 4px 0 40px; flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden; overscroll-behavior: contain; scrollbar-gutter: stable; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, currentColor 22%, transparent) transparent; }
.kb-page::-webkit-scrollbar { width: 8px; }
.kb-page::-webkit-scrollbar-thumb { background: color-mix(in srgb, currentColor 20%, transparent); border-radius: 999px; }
.kb-page::-webkit-scrollbar-track { background: transparent; }
.kb-page *, .kb-page *::before, .kb-page *::after { box-sizing: border-box; }
.kb-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 16px; }
.kb-title { margin: 0; font-size: 22px; line-height: 1.25; font-weight: 600; }
.kb-subtitle { margin: 5px 0 0; opacity: .66; font-size: 13px; }
.kb-head-right { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.kb-chip { display: inline-flex; align-items: center; gap: 5px; border: 1px solid color-mix(in srgb, currentColor 18%, transparent); border-radius: 999px; padding: 4px 11px; font-size: 12px; white-space: nowrap; }
.kb-dot { width: 6px; height: 6px; border-radius: 50%; background: #16a34a; display: inline-block; }
.kb-dot--off { background: #9ca3af; }
.kb-tabs { display: flex; align-items: stretch; gap: 2px; border-bottom: 1px solid color-mix(in srgb, currentColor 14%, transparent); margin-bottom: 18px; overflow-x: auto; }
.kb-tab { position: relative; border: 0; background: transparent; color: inherit; opacity: .66; padding: 9px 13px 10px; font-size: 13px; cursor: pointer; white-space: nowrap; border-bottom: 2px solid transparent; }
.kb-tab:hover { opacity: 1; }
.kb-tab[aria-selected='true'] { opacity: 1; font-weight: 600; border-bottom-color: #2563eb; }
.kb-tab-count { display: inline-block; min-width: 18px; margin-left: 5px; padding: 0 5px; border-radius: 999px; background: rgba(234,88,12,.13); color: #c2410c; text-align: center; font-size: 11px; line-height: 17px; }
.kb-notice { border-radius: 6px; padding: 9px 12px; margin: 0 0 14px; border: 1px solid transparent; }
.kb-notice--ok { background: rgba(22,163,74,.09); border-color: rgba(22,163,74,.25); }
.kb-notice--err { background: rgba(220,38,38,.08); border-color: rgba(220,38,38,.28); white-space: pre-wrap; }
.kb-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 8px; margin-bottom: 16px; overflow: hidden; }
.kb-stat { padding: 14px 16px; border-right: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
.kb-stat:last-child { border-right: 0; }
.kb-stat-num { display: block; font-size: 24px; font-weight: 620; line-height: 1.15; font-variant-numeric: tabular-nums; }
.kb-stat-label { display: block; margin-top: 4px; opacity: .62; font-size: 12px; }
.kb-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.kb-actions--end { justify-content: flex-end; }
.kb-btn { border: 1px solid color-mix(in srgb, currentColor 22%, transparent); border-radius: 6px; background: transparent; color: inherit; padding: 6px 12px; font: inherit; font-size: 13px; line-height: 1.4; cursor: pointer; white-space: nowrap; }
.kb-btn:hover:not(:disabled) { background: color-mix(in srgb, currentColor 7%, transparent); }
.kb-btn:disabled { opacity: .42; cursor: default; }
.kb-btn--primary { background: #2563eb; border-color: #2563eb; color: #fff; }
.kb-btn--primary:hover:not(:disabled) { background: #1d4ed8; }
.kb-btn--danger { color: #b91c1c; border-color: rgba(185,28,28,.35); }
.kb-btn--ghost { border-color: transparent; opacity: .72; }
.kb-btn--sm { padding: 2px 7px; font-size: 12px; }
.kb-pill { display: inline-flex; align-items: center; border-radius: 999px; padding: 1px 8px; font-size: 11px; line-height: 19px; white-space: nowrap; }
.kb-pill--warn { color: #b45309; background: rgba(245,158,11,.14); }
.kb-pill--bad { color: #b91c1c; background: rgba(220,38,38,.11); }
.kb-pill--ok { color: #15803d; background: rgba(22,163,74,.11); }
.kb-pill--info { color: #1d4ed8; background: rgba(37,99,235,.11); }
.kb-pill--muted { color: inherit; background: color-mix(in srgb, currentColor 8%, transparent); opacity: .7; }
.kb-section { border-top: 1px solid color-mix(in srgb, currentColor 13%, transparent); padding-top: 16px; margin-top: 16px; }
.kb-section-title { margin: 0 0 9px; font-size: 15px; font-weight: 600; }
.kb-muted { opacity: .62; }
.kb-small { font-size: 12px; }
.kb-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.kb-empty { border: 1px dashed color-mix(in srgb, currentColor 20%, transparent); border-radius: 8px; padding: 26px 18px; text-align: center; opacity: .7; }
.kb-block-text { margin: 4px 0 0; white-space: pre-wrap; word-break: break-word; font-family: inherit; }
.kb-summary-text { white-space: pre-wrap; line-height: 1.7; margin: 0; }
.kb-field-grid { display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 8px 14px; align-items: start; }
.kb-field-label { opacity: .6; }
.kb-field-value { min-width: 0; word-break: break-word; }
.kb-input, .kb-select, .kb-textarea { width: 100%; border: 1px solid color-mix(in srgb, currentColor 22%, transparent); border-radius: 6px; background: transparent; color: inherit; font: inherit; padding: 6px 8px; }
.kb-textarea { resize: vertical; min-height: 88px; line-height: 1.55; }
.kb-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 16px; }
.kb-form-item { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.kb-form-item label { font-size: 12px; opacity: .66; }
.kb-hint { font-size: 12px; opacity: .6; margin: 3px 0 0; }
.kb-inline { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.kb-candidate-layout { display: grid; grid-template-columns: minmax(260px, .8fr) minmax(0, 1.6fr); gap: 22px; align-items: start; }
.kb-list-pane { min-width: 0; }
.kb-list-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.kb-list-head select { width: auto; }
.kb-candidate-list { border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 8px; overflow: hidden; }
.kb-candidate-row { display: block; width: 100%; text-align: left; color: inherit; background: transparent; border: 0; border-bottom: 1px solid color-mix(in srgb, currentColor 11%, transparent); padding: 11px 12px; cursor: pointer; font: inherit; }
.kb-candidate-row:last-child { border-bottom: 0; }
.kb-candidate-row:hover { background: color-mix(in srgb, currentColor 5%, transparent); }
.kb-candidate-row[aria-current='true'] { background: rgba(37,99,235,.08); box-shadow: inset 3px 0 0 #2563eb; }
.kb-candidate-title { display: block; font-weight: 600; line-height: 1.4; }
.kb-candidate-meta { display: flex; align-items: center; gap: 6px; margin-top: 5px; font-size: 11px; opacity: .8; }
.kb-candidate-sub { display: block; margin: 6px 0 0; opacity: .62; font-size: 12px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.kb-detail-pane { min-width: 0; }
.kb-detail-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.kb-detail-title { margin: 0; font-size: 18px; font-weight: 600; line-height: 1.4; }
.kb-detail-id { margin-top: 4px; color: inherit; opacity: .45; }
.kb-detail-actions { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; margin: 12px 0 4px; }
.kb-source-list { list-style: decimal; margin: 5px 0 0; padding-left: 20px; }
.kb-source-item { margin: 0 0 9px; }
.kb-source-head { font-size: 12px; opacity: .7; }
.kb-quote { margin: 4px 0 0; padding: 7px 10px; border-left: 2px solid color-mix(in srgb, currentColor 25%, transparent); white-space: pre-wrap; word-break: break-word; font-size: 12px; opacity: .88; }
.kb-diff { border: 1px solid color-mix(in srgb, currentColor 15%, transparent); border-radius: 6px; padding: 7px 0; margin: 6px 0; max-height: 360px; overflow: auto; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; line-height: 1.5; }
.kb-diff-line { display: block; padding: 0 10px; white-space: pre-wrap; word-break: break-word; }
.kb-diff-add { background: rgba(22,163,74,.12); }
.kb-diff-del { background: rgba(220,38,38,.12); }
.kb-raw { border: 1px solid color-mix(in srgb, currentColor 13%, transparent); border-radius: 6px; padding: 10px; max-height: 300px; overflow: auto; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; }
.kb-table-wrap { overflow-x: auto; border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 8px; }
.kb-table { width: 100%; border-collapse: collapse; font-size: 12px; }
.kb-table th { text-align: left; opacity: .6; font-weight: 500; padding: 7px 10px; border-bottom: 1px solid color-mix(in srgb, currentColor 15%, transparent); white-space: nowrap; }
.kb-table td { padding: 7px 10px; vertical-align: top; border-bottom: 1px solid color-mix(in srgb, currentColor 9%, transparent); }
.kb-table tr:last-child td { border-bottom: 0; }
.kb-table td.kb-nowrap { white-space: nowrap; }
.kb-settings-block { border: 1px solid color-mix(in srgb, currentColor 14%, transparent); border-radius: 8px; padding: 15px 16px; margin-bottom: 16px; }
.kb-settings-block h3 { margin: 0 0 4px; font-size: 15px; }
.kb-settings-block .kb-hint { margin-bottom: 12px; }
.kb-warning-list { margin: 6px 0 0; padding-left: 20px; color: #b45309; }
.kb-link { color: #2563eb; text-decoration: none; }
.kb-link:hover { text-decoration: underline; }
@media (max-width: 760px) {
  .kb-head { display: block; }
  .kb-head-right { justify-content: flex-start; margin-top: 10px; }
  .kb-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kb-stat:nth-child(2) { border-right: 0; }
  .kb-stat:nth-child(-n+2) { border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent); }
  .kb-form-grid { grid-template-columns: 1fr; }
  .kb-candidate-layout { grid-template-columns: 1fr; }
  .kb-field-grid { grid-template-columns: 88px minmax(0, 1fr); }
}

  /* Visual refresh: a roomy product workbench */
  .kb-page {
    --kb-line: color-mix(in srgb, currentColor 12%, transparent);
    --kb-line-strong: color-mix(in srgb, currentColor 20%, transparent);
    --kb-soft: color-mix(in srgb, currentColor 4%, transparent);
    --kb-soft-strong: color-mix(in srgb, currentColor 7%, transparent);
    --kb-accent: #2563eb;
    width: 100%;
    max-width: 1240px;
    margin: 0 auto;
    padding: 30px clamp(24px, 4.5vw, 56px) 64px;
    border-radius: 0 0 24px 24px;
    background: linear-gradient(180deg, color-mix(in srgb, #2563eb 4.5%, transparent) 0, transparent 240px);
    font-size: 14px;
    line-height: 1.55;
  }
  .kb-head { align-items: center; gap: 16px 28px; margin: 2px 2px 22px; }
  .kb-head > div:first-child { flex: 1 1 380px; min-width: 0; }
  .kb-title { font-size: 30px; line-height: 1.2; font-weight: 700; letter-spacing: 0; }
  .kb-subtitle { max-width: 700px; margin: 8px 0 0; font-size: 14px; line-height: 1.65; opacity: .68; }
  .kb-head-right { flex: 0 0 auto; flex-wrap: nowrap; gap: 6px; padding: 5px; border: 1px solid var(--kb-line); border-radius: 999px; background: var(--kb-soft); }
  .kb-head-right label { white-space: nowrap; }
  .kb-chip { border: 0; padding: 5px 10px 5px 8px; background: var(--kb-soft-strong); font-size: 12.5px; }
  .kb-dot { width: 7px; height: 7px; box-shadow: 0 0 0 3px rgba(22, 163, 74, .15); }
  .kb-dot--off { box-shadow: 0 0 0 3px rgba(148, 163, 184, .16); }
  .kb-head-right .kb-input { flex: 0 0 145px; height: 30px; padding: 4px 10px; border-radius: 999px; font-size: 12.5px; }
  .kb-tabs { display: inline-flex; max-width: 100%; gap: 2px; padding: 4px; margin-bottom: 22px; border: 1px solid var(--kb-line); border-radius: 12px; background: var(--kb-soft); overflow-x: auto; }
  .kb-tab { border: 0; border-radius: 8px; padding: 8px 15px; font-size: 13.5px; line-height: 1.45; opacity: .62; }
  .kb-tab:hover { background: var(--kb-soft-strong); opacity: 1; }
  .kb-tab[aria-selected='true'] { border-bottom: 0; background: var(--kb-soft-strong); box-shadow: inset 0 0 0 1px var(--kb-line); opacity: 1; }
  .kb-tab-count { min-width: 20px; margin-left: 6px; padding: 0 6px; line-height: 18px; }
  .kb-notice { margin: 0 0 16px; padding: 11px 14px; border-radius: 10px; font-size: 13.5px; }
  .kb-stats { gap: 12px; margin-bottom: 18px; border: 0; border-radius: 0; overflow: visible; }
  .kb-stats .kb-stat { position: relative; overflow: hidden; min-height: 114px; padding: 16px 18px 15px; border: 1px solid var(--kb-line); border-radius: 14px; background: var(--kb-soft); }
  .kb-stat::before { content: ''; display: block; width: 24px; height: 3px; margin-bottom: 12px; border-radius: 999px; background: #3b82f6; }
  .kb-stat:nth-child(2)::before { background: #16a34a; }
  .kb-stat:nth-child(3)::before { background: #94a3b8; }
  .kb-stat:nth-child(4)::before { background: #d97706; }
  .kb-stat-num { font-size: 30px; line-height: 1.1; font-weight: 700; }
  .kb-stat-label { margin-top: 5px; font-size: 12.5px; opacity: .62; }
  .kb-actionbar { gap: 10px; margin-bottom: 20px; padding: 10px 12px; border: 1px solid var(--kb-line); border-radius: 12px; background: var(--kb-soft); }
  .kb-btn { display: inline-flex; align-items: center; justify-content: center; height: 36px; padding: 0 14px; border-radius: 8px; font-size: 13.5px; font-weight: 550; transition: background .15s ease, border-color .15s ease, transform .1s ease; }
  .kb-btn:hover:not(:disabled) { background: var(--kb-soft-strong); }
  .kb-btn:active:not(:disabled) { transform: translateY(1px); }
  .kb-btn--primary { background: #2563eb; border-color: #2563eb; color: #fff; box-shadow: 0 1px 2px rgba(37, 99, 235, .22); }
  .kb-btn--primary:hover:not(:disabled) { background: #1d4ed8; border-color: #1d4ed8; }
  .kb-btn--danger { color: #b91c1c; border-color: rgba(185, 28, 28, .35); }
  .kb-btn--ghost { border-color: transparent; }
  .kb-btn--sm { height: 28px; padding: 0 9px; font-size: 12px; }
  .kb-page button:focus-visible, .kb-page input:focus-visible, .kb-page select:focus-visible, .kb-page textarea:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }
  .kb-input, .kb-select, .kb-textarea { min-height: 36px; padding: 8px 10px; border: 1px solid var(--kb-line-strong); border-radius: 8px; background: var(--kb-soft); transition: border-color .15s ease, box-shadow .15s ease; }
  .kb-input:focus, .kb-select:focus, .kb-textarea:focus { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, .14); }
  .kb-input::placeholder, .kb-textarea::placeholder { color: currentColor; opacity: .42; }
  .kb-textarea { padding: 10px 12px; line-height: 1.65; }
  .kb-section { margin-top: 18px; padding: 20px 22px; border: 1px solid var(--kb-line); border-radius: 14px; background: var(--kb-soft); }
  .kb-section-title { margin: 0 0 12px; font-size: 15.5px; line-height: 1.4; font-weight: 650; }
  .kb-hint { margin: 4px 0 0; font-size: 12.5px; line-height: 1.6; opacity: .62; }
  .kb-empty { min-height: 168px; display: flex; flex-direction: column; justify-content: center; padding: 44px 24px; border: 1px dashed var(--kb-line-strong); border-radius: 14px; background: var(--kb-soft); font-size: 14px; line-height: 1.75; }
  .kb-empty > div:first-child { font-size: 15px; font-weight: 550; opacity: .86; }
  .kb-empty .kb-hint { margin-top: 5px; }
  .kb-quote { margin: 5px 0 0; padding: 9px 13px; border-left: 3px solid #60a5fa; border-radius: 0 8px 8px 0; background: var(--kb-soft-strong); font-size: 13px; opacity: .91; }
  .kb-source-list { margin: 5px 0 0; padding-left: 22px; }
  .kb-source-item { margin-bottom: 12px; }
  .kb-source-head { font-size: 12px; opacity: .66; }
  .kb-diff { margin: 6px 0 10px; padding: 10px 0; border-radius: 10px; background: var(--kb-soft); font-size: 12.5px; }
  .kb-raw { border-radius: 10px; padding: 14px; background: var(--kb-soft); }
  .kb-table-wrap { border-radius: 12px; }
  .kb-table { font-size: 13px; }
  .kb-table th { padding: 10px 12px; background: var(--kb-soft); font-size: 12px; }
  .kb-table td { padding: 11px 12px; }
  .kb-settings-block { margin-bottom: 18px; padding: 22px 24px; border-radius: 16px; background: var(--kb-soft); }
  .kb-settings-block h3 { margin: 0 0 6px; font-size: 17px; line-height: 1.4; }
  .kb-form-grid { gap: 18px 20px; }
  .kb-form-item > label { font-size: 13px; font-weight: 600; opacity: .78; }
  .kb-field-grid { gap: 10px 18px; }
  .kb-field-label { font-size: 13px; opacity: .56; }
  .kb-field-value { font-size: 13.5px; }
  .kb-candidate-layout { grid-template-columns: minmax(280px, .78fr) minmax(0, 1.65fr); gap: 22px; }
  .kb-list-pane { padding: 14px; border: 1px solid var(--kb-line); border-radius: 16px; background: var(--kb-soft); }
  .kb-list-head { margin-bottom: 10px; }
  .kb-candidate-list { border: 0; border-radius: 10px; background: var(--kb-soft); }
  .kb-candidate-row { padding: 12px 13px; border-bottom: 1px solid var(--kb-line); }
  .kb-candidate-row:hover { background: var(--kb-soft-strong); }
  .kb-candidate-row[aria-current='true'] { background: rgba(37, 99, 235, .08); box-shadow: inset 3px 0 0 #2563eb; }
  .kb-candidate-title { font-size: 13.5px; }
  .kb-candidate-meta { margin-top: 6px; opacity: .84; }
  .kb-candidate-sub { margin-top: 7px; font-size: 12.5px; opacity: .62; }
  .kb-detail-pane { padding: 22px 24px; border: 1px solid var(--kb-line); border-radius: 16px; background: var(--kb-soft); }
  .kb-detail-pane.kb-empty { border-style: dashed; }
  .kb-detail-title { font-size: 20px; }
  .kb-detail-id { opacity: .48; }
  .kb-detail-actions { gap: 8px; margin: 14px 0 6px; }
  .kb-link { color: #2563eb; text-underline-offset: 2px; }

  @media (max-width: 980px) {
    .kb-candidate-layout { grid-template-columns: 1fr; }
    .kb-detail-pane { padding: 20px; }
  }

  @media (max-width: 760px) {
    .kb-page { padding: 22px 16px 44px; }
    .kb-head { display: block; }
    .kb-head-right { justify-content: flex-start; flex-wrap: wrap; width: fit-content; margin-top: 14px; border-radius: 14px; }
    .kb-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .kb-stats .kb-stat { border: 1px solid var(--kb-line); }
    .kb-tabs { display: flex; width: 100%; }
    .kb-tab { flex: 0 0 auto; }
    .kb-candidate-layout { grid-template-columns: 1fr; }
    .kb-list-pane, .kb-detail-pane { padding: 16px; }
    .kb-section { padding: 16px; }
    .kb-settings-block { padding: 18px 16px; }
    .kb-form-grid { grid-template-columns: 1fr; }
    .kb-field-grid { grid-template-columns: 88px minmax(0, 1fr); }
  }

  /* Knowledge Desk v3: deep ink cover over a quiet ledged workbench */
  .kb-page {
    --kb-accent: #2b5de2;
    --kb-accent-strong: #1d47b4;
    --kb-ink: var(--dsw-alias-label-primary, #12213a);
    --kb-line: color-mix(in srgb, currentColor 11%, transparent);
    --kb-line-strong: color-mix(in srgb, currentColor 21%, transparent);
    --kb-soft: color-mix(in srgb, currentColor 3%, transparent);
    --kb-soft-strong: color-mix(in srgb, currentColor 7%, transparent);
    max-width: 1240px;
    padding: 24px clamp(22px, 4vw, 52px) 72px;
    background: linear-gradient(180deg, color-mix(in srgb, var(--kb-accent) 5%, transparent) 0, transparent 300px);
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .kb-head {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 16px 24px;
    overflow: hidden;
    align-items: center;
    padding: 27px 30px 29px;
    margin: 0 0 20px;
    border: 1px solid rgba(147, 197, 253, .18);
    border-radius: 20px;
    color: #f4f9ff;
    background: linear-gradient(120deg, #0b1e33 0%, #123151 58%, #1c4a72 100%);
    box-shadow: 0 24px 60px -38px rgba(8, 33, 59, .58), inset 0 1px 0 rgba(255, 255, 255, .16);
  }
  .kb-head::before {
    content: '';
    position: absolute;
    right: -96px;
    top: -130px;
    width: 340px;
    height: 340px;
    border: 1px solid rgba(147, 197, 253, .20);
    border-radius: 50%;
    box-shadow: 0 0 0 36px rgba(147, 197, 253, .045), 0 0 0 84px rgba(147, 197, 253, .035);
    pointer-events: none;
  }
  .kb-head::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
    opacity: .32;
    background-image: radial-gradient(rgba(214, 235, 255, .18) 1px, transparent 1.1px);
    background-size: 18px 18px;
    -webkit-mask-image: linear-gradient(90deg, transparent 42%, #000 100%);
    mask-image: linear-gradient(90deg, transparent 42%, #000 100%);
  }
  .kb-head > div { position: relative; z-index: 2; }
  .kb-head > .kb-head-copy { flex: 1 1 360px; min-width: 0; }
  .kb-heading { display: flex; align-items: center; gap: 13px; }
  .kb-mark {
    display: flex; align-items: center; justify-content: center; flex: 0 0 auto;
    width: 44px; height: 44px; border-radius: 12px;
    border: 1px solid rgba(191, 219, 254, .25);
    background: rgba(255, 255, 255, .10);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, .22);
    color: #bfe1ff;
  }
  .kb-overline { margin-bottom: 5px; color: #8fc3f4; font-size: 10.5px; line-height: 1; font-weight: 700; letter-spacing: .18em; }
  .kb-head .kb-title { color: #f7fbff; font-size: 30px; line-height: 1.2; font-weight: 700; letter-spacing: -.02em; }
  .kb-head .kb-subtitle { max-width: 620px; margin: 10px 0 0 57px; color: rgba(233, 243, 255, .7); font-size: 14px; line-height: 1.65; opacity: 1; }
  .kb-head-right { flex: 0 1 auto; flex-wrap: wrap; justify-content: flex-start; gap: 8px; max-width: 100%; min-width: 0; padding: 8px 10px 8px 12px; border: 1px solid rgba(179, 216, 255, .25); border-radius: 14px; background: rgba(255, 255, 255, .075); box-shadow: inset 0 1px 0 rgba(255, 255, 255, .08); }
  .kb-head-right label { color: rgba(232, 243, 255, .62); font-size: 11px; font-weight: 500; }
  .kb-chip { border: 1px solid rgba(255, 255, 255, .14); border-radius: 8px; padding: 6px 10px; background: rgba(255, 255, 255, .09); color: #edf6ff; font-size: 12px; font-weight: 550; }
  .kb-open-browser { display: inline-flex; align-items: center; gap: 4px; border: 1px solid rgba(179, 216, 255, .32); border-radius: 8px; padding: 6px 10px; background: rgba(143, 195, 244, .12); color: #f4f9ff; font-size: 12px; font-weight: 550; line-height: inherit; text-decoration: none; white-space: nowrap; cursor: pointer; }
  .kb-open-browser:hover { background: rgba(143, 195, 244, .24); text-decoration: none; }
  .kb-open-browser:focus-visible { outline: 2px solid #93c5fd; outline-offset: 2px; }
  .kb-dot { width: 7px; height: 7px; box-shadow: 0 0 0 3px rgba(74, 222, 128, .16); }
  .kb-dot--off { box-shadow: 0 0 0 3px rgba(148, 163, 184, .16); }
  .kb-head-right .kb-input { height: 32px; border-color: rgba(255, 255, 255, .16); border-radius: 8px; background: rgba(255, 255, 255, .96); color: #15243a; color-scheme: light; font-size: 12.5px; }

  .kb-tabs { display: flex; width: 100%; max-width: none; gap: 4px; margin: -2px 0 20px; padding: 0 2px; border: 0; border-bottom: 1px solid var(--kb-line); border-radius: 0; background: transparent; }
  .kb-tab { flex: 0 0 auto; padding: 11px 15px 12px; border: 0; border-bottom: 2px solid transparent; border-radius: 0; background: transparent; font-size: 13.5px; line-height: 1.4; font-weight: 500; opacity: .57; }
  .kb-tab:hover { background: transparent; opacity: .92; }
  .kb-tab[aria-selected='true'] { border-bottom: 2px solid var(--kb-accent); background: transparent; box-shadow: none; color: var(--kb-accent); font-weight: 650; opacity: 1; }
  .kb-tab-count { border: 0; background: color-mix(in srgb, var(--kb-accent) 12%, transparent); color: var(--kb-accent); font-weight: 650; }

  .kb-stats { grid-template-columns: 1.28fr repeat(3, minmax(0, 1fr)); gap: 0; margin-bottom: 18px; border: 1px solid var(--kb-line); border-radius: 18px; overflow: hidden; background: color-mix(in srgb, currentColor 2.5%, transparent); }
  .kb-stats .kb-stat { display: block; min-height: 116px; padding: 18px 20px 16px; border: 0; border-left: 1px solid var(--kb-line); border-radius: 0; background: transparent; }
  .kb-stats .kb-stat:first-child { border-left: 0; background: linear-gradient(135deg, color-mix(in srgb, var(--kb-accent) 11%, transparent), transparent 80%); }
  .kb-stat::before { content: none; }
  .kb-stat-num { display: block; color: var(--kb-ink); font-size: 36px; line-height: 1; font-weight: 700; letter-spacing: -.04em; }
  .kb-stats .kb-stat:first-child .kb-stat-num { color: var(--kb-accent); font-size: 44px; }
  .kb-stat-label { display: block; margin-top: 9px; font-size: 12px; line-height: 1.4; font-weight: 600; letter-spacing: .02em; opacity: .66; }
  .kb-stat-hint { display: block; margin-top: 3px; font-size: 11.5px; line-height: 1.4; opacity: .44; }

  .kb-actionbar { gap: 10px; margin: 0 0 20px; padding: 0; border: 0; border-radius: 0; background: transparent; }
  .kb-btn { height: 36px; border-radius: 10px; border-color: var(--kb-line-strong); background: color-mix(in srgb, currentColor 1%, transparent); font-weight: 600; }
  .kb-btn:hover:not(:disabled) { background: var(--kb-soft-strong); }
  .kb-btn--primary { border-color: #1d4ac3; background: linear-gradient(135deg, #2b63e7, #2456d5); color: #fff; box-shadow: 0 7px 16px -8px rgba(30, 64, 175, .55); }
  .kb-btn--primary:hover:not(:disabled) { border-color: #1e40af; background: linear-gradient(135deg, #2355cc, #1e49c0); }
  .kb-btn--danger { color: #b42318; border-color: rgba(180, 35, 24, .28); }
  .kb-btn--danger:hover:not(:disabled) { background: rgba(220, 38, 38, .06); }
  .kb-btn--ghost { border-color: transparent; }

  .kb-section { padding: 22px 24px; border: 1px solid var(--kb-line); border-radius: 18px; background: color-mix(in srgb, currentColor 2%, transparent); }
  .kb-section-title { font-size: 15.5px; font-weight: 650; letter-spacing: -.01em; }
  .kb-empty { min-height: 150px; padding: 34px 24px; border-color: var(--kb-line-strong); border-radius: 14px; background: color-mix(in srgb, currentColor 1.5%, transparent); }
  .kb-empty--lead { min-height: 196px; }
  .kb-empty-mark { display: inline-flex; align-items: center; justify-content: center; width: 42px; height: 42px; margin-bottom: 12px; border: 1px solid var(--kb-line); border-radius: 12px; background: var(--kb-soft); color: var(--kb-accent); }
  .kb-empty-title { display: block; font-size: 16px; font-weight: 650; opacity: .9; }

  .kb-candidate-layout { grid-template-columns: 320px minmax(0, 1fr); gap: 22px; }
  .kb-list-pane { padding: 14px; border: 1px solid var(--kb-line); border-radius: 18px; background: color-mix(in srgb, currentColor 2.5%, transparent); }
  .kb-list-head { margin-bottom: 10px; }
  .kb-candidate-list { display: flex; flex-direction: column; gap: 4px; border: 0; border-radius: 10px; background: transparent; }
  .kb-candidate-row { border: 1px solid transparent; border-radius: 11px; padding: 12px 13px; background: transparent; }
  .kb-candidate-row:hover { border-color: var(--kb-line); background: var(--kb-soft-strong); }
  .kb-candidate-row[aria-current='true'] { border-color: color-mix(in srgb, var(--kb-accent) 36%, transparent); background: var(--dsw-alias-bg-base, #fff); box-shadow: 0 10px 24px -20px rgba(37, 99, 235, .45); }
  .kb-candidate-title { font-size: 13.5px; line-height: 1.45; font-weight: 600; }
  .kb-candidate-meta { opacity: .84; }
  .kb-candidate-sub { opacity: .58; }
  .kb-detail-pane { padding: 24px 26px; border: 1px solid var(--kb-line); border-radius: 18px; background: color-mix(in srgb, currentColor 1.5%, transparent); }
  .kb-detail-title { font-size: 22px; line-height: 1.35; letter-spacing: -.015em; }
  .kb-detail-pane > .kb-section { margin: 18px 0 0; padding: 18px 0 0; border: 0; border-top: 1px solid var(--kb-line); border-radius: 0; background: transparent; }
  .kb-detail-pane > .kb-section:first-of-type { margin-top: 14px; }
  .kb-detail-actions { margin: 14px 0 6px; }
  .kb-field-label { font-weight: 550; opacity: .54; }
  .kb-hint { font-size: 12.5px; opacity: .58; }

  .kb-settings-block { padding: 22px 24px; border: 1px solid var(--kb-line); border-radius: 18px; background: color-mix(in srgb, currentColor 2%, transparent); }
  .kb-settings-block > h3::before { content: ''; display: inline-block; width: 4px; height: 15px; margin-right: 9px; border-radius: 4px; vertical-align: -2px; background: var(--kb-accent); }
  .kb-form-grid { gap: 17px 20px; }
  .kb-form-item > label { font-size: 12.5px; font-weight: 600; opacity: .72; }
  .kb-input, .kb-select, .kb-textarea { border-color: var(--kb-line-strong); border-radius: 9px; background: color-mix(in srgb, currentColor 1%, transparent); }
  .kb-select {
    appearance: none;
    -webkit-appearance: none;
    -moz-appearance: none;
    min-height: 36px;
    padding: 0 34px 0 12px;
    line-height: 1.4;
    font-weight: 550;
    cursor: pointer;
    text-overflow: ellipsis;
    white-space: nowrap;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16'%3E%3Cpath d='m4 6 4 4 4-4' fill='none' stroke='%2364748b' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 11px center;
    background-size: 14px 14px;
  }
  .kb-select:hover:not(:disabled) { border-color: color-mix(in srgb, var(--kb-accent) 35%, var(--kb-line-strong)); background-color: var(--kb-soft-strong); }
  .kb-page .kb-select:focus-visible { outline: none; border-color: var(--kb-accent); box-shadow: 0 0 0 3px rgba(37, 99, 235, .14); }
  .kb-page .kb-select:disabled { opacity: .55; cursor: not-allowed; }
  .kb-select option { color: #1f2329; background: #fff; }
  .kb-list-head .kb-select { min-width: 104px; height: 36px; padding: 0 30px 0 12px; border-radius: 10px; background-position: right 10px center; }
  .kb-table-wrap { border-color: var(--kb-line); border-radius: 14px; }
  .kb-table th { padding: 11px 14px; background: var(--kb-soft); font-size: 11.5px; font-weight: 600; letter-spacing: .03em; opacity: .64; }
  .kb-table td { padding: 11px 14px; }
  .kb-table tbody tr:hover { background: var(--kb-soft); }
  .kb-quote { border-left-color: var(--kb-accent); }
  .kb-context-block { margin-top: 14px; padding: 14px 16px; border: 1px solid var(--kb-line); border-radius: 12px; background: var(--kb-soft); }
  .kb-context-block .kb-section-title { margin-bottom: 8px; font-size: 13px; }
  .kb-context-row { display: flex; align-items: flex-start; gap: 10px; padding: 8px 0; border-top: 1px solid var(--kb-line); }
  .kb-context-row:first-of-type { border-top: 0; padding-top: 0; }
  .kb-context-status { flex: 0 0 auto; border-radius: 999px; padding: 1px 8px; font-size: 11px; line-height: 19px; white-space: nowrap; }
  .kb-context-status--ok { color: #15803d; background: rgba(22,163,74,.11); }
  .kb-context-status--open { color: #b45309; background: rgba(245,158,11,.14); }
  .kb-context-copy { min-width: 0; line-height: 1.55; }
  .kb-source-role { display: inline-block; border-radius: 999px; padding: 0 6px; background: var(--kb-soft-strong); font-size: 11px; line-height: 18px; }
  .kb-link-button { border: 0; padding: 0; background: transparent; cursor: pointer; font: inherit; text-align: left; text-decoration: underline; text-underline-offset: 2px; }
  .kb-entry-detail { margin-top: 2px; }
  .kb-history-item { border-top: 1px solid var(--kb-line); padding: 10px 0; }
  .kb-history-item:first-of-type { border-top: 0; }
  .kb-history-item > summary { cursor: pointer; font-size: 12px; }

  .kb-md-editor { border: 1px solid var(--kb-line-strong); border-radius: 12px; overflow: hidden; background: color-mix(in srgb, currentColor 1%, transparent); }
  .kb-md-top { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 7px 10px; border-bottom: 1px solid var(--kb-line); background: var(--kb-soft); }
  .kb-md-tabs { display: inline-flex; align-items: center; gap: 3px; padding: 2px; border-radius: 8px; background: color-mix(in srgb, currentColor 5%, transparent); }
  .kb-md-tab { border: 0; border-radius: 6px; padding: 5px 10px; color: inherit; background: transparent; font: inherit; font-size: 12px; font-weight: 600; opacity: .62; cursor: pointer; }
  .kb-md-tab--active { background: var(--kb-soft-strong); opacity: 1; }
  .kb-md-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 7px 10px; border-bottom: 1px solid var(--kb-line); }
  .kb-md-tool { border: 1px solid var(--kb-line); border-radius: 6px; padding: 3px 8px; color: inherit; background: transparent; font: inherit; font-size: 12px; line-height: 1.5; cursor: pointer; }
  .kb-md-tool:hover { background: var(--kb-soft-strong); border-color: var(--kb-line-strong); }
  .kb-md-editor .kb-md-textarea { display: block; width: 100%; min-height: 340px; border: 0; border-radius: 0; padding: 13px 15px; background: transparent; color: inherit; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12.5px; line-height: 1.7; resize: vertical; outline: none; }
  .kb-md-editor .kb-md-textarea:focus-visible { box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--kb-accent) 35%, transparent); }
  .kb-md-preview { min-height: 340px; padding: 16px 18px; line-height: 1.75; overflow-wrap: anywhere; }
  .kb-md-preview h1, .kb-md-preview h2, .kb-md-preview h3, .kb-md-preview h4 { margin: 0.9em 0 0.35em; line-height: 1.35; }
  .kb-md-preview h1 { font-size: 22px; }
  .kb-md-preview h2 { font-size: 18px; }
  .kb-md-preview h3, .kb-md-preview h4 { font-size: 15px; }
  .kb-md-preview > :first-child { margin-top: 0; }
  .kb-md-preview > :last-child { margin-bottom: 0; }
  .kb-md-preview p { margin: 0 0 .8em; }
  .kb-md-preview ul, .kb-md-preview ol { margin: .3em 0 .8em; padding-left: 1.55em; }
  .kb-md-preview blockquote { margin: .6em 0; padding: 4px 0 4px 12px; border-left: 3px solid var(--kb-accent); color: color-mix(in srgb, currentColor 72%, transparent); }
  .kb-md-preview hr { border: 0; border-top: 1px solid var(--kb-line); margin: 1em 0; }
  .kb-md-preview .kb-md-code { margin: .6em 0; padding: 12px 14px; border-radius: 8px; background: color-mix(in srgb, currentColor 5%, transparent); overflow-x: auto; font-size: 12px; line-height: 1.6; }
  .kb-md-preview .kb-md-inline-code { border-radius: 4px; padding: 1px 5px; background: color-mix(in srgb, currentColor 6%, transparent); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: .92em; }
  .kb-md-preview a { color: var(--kb-accent); text-decoration: underline; text-underline-offset: 2px; }
  .kb-danger-zone { border: 1px solid color-mix(in srgb, #dc2626 38%, var(--kb-line)); border-radius: 12px; background: color-mix(in srgb, #dc2626 4%, transparent); }
  .kb-danger-zone .kb-section-title { color: #b91c1c; }
  .kb-danger-zone p { margin: 5px 0 10px; }

  /* Candidate approval: keep the page itself fixed; the list and detail cards scroll independently. */
  .kb-page--fit { display: flex; flex-direction: column; overflow-y: hidden; padding-bottom: 18px; }
  .kb-page--fit > .kb-head, .kb-page--fit > .kb-tabs { flex: 0 0 auto; }
  .kb-page--fit .kb-candidate-layout { flex: 1 1 auto; min-height: 0; align-items: stretch; grid-template-rows: minmax(0, 1fr); }
  .kb-page--fit .kb-list-pane { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
  .kb-page--fit .kb-list-head { flex: 0 0 auto; }
  .kb-page--fit .kb-candidate-list { flex: 1 1 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, currentColor 22%, transparent) transparent; }
  .kb-page--fit .kb-candidate-list::-webkit-scrollbar, .kb-page--fit .kb-detail-pane::-webkit-scrollbar { width: 8px; }
  .kb-page--fit .kb-candidate-list::-webkit-scrollbar-thumb, .kb-page--fit .kb-detail-pane::-webkit-scrollbar-thumb { background: color-mix(in srgb, currentColor 20%, transparent); border-radius: 999px; }
  .kb-page--fit .kb-detail-pane { min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-gutter: stable; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, currentColor 22%, transparent) transparent; }
  .kb-tab-pane { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
  .kb-tab-pane--scroll { max-height: calc(100vh - 300px); overflow-y: auto; overscroll-behavior: contain; padding: 20px 22px; border: 1px solid var(--kb-line); border-radius: 16px; background: var(--kb-soft); scrollbar-gutter: stable; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, currentColor 22%, transparent) transparent; }
  .kb-tab-pane--scroll::-webkit-scrollbar { width: 8px; }
  .kb-tab-pane--scroll::-webkit-scrollbar-thumb { background: color-mix(in srgb, currentColor 20%, transparent); border-radius: 999px; }

  @media (max-width: 980px) {
    .kb-candidate-layout { grid-template-columns: 1fr; }
    .kb-page--fit .kb-candidate-layout { grid-template-rows: minmax(180px, 32vh) minmax(0, 1fr); }
    .kb-detail-pane { padding: 20px; }
  }
  @media (max-width: 760px) {
    .kb-page { padding: 18px 14px 44px; }
    .kb-head { display: block; padding: 22px 20px 24px; border-radius: 18px; }
    .kb-head .kb-title { font-size: 26px; }
    .kb-head .kb-subtitle { margin-left: 0; }
    .kb-head-right { justify-content: flex-start; flex-wrap: wrap; width: 100%; margin-top: 14px; border-radius: 12px; }
    .kb-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .kb-stats .kb-stat { min-height: 104px; }
    .kb-stats .kb-stat:nth-child(3) { border-left: 0; border-top: 1px solid var(--kb-line); }
    .kb-stats .kb-stat:nth-child(4) { border-top: 1px solid var(--kb-line); }
    .kb-list-pane, .kb-detail-pane { padding: 16px; }
    .kb-section { padding: 16px; }
    .kb-detail-pane > .kb-section { padding: 16px 0 0; }
    .kb-settings-block { padding: 18px 16px; }
  }
  @media (max-width: 980px) and (min-width: 761px) {
    .kb-head { display: block; }
    .kb-head .kb-subtitle { margin-left: 0; }
    .kb-head-right { justify-content: flex-start; flex-wrap: wrap; width: fit-content; max-width: 100%; margin-top: 14px; border-radius: 12px; }
  }
`

    function ensureStyles() {
      const styleId = 'dsh-knowledge-base-client-styles'
      if (document.getElementById(styleId)) return
      const style = document.createElement('style')
      style.id = styleId
      style.textContent = CSS
      document.head.appendChild(style)
    }

    function errorMessage(error) {
      if (!error) return '操作失败，请重试。'
      return String(error.message || error)
    }

    function toText(value, max = 160) {
      const text = typeof value === 'string' ? value : JSON.stringify(value)
      const normalized = String(text || '').replace(/\s+/g, ' ').trim()
      return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized
    }

    function fmtTime(value) {
      if (!value) return '—'
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value)
      return date.toLocaleString('zh-CN', { hour12: false })
    }

    function errValue(error) {
      if (!error) return ''
      if (typeof error === 'string') return error
      return error.message || error.code || JSON.stringify(error)
    }

    async function callApi(action, payload) {
      const response = await fetch(API_BASE, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'content-type': 'application/json', [API_HEADER]: '1' },
        body: JSON.stringify({ ...(payload || {}), action }),
      })
      const text = await response.text()
      let body
      try {
        body = JSON.parse(text)
      } catch {
        throw new Error(`知识库接口返回了无效响应（HTTP ${response.status}）`)
      }
      if (!response.ok || !body || body.ok !== true) {
        const detail = body && body.error ? body.error : {}
        const error = new Error(detail.message || `请求失败（HTTP ${response.status}）`)
        error.code = detail.code || 'REQUEST_FAILED'
        error.details = detail.details
        throw error
      }
      return body.data
    }

    function Button(props) {
      const variant = props.variant || 'default'
      const className = ['kb-btn', variant !== 'default' ? `kb-btn--${variant}` : '', props.small ? 'kb-btn--sm' : '', props.className || '']
        .filter(Boolean).join(' ')
      return h('button', {
        type: 'button', className, onClick: props.onClick, disabled: props.disabled, title: props.title,
      }, props.children)
    }

    function Pill(props) {
      return h('span', { className: `kb-pill kb-pill--${props.tone || 'muted'}` }, props.children)
    }

    function StatusPill({ status }) {
      const meta = STATUS_META[status] || [status, 'muted']
      return h(Pill, { tone: meta[1] }, meta[0])
    }

    function CategoryTag({ category }) {
      return h('span', { className: 'kb-small kb-muted' }, CATEGORY_LABELS[category] || category || '未分类')
    }

    function Notice({ type, children }) {
      if (!children) return null
      return h('div', { className: `kb-notice kb-notice--${type === 'error' ? 'err' : 'ok'}`, role: type === 'error' ? 'alert' : 'status' }, children)
    }

    function Stat(props) {
      return h('div', { className: 'kb-stat' },
        h('span', { className: 'kb-stat-num' }, String(props.value ?? 0)),
        h('span', { className: 'kb-stat-label' }, props.label),
        props.hint ? h('span', { className: 'kb-stat-hint' }, props.hint) : null)
    }

    function SourceList({ sources }) {
      if (!Array.isArray(sources) || !sources.length) return h('div', { className: 'kb-muted' }, '没有来源引用。')
      return h('ol', { className: 'kb-source-list' }, sources.map((source, index) =>
        h('li', { key: index, className: 'kb-source-item' },
          h('div', { className: 'kb-source-head' },
            source.message_role ? h('span', { className: 'kb-source-role' }, ROLE_LABELS[source.message_role] || source.message_role) : null,
            source.message_role ? ' · ' : '',
            h('span', { className: 'kb-mono' }, source.session_id || '—'),
            ' · ',
            h('span', { className: 'kb-mono' }, source.message_id || '—'),
            ' · ',
            h('span', null, fmtTime(source.message_time)),
            source.turn !== undefined ? ` · 轮次 ${source.turn}${source.step !== undefined ? ` / 步骤 ${source.step}` : ''}` : ''),
          h('blockquote', { className: 'kb-quote' }, source.quote || ''))))
    }

    function DiffView({ lines, limit }) {
      const list = Array.isArray(lines) ? lines.slice(0, limit || 200) : []
      if (!list.length) return h('div', { className: 'kb-muted kb-small' }, '没有行级差异。')
      return h('pre', { className: 'kb-diff' }, list.map((line, index) =>
        h('span', { key: index, className: `kb-diff-line ${line.type === 'add' ? 'kb-diff-add' : line.type === 'del' || line.type === 'remove' ? 'kb-diff-del' : ''}` },
          (line.type === 'add' ? '+ ' : line.type === 'del' || line.type === 'remove' ? '- ' : '  ') + (line.text || ''))))
    }

    function renderInlineMarkdown(text) {
      const source = String(text || '')
      const parts = source.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g)
      return parts.map((part, index) => {
        if (!part) return null
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          return h('strong', { key: index }, part.slice(2, -2))
        }
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
          return h('code', { key: index, className: 'kb-md-inline-code' }, part.slice(1, -1))
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
          return h('em', { key: index }, part.slice(1, -1))
        }
        const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/)
        if (link) {
          const url = link[2].trim()
          if (/^(https?:|mailto:|#|\/)/i.test(url)) {
            return h('a', { key: index, href: url, target: '_blank', rel: 'noreferrer' }, link[1])
          }
          return h('span', { key: index }, part)
        }
        return part
      }).filter(Boolean)
    }

    function renderMarkdownBlocks(text) {
      const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n')
      const blocks = []
      let i = 0
      let key = 0
      const isBlockStart = (line) => /^\s{0,3}(#{1,4}\s|>|[-*+]\s|\d+\.\s|```|---+\s*$)/.test(line)
      while (i < lines.length) {
        const line = lines[i]
        if (!line.trim()) { i += 1; continue }
        if (/^\s{0,3}```/.test(line)) {
          const language = line.trim().slice(3).trim()
          const code = []
          i += 1
          while (i < lines.length && !/^\s{0,3}```/.test(lines[i])) { code.push(lines[i]); i += 1 }
          if (i < lines.length) i += 1
          blocks.push(h('pre', { key: key++, className: 'kb-md-code' }, h('code', null, code.join('\n'))))
          if (language) blocks[blocks.length - 1] = h('pre', { key: blocks[blocks.length - 1].key, className: 'kb-md-code', 'data-language': language }, h('code', null, code.join('\n')))
          continue
        }
        const heading = line.match(/^(#{1,4})\s+(.*)$/)
        if (heading) {
          blocks.push(h(`h${heading[1].length}`, { key: key++ }, renderInlineMarkdown(heading[2])))
          i += 1
          continue
        }
        if (/^\s{0,3}[-*+]\s+/.test(line)) {
          const items = []
          while (i < lines.length && /^\s{0,3}[-*+]\s+/.test(lines[i])) {
            items.push(h('li', { key: key++ }, renderInlineMarkdown(lines[i].replace(/^\s{0,3}[-*+]\s+/, ''))))
            i += 1
          }
          blocks.push(h('ul', { key: key++ }, items))
          continue
        }
        if (/^\s{0,3}\d+\.\s+/.test(line)) {
          const items = []
          while (i < lines.length && /^\s{0,3}\d+\.\s+/.test(lines[i])) {
            items.push(h('li', { key: key++ }, renderInlineMarkdown(lines[i].replace(/^\s{0,3}\d+\.\s+/, ''))))
            i += 1
          }
          blocks.push(h('ol', { key: key++ }, items))
          continue
        }
        if (/^\s{0,3}>/.test(line)) {
          const quote = []
          while (i < lines.length && /^\s{0,3}>/.test(lines[i])) {
            quote.push(lines[i].replace(/^\s{0,3}>\s?/, ''))
            i += 1
          }
          blocks.push(h('blockquote', { key: key++ }, renderInlineMarkdown(quote.join(' '))))
          continue
        }
        if (/^\s{0,3}---+?\s*$/.test(line)) {
          blocks.push(h('hr', { key: key++ }))
          i += 1
          continue
        }
        const paragraph = []
        while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) { paragraph.push(lines[i].trim()); i += 1 }
        blocks.push(h('p', { key: key++ }, renderInlineMarkdown(paragraph.join(' '))))
      }
      return blocks
    }

    function MarkdownEditor({ value, onChange, maxLength = 12000 }) {
      const [mode, setMode] = useState('edit')
      const textareaRef = useRef(null)
      const text = String(value || '')
      const preview = useMemo(() => renderMarkdownBlocks(text), [text])

      const wrap = (before, after, placeholder) => {
        const element = textareaRef.current
        const source = String(value || '')
        const start = element && Number.isInteger(element.selectionStart) ? element.selectionStart : source.length
        const end = element && Number.isInteger(element.selectionEnd) ? element.selectionEnd : source.length
        const chosen = source.slice(start, end) || placeholder
        onChange(source.slice(0, start) + before + chosen + after + source.slice(end))
        setTimeout(() => {
          const target = textareaRef.current
          if (!target) return
          target.focus()
          target.setSelectionRange(start + before.length, start + before.length + chosen.length)
        }, 0)
      }

      const prefixLines = (prefix) => {
        const element = textareaRef.current
        const source = String(value || '')
        const rawStart = element && Number.isInteger(element.selectionStart) ? element.selectionStart : source.length
        const rawEnd = element && Number.isInteger(element.selectionEnd) ? element.selectionEnd : rawStart
        const lineStart = source.lastIndexOf('\n', Math.max(0, rawStart - 1)) + 1
        const nextNewline = source.indexOf('\n', rawEnd)
        const lineEnd = nextNewline === -1 ? source.length : nextNewline
        const chosen = source.slice(lineStart, lineEnd) || ''
        const changed = chosen.split('\n').map((line) => `${prefix}${line}`).join('\n')
        onChange(source.slice(0, lineStart) + changed + source.slice(lineEnd))
        setTimeout(() => { if (textareaRef.current) textareaRef.current.focus() }, 0)
      }

      const tools = [
        ['B', '加粗（**文字**）', () => wrap('**', '**', '加粗文字')],
        ['I', '斜体（*文字*）', () => wrap('*', '*', '斜体文字')],
        ['H2', '二级标题（## 标题）', () => prefixLines('## ')],
        ['列表', '无序列表（- 条目）', () => prefixLines('- ')],
        ['编号', '有序列表（1. 条目）', () => prefixLines('1. ')],
        ['引用', '引用（> 文字）', () => prefixLines('> ')],
        ['代码', '行内代码（`code`）', () => wrap('`', '`', 'code')],
        ['代码块', '代码块（```）', () => wrap('```\n', '\n```', '在此输入代码')],
        ['链接', '链接（[文字](https://…)）', () => wrap('[', '](https://example.com)', '链接文字')],
      ]

      return h('div', { className: 'kb-md-editor' },
        h('div', { className: 'kb-md-top' },
          h('div', { className: 'kb-md-tabs', role: 'tablist', 'aria-label': '正文编辑模式' },
            h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'edit', className: `kb-md-tab ${mode === 'edit' ? 'kb-md-tab--active' : ''}`, onClick: () => setMode('edit') }, 'Markdown 编辑'),
            h('button', { type: 'button', role: 'tab', 'aria-selected': mode === 'preview', className: `kb-md-tab ${mode === 'preview' ? 'kb-md-tab--active' : ''}`, onClick: () => setMode('preview') }, '预览')),
          h('span', { className: 'kb-small kb-muted' }, `${text.length} / ${maxLength} 字`)),
        mode === 'edit'
          ? h('div', null,
              h('div', { className: 'kb-md-toolbar', role: 'toolbar', 'aria-label': 'Markdown 格式工具' },
                tools.map(([label, title, action]) => h('button', { key: label, type: 'button', className: 'kb-md-tool', title, onClick: action }, label))),
              h('textarea', {
                ref: textareaRef, className: 'kb-textarea kb-md-textarea', rows: 18, value: text, placeholder: '在这里写 Markdown 正文…',
                'aria-label': 'Markdown 正文', spellCheck: false, onChange: (e) => onChange(e.target.value),
              }))
          : h('div', { className: 'kb-md-preview kb-md-render', 'aria-label': 'Markdown 预览' },
              preview.length ? preview : h('div', { className: 'kb-muted' }, '还没有正文可预览。')),
      )
    }

    function TodayView({ snap, busy, runAction, onOpenCandidate, onOpenCandidates }) {
      const dayCandidates = (snap.candidates || []).filter((candidate) => candidate.day === snap.day)
      const pending = dayCandidates.filter((candidate) => ACTIVE_STATUSES.includes(candidate.status)).length
      const completed = dayCandidates.filter((candidate) => ['written', 'merged'].includes(candidate.status)).length
      const rejected = dayCandidates.filter((candidate) => ['rejected', 'ignored'].includes(candidate.status)).length
      const latest = snap.latestBatch
      const latestCandidates = latest
        ? (latest.candidate_ids || []).map((id) => (snap.candidates || []).find((candidate) => candidate.candidate_id === id)).filter(Boolean)
        : []
      const hasConnection = Boolean(snap.connection)
      const llmAvailable = Boolean(snap.llm && snap.llm.available)
      const context = latest && latest.context_counts ? latest.context_counts : null

      const generate = () => {
        void runAction('generate_summary', { day: snap.day }, (data) => {
          if (data && data.empty) return data.message || '没有找到当日可汇总的对话。'
          const n = (data && data.candidates && data.candidates.length) || 0
          return n ? `汇总完成：新增 ${n} 条候选，等待你确认。` : '汇总完成：本次没有新增候选。'
        })
      }
      const refresh = () => void runAction('refresh_index', {}, (data) => `知识库索引已刷新：${((data && data.items) || []).length} 条。`)

      return h('div', null,
        h('div', { className: 'kb-stats' },
          h(Stat, { value: pending, label: '待处理候选', hint: '等待逐条确认' }),
          h(Stat, { value: completed, label: '今日已入库', hint: '已审批并写入' }),
          h(Stat, { value: rejected, label: '今日已拒绝 / 忽略', hint: '未采纳' }),
          h(Stat, { value: latest ? latest.message_count : 0, label: '最近批次消息数', hint: '对话消息' })),
        snap.metrics ? h('div', { className: 'kb-small kb-muted', style: { marginBottom: '10px' } },
          `反馈：通过 ${snap.metrics.approved || 0} · 拒绝 ${snap.metrics.rejected || 0} · 忽略 ${snap.metrics.ignored || 0} · 人工修订 ${snap.metrics.edited || 0} · 合并建议 ${snap.metrics.mergeSuggested || 0} / 已采纳 ${snap.metrics.mergeConfirmed || 0}`) : null,
        h('div', { className: 'kb-inline kb-actionbar' },
          h(Button, { variant: 'primary', disabled: Boolean(busy) || !hasConnection, onClick: generate },
            busy === 'generate_summary' ? '正在汇总…' : '生成今日汇总'),
          h(Button, { disabled: Boolean(busy) || !hasConnection, onClick: refresh }, busy === 'refresh_index' ? '刷新中…' : '刷新知识索引'),
          !hasConnection ? h('span', { className: 'kb-small kb-muted' }, '请先在「设置」中连接 GitHub 仓库或本地目录。') :
            !llmAvailable ? h('span', { className: 'kb-small' }, '当前没有可用的模型提供方，请在 DSH 中配置。') : null),
        latest
          ? h('section', { className: 'kb-section' },
            h('div', { className: 'kb-inline', style: { justifyContent: 'space-between' } },
              h('h3', { className: 'kb-section-title' }, `最近批次 · 第 ${latest.revision || 1} 版`),
            h('span', { className: 'kb-small kb-muted' }, `批次 ${latest.batch_id || ''} · ${fmtTime(latest.created_at)}`)),
            h('p', { className: 'kb-summary-text' }, latest.summary || '（本批次没有摘要）'),
            context
              ? h('p', { className: 'kb-hint' }, `会话 ${context.sessions || 0} 个 · 用户 ${context.user_messages || 0} 条 / 助手 ${context.assistant_messages || 0} 条 / 工具 ${context.tool_events || 0} 条 · 纳入 ${context.included || 0} 条 · 省略 ${context.omitted || 0} 条 · 截断 ${context.truncated || 0} 条 · 候选 ${latestCandidates.length} 条 · 跳过重复 ${latest.skipped_existing || 0} 条`)
              : h('p', { className: 'kb-hint' }, `会话 ${latest.session_count || 0} 个 · 消息 ${latest.message_count || 0} 条 · 候选 ${latestCandidates.length} 条 · 跳过重复 ${latest.skipped_existing || 0} 条`),
            Array.isArray(latest.dialogue_overview) && latest.dialogue_overview.length
              ? h('div', { className: 'kb-context-block' },
                  h('h4', { className: 'kb-section-title' }, '对话主题与结论'),
                  latest.dialogue_overview.map((item, index) => h('div', { key: index, className: 'kb-context-row' },
                    h('span', { className: `kb-context-status kb-context-status--${item.status === 'answered' ? 'ok' : 'open'}` }, item.status === 'answered' ? '已解决' : '未解决'),
                    h('div', { className: 'kb-context-copy' },
                      h('strong', null, item.title || ''),
                      item.conclusion ? h('div', null, item.conclusion) : null))))
              : null,
            Array.isArray(latest.open_questions) && latest.open_questions.length
              ? h('div', { className: 'kb-context-block' },
                  h('h4', { className: 'kb-section-title' }, '未解决的问题'),
                  h('ul', { className: 'kb-warning-list' }, latest.open_questions.map((item, index) => h('li', { key: index }, toText(item, 300)))))
              : null,
            Array.isArray(latest.issues) && latest.issues.length
              ? h('ul', { className: 'kb-warning-list' }, latest.issues.map((issue, index) => h('li', { key: index }, toText(issue, 240))))
              : null,
            Array.isArray(latest.warnings) && latest.warnings.length
              ? h('ul', { className: 'kb-warning-list' }, latest.warnings.map((issue, index) => h('li', { key: index }, toText(issue, 240))))
              : null,
            h('div', { className: 'kb-candidate-list', style: { marginTop: '12px' } },
              latestCandidates.length
                ? latestCandidates.map((candidate) => h('button', {
                    type: 'button', key: candidate.candidate_id, className: 'kb-candidate-row', onClick: () => onOpenCandidate(candidate.candidate_id),
                  },
                  h('span', { className: 'kb-candidate-title' }, candidate.title),
                  h('span', { className: 'kb-candidate-meta' }, h(StatusPill, { status: candidate.status }), h(CategoryTag, { category: candidate.category }), candidate.similarity && candidate.similarity.hits && candidate.similarity.hits.length ? h('span', { className: 'kb-pill kb-pill--warn' }, `相似 ${candidate.similarity.hits.length}`) : null, h('span', null, `${(candidate.sources || []).length} 条来源`)),
                  h('span', { className: 'kb-candidate-sub' }, candidate.summary)))
                : h('div', { className: 'kb-empty' }, '这一批没有新增候选。')))
          : h('section', { className: 'kb-section' },
            h('h3', { className: 'kb-section-title' }, `${snap.day} 的汇总`),
            h('div', { className: 'kb-empty kb-empty--lead' },
              h('span', { className: 'kb-empty-mark' }, h(KnowledgeBaseIcon, { size: 22 })),
              h('strong', { className: 'kb-empty-title' }, '今天还没有汇总'),
              h('div', null, '点击「生成今日汇总」，系统会读取当天普通用户对话并提炼候选。'),
              h('div', { className: 'kb-hint' }, '模型生成的内容不会自动写入知识库，必须由你逐条确认。'))),
        pending > 0
          ? h('div', { style: { marginTop: '14px' } }, h(Button, { onClick: onOpenCandidates }, `查看 ${pending} 条待处理候选 →`))
          : null)
    }

    function CandidateDetail({ candidate, busy, runAction, position, total }) {
      const [editing, setEditing] = useState(false)
      const [rejectReason, setRejectReason] = useState('')
      const [form, setForm] = useState({ title: candidate.title || '', summary: candidate.summary || '', category: candidate.category || 'unclassified', body: candidate.body || '' })

      useEffect(() => {
        setEditing(false)
        setRejectReason('')
        setForm({ title: candidate.title || '', summary: candidate.summary || '', category: candidate.category || 'unclassified', body: candidate.body || '' })
      }, [candidate.candidate_id, candidate.updated_at])

      const hasBlockingIssue = candidate.status === 'merge_pending' || candidate.status === 'conflict' || candidate.status === 'write_failed'
      const isActive = ACTIVE_STATUSES.includes(candidate.status)
      const isDone = candidate.status === 'written' || candidate.status === 'merged'
      const proposal = candidate.merge_proposal
      const similarity = candidate.similarity || null
      const similarityHits = similarity && Array.isArray(similarity.hits) ? similarity.hits : []

      const call = (action, extra, message) => runAction(action, { candidate_id: candidate.candidate_id, ...(extra || {}) }, message)

      const approve = () => void call('approve_candidate', {}, (data) => {
        if (!data) return ''
        if (data.outcome === 'merge_pending') return '发现相似内容，已生成合并建议。请在下方核对差异后确认。'
        if (data.outcome === 'conflict') return '发现相似内容，但合并建议没有通过校验，已转为冲突。可选择按新条目保存或拒绝。'
        if (data.outcome === 'written') return '已确认并写入知识库。'
        if (data.outcome === 'write_failed') return '写入失败，请查看错误后重试。'
        return '已处理。'
      })
      const reject = () => {
        if (window.confirm('确认拒绝这条候选？拒绝后不会写入知识库。')) void call('reject_candidate', { reason: rejectReason }, '已拒绝该候选。')
      }
      const ignore = () => {
        if (window.confirm('确认忽略这条候选？')) void call('ignore_candidate', {}, '已忽略该候选。')
      }
      const confirmMerge = () => void call('confirm_merge', {}, (data) => data && data.outcome === 'merged' ? '合并已确认，并已写入知识库。' : '已处理，请查看状态。')
      const asNew = () => void call('approve_as_new', {}, (data) => data && data.outcome === 'written' ? '已按新条目写入知识库。' : '已处理，请查看状态。')
      const retry = () => void call('retry_write', {}, (data) => data && data.outcome === 'written' ? '重试成功，已写入知识库。' : '已处理，请查看状态。')
      const addProfileDraft = () => void call('developer_profile_draft_create', {}, (data) => data && data.draft ? `已创建画像草稿：${data.draft.title}。请到「用户画像」页确认。` : '已创建画像草稿。')

      const saveEdit = () => void (async () => {
        const result = await call('edit_candidate', { ...form }, '修改已保存，候选回到待审批。')
        if (result) setEditing(false)
      })()

      const topActions = []
      if (!editing) {
        if (candidate.status !== 'deleted') topActions.push(h(Button, { key: 'profile-draft', disabled: Boolean(busy), onClick: addProfileDraft }, busy === 'developer_profile_draft_create' ? '生成草稿中…' : '沉淀为长期画像'))
        if (candidate.status === 'pending_review') {
          topActions.push(h(Button, { key: 'approve', variant: 'primary', disabled: Boolean(busy), onClick: approve }, busy === 'approve_candidate' ? '处理中…' : '同意并写入知识库'))
          topActions.push(h(Button, { key: 'edit', onClick: () => setEditing(true), disabled: Boolean(busy) }, '编辑'))
          topActions.push(h(Button, { key: 'ignore', variant: 'ghost', disabled: Boolean(busy), onClick: ignore }, '忽略'))
          topActions.push(h(Button, { key: 'reject', variant: 'danger', disabled: Boolean(busy), onClick: reject }, '拒绝'))
        } else if (candidate.status === 'merge_pending') {
          topActions.push(h(Button, { key: 'merge', variant: 'primary', disabled: Boolean(busy), onClick: confirmMerge }, busy === 'confirm_merge' ? '写入中…' : '确认合并并入库'))
          topActions.push(h(Button, { key: 'new', disabled: Boolean(busy), onClick: asNew }, '按新条目保存'))
          topActions.push(h(Button, { key: 'edit', onClick: () => setEditing(true), disabled: Boolean(busy) }, '编辑'))
          topActions.push(h(Button, { key: 'reject', variant: 'danger', disabled: Boolean(busy), onClick: reject }, '拒绝'))
        } else if (candidate.status === 'conflict' || candidate.status === 'write_failed') {
          if (candidate.status === 'write_failed') topActions.push(h(Button, { key: 'retry', variant: 'primary', disabled: Boolean(busy), onClick: retry }, busy === 'retry_write' ? '重试中…' : '重试写入'))
          topActions.push(h(Button, { key: 'new', variant: candidate.status === 'conflict' ? 'primary' : 'default', disabled: Boolean(busy), onClick: asNew }, '按新条目保存'))
          topActions.push(h(Button, { key: 'edit', onClick: () => setEditing(true), disabled: Boolean(busy) }, '编辑'))
          topActions.push(h(Button, { key: 'reject', variant: 'danger', disabled: Boolean(busy), onClick: reject }, '拒绝'))
        } else if (candidate.status === 'write_pending') {
          topActions.push(h(Button, { key: 'retry', disabled: Boolean(busy), onClick: retry }, '检查 / 重试写入'))
        }
      }

      return h('div', { className: 'kb-detail-pane' },
        h('div', { className: 'kb-detail-head' },
          h('div', null,
            h('h3', { className: 'kb-detail-title' }, candidate.title),
            h('div', { className: 'kb-detail-id kb-small' }, `候选 ${candidate.candidate_id} · ${candidate.day} · 第 ${candidate.revision || 1} 版${position ? ` · 当前 ${position}/${total}` : ''}`)),
          h(StatusPill, { status: candidate.status })),

        editing ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, '编辑候选'),
          h('div', { className: 'kb-form-item' }, h('label', null, '标题（1–60 字）'), h('input', { className: 'kb-input', value: form.title, onChange: (e) => setForm({ ...form, title: e.target.value }) })),
          h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '分类'), h('select', { className: 'kb-select', value: form.category, onChange: (e) => setForm({ ...form, category: e.target.value }) },
            h('option', { value: 'personal' }, '个人'), h('option', { value: 'procedure' }, '流程'), h('option', { value: 'wiki' }, '知识'), h('option', { value: 'unclassified' }, '未分类'))),
          h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '摘要（1–120 字）'), h('input', { className: 'kb-input', value: form.summary, onChange: (e) => setForm({ ...form, summary: e.target.value }) })),
          h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '正文（1–12000 字）'), h('textarea', { className: 'kb-textarea', rows: 12, value: form.body, onChange: (e) => setForm({ ...form, body: e.target.value }) })),
          h('div', { className: 'kb-inline', style: { marginTop: '10px' } },
            h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: saveEdit }, busy === 'edit_candidate' ? '保存中…' : '保存修改'),
            h(Button, { disabled: Boolean(busy), onClick: () => setEditing(false) }, '取消编辑')),
          h('p', { className: 'kb-hint' }, '保存修改后候选会回到「待审批」，需要重新确认并再次进行相似性检查。'))
          : null,

        !editing && isActive ? h('div', { className: 'kb-form-item', style: { marginTop: '10px' } },
          h('label', null, '拒绝原因（可选，用于改进汇总）'),
          h('input', { className: 'kb-input', placeholder: '例如：不准确、太琐碎、已有知识', value: rejectReason, onChange: (e) => setRejectReason(e.target.value) })) : null,
        !editing && topActions.length ? h('div', { className: 'kb-detail-actions' }, topActions) : null,

        candidate.status === 'merge_pending' ? h('div', { className: 'kb-notice kb-notice--ok', style: { marginTop: '10px' } }, '检测到相似内容。请核对合并差异后确认，确认前不会写入知识库。') : null,
        candidate.conflict_reason ? h('div', { className: 'kb-notice kb-notice--err', style: { marginTop: '10px' } }, candidate.conflict_reason) : null,
        candidate.status === 'write_failed' && candidate.write_error ? h('div', { className: 'kb-notice kb-notice--err', style: { marginTop: '10px' } }, `写入失败：${errValue(candidate.write_error)}`) : null,
        candidate.status === 'deleted' ? h('div', { className: 'kb-notice', style: { marginTop: '10px' } }, '这个知识条目已删除。重新生成该日汇总后，会按最新知识库重新检查并生成候选。') : null,

        h('div', { className: 'kb-section' },
          h('div', { className: 'kb-field-grid' },
            h('div', { className: 'kb-field-label' }, '分类'), h('div', { className: 'kb-field-value' }, h(CategoryTag, { category: candidate.category })),
            h('div', { className: 'kb-field-label' }, '摘要'), h('div', { className: 'kb-field-value' }, candidate.summary),
            h('div', { className: 'kb-field-label' }, '正文'), h('pre', { className: 'kb-block-text kb-field-value' }, candidate.body))),

        h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, `来源引用（${(candidate.sources || []).length}）`),
          h(SourceList, { sources: candidate.sources })),

        similarityHits.length ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, `知识库已有相似内容（${similarityHits.length}）`),
          h('p', { className: 'kb-hint' }, '本次汇总已对照现有知识库标记。点击「同意并写入知识库」后会生成合并建议，确认后更新对应条目。'),
          similarityHits.map((hit, index) => h('div', { key: `${hit.path || index}-${index}`, className: 'kb-small', style: { marginBottom: '8px' } },
            h('strong', null, hit.name || hit.path || '未命名条目'),
            h('span', { className: `kb-pill ${hit.verdict === 'same_abstraction' ? 'kb-pill--warn' : 'kb-pill--info'}`, style: { marginLeft: '6px' } }, hit.verdict === 'same_abstraction' ? '建议合并' : '相关'),
            h('div', { className: 'kb-mono kb-muted' }, hit.path || ''),
            h('div', null, hit.reason || '')))) : null,
        similarity && similarity.state === 'failed' ? h('div', { className: 'kb-notice kb-notice--err', style: { marginTop: '10px' } }, `本次汇总的相似度检查失败：${errValue(similarity.error)}。这不代表知识库中没有相似内容。`) : null,
        similarity && similarity.state === 'done' && !similarityHits.length ? h('p', { className: 'kb-hint' }, '已对照知识库索引：未发现相似内容。') : null,

        candidate.related && candidate.related.length ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, '相关但不同条目'),
          candidate.related.map((item, index) => h('div', { key: index, className: 'kb-small', style: { marginBottom: '5px' } }, `${item.name || item.path}：${item.reason || ''}`))) : null,

        proposal ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, '合并建议'),
          h('div', { className: 'kb-field-grid' },
            h('div', { className: 'kb-field-label' }, '目标文件'), h('div', { className: 'kb-field-value kb-mono' }, proposal.path),
            h('div', { className: 'kb-field-label' }, '建议动作'), h('div', { className: 'kb-field-value' }, proposal.action || '—'),
            h('div', { className: 'kb-field-label' }, '判断理由'), h('div', { className: 'kb-field-value' }, proposal.reason || '—')),
          proposal.validation_error ? h('div', { className: 'kb-notice kb-notice--err' }, proposal.validation_error) : null,
          h('div', { className: 'kb-small kb-muted', style: { marginTop: '8px' } }, '差异（仅显示新增和删除行）'),
          h(DiffView, { lines: proposal.diff }),
          h('details', { className: 'kb-small' }, h('summary', null, '查看旧文件全文'), h('pre', { className: 'kb-raw' }, proposal.old_content || '')),
          h('details', { className: 'kb-small' }, h('summary', null, '查看合并后全文'), h('pre', { className: 'kb-raw' }, proposal.proposed_content || ''))) : null,

        isDone ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, '已写入'),
          h('div', { className: 'kb-field-grid' },
            h('div', { className: 'kb-field-label' }, '文件路径'), h('div', { className: 'kb-field-value kb-mono' }, candidate.path || '—'),
            h('div', { className: 'kb-field-label' }, '提交'), h('div', { className: 'kb-field-value' }, candidate.commit_sha ? h('a', { className: 'kb-link kb-mono', href: candidate.commit_url || undefined, target: '_blank', rel: 'noreferrer' }, candidate.commit_sha.slice(0, 12), ' ↗') : '—')),
          candidate.file_url ? h('div', { style: { marginTop: '7px' } }, h('a', { className: 'kb-link', href: candidate.file_url, target: '_blank', rel: 'noreferrer' }, '在 GitHub 中查看文件 ↗')) : null) : null)
    }

    function CandidatesView({ snap, selectedId, setSelectedId, filter, setFilter, busy, runAction }) {
      const all = snap.candidates || []
      const shown = all.filter((candidate) => matchesCandidateFilter(candidate, filter))
      const shownKey = shown.map((candidate) => candidate.candidate_id).join('|')
      const selectedIndex = shown.findIndex((candidate) => candidate.candidate_id === selectedId)
      const selected = selectedIndex >= 0 ? shown[selectedIndex] : null

      useEffect(() => {
        if (selectedIndex < 0) setSelectedId(shown.length ? shown[0].candidate_id : null)
      }, [filter, shownKey, selectedId])

      const chooseFilter = (value) => {
        setFilter(value)
        const next = all.filter((candidate) => matchesCandidateFilter(candidate, value))
        setSelectedId(next.length ? next[0].candidate_id : null)
      }

      return h('div', { className: 'kb-candidate-layout' },
        h('div', { className: 'kb-list-pane' },
          h('div', { className: 'kb-list-head' },
            h('span', { className: 'kb-small kb-muted' }, `共 ${shown.length} 条`),
            h('select', { className: 'kb-select', value: filter, onChange: (e) => chooseFilter(e.target.value), 'aria-label': '筛选候选状态' },
              FILTERS.map(([value, label]) => h('option', { key: value, value }, `${label}（${all.filter((candidate) => matchesCandidateFilter(candidate, value)).length}）`)))),
          shown.length
            ? h('div', { className: 'kb-candidate-list' }, shown.slice(0, 200).map((candidate) =>
                h('button', {
                  type: 'button', key: candidate.candidate_id, className: 'kb-candidate-row',
                  'aria-current': candidate.candidate_id === selectedId ? 'true' : undefined,
                  onClick: () => setSelectedId(candidate.candidate_id),
                },
                  h('span', { className: 'kb-candidate-title' }, candidate.title),
                  h('span', { className: 'kb-candidate-meta' }, h(StatusPill, { status: candidate.status }), h(CategoryTag, { category: candidate.category }), candidate.similarity && candidate.similarity.hits && candidate.similarity.hits.length ? h('span', { className: 'kb-pill kb-pill--warn' }, `相似 ${candidate.similarity.hits.length}`) : null, h('span', null, candidate.day)),
                  h('span', { className: 'kb-candidate-sub' }, candidate.summary))))
            : h('div', { className: 'kb-empty' }, '当前筛选下没有候选。')),
        selected
          ? h(CandidateDetail, { key: selected.candidate_id, candidate: selected, busy, runAction, position: selectedIndex + 1, total: shown.length })
          : h('div', { className: 'kb-detail-pane kb-empty' }, '从左侧选择一条候选，查看来源、合并差异和可执行操作。'))
    }

    function KnowledgeView({ snap, busy, runAction }) {
      const index = snap.knowledgeIndex
      const connection = snap.connection
      const isLocal = Boolean(connection && connection.provider === 'local')
      const health = snap.knowledgeHealth || null
      const [entry, setEntry] = useState(null)
      const [entryLoading, setEntryLoading] = useState('')
      const [entryError, setEntryError] = useState('')
      const [editing, setEditing] = useState(false)
      const [form, setForm] = useState({ name: '', description: '', body: '', category: 'wiki', tags: '' })
      const [formError, setFormError] = useState('')
      const [history, setHistory] = useState([])
      const [showHistory, setShowHistory] = useState(false)
      const [historyLoading, setHistoryLoading] = useState(false)
      const [deleteOpen, setDeleteOpen] = useState(false)
      const [deleteChecked, setDeleteChecked] = useState(false)
      const [deleteError, setDeleteError] = useState('')
      const [searchQuery, setSearchQuery] = useState('')
      const [searchResults, setSearchResults] = useState(null)
      const [searching, setSearching] = useState(false)
      const [searchError, setSearchError] = useState('')
      const [createOpen, setCreateOpen] = useState(false)
      const [createForm, setCreateForm] = useState({ name: '', description: '', body: '', category: 'wiki', tags: '' })
      const [createError, setCreateError] = useState('')

      useEffect(() => {
        setEntry(null); setEditing(false); setEntryError(''); setFormError(''); setHistory([]); setShowHistory(false); setDeleteOpen(false); setDeleteChecked(false); setDeleteError(''); setCreateOpen(false); setCreateError('')
      }, [connection && connection.connectedAt])

      const refresh = () => void runAction('refresh_index', {}, (data) => `知识库索引已刷新：${((data && data.items) || []).length} 条。`)
      const doSearch = async () => {
        if (!searchQuery.trim()) { setSearchResults(null); setSearchError(''); return }
        setSearching(true); setSearchError('')
        try {
          const data = await callApi('knowledge_search', { query: searchQuery.trim(), limit: 20 })
          setSearchResults(data.results || [])
        } catch (error) { setSearchError(errorMessage(error)) } finally { setSearching(false) }
      }
      const beginCreate = () => {
        setEntry(null); setEditing(false); setEntryError(''); setFormError(''); setShowHistory(false); setDeleteOpen(false); setDeleteChecked(false); setDeleteError('')
        setCreateOpen(true); setCreateError('')
        setCreateForm({ name: '', description: '', body: '', category: 'wiki', tags: '' })
      }
      const cancelCreate = () => { setCreateOpen(false); setCreateError('') }
      const submitNewEntry = async () => {
        const name = createForm.name.trim()
        const description = createForm.description.trim()
        const body = createForm.body.trim()
        if (!name) return setCreateError('标题不能为空。')
        if (name.length > 60) return setCreateError(`标题当前 ${name.length} 字，最多 60 字。`)
        if (!description) return setCreateError('摘要不能为空。')
        if (description.length > 120) return setCreateError(`摘要当前 ${description.length} 字，最多 120 字。`)
        if (!body) return setCreateError('正文不能为空。')
        if (body.length > 12000) return setCreateError(`正文当前 ${body.length} 字，最多 12000 字。`)
        const category = createForm.category || 'wiki'
        const tags = String(createForm.tags || '').split(/[,，]/g).map((tag) => tag.trim()).filter(Boolean).slice(0, 12)
        setCreateError('')
        const result = await runAction('knowledge_create_entry', { name, description, body, category, tags }, (data) => `已创建知识条目：${((data && data.entry && data.entry.path) || '')}。`)
        if (result && result.entry) {
          setCreateOpen(false)
          setEntry(result.entry)
          setForm({ name: result.entry.name || '', description: result.entry.description || '', body: result.entry.body || '', category: result.entry.type || 'wiki', tags: (result.entry.tags || []).join(', ') })
        }
      }
      const hrefFor = (path) => {
        if (!connection || !connection.repoHtmlUrl) return undefined
        return `${connection.repoHtmlUrl}/blob/${encodeURIComponent(connection.branch)}/${String(path).split('/').map(encodeURIComponent).join('/')}`
      }

      const openEntry = async (path) => {
        setEntryLoading(path); setEntryError(''); setEditing(false); setFormError(''); setHistory([]); setShowHistory(false); setDeleteOpen(false); setDeleteChecked(false); setDeleteError('')
        try {
          const data = await callApi('knowledge_entry_get', { path })
          setEntry(data)
          setForm({ name: data.name || '', description: data.description || '', body: data.body || '', category: data.type || 'wiki', tags: (data.tags || []).join(', ') })
        } catch (error) {
          setEntryError(errorMessage(error))
        } finally { setEntryLoading('') }
      }

      const beginEdit = () => {
        if (!entry) return
        setForm({ name: entry.name || '', description: entry.description || '', body: entry.body || '', category: entry.type || 'wiki', tags: (entry.tags || []).join(', ') })
        setFormError(''); setEditing(true); setShowHistory(false); setDeleteOpen(false); setDeleteChecked(false); setDeleteError('')
      }
      const cancelEdit = () => {
        if (entry) setForm({ name: entry.name || '', description: entry.description || '', body: entry.body || '', category: entry.type || 'wiki', tags: (entry.tags || []).join(', ') })
        setFormError(''); setEditing(false)
      }

      const saveEntry = async () => {
        if (!entry) return
        const name = form.name.trim()
        const description = form.description.trim()
        const body = form.body.trim()
        if (!name) return setFormError('标题不能为空。')
        if (name.length > 60) return setFormError(`标题当前 ${name.length} 字，最多 60 字。`)
        if (!description) return setFormError('摘要不能为空。')
        if (description.length > 120) return setFormError(`摘要当前 ${description.length} 字，最多 120 字。`)
        if (!body) return setFormError('正文不能为空。')
        if (body.length > 12000) return setFormError(`正文当前 ${body.length} 字，最多 12000 字。`)
        const category = form.category || (entry.type || 'wiki')
        const tags = String(form.tags || '').split(/[,，]/g).map((tag) => tag.trim()).filter(Boolean).slice(0, 12)
        setFormError('')
        const result = await runAction('knowledge_entry_save', {
          path: entry.path, base_sha: entry.sha || entry.blob_sha, name, description, body, category, tags,
        }, (data) => {
          const sha = String((data && data.commit_sha) || '').slice(0, 12)
          return sha ? `已保存：${sha}。` : '已保存。'
        })
        if (result) {
          setEntry(result.entry || entry)
          setEditing(false)
          if (result.change) setHistory((previous) => [result.change, ...previous.filter((item) => item.change_id !== result.change.change_id)])
        }
      }

      const toggleHistory = async () => {
        if (showHistory) { setShowHistory(false); return }
        setShowHistory(true); setHistoryLoading(true); setEntryError('')
        try {
          const data = await callApi('knowledge_entry_changes', { path: entry.path })
          setHistory(data.changes || [])
        } catch (error) { setEntryError(errorMessage(error)) } finally { setHistoryLoading(false) }
      }

      const beginDelete = () => {
        if (!entry) return
        setDeleteOpen(true); setDeleteChecked(false); setDeleteError(''); setEditing(false); setShowHistory(false)
      }
      const cancelDelete = () => {
        setDeleteOpen(false); setDeleteChecked(false); setDeleteError('')
      }
      const deleteEntry = async () => {
        if (!entry) return
        if (!deleteChecked) { setDeleteError('请先勾选确认删除。'); return }
        setDeleteError('')
        const result = await runAction('knowledge_entry_delete', {
          path: entry.path, base_sha: entry.sha || entry.blob_sha,
        }, (data) => `已删除知识条目：${String((data && data.path) || entry.path)}。`)
        if (result && result.deleted) {
          setEntry(null); setEditing(false); setDeleteOpen(false); setDeleteChecked(false); setHistory([]); setShowHistory(false)
        } else {
          setDeleteError('删除未完成，请查看页面顶部的错误提示。')
        }
      }

      if (!connection) {
        return h('div', { className: 'kb-empty' }, '还没有连接知识库存储。请到「设置」连接 GitHub 仓库或本地目录，然后刷新知识库索引。')
      }

      if (entry) {
        return h('div', { className: 'kb-entry-view' },
          h('div', { className: 'kb-inline', style: { justifyContent: 'space-between', marginBottom: '12px' } },
            h(Button, { small: true, onClick: () => { setEntry(null); setEditing(false); setEntryError(''); setFormError('') } }, '← 返回知识库索引'),
            h('span', { className: 'kb-small kb-muted kb-mono' }, entry.path)),
          h(Notice, { type: 'error' }, entryError),
          h('div', { className: 'kb-detail-pane kb-entry-detail' },
            h('div', { className: 'kb-detail-head' },
              h('div', null,
                h('h3', { className: 'kb-detail-title' }, entry.name || '（无标题）'),
                h('div', { className: 'kb-small kb-muted' }, `${CATEGORY_LABELS[entry.type] || entry.type || '未分类'} · 更新于 ${fmtTime(entry.updated)}`)),
              editing ? null : h('div', { className: 'kb-inline' },
                h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: beginEdit }, '编辑'),
                h(Button, { disabled: Boolean(busy) || historyLoading, onClick: () => void toggleHistory() }, showHistory ? '收起修改历史' : '修改历史'),
                h(Button, { variant: 'danger', disabled: Boolean(busy), onClick: beginDelete }, '删除条目'))),
            entryError ? null : null,
            editing ? h('div', { className: 'kb-section' },
              h('h4', { className: 'kb-section-title' }, '编辑知识条目'),
              h('p', { className: 'kb-hint' }, '修改标题、摘要、正文、分类和标签。文件路径保持不变。'),
              formError ? h('div', { className: 'kb-notice kb-notice--err' }, formError) : null,
              h('div', { className: 'kb-form-item' }, h('label', null, '标题（1–60 字）'), h('input', { className: 'kb-input', value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })),
              h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '分类'), h('select', { className: 'kb-select', value: form.category, onChange: (e) => setForm({ ...form, category: e.target.value }) },
                h('option', { value: 'personal' }, '个人'), h('option', { value: 'procedure' }, '流程'), h('option', { value: 'wiki' }, '知识'))),
              h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '标签（逗号分隔，最多 12 个）'), h('input', { className: 'kb-input', value: form.tags, onChange: (e) => setForm({ ...form, tags: e.target.value }) })),
              h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '摘要（1–120 字）'), h('input', { className: 'kb-input', value: form.description, onChange: (e) => setForm({ ...form, description: e.target.value }) })),
              h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '正文（Markdown，1–12000 字）'), h(MarkdownEditor, { value: form.body, onChange: (body) => setForm({ ...form, body }) })),
              h('p', { className: 'kb-hint' }, '支持 Markdown：标题、**加粗**、*斜体*、列表、引用、`行内代码`、代码块和 [链接](https://…)。切到「预览」可查看渲染效果。'),
              h('div', { className: 'kb-detail-actions' },
                h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: () => void saveEntry() }, busy === 'knowledge_entry_save' ? '保存中…' : '保存修改'),
                h(Button, { disabled: Boolean(busy), onClick: cancelEdit }, '取消编辑')),
              h('p', { className: 'kb-hint' }, isLocal
                ? '保存会直接写入本地文件；若文件已被其他方式修改，会提示冲突并保留磁盘上的当前内容。'
                : '保存会直接向 GitHub 写一条 commit；若文件已被其他方式修改，会提示冲突并保留远端内容。'))
              : null,

            deleteOpen ? h('div', { className: 'kb-section kb-danger-zone' },
              h('h4', { className: 'kb-section-title' }, '删除知识条目'),
              h('p', { className: 'kb-hint' }, isLocal
                ? `将从本地目录删除 ${entry.path}。原 candidate 与来源引用保留在本地历史中，修改历史会保留删除前的正文；该文件会被直接从磁盘移除，请确认已有备份。`
                : `将从 GitHub 仓库删除 ${entry.path}，并写入一条删除 commit。原 candidate 与来源引用保留在本地历史中，文件仍可从 Git 历史找回。`),
              h('label', { className: 'kb-inline' }, h('input', { type: 'checkbox', checked: deleteChecked, onChange: (e) => setDeleteChecked(e.target.checked) }), ' 我确认删除这个知识条目'),
              deleteError ? h('div', { className: 'kb-notice kb-notice--err', role: 'alert' }, deleteError) : null,
              h('div', { className: 'kb-detail-actions' },
                h(Button, { variant: 'danger', disabled: Boolean(busy) || !deleteChecked, onClick: () => void deleteEntry() }, busy === 'knowledge_entry_delete' ? '删除中…' : '确认删除'),
                h(Button, { disabled: Boolean(busy), onClick: cancelDelete }, '取消')))
              : null,

            !editing ? h('div', { className: 'kb-section' },
              h('div', { className: 'kb-field-grid' },
                h('div', { className: 'kb-field-label' }, '名称'), h('div', { className: 'kb-field-value' }, entry.name || '—'),
                h('div', { className: 'kb-field-label' }, '摘要'), h('div', { className: 'kb-field-value' }, entry.description || '—'),
                h('div', { className: 'kb-field-label' }, '分类'), h('div', { className: 'kb-field-value' }, CATEGORY_LABELS[entry.type] || entry.type || '—'),
                h('div', { className: 'kb-field-label' }, '创建时间'), h('div', { className: 'kb-field-value' }, entry.created || '—'),
                h('div', { className: 'kb-field-label' }, '更新时间'), h('div', { className: 'kb-field-value' }, entry.updated || '—'),
                h('div', { className: 'kb-field-label' }, '文件 SHA'), h('div', { className: 'kb-field-value kb-mono' }, entry.sha || entry.blob_sha || '—')),
              h('p', { className: 'kb-small kb-muted', style: { marginTop: '10px' } }, isLocal
                ? '最近写入成功后，这里显示新的内容指纹（SHA-256）；修改前请先点「编辑」。'
                : '最近提交成功后，这里显示新的 SHA；修改前请先点「编辑」。')) : null,

            h('div', { className: 'kb-section' },
              h('h4', { className: 'kb-section-title' }, '正文'),
              h('pre', { className: 'kb-block-text' }, entry.body || '')),

            h('div', { className: 'kb-section' },
              h('h4', { className: 'kb-section-title' }, `来源引用（${(entry.sources || []).length}）`),
              h(SourceList, { sources: entry.sources })),

            entry.related && entry.related.length ? h('div', { className: 'kb-section' },
              h('h4', { className: 'kb-section-title' }, `相关条目（${entry.related.length}）`),
              entry.related.map((rel) => h('div', { key: rel.path, className: 'kb-small', style: { marginBottom: '10px' } },
                h('button', { type: 'button', className: 'kb-link kb-link-button', onClick: () => void openEntry(rel.path) }, rel.name || rel.path),
                h('span', { className: 'kb-pill kb-pill--info', style: { marginLeft: '6px' } }, `相关度 ${rel.score}`),
                rel.reason ? h('div', { className: 'kb-muted' }, rel.reason) : null,
                rel.description ? h('div', { className: 'kb-muted' }, rel.description) : null,
                h('div', { className: 'kb-mono kb-muted' }, rel.path)))) : null,

            h('details', { className: 'kb-section' },
              h('summary', { className: 'kb-small' }, '查看完整文件原文（含 frontmatter）'),
              h('pre', { className: 'kb-raw' }, entry.content || '')),

            entry.sources && entry.sources.length ? null : h('p', { className: 'kb-hint' }, '该文件没有 Sources 区块；仍可编辑，但原来源可能无法追溯。'),
            h('div', { className: 'kb-inline', style: { marginTop: '14px' } },
              hrefFor(entry.path) ? h('a', { className: 'kb-link kb-small', href: hrefFor(entry.path), target: '_blank', rel: 'noreferrer' }, '在 GitHub 中查看文件 ↗') : null,
              entry.commit_url ? h('a', { className: 'kb-link kb-small', href: entry.commit_url, target: '_blank', rel: 'noreferrer' }, '查看最近提交 ↗') : null),

            showHistory ? h('div', { className: 'kb-section kb-entry-history' },
              h('h4', { className: 'kb-section-title' }, `修改历史（${history.length}）`),
              historyLoading ? h('div', { className: 'kb-muted' }, '正在读取修改历史…') :
                history.length ? history.map((change) => h('details', { key: change.change_id || change.commit_sha || change.at, className: 'kb-history-item' },
                  h('summary', null, [fmtTime(change.at), change.action === 'delete' ? '删除' : '编辑', String(change.commit_sha || '').slice(0, 12), change.path || entry.path].filter(Boolean).join(' · ')),
                  h('div', { className: 'kb-small' }, `base ${String(change.base_sha || '').slice(0, 12)} → ${String(change.new_sha || '').slice(0, 12)}`),
                  change.commit_url ? h('a', { className: 'kb-link kb-small', href: change.commit_url, target: '_blank', rel: 'noreferrer' }, '查看 commit ↗') : null,
                  h('details', null, h('summary', { className: 'kb-small' }, '修改前'), h('pre', { className: 'kb-raw' }, change.before || '')),
                  h('details', null, h('summary', { className: 'kb-small' }, '修改后'), h('pre', { className: 'kb-raw' }, change.after || ''))))
                  : h('div', { className: 'kb-muted' }, '还没有修改记录。')) : null))
      }

      return h('div', null,
        h('div', { className: 'kb-inline', style: { justifyContent: 'space-between', marginBottom: '10px' } },
          h('div', null,
            h('strong', null, '知识库索引'),
            h('span', { className: 'kb-small kb-muted' }, index ? ` · 更新于 ${fmtTime(index.updated_at)}` : ' · 还没有刷新')),
          h('div', { className: 'kb-inline' },
            h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: beginCreate }, '新建条目'),
            h(Button, { disabled: Boolean(busy), onClick: refresh }, busy === 'refresh_index' ? '刷新中…' : '刷新索引'))),
        h(Notice, { type: 'error' }, entryError),
        health ? h('div', { className: 'kb-inline', style: { flexWrap: 'wrap', marginBottom: '10px' } },
          h('span', { className: 'kb-small kb-muted' }, `知识体检：共 ${health.total} 条`),
          h('span', { className: 'kb-pill kb-pill--info' }, `个人 ${health.by_type.personal} · 流程 ${health.by_type.procedure} · 知识 ${health.by_type.wiki}`),
          health.missing_description ? h('span', { className: 'kb-pill kb-pill--warn' }, `缺摘要 ${health.missing_description}`) : null,
          health.missing_tags ? h('span', { className: 'kb-pill kb-pill--warn' }, `缺标签 ${health.missing_tags}`) : null,
          health.stale ? h('span', { className: 'kb-pill kb-pill--warn' }, `${health.stale_days} 天未更新 ${health.stale}`) : null,
          health.top_tags && health.top_tags.length ? h('span', { className: 'kb-small kb-muted' }, `标签：${health.top_tags.map((tag) => `${tag.tag} × ${tag.count}`).join(' · ')}`) : null) : null,
        createOpen ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, '新建知识条目'),
          h('p', { className: 'kb-hint' }, isLocal
            ? '手动新建一个知识条目，提交时直接写入本地目录。内容须是独立、可复用的知识。'
            : '手动新建一个知识条目，提交时直接向 GitHub 写一条 commit。内容须是独立、可复用的知识。'),
          createError ? h('div', { className: 'kb-notice kb-notice--err' }, createError) : null,
          h('div', { className: 'kb-form-item' }, h('label', null, '标题（1–60 字）'), h('input', { className: 'kb-input', value: createForm.name, onChange: (e) => setCreateForm({ ...createForm, name: e.target.value }) })),
          h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '分类'), h('select', { className: 'kb-select', value: createForm.category, onChange: (e) => setCreateForm({ ...createForm, category: e.target.value }) },
            h('option', { value: 'personal' }, '个人'), h('option', { value: 'procedure' }, '流程'), h('option', { value: 'wiki' }, '知识'))),
          h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '标签（逗号分隔，最多 12 个）'), h('input', { className: 'kb-input', value: createForm.tags, onChange: (e) => setCreateForm({ ...createForm, tags: e.target.value }) })),
          h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '摘要（1–120 字）'), h('input', { className: 'kb-input', value: createForm.description, onChange: (e) => setCreateForm({ ...createForm, description: e.target.value }) })),
          h('div', { className: 'kb-form-item', style: { marginTop: '10px' } }, h('label', null, '正文（Markdown，1–12000 字）'), h(MarkdownEditor, { value: createForm.body, onChange: (body) => setCreateForm({ ...createForm, body }) })),
          h('div', { className: 'kb-detail-actions' },
            h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: () => void submitNewEntry() }, busy === 'knowledge_create_entry' ? '创建中…' : '确认新建条目'),
            h(Button, { disabled: Boolean(busy), onClick: cancelCreate }, '取消'))
        ) : null,
        h('div', { className: 'kb-inline', style: { marginBottom: '12px' } },
          h('input', { className: 'kb-input', style: { maxWidth: '360px' }, placeholder: '搜索知识库的标题、摘要和正文…', value: searchQuery, onChange: (e) => setSearchQuery(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') void doSearch() } }),
          h(Button, { disabled: searching || !searchQuery.trim(), onClick: () => void doSearch() }, searching ? '搜索中…' : '搜索知识库'),
          searchResults !== null ? h(Button, { onClick: () => { setSearchQuery(''); setSearchResults(null); setSearchError('') } }, '清除搜索') : null),
        searchError ? h('div', { className: 'kb-notice kb-notice--err' }, searchError) : null,
        searchResults !== null ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, `搜索结果（${searchResults.length}）`),
          searchResults.length ? searchResults.map((result) => h('div', { key: result.path, className: 'kb-small', style: { marginBottom: '8px' } },
            h('button', { type: 'button', className: 'kb-link kb-link-button', onClick: () => void openEntry(result.path) }, result.name || result.path),
            h('span', { className: 'kb-pill kb-pill--info', style: { marginLeft: '6px' } }, CATEGORY_LABELS[result.type] || result.type || '未分类'),
            h('div', null, result.description || ''),
            h('div', { className: 'kb-muted' }, result.excerpt || ''),
            h('div', { className: 'kb-mono kb-muted' }, result.path))) : h('div', { className: 'kb-empty' }, '没有找到相关知识点。')) : null,
        index
          ? (index.items || []).length
            ? h('div', { className: 'kb-table-wrap' }, h('table', { className: 'kb-table' },
                h('thead', null, h('tr', null, h('th', null, '名称'), h('th', null, '分类'), h('th', null, '描述'), h('th', null, '路径'), h('th', null, '操作'))),
                h('tbody', null, index.items.map((item, i) => h('tr', { key: item.path || i },
                  h('td', null, h('button', { type: 'button', className: 'kb-link kb-link-button', onClick: () => void openEntry(item.path) }, item.name || '—')),
                  h('td', null, CATEGORY_LABELS[item.type] || item.type || '—'),
                  h('td', null, item.description || '—'),
                  h('td', null, hrefFor(item.path)
                    ? h('a', { className: 'kb-link kb-mono', href: hrefFor(item.path), target: '_blank', rel: 'noreferrer' }, item.path)
                    : h('span', { className: 'kb-mono' }, item.path)),
                  h('td', null, h(Button, { small: true, disabled: entryLoading === item.path, onClick: () => void openEntry(item.path) }, entryLoading === item.path ? '读取中…' : '打开 / 编辑')))))))
            : h('div', { className: 'kb-empty' }, '知识库中还没有知识条目。')
          : h('div', { className: 'kb-empty' }, '尚未读取知识库索引。点击「刷新索引」查看已有知识条目。'),
        index && index.warnings && index.warnings.length ? h('ul', { className: 'kb-warning-list' }, index.warnings.map((warning, i) => h('li', { key: i }, toText(warning, 240)))) : null,
        index && index.truncated ? h('p', { className: 'kb-hint' }, '知识库条目较多，索引只展示了前 200 条。') : null)
    }

    function auditSummary(audit) {
      const parts = []
      for (const key of ['day', 'candidates', 'path', 'error', 'message', 'fields', 'reason', 'count']) {
        if (audit[key] !== undefined && audit[key] !== null && audit[key] !== '') parts.push(`${key}: ${toText(audit[key], 120)}`)
      }
      return parts.join(' · ') || '—'
    }

    function LogsView({ snap }) {
      const audits = snap.audits || []
      if (!audits.length) return h('div', { className: 'kb-empty' }, '还没有操作记录。')
      return h('div', null,
        h('p', { className: 'kb-hint' }, `显示最近 ${audits.length} 条操作记录（最多保留 300 条）。`),
        h('div', { className: 'kb-table-wrap' }, h('table', { className: 'kb-table' },
          h('thead', null, h('tr', null, h('th', null, '时间'), h('th', null, '动作'), h('th', null, '摘要'))),
          h('tbody', null, audits.map((audit, i) => h('tr', { key: audit.audit_id || i },
            h('td', { className: 'kb-nowrap' }, fmtTime(audit.at)),
            h('td', { className: 'kb-mono' }, audit.action),
            h('td', null, auditSummary(audit))))))))
    }

    function ConnectionPanel({ snap, runAction, busy }) {
      const connection = snap.connection
      const connectionIsLocal = Boolean(connection && connection.provider === 'local')
      const existingProvider = connectionIsLocal ? 'local' : 'github'
      const githubConnection = connection && !connectionIsLocal ? connection : null
      const localConnection = connectionIsLocal ? connection : null
      const [provider, setProvider] = useState(existingProvider)
      const [owner, setOwner] = useState(githubConnection ? githubConnection.owner : '')
      const [repo, setRepo] = useState(githubConnection ? githubConnection.repo : '')
      const [branch, setBranch] = useState(githubConnection ? githubConnection.branch : 'main')
      const [rootDir, setRootDir] = useState(githubConnection ? (githubConnection.rootDir || '') : '')
      const [localDir, setLocalDir] = useState(localConnection ? (localConnection.rootDir || '') : '')
      const [token, setToken] = useState('')
      const [localError, setLocalError] = useState('')

      useEffect(() => {
        setProvider(existingProvider)
        setOwner(githubConnection ? githubConnection.owner : '')
        setRepo(githubConnection ? githubConnection.repo : '')
        setBranch(githubConnection ? githubConnection.branch : 'main')
        setRootDir(githubConnection ? (githubConnection.rootDir || '') : '')
        setLocalDir(localConnection ? (localConnection.rootDir || '') : '')
        setLocalError('')
      }, [connection && connection.connectedAt, connection && connection.provider, connection && connection.owner, connection && connection.repo, connection && connection.branch, connection && connection.rootDir])

      const test = () => {
        if (provider === 'local') {
          if (!localDir.trim()) {
            setLocalError('请填写本地知识库目录（绝对路径，支持 ~ 开头）。')
            return
          }
          setLocalError('')
          void (async () => {
            await runAction('test_connection', { provider: 'local', rootDir: localDir.trim() }, (data) => {
              const info = (data && data.connection) || {}
              const count = Number(info.markdownCount) || 0
              return `连接成功：本地目录 ${info.rootDir || localDir.trim()}${count ? `，已有 ${count} 个 Markdown 文件` : '，目录为空'}。`
            })
          })()
          return
        }
        if (!owner.trim() || !repo.trim() || !branch.trim()) {
          setLocalError('请填写 GitHub Owner、仓库名和分支。')
          return
        }
        setLocalError('')
        void (async () => {
          const result = await runAction('test_connection', {
            provider: 'github',
            owner: owner.trim(), repo: repo.trim(), branch: branch.trim(), rootDir: rootDir.trim(),
            ...(token.trim() ? { token: token.trim() } : {}),
          }, (data) => `连接成功：${data.connection.owner}/${data.connection.repo}（${data.connection.account || 'GitHub 账号'}），具备可写权限。`)
          if (result) setToken('')
        })()
      }
      const unbind = () => {
        const message = connectionIsLocal
          ? '确定解除当前本地目录连接？知识库 Markdown 文件会保留在磁盘上，只清除插件中的连接。'
          : '确定解除当前 GitHub 连接？已保存的 Token 会被删除，知识库内容不会受影响。'
        if (window.confirm(message)) {
          void runAction('unbind', {}, connectionIsLocal ? '已解除本地目录连接。' : '已解除 GitHub 连接。')
        }
      }

      return h('div', { className: 'kb-settings-block' },
        h('h3', null, '知识库存储连接'),
        h('p', { className: 'kb-hint' }, '选择知识库存放位置：GitHub 仓库（带 Git 提交历史）或本地目录（直接读写 Markdown 文件）。'),
        connection ? h('div', { className: 'kb-field-grid', style: { marginBottom: '12px' } },
          ...(connectionIsLocal
            ? [
                h('div', { className: 'kb-field-label' }, '当前存储'),
                h('div', { className: 'kb-field-value' }, '本地目录'),
                h('div', { className: 'kb-field-label' }, '本地目录'),
                h('div', { className: 'kb-field-value kb-mono' }, connection.rootDir || '—'),
                h('div', { className: 'kb-field-label' }, '权限'),
                h('div', { className: 'kb-field-value' }, connection.canWrite ? '可读 + 可写' : '只读（不能存储）'),
                connection.isEmpty ? h('div', { className: 'kb-field-label' }, '目录状态') : null,
                connection.isEmpty ? h('div', { className: 'kb-field-value' }, '空目录，首次写入时创建 Markdown 文件') : null,
              ]
            : [
                h('div', { className: 'kb-field-label' }, '当前仓库'),
                h('div', { className: 'kb-field-value' }, h('a', { className: 'kb-link', href: connection.repoHtmlUrl, target: '_blank', rel: 'noreferrer' }, `${connection.owner}/${connection.repo} ↗`)),
                h('div', { className: 'kb-field-label' }, '分支'),
                h('div', { className: 'kb-field-value kb-mono' }, connection.branch),
                h('div', { className: 'kb-field-label' }, '根目录'),
                h('div', { className: 'kb-field-value kb-mono' }, connection.rootDir || '（仓库根目录）'),
                h('div', { className: 'kb-field-label' }, '账号'),
                h('div', { className: 'kb-field-value' }, connection.account || '—'),
                h('div', { className: 'kb-field-label' }, '权限'),
                h('div', { className: 'kb-field-value' }, connection.canWrite ? '可读 + 可写' : '只读（不能存储）'),
                connection.isEmpty ? h('div', { className: 'kb-field-label' }, '仓库状态') : null,
                connection.isEmpty ? h('div', { className: 'kb-field-value' }, '空仓库，首次写入时创建首个提交') : null,
              ])) : null,
        h('div', { className: 'kb-inline', role: 'group', 'aria-label': '知识库存储位置', style: { marginBottom: '8px' } },
          h('button', { type: 'button', className: `kb-btn ${provider === 'github' ? 'kb-btn--primary' : ''}`, 'aria-pressed': provider === 'github', onClick: () => { setProvider('github'); setLocalError('') } }, 'GitHub 仓库'),
          h('button', { type: 'button', className: `kb-btn ${provider === 'local' ? 'kb-btn--primary' : ''}`, 'aria-pressed': provider === 'local', onClick: () => { setProvider('local'); setLocalError('') } }, '本地目录')),
        connection && existingProvider !== provider ? h('p', { className: 'kb-hint' }, '保存后会切换知识库存储位置并清空已缓存的索引；已有知识文件不会被删除。') : null,
        provider === 'local'
          ? h('div', null,
              h('div', { className: 'kb-form-grid' },
                h('div', { className: 'kb-form-item', style: { gridColumn: '1 / -1' } },
                  h('label', null, '本地目录（绝对路径，支持 ~）'),
                  h('input', { className: 'kb-input', value: localDir, onChange: (e) => setLocalDir(e.target.value), placeholder: '例如 ~/knowledge 或 /Users/name/knowledge' }))),
              h('p', { className: 'kb-hint', style: { marginTop: '8px' } }, '知识条目以 Markdown 文件存放在该目录。目录不存在时会在保存时自动创建；插件只读写其中的 .md 文件，不改动其它文件。'))
          : h('div', null,
              h('p', { className: 'kb-hint' }, 'Token 仅保存在本机 DSH 凭证存储，不写入插件数据文件或仓库。需要对该仓库有 Contents 写权限。'),
              h('div', { className: 'kb-form-grid' },
                h('div', { className: 'kb-form-item' }, h('label', null, 'GitHub Owner / 组织'), h('input', { className: 'kb-input', value: owner, onChange: (e) => setOwner(e.target.value), placeholder: '例如 hu-p' })),
                h('div', { className: 'kb-form-item' }, h('label', null, '仓库名'), h('input', { className: 'kb-input', value: repo, onChange: (e) => setRepo(e.target.value), placeholder: '例如 my-knowledge-base' })),
                h('div', { className: 'kb-form-item' }, h('label', null, '分支'), h('input', { className: 'kb-input', value: branch, onChange: (e) => setBranch(e.target.value), placeholder: 'main' })),
                h('div', { className: 'kb-form-item' }, h('label', null, '仓库内根目录（可选）'), h('input', { className: 'kb-input', value: rootDir, onChange: (e) => setRootDir(e.target.value), placeholder: '留空使用仓库根目录' })),
                h('div', { className: 'kb-form-item', style: { gridColumn: '1 / -1' } }, h('label', null, 'GitHub Personal Access Token'), h('input', { className: 'kb-input', type: 'password', value: token, autoComplete: 'off', onChange: (e) => setToken(e.target.value), placeholder: snap.credential && snap.credential.configured ? `已保存（尾号 ${snap.credential.tail || '****'}），留空则沿用` : 'ghp_… 或 github_pat_…' })),
                )),
        localError ? h('div', { className: 'kb-notice kb-notice--err' }, localError) : null,
        h('div', { className: 'kb-inline', style: { marginTop: '10px' } },
          h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: test }, busy === 'test_connection' ? '测试连接中…' : '测试连接并保存'),
          connection ? h(Button, { variant: 'danger', disabled: Boolean(busy), onClick: unbind }, '解除连接') : null),
        h('p', { className: 'kb-hint' }, provider === 'local'
          ? '「测试连接并保存」会校验目录读写权限，并列出其中的 Markdown 文件。'
          : '「测试连接并保存」会验证仓库、分支和写权限，然后保存连接。只读 Token 会被拒绝。'))
    }

    function SettingsPanel({ snap, runAction, busy }) {
      const [settings, setSettings] = useState(snap.settings || {})
      const [localError, setLocalError] = useState('')

      useEffect(() => { setSettings(snap.settings || {}) }, [snap.settings])

      const providers = (snap.llm && snap.llm.providers) || []
      const provider = providers.find((item) => item.id === settings.llmProvider)
      const models = provider ? (provider.models || []) : []
      const selected = snap.llm && snap.llm.selected

      const save = () => {
        const max = Number(settings.maxCandidates)
        if (!Number.isInteger(max) || max < 1 || max > 100) {
          setLocalError('最大候选数必须是 1–100 的整数。')
          return
        }
        setLocalError('')
        void runAction('save_settings', { ...settings, maxCandidates: max }, '设置已保存。')
      }

      return h('div', null,
        h(ConnectionPanel, { snap, runAction, busy }),
        h('div', { className: 'kb-settings-block' },
          h('h3', null, '汇总与模型设置'),
          h('p', { className: 'kb-hint' }, '时区和汇总时间用于按本地日期切分当天对话。模型留空时使用 DSH 当前可用的第一组提供方与模型。'),
          h('div', { className: 'kb-form-grid' },
            h('div', { className: 'kb-form-item' }, h('label', null, '时区（IANA）'), h('input', { className: 'kb-input', value: settings.timezone || '', onChange: (e) => setSettings({ ...settings, timezone: e.target.value }), placeholder: 'Asia/Shanghai' })),
            h('div', { className: 'kb-form-item' }, h('label', null, '每日汇总时间'), h('input', { className: 'kb-input', type: 'time', value: settings.summaryTime || '22:30', onChange: (e) => setSettings({ ...settings, summaryTime: e.target.value }) })),
            h('div', { className: 'kb-form-item' }, h('label', null, '最大候选数'), h('input', { className: 'kb-input', type: 'number', min: 1, max: 100, value: settings.maxCandidates || 20, onChange: (e) => setSettings({ ...settings, maxCandidates: e.target.value }) })),
            h('div', { className: 'kb-form-item' }, h('label', null, '自动汇总'), h('label', { className: 'kb-inline', style: { fontWeight: 400 } }, h('input', { type: 'checkbox', checked: Boolean(settings.scheduleEnabled), onChange: (e) => setSettings({ ...settings, scheduleEnabled: e.target.checked }) }), ' 在 DSH 运行期间到点自动生成候选')),
            h('div', { className: 'kb-form-item' }, h('label', null, '模型提供方'), h('select', { className: 'kb-select', value: settings.llmProvider || '', onChange: (e) => setSettings({ ...settings, llmProvider: e.target.value, llmModel: '' }) },
              h('option', { value: '' }, selected ? `自动（当前：${selected.provider}）` : '自动选择'),
              providers.map((item) => h('option', { key: item.id, value: item.id }, item.label || item.id)))),
            h('div', { className: 'kb-form-item' }, h('label', null, '模型'), h('select', { className: 'kb-select', value: settings.llmModel || '', onChange: (e) => setSettings({ ...settings, llmModel: e.target.value }) },
              h('option', { value: '' }, models.length ? '该提供方第一个可用模型' : '请先选择提供方'),
              models.map((item) => h('option', { key: item.id, value: item.id }, item.label || item.id))))),
          (snap.llm && !snap.llm.available) ? h('div', { className: 'kb-notice kb-notice--err' }, snap.llm.error || '没有可用的模型提供方，请检查 DSH 的模型设置。') : null,
          localError ? h('div', { className: 'kb-notice kb-notice--err' }, localError) : null,
          h('div', { className: 'kb-inline', style: { marginTop: '10px' } }, h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: save }, busy === 'save_settings' ? '保存中…' : '保存设置')),
          h('p', { className: 'kb-hint' }, `最近自动检查：${snap.scheduler && snap.scheduler.lastAttemptAt ? fmtTime(snap.scheduler.lastAttemptAt) : '尚未执行'}${snap.scheduler && snap.scheduler.lastOutcome ? ' · ' + snap.scheduler.lastOutcome : ''}`),
          snap.scheduler && snap.scheduler.lastError ? h('div', { className: 'kb-notice kb-notice--err' }, snap.scheduler.lastError) : null))
    }

    function KnowledgeBaseIcon({ size = 18, active = false } = {}) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.8,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        style: { display: 'block', flex: '0 0 auto', opacity: active ? 1 : 0.82 },
      },
        h('path', { d: 'M12 7v14' }),
        h('path', { d: 'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z' }),
      )
    }

    const DEVELOPER_PROFILE_KIND_LABELS = {
      component_preference: '组件使用偏好',
      business_logic: '业务逻辑',
      summary_exclusion: '不总结边界',
    }

    function DeveloperProfileView({ snap, busy, runAction }) {
      const profile = snap.developerProfile || { items: [], counts: {}, document: '', suggestedDocument: '', drafts: [], pendingDrafts: [], history: [] }
      const items = Array.isArray(profile.items) ? profile.items : []
      const document = typeof profile.document === 'string' ? profile.document : ''
      const suggested = typeof profile.suggestedDocument === 'string' ? profile.suggestedDocument : document
      const drafts = Array.isArray(profile.pendingDrafts) ? profile.pendingDrafts : []
      const history = Array.isArray(profile.history) ? profile.history : []
      const counts = profile.counts || {}
      const [editingDocument, setEditingDocument] = useState(false)
      const [documentText, setDocumentText] = useState(document)
      const [draftForm, setDraftForm] = useState(null)
      const [localError, setLocalError] = useState('')

      useEffect(() => { if (!editingDocument) setDocumentText(document) }, [document, editingDocument])

      const beginDocument = () => {
        setLocalError('')
        setDocumentText(document || suggested || '')
        setEditingDocument(true)
      }
      const saveDocument = () => {
        if (!documentText.trim()) { setLocalError('画像文档不能为空。'); return }
        if (documentText.length > 20000) { setLocalError('画像文档不能超过 20000 字。'); return }
        setLocalError('')
        void runAction('developer_profile_document_save', { document: documentText }, '用户画像文档已保存。').then((result) => {
          if (result) setEditingDocument(false)
        })
      }
      const restoreDocument = (entry) => {
        if (window.confirm(`恢复这份历史画像文档？当前版本会保留在历史中。\n\n${fmtTime(entry.at)}`)) {
          void runAction('developer_profile_document_restore', { history_id: entry.history_id }, '已恢复这个历史版本。')
        }
      }
      const startDraft = () => {
        setLocalError('')
        setDraftForm({ kind: 'component_preference', title: '', content: '', tags: '' })
      }
      const changeDraft = (patch) => setDraftForm({ ...(draftForm || {}), ...patch })
      const saveDraft = () => {
        if (!draftForm) return
        const title = String(draftForm.title || '').trim()
        const content = String(draftForm.content || '').trim()
        if (!title || title.length > 120) { setLocalError('画像草稿标题必须为 1–120 字。'); return }
        if (!content || content.length > 2000) { setLocalError('画像草稿内容必须为 1–2000 字。'); return }
        setLocalError('')
        void runAction('developer_profile_draft_create', {
          kind: draftForm.kind, title, content,
          tags: String(draftForm.tags || '').split(/[,，]/).map((item) => item.trim()).filter(Boolean),
        }, '已创建画像草稿，请确认后才会进入正式画像。').then((result) => { if (result) setDraftForm(null) })
      }
      const confirmDraft = (draft) => {
        void runAction('developer_profile_draft_confirm', { draft_id: draft.draft_id }, (data) => data && data.item ? `已确认画像：${data.item.title}` : '已确认画像。')
      }
      const rejectDraft = (draft) => {
        if (window.confirm(`拒绝这份画像草稿？\n\n${draft.title}`)) void runAction('developer_profile_draft_reject', { draft_id: draft.draft_id }, '已拒绝该画像草稿。')
      }

      const documentEditor = editingDocument
        ? h('div', { className: 'kb-settings-block' },
            h('h3', null, '编辑用户画像文档'),
            h(MarkdownEditor, { value: documentText, onChange: setDocumentText, maxLength: 20000 }),
            localError ? h('div', { className: 'kb-notice kb-notice--err' }, localError) : null,
            h('div', { className: 'kb-inline', style: { marginTop: '10px' } },
              h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: saveDocument }, busy === 'developer_profile_document_save' ? '保存中…' : '保存文档'),
              h(Button, { disabled: Boolean(busy), onClick: () => { setEditingDocument(false); setLocalError('') } }, '取消')))
        : h('div', null,
            document
              ? h('div', { className: 'kb-md-preview kb-md-render kb-profile-preview' }, renderMarkdownBlocks(document))
              : h('div', { className: 'kb-empty', style: { marginTop: '14px' } },
                  h('span', { className: 'kb-empty-title' }, '还没有用户画像文档'),
                  '点击「编辑文档」开始编写；也可先载入默认模板，再按你的习惯修改。'),
            h('div', { className: 'kb-inline', style: { marginTop: '12px' } },
              h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: beginDocument }, document ? '编辑文档' : '编辑文档 / 载入模板'),
              h('span', { className: 'kb-small kb-muted' }, `${document.length} / 20000 字`)))

      const manualDraftEditor = draftForm ? h('div', { className: 'kb-settings-block', style: { marginTop: '12px' } },
        h('h3', null, '新增画像草稿'),
        h('div', { className: 'kb-form-grid' },
          h('div', { className: 'kb-form-item' }, h('label', null, '画像类型'), h('select', { className: 'kb-select', value: draftForm.kind, onChange: (e) => changeDraft({ kind: e.target.value }) },
            Object.keys(DEVELOPER_PROFILE_KIND_LABELS).map((kind) => h('option', { key: kind, value: kind }, DEVELOPER_PROFILE_KIND_LABELS[kind])))),
          h('div', { className: 'kb-form-item' }, h('label', null, '标题'), h('input', { className: 'kb-input', value: draftForm.title, onChange: (e) => changeDraft({ title: e.target.value }), placeholder: '例如：ProTable 列配置优先 valueType' })),
          h('div', { className: 'kb-form-item', style: { gridColumn: '1 / -1' } }, h('label', null, '内容'), h('textarea', { className: 'kb-textarea', rows: 5, value: draftForm.content, onChange: (e) => changeDraft({ content: e.target.value }), placeholder: '写下用户已确认的偏好、业务口径或不希望被总结的主题；1–2000 字。' })),
          h('div', { className: 'kb-form-item', style: { gridColumn: '1 / -1' } }, h('label', null, '标签（逗号分隔，可选）'), h('input', { className: 'kb-input', value: draftForm.tags, onChange: (e) => changeDraft({ tags: e.target.value }), placeholder: '例如：ProTable，表格，编码规范' }))),
        localError ? h('div', { className: 'kb-notice kb-notice--err' }, localError) : null,
        h('div', { className: 'kb-inline', style: { marginTop: '10px' } },
          h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: saveDraft }, '保存为草稿'),
          h(Button, { disabled: Boolean(busy), onClick: () => { setDraftForm(null); setLocalError('') } }, '取消')),
        h('p', { className: 'kb-hint' }, '草稿不会进入汇总提示词，只有确认后才会写入画像文档。')) : null

      const draftSection = drafts.length ? h('div', { className: 'kb-section' },
        h('div', { className: 'kb-section-title' }, `待确认画像草稿（${drafts.length}）`),
        h('p', { className: 'kb-hint' }, '来自候选或对话的画像草稿只有在你确认后才进入长期画像。'),
        drafts.map((draft) => h('div', { key: draft.draft_id, className: 'kb-section kb-draft-card', style: { padding: '14px 16px', marginTop: '8px' } },
          h('div', { className: 'kb-inline', style: { justifyContent: 'space-between' } },
            h('div', null, h(Pill, { tone: 'warn' }, DEVELOPER_PROFILE_KIND_LABELS[draft.kind] || draft.kind), ' ', h('strong', null, draft.title)),
            h('div', { className: 'kb-inline' },
              h(Button, { small: true, variant: 'primary', disabled: Boolean(busy), onClick: () => confirmDraft(draft) }, '确认写入画像'),
              h(Button, { small: true, variant: 'danger', disabled: Boolean(busy), onClick: () => rejectDraft(draft) }, '拒绝'))),
          h('p', { style: { margin: '8px 0 0', whiteSpace: 'pre-wrap' } }, draft.content),
          h('div', { className: 'kb-small kb-muted', style: { marginTop: '6px' } },
            draft.source && draft.source.type === 'candidate' ? `来源候选：${draft.source.candidate_title || draft.source.candidate_id || '—'} · ` : '来源：对话 · ',
            `创建于 ${fmtTime(draft.created_at)}`)))) : null

      return h('div', null,
        h('div', { className: 'kb-section' },
          h('div', { className: 'kb-inline', style: { alignItems: 'flex-start', justifyContent: 'space-between', gap: '14px' } },
            h('div', null,
              h('div', { className: 'kb-section-title' }, '用户长期画像'),
              h('p', { className: 'kb-hint' }, '像 AGENTS.md 一样的 Markdown 长期画像，记录你的组件使用偏好、业务逻辑与不总结边界。汇总时自动带入，但不替代本轮来源引用。')),
            h(Button, { variant: 'primary', disabled: Boolean(busy), onClick: startDraft }, '新增画像草稿')),
          h('div', { className: 'kb-inline', style: { marginTop: '10px' } },
            h(Pill, { tone: 'muted' }, `画像条目 ${counts.total || 0} 条`),
            h(Pill, { tone: 'muted' }, `待确认草稿 ${drafts.length} 条`),
            h(Pill, { tone: 'muted' }, `文档 ${document.length} 字`)),
          documentEditor,
          manualDraftEditor,
          localError && !editingDocument && !draftForm ? h('div', { className: 'kb-notice kb-notice--err' }, localError) : null),
        draftSection,
        history.length ? h('div', { className: 'kb-section' },
          h('h4', { className: 'kb-section-title' }, `文档历史（${history.length}）`),
          h('p', { className: 'kb-hint' }, '每次保存或恢复都会保留上一版本。'),
          history.slice(0, 20).map((entry) => h('div', { key: entry.history_id, className: 'kb-inline', style: { justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--kb-line)' } },
            h('span', { className: 'kb-small' }, `${fmtTime(entry.at)} · ${entry.reason === 'document_restore' ? '恢复' : '保存'} · ${(entry.document || '').length} 字`),
            h(Button, { small: true, disabled: Boolean(busy), onClick: () => restoreDocument(entry) }, '恢复此版本')))) : null,
        items.length ? h('details', { className: 'kb-small kb-muted', style: { marginTop: '10px' } },
          h('summary', null, `兼容旧的结构化画像条目（${items.length}）`),
          items.map((item) => h('div', { key: item.item_id, style: { marginTop: '8px' } },
            h('strong', null, `${DEVELOPER_PROFILE_KIND_LABELS[item.kind] || item.kind} · ${item.title}`),
            h('p', { style: { margin: '4px 0 0', whiteSpace: 'pre-wrap' } }, item.content)))) : null)
    }

    function KnowledgeBasePage(props) {
      const standalone = Boolean(props && props.standalone)
      const [snap, setSnap] = useState(null)
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState('')
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [tab, setTab] = useState('today')
      const [selectedId, setSelectedId] = useState(null)
      const [candidateFilter, setCandidateFilter] = useState('active')
      const [viewDay, setViewDay] = useState('')
      const [browserUrl, setBrowserUrl] = useState('')
      const pageRef = useRef(null)

      useEffect(() => {
        if (pageRef.current) {
          pageRef.current.scrollTop = 0
          const pane = pageRef.current.querySelector('.kb-tab-pane--scroll')
          if (pane) pane.scrollTop = 0
        }
      }, [tab, viewDay])

      useEffect(() => {
        let cancelled = false
        ensureStyles()
        callApi('snapshot', {}).then((data) => {
          if (!cancelled) { setSnap(data); setViewDay(data.day || '') }
        }).catch((e) => { if (!cancelled) setLoadError(errorMessage(e)) }).finally(() => { if (!cancelled) setLoading(false) })
        return () => { cancelled = true }
      }, [])

      useEffect(() => {
        if (standalone) return undefined
        let cancelled = false
        callApi('web_view_url', {}).then((data) => {
          if (!cancelled && data && data.url) setBrowserUrl(data.url)
        }).catch(() => {})
        return () => { cancelled = true }
      }, [standalone])

      const reload = useCallback(async (day) => {
        const chosen = typeof day === 'string' && day ? day : viewDay
        try {
          const data = await callApi('snapshot', chosen ? { day: chosen } : {})
          setSnap(data)
          if (data.day) setViewDay(data.day)
          return data
        } catch (e) {
          setError(errorMessage(e))
          return null
        }
      }, [viewDay])

      const runAction = useCallback(async (action, payload, message) => {
        setBusy(action); setError(''); setNotice('')
        try {
          const result = await callApi(action, payload)
          await reload()
          setNotice(typeof message === 'function' ? (message(result) || '') : (message || '操作完成。'))
          return result
        } catch (e) {
          setError(errorMessage(e))
          return null
        } finally { setBusy('') }
      }, [reload])

      const switchDay = (day) => {
        if (!day) return
        setViewDay(day)
        void reload(day)
      }

      const openCandidate = (candidateId) => {
        const candidate = ((snap && snap.candidates) || []).find((item) => item.candidate_id === candidateId)
        setCandidateFilter(candidate && !ACTIVE_STATUSES.includes(candidate.status) ? candidate.status : 'active')
        setSelectedId(candidateId)
        setTab('candidates')
      }
      const openCandidates = () => {
        const shown = ((snap && snap.candidates) || []).filter((candidate) => matchesCandidateFilter(candidate, 'active'))
        setCandidateFilter('active')
        if (!shown.some((candidate) => candidate.candidate_id === selectedId)) setSelectedId(shown.length ? shown[0].candidate_id : null)
        setTab('candidates')
      }

      if (loading) return h('div', { className: 'kb-page' }, h('div', { className: 'kb-empty' }, '正在加载知识库…'))
      if (loadError && !snap) return h('div', { className: 'kb-page' }, h('h2', { className: 'kb-title' }, '知识库'), h('div', { className: 'kb-notice kb-notice--err' }, `无法加载知识库：${loadError}`))

      const safeSnap = snap || { day: '', settings: {}, connection: null, counts: {}, candidates: [], audits: [], knowledgeIndex: null, llm: { providers: [] } }
      const conn = safeSnap.connection
      const connIsLocal = Boolean(conn && conn.provider === 'local')
      const connChip = conn
        ? (connIsLocal
            ? `本地 · ${String(conn.rootDir || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop() || conn.rootDir || '目录'}`
            : `GitHub · ${conn.owner}/${conn.repo}`)
        : '未连接'
      const tabs = [
        ['today', '今日汇总', 0], ['candidates', '候选审批', safeSnap.counts.pending || 0], ['knowledge', '知识库', 0], ['profile', '用户画像', 0], ['logs', '操作记录', 0], ['settings', '设置', 0],
      ]
      const activeTab = tabs.find(([id]) => id === tab) || tabs[0]

      let content
      if (tab === 'today') content = h(TodayView, { snap: safeSnap, busy, runAction, onOpenCandidate: openCandidate, onOpenCandidates: openCandidates })
      else if (tab === 'candidates') content = h(CandidatesView, { snap: safeSnap, selectedId, setSelectedId, filter: candidateFilter, setFilter: setCandidateFilter, busy, runAction })
      else if (tab === 'knowledge') content = h(KnowledgeView, { snap: safeSnap, busy, runAction })
      else if (tab === 'profile') content = h(DeveloperProfileView, { snap: safeSnap, busy, runAction })
      else if (tab === 'logs') content = h(LogsView, { snap: safeSnap })
      else content = h(SettingsPanel, { snap: safeSnap, runAction, busy })

      return h('div', { className: 'kb-page kb-page--fit', ref: pageRef },
        h('div', { className: 'kb-head' },
          h('div', { className: 'kb-head-copy' },
            h('div', { className: 'kb-heading' },
              h('span', { className: 'kb-mark' }, h(KnowledgeBaseIcon, { size: 23 })),
              h('div', null,
                h('div', { className: 'kb-overline' }, 'KNOWLEDGE WORKSPACE'),
                h('h2', { className: 'kb-title' }, '知识库'))),
            h('p', { className: 'kb-subtitle' }, '把每天的对话沉淀成可复用的知识。模型负责整理候选，你逐条确认后才会写入知识库。')),
          h('div', { className: 'kb-head-right' },
            h('span', { className: 'kb-chip', title: connIsLocal ? (conn.rootDir || '') : undefined }, h('span', { className: `kb-dot ${conn ? '' : 'kb-dot--off'}` }), connChip),
            browserUrl ? h('a', { className: 'kb-open-browser', href: browserUrl, target: '_blank', rel: 'noopener noreferrer', title: '在浏览器新标签页中打开知识库' },
              h('svg', { width: 13, height: 13, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
                h('path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }),
                h('polyline', { points: '15 3 21 3 21 9' }),
                h('line', { x1: 10, y1: 14, x2: 21, y2: 3 })),
              '在浏览器中打开') : null,
            h('label', { className: 'kb-small kb-muted' }, '日期 '),
            h('input', { className: 'kb-input', style: { width: '145px' }, type: 'date', value: viewDay || safeSnap.day || '', onChange: (e) => switchDay(e.target.value), 'aria-label': '查看日期' }))),
        h('div', { className: 'kb-tabs', role: 'tablist' },
          tabs.map(([id, label, count]) => h('button', {
            key: id, type: 'button', role: 'tab', className: 'kb-tab', 'aria-selected': activeTab[0] === id,
            onClick: () => { if (id === 'candidates') openCandidates(); else setTab(id) },
          }, label, count ? h('span', { className: 'kb-tab-count' }, String(count)) : null))),
        h(Notice, { type: 'ok' }, notice),
        h(Notice, { type: 'error' }, error),
        h('div', { className: tab === 'candidates' ? 'kb-tab-pane' : 'kb-tab-pane kb-tab-pane--scroll' }, content))
    }

    return {
      name: 'dsh-knowledge-base-client',
      KnowledgeBasePage,
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'knowledge-base',
        }, KnowledgeBasePage))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'knowledge-base',
          order: 30,
          label: () => '知识库',
        }, KnowledgeBaseIcon))
        ctx.slots.inject('plugins.tab', () => ctx.slots.register({
          name: 'plugins.tab',
          id: 'knowledge-base',
          order: 30,
          label: () => '知识库',
        }, KnowledgeBasePage))
      },
    }
  },
})
