import { DEFAULT_SETTINGS, getSettings, saveSettings } from '../shared/settings.js';
import { applyI18n, setLang, t } from '../shared/i18n.js';
import { formatBytes, parseTweetUrls } from '../shared/media.js';
import { resolveTweet } from '../shared/syndication.js';
import { clearHistory, deleteHistory, listHistory } from '../shared/db.js';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const STATUS_KEY = {
  queued: 'queue.statusQueued',
  starting: 'queue.statusStarting',
  downloading: 'queue.statusDownloading',
  paused: 'queue.statusPaused',
  done: 'queue.statusDone',
  error: 'queue.statusError',
  canceled: 'queue.statusCanceled',
};

const state = {
  settings: { ...DEFAULT_SETTINGS },
  page: { tweets: [], selected: new Set(), filter: 'all', scanned: false },
  link: { tweets: [], selected: new Set(), filter: 'all' },
  queue: [],
  history: [],
  historyQuery: '',
  historyFilter: 'all',
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

let toastTimer = null;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-show'), 2400);
}

/* ---------- 主题 / 语言 ---------- */

function resolveTheme(preference) {
  if (preference === 'light' || preference === 'dark') return preference;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

const ICON_MOON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M13.2 2.4a9.4 9.4 0 1 0 8.4 12.2 7.4 7.4 0 0 1-8.4-12.2z"/></svg>`;
const ICON_SUN = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6"/></svg>`;

function applyTheme() {
  const theme = resolveTheme(state.settings.theme);
  document.documentElement.dataset.theme = theme;
  $('#themeToggle').innerHTML = theme === 'dark' ? ICON_SUN : ICON_MOON;
}

function applyLanguage() {
  setLang(state.settings.lang);
  applyI18n();
  $('#setLang').value = state.settings.lang;
  $('#setDateFormat').value = state.settings.dateFormat;
  $('#scanBtn').textContent = state.page.scanned ? t('page.rescan') : t('page.scan');
  renderPage();
  renderLink();
  renderQueue();
  renderHistory();
  updatePageFooter();
  updateLinkFooter();
}

/* ---------- Tab ---------- */

function switchTab(name) {
  $$('.tab').forEach((btn) => btn.classList.toggle('is-active', btn.dataset.tab === name));
  $$('.panel').forEach((panel) => {
    panel.classList.toggle('is-active', panel.id === `panel-${name}`);
  });
  if (name === 'queue') refreshQueue();
  if (name === 'history') loadHistory();
  if (name === 'settings') refreshUsage();
}

/* ---------- 页面 Tab ---------- */

function tweetMatchesFilter(tweet, filter) {
  if (filter === 'all') return true;
  return (tweet.media || []).some((m) => (filter === 'photo' ? m.kind === 'photo' : m.kind !== 'photo'));
}

function renderTweetRow(tweet, selected) {
  const first = (tweet.media || []).find((m) => m.thumb) || {};
  const hasVideo = (tweet.media || []).some((m) => m.kind !== 'photo');
  const count = (tweet.media || []).length;
  return `<div class="item ${selected ? 'is-selected' : ''}" data-id="${escapeHtml(tweet.tweetId)}">
    <input type="checkbox" ${selected ? 'checked' : ''} />
    <div class="thumb">
      ${first.thumb ? `<img src="${escapeHtml(first.thumb)}" loading="lazy" referrerpolicy="no-referrer" alt="" />` : ''}
      ${count ? `<span class="badge">${count}</span>` : ''}
    </div>
    <div class="meta">
      <div class="title">${escapeHtml(tweet.displayName || tweet.author || tweet.tweetId)}</div>
      <div class="text">${escapeHtml((tweet.text || '').slice(0, 110) || '—')}</div>
      <div class="sub">
        <span>@${escapeHtml(tweet.author || '')}</span>
        <span>·</span>
        <span>${escapeHtml(t('page.mediaUnit', { n: count }))}</span>
        ${hasVideo ? '<span class="tag video">VID</span>' : '<span class="tag">IMG</span>'}
      </div>
    </div>
  </div>`;
}

function renderPage() {
  const list = $('#pageList');
  const tweets = state.page.tweets.filter((tw) => tweetMatchesFilter(tw, state.page.filter));
  if (!tweets.length) {
    list.innerHTML = `<div class="empty">${escapeHtml(
      state.page.scanned ? t('page.noMedia') : t('page.empty')
    )}</div>`;
  } else {
    list.innerHTML = tweets
      .map((tweet) => renderTweetRow(tweet, state.page.selected.has(tweet.tweetId)))
      .join('');
  }
  updatePageFooter();
}

function updatePageFooter() {
  const count = state.page.selected.size;
  const button = $('#pageDownload');
  button.textContent = `${t('page.download')} (${count})`;
  button.disabled = count === 0;
  $('#pageSelCount').textContent = count ? t('page.selected', { n: count }) : '';
  const visible = state.page.tweets.filter((tw) => tweetMatchesFilter(tw, state.page.filter));
  $('#pageSelectAll').checked = visible.length > 0 && visible.every((tw) => state.page.selected.has(tw.tweetId));
}

async function scanPage() {
  const button = $('#scanBtn');
  if (button.disabled) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https:\/\/(x|twitter)\.com\//.test(tab.url || '')) {
    toast(t('toast.needX'));
    return;
  }
  button.disabled = true;
  button.textContent = t('page.scanning');
  try {
    let response;
    try {
      response = await chrome.tabs.sendMessage(tab.id, { type: 'SCAN_PAGE' });
    } catch {
      await chrome.scripting
        .insertCSS({ target: { tabId: tab.id }, files: ['src/content/content.css'] })
        .catch(() => {});
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['src/content/content.js'],
      });
      response = await chrome.tabs.sendMessage(tab.id, { type: 'SCAN_PAGE' });
    }
    const tweets = response?.tweets || [];
    state.page.tweets = tweets;
    state.page.scanned = true;
    state.page.selected = new Set(tweets.map((tw) => tw.tweetId));
    renderPage();
    if (!tweets.length) toast(t('toast.scanEmpty'));
  } catch {
    toast(t('toast.failed'));
  } finally {
    button.disabled = false;
    button.textContent = state.page.scanned ? t('page.rescan') : t('page.scan');
  }
}

async function enqueue(items) {
  if (!items.length) {
    toast(t('toast.selectFirst'));
    return;
  }
  let result;
  try {
    result = await chrome.runtime.sendMessage({ type: 'ENQUEUE', items });
  } catch {
    toast(t('toast.failed'));
    return;
  }
  if (!result || typeof result.added !== 'number') {
    toast(t('toast.failed'));
    return;
  }
  toast(t('toast.enqueued', { added: result.added, skipped: result.skipped, failed: result.failed }));
  await refreshQueue();
  if (result.added > 0) switchTab('queue');
}

function downloadPageSelected() {
  const items = state.page.tweets
    .filter((tw) => state.page.selected.has(tw.tweetId))
    .map((tw) => ({
      tweetId: tw.tweetId,
      author: tw.author,
      text: tw.text,
      photoOnly: tw.kind === 'photo',
      fallback: (tw.media || [])
        .filter((m) => m.kind === 'photo' && m.url)
        .map((m) => ({ kind: 'photo', index: m.index, url: m.url, thumb: m.thumb })),
    }));
  return enqueue(items);
}

/* ---------- 链接 Tab ---------- */

function renderLink() {
  const list = $('#linkList');
  if (!state.link.tweets.length) {
    list.innerHTML = `<div class="empty">${escapeHtml(t('link.hint'))}</div>`;
    updateLinkFooter();
    return;
  }
  list.innerHTML = state.link.tweets
    .map((tweet) => {
      if (tweet.error) {
        return `<div class="item" data-id="${escapeHtml(tweet.tweetId)}">
          <input type="checkbox" disabled />
          <div class="thumb"></div>
          <div class="meta">
            <div class="title">${escapeHtml(tweet.tweetId)}</div>
            <div class="sub"><span class="tag error">!</span><span>${escapeHtml(t('link.fail'))}</span></div>
          </div>
        </div>`;
      }
      return renderTweetRow(tweet, state.link.selected.has(tweet.tweetId));
    })
    .join('');
  updateLinkFooter();
}

function updateLinkFooter() {
  const count = state.link.selected.size;
  const button = $('#linkDownload');
  button.textContent = `${t('page.download')} (${count})`;
  button.disabled = count === 0;
  $('#linkSelCount').textContent = count ? t('page.selected', { n: count }) : '';
  const selectable = state.link.tweets.filter((tw) => !tw.error);
  $('#linkSelectAll').checked = selectable.length > 0 && selectable.every((tw) => state.link.selected.has(tw.tweetId));
}

async function parseLinks() {
  const button = $('#parseBtn');
  if (button.disabled) return;
  const parsed = parseTweetUrls($('#linkInput').value);
  if (!parsed.length) {
    toast(t('link.invalid'));
    return;
  }
  const existing = new Set(state.link.tweets.map((tw) => tw.tweetId));
  const targets = parsed.filter((item) => !existing.has(item.tweetId));
  if (!targets.length) {
    toast(t('link.dup'));
    return;
  }
  button.disabled = true;
  button.textContent = t('link.parsing');
  $('#linkStatus').textContent = '';
  try {
    const results = await Promise.all(
      targets.map(async ({ tweetId, author }) => {
        try {
          const tweet = await resolveTweet(tweetId);
          return {
            tweetId,
            author: tweet.author || author || '',
            displayName: tweet.displayName || tweet.author || tweetId,
            text: tweet.text || '',
            media: tweet.media.map((m) => ({
              kind: m.type === 'photo' ? 'photo' : 'video',
              thumb: m.thumb,
              index: 0,
            })),
            error: false,
          };
        } catch {
          return { tweetId, author: author || '', displayName: tweetId, text: '', media: [], error: true };
        }
      })
    );
    state.link.tweets = [...results, ...state.link.tweets];
    results.filter((item) => !item.error).forEach((item) => state.link.selected.add(item.tweetId));
    renderLink();
    const okCount = results.filter((item) => !item.error).length;
    $('#linkStatus').textContent = okCount === results.length ? t('link.ready') : `${okCount}/${results.length}`;
    if (!okCount) toast(t('link.fail'));
  } finally {
    button.disabled = false;
    button.textContent = t('link.parse');
  }
}

function downloadLinkSelected() {
  const items = state.link.tweets
    .filter((tw) => !tw.error && state.link.selected.has(tw.tweetId))
    .map((tw) => ({ tweetId: tw.tweetId, author: tw.author, text: tw.text }));
  return enqueue(items);
}

/* ---------- 队列 Tab ---------- */

async function refreshQueue() {
  let response;
  try {
    response = await chrome.runtime.sendMessage({ type: 'QUEUE_STATE' });
  } catch {
    response = null;
  }
  if (response && Array.isArray(response.queue)) {
    state.queue = response.queue;
  } else {
    try {
      const stored = await chrome.storage.session.get('queue');
      state.queue = Array.isArray(stored.queue) ? stored.queue : [];
    } catch {
      state.queue = [];
    }
  }
  renderQueue();
}

function renderQueue() {
  const queue = state.queue;
  const active = queue.filter((item) => item.status === 'downloading').length;
  const queued = queue.filter((item) => ['queued', 'starting'].includes(item.status)).length;
  const done = queue.filter((item) => item.status === 'done').length;
  const failed = queue.filter((item) => item.status === 'error').length;
  $('#queueSummary').textContent = t('queue.summary', { active, queued, done, failed });

  const list = $('#queueList');
  if (!queue.length) {
    list.innerHTML = `<div class="empty">${escapeHtml(t('queue.empty'))}</div>`;
    return;
  }

  const order = { downloading: 0, starting: 1, paused: 2, queued: 3, error: 4, done: 5, canceled: 6 };
  const items = [...queue].sort((a, b) => {
    const delta = (order[a.status] ?? 9) - (order[b.status] ?? 9);
    if (delta !== 0) return delta;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });

  list.innerHTML = items
    .map((item) => {
      const percent = item.total > 0 ? Math.min(100, Math.round((item.bytes / item.total) * 100)) : 0;
      const indeterminate =
        ['downloading', 'starting'].includes(item.status) && !(item.total > 0);
      const barClass =
        item.status === 'error'
          ? 'is-error'
          : item.status === 'done'
            ? 'is-done'
            : indeterminate
              ? 'is-indeterminate'
              : '';
      const sizeText =
        item.total > 0
          ? `${formatBytes(item.bytes)} / ${formatBytes(item.total)}`
          : formatBytes(item.bytes);
      const statusText = t(STATUS_KEY[item.status] || 'queue.statusQueued');
      const actions = [];
      if (['downloading', 'paused', 'queued', 'starting'].includes(item.status)) {
        actions.push(`<button class="mini-btn danger" data-act="cancel" data-id="${item.id}">${escapeHtml(t('queue.cancel'))}</button>`);
      }
      if (item.status === 'error' || item.status === 'canceled') {
        actions.push(`<button class="mini-btn" data-act="retry" data-id="${item.id}">${escapeHtml(t('queue.retry'))}</button>`);
      }
      if (item.status === 'done' && item.downloadId) {
        actions.push(`<button class="mini-btn" data-act="show" data-id="${item.id}">${escapeHtml(t('history.showInFolder'))}</button>`);
      }
      return `<div class="item queue-item">
        <div class="thumb">${item.thumb ? `<img src="${escapeHtml(item.thumb)}" loading="lazy" referrerpolicy="no-referrer" alt="" />` : ''}</div>
        <div class="meta">
          <div class="title">@${escapeHtml(item.author || '')} <span class="tag ${item.kind === 'photo' ? '' : 'video'}">${item.kind === 'photo' ? 'IMG' : item.kind === 'gif' ? 'GIF' : 'VID'}</span></div>
          <div class="text">${escapeHtml(String(item.filename || '').split(/[\\/]/).pop() || '')}</div>
          <div class="progress ${barClass}"><span style="width:${percent}%"></span></div>
          <div class="sub"><span>${escapeHtml(statusText)}</span><span>·</span><span>${escapeHtml(sizeText)}</span></div>
        </div>
        <div class="actions">${actions.join('')}</div>
      </div>`;
    })
    .join('');
}

async function queueCommand(type, extra = {}) {
  try {
    await chrome.runtime.sendMessage({ type, ...extra });
  } catch {
    /* ignore */
  }
  await refreshQueue();
}

/* ---------- 历史 Tab ---------- */

async function loadHistory() {
  try {
    state.history = await listHistory({ query: state.historyQuery, kind: state.historyFilter });
  } catch {
    state.history = [];
  }
  renderHistory();
}

function renderHistory() {
  const list = $('#historyList');
  if (!state.history.length) {
    list.innerHTML = `<div class="empty">${escapeHtml(t('history.empty'))}</div>`;
    return;
  }
  list.innerHTML = state.history
    .map((record) => {
      const kindTag = record.kind === 'photo' ? 'IMG' : record.kind === 'gif' ? 'GIF' : 'VID';
      const date = record.savedAt ? new Date(record.savedAt).toLocaleString() : '';
      return `<div class="item" data-key="${escapeHtml(record.key)}">
        <div class="thumb">${record.thumb ? `<img src="${escapeHtml(record.thumb)}" loading="lazy" referrerpolicy="no-referrer" alt="" />` : ''}</div>
        <div class="meta">
          <div class="title">${escapeHtml(record.file || record.filename || '')}</div>
          <div class="text">${escapeHtml((record.text || '').slice(0, 90) || (record.author ? `@${record.author}` : ''))}</div>
          <div class="sub">
            <span class="tag ${record.kind === 'photo' ? '' : 'video'}">${kindTag}</span>
            <span>${escapeHtml(date)}</span>
            <span>·</span>
            <span>${escapeHtml(formatBytes(record.size))}</span>
          </div>
        </div>
        <div class="actions">
          ${record.tweetUrl ? `<button class="mini-btn" data-act="open" data-url="${escapeHtml(record.tweetUrl)}">${escapeHtml(t('history.openTweet'))}</button>` : ''}
          <button class="mini-btn danger" data-act="delete" data-key="${escapeHtml(record.key)}">${escapeHtml(t('history.delete'))}</button>
        </div>
      </div>`;
    })
    .join('');
}

async function refreshUsage() {
  try {
    const rows = await listHistory();
    const bytes = rows.reduce((sum, row) => sum + (Number(row.size) || 0), 0);
    $('#storageUsage').textContent = t('settings.usage', {
      n: rows.length,
      size: formatBytes(bytes),
    });
  } catch {
    $('#storageUsage').textContent = '';
  }
}

let pendingClear = false;
let clearTimer = null;
async function confirmClearHistory(button) {
  const original = button.dataset.originalLabel || button.textContent;
  if (!pendingClear) {
    pendingClear = true;
    button.dataset.originalLabel = original;
    button.textContent = t('history.confirmAgain');
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => {
      pendingClear = false;
      button.textContent = original;
    }, 2600);
    return;
  }
  clearTimeout(clearTimer);
  pendingClear = false;
  await clearHistory();
  button.textContent = original;
  await loadHistory();
  await refreshUsage();
  toast(t('toast.historyCleared'));
}

function csvCell(value) {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

async function exportHistory(format) {
  const rows = await listHistory();
  if (!rows.length) {
    toast(t('history.empty'));
    return;
  }
  let content;
  let mime;
  if (format === 'csv') {
    const header = ['file', 'kind', 'author', 'size', 'savedAt', 'tweetUrl', 'tweetId', 'text'];
    content = [header.join(',')]
      .concat(
        rows.map((row) =>
          [row.file, row.kind, row.author, row.size, new Date(row.savedAt || 0).toISOString(), row.tweetUrl, row.tweetId, row.text]
            .map(csvCell)
            .join(',')
        )
      )
      .join('\n');
    content = `\ufeff${content}`;
    mime = 'text/csv';
  } else {
    content = JSON.stringify(rows, null, 2);
    mime = 'application/json';
  }
  try {
    await chrome.downloads.download({
      url: `data:${mime};charset=utf-8,${encodeURIComponent(content)}`,
      filename: `x-media-plucker-history-${Date.now()}.${format === 'csv' ? 'csv' : 'json'}`,
      saveAs: true,
    });
    toast(t('toast.exported'));
  } catch {
    toast(t('toast.failed'));
  }
}

/* ---------- 设置 ---------- */

function fillSettings() {
  const s = state.settings;
  $('#setFilename').value = s.filenameTemplate;
  $('#setFolder').value = s.folderTemplate;
  $('#setDateFormat').value = s.dateFormat;
  $('#setPrefix').value = s.prefix;
  $('#setSuffix').value = s.suffix;
  $('#setConflict').value = s.conflictAction;
  $('#setConcurrency').value = s.concurrency;
  $('#setQuality').value = s.quality;
  $('#setDedupe').checked = Boolean(s.skipDuplicates);
  $('#setTheme').value = s.theme;
  $('#setLang').value = s.lang;
}

async function persistSettings(patch, { silent = false } = {}) {
  state.settings = await saveSettings(patch);
  applyTheme();
  if (!silent) toast(t('settings.saved'));
}

async function exportSettings() {
  const content = JSON.stringify(state.settings, null, 2);
  try {
    await chrome.downloads.download({
      url: `data:application/json;charset=utf-8,${encodeURIComponent(content)}`,
      filename: 'x-media-plucker-settings.json',
      saveAs: true,
    });
    toast(t('toast.exported'));
  } catch {
    toast(t('toast.failed'));
  }
}

function importSettingsFile(file) {
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(String(reader.result || '{}'));
      const patch = { ...DEFAULT_SETTINGS };
      for (const key of Object.keys(DEFAULT_SETTINGS)) {
        if (parsed[key] !== undefined) patch[key] = parsed[key];
      }
      state.settings = await saveSettings(patch);
      fillSettings();
      applyLanguage();
      applyTheme();
      toast(t('toast.imported'));
    } catch {
      toast(t('toast.failed'));
    }
  };
  reader.readAsText(file);
}

/* ---------- 事件绑定 ---------- */

function bindEvents() {
  $$('.tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  $('#themeToggle').addEventListener('click', async () => {
    const next = resolveTheme(state.settings.theme) === 'dark' ? 'light' : 'dark';
    $('#setTheme').value = next;
    await persistSettings({ theme: next }, { silent: true });
  });

  // 页面
  $('#scanBtn').addEventListener('click', scanPage);
  $('#pageFilters').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    state.page.filter = chip.dataset.filter;
    $$('#pageFilters .chip').forEach((c) => c.classList.toggle('is-active', c === chip));
    renderPage();
  });
  $('#pageList').addEventListener('click', (event) => {
    const row = event.target.closest('.item');
    if (!row) return;
    const checkbox = row.querySelector('input[type="checkbox"]');
    if (!checkbox) return;
    if (event.target !== checkbox) checkbox.checked = !checkbox.checked;
    const id = row.dataset.id;
    if (checkbox.checked) state.page.selected.add(id);
    else state.page.selected.delete(id);
    row.classList.toggle('is-selected', checkbox.checked);
    updatePageFooter();
  });
  $('#pageSelectAll').addEventListener('change', (event) => {
    const checked = event.target.checked;
    const visible = state.page.tweets.filter((tw) => tweetMatchesFilter(tw, state.page.filter));
    visible.forEach((tw) => (checked ? state.page.selected.add(tw.tweetId) : state.page.selected.delete(tw.tweetId)));
    renderPage();
  });
  $('#pageDownload').addEventListener('click', downloadPageSelected);

  // 链接
  $('#parseBtn').addEventListener('click', parseLinks);
  $('#linkList').addEventListener('click', (event) => {
    const row = event.target.closest('.item');
    if (!row || !row.dataset.id) return;
    const tweet = state.link.tweets.find((tw) => tw.tweetId === row.dataset.id);
    if (!tweet || tweet.error) return;
    const checkbox = row.querySelector('input[type="checkbox"]');
    if (event.target !== checkbox) checkbox.checked = !checkbox.checked;
    if (checkbox.checked) state.link.selected.add(tweet.tweetId);
    else state.link.selected.delete(tweet.tweetId);
    row.classList.toggle('is-selected', checkbox.checked);
    updateLinkFooter();
  });
  $('#linkSelectAll').addEventListener('change', (event) => {
    const checked = event.target.checked;
    state.link.tweets
      .filter((tw) => !tw.error)
      .forEach((tw) => (checked ? state.link.selected.add(tw.tweetId) : state.link.selected.delete(tw.tweetId)));
    renderLink();
  });
  $('#linkDownload').addEventListener('click', downloadLinkSelected);

  // 队列
  $('#pauseAll').addEventListener('click', () => queueCommand('QUEUE_PAUSE_ALL'));
  $('#resumeAll').addEventListener('click', () => queueCommand('QUEUE_RESUME_ALL'));
  $('#retryFailed').addEventListener('click', async () => {
    const failed = state.queue.filter((item) => item.status === 'error' || item.status === 'canceled');
    for (const item of failed) await queueCommand('QUEUE_RETRY', { id: item.id });
    await refreshQueue();
  });
  $('#clearDone').addEventListener('click', () => queueCommand('QUEUE_CLEAR_DONE'));
  $('#queueList').addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    const { act, id } = button.dataset;
    if (act === 'cancel') await queueCommand('QUEUE_CANCEL', { id });
    else if (act === 'retry') await queueCommand('QUEUE_RETRY', { id });
    else if (act === 'show') await queueCommand('SHOW_IN_FOLDER', { id });
  });

  // 历史
  let searchTimer = null;
  $('#historySearch').addEventListener('input', (event) => {
    clearTimeout(searchTimer);
    const value = event.target.value;
    searchTimer = setTimeout(() => {
      state.historyQuery = value;
      loadHistory();
    }, 200);
  });
  $('#historyFilters').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    state.historyFilter = chip.dataset.filter;
    $$('#historyFilters .chip').forEach((c) => c.classList.toggle('is-active', c === chip));
    loadHistory();
  });
  $('#historyList').addEventListener('click', async (event) => {
    const button = event.target.closest('button[data-act]');
    if (!button) return;
    if (button.dataset.act === 'open') {
      chrome.tabs.create({ url: button.dataset.url });
    } else if (button.dataset.act === 'delete') {
      await deleteHistory(button.dataset.key);
      await loadHistory();
      await refreshUsage();
    }
  });
  $('#exportJson').addEventListener('click', () => exportHistory('json'));
  $('#exportCsv').addEventListener('click', () => exportHistory('csv'));
  $('#clearHistoryBtn').addEventListener('click', (event) => confirmClearHistory(event.target));
  $('#clearHistory2').addEventListener('click', (event) => {
    confirmClearHistory(event.target);
  });

  // 设置
  $('#setFilename').addEventListener('change', (event) => persistSettings({ filenameTemplate: event.target.value }));
  $('#setFolder').addEventListener('change', (event) => persistSettings({ folderTemplate: event.target.value }));
  $('#setDateFormat').addEventListener('change', (event) => persistSettings({ dateFormat: event.target.value }));
  $('#setPrefix').addEventListener('change', (event) => persistSettings({ prefix: event.target.value }));
  $('#setSuffix').addEventListener('change', (event) => persistSettings({ suffix: event.target.value }));
  $('#setConflict').addEventListener('change', (event) => persistSettings({ conflictAction: event.target.value }));
  $('#setConcurrency').addEventListener('change', (event) => {
    const value = Math.max(1, Math.min(8, Number(event.target.value) || 3));
    event.target.value = value;
    persistSettings({ concurrency: value });
  });
  $('#setQuality').addEventListener('change', (event) => persistSettings({ quality: event.target.value }));
  $('#setDedupe').addEventListener('change', (event) => persistSettings({ skipDuplicates: event.target.checked }));
  $('#setTheme').addEventListener('change', (event) => persistSettings({ theme: event.target.value }, { silent: true }));
  $('#setLang').addEventListener('change', async (event) => {
    await persistSettings({ lang: event.target.value }, { silent: true });
    applyLanguage();
  });
  $('#exportSettings').addEventListener('click', exportSettings);
  $('#importSettings').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) importSettingsFile(file);
    event.target.value = '';
  });
  $('#varChips').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    const field = document.activeElement === $('#setFolder') ? $('#setFolder') : $('#setFilename');
    const token = chip.dataset.var;
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? field.value.length;
    field.value = field.value.slice(0, start) + token + field.value.slice(end);
    field.focus();
    field.selectionStart = field.selectionEnd = start + token.length;
    persistSettings(
      field.id === 'setFolder' ? { folderTemplate: field.value } : { filenameTemplate: field.value },
      { silent: true }
    );
  });

  // 队列实时更新
  chrome.storage.session.onChanged.addListener((changes) => {
    if (changes.queue) {
      state.queue = changes.queue.newValue || [];
      if ($('#panel-queue').classList.contains('is-active')) renderQueue();
    }
  });

  window
    .matchMedia('(prefers-color-scheme: dark)')
    .addEventListener('change', () => {
      if (state.settings.theme === 'system') applyTheme();
    });
}

/* ---------- 启动 ---------- */

async function boot() {
  state.settings = await getSettings();
  applyTheme();
  setLang(state.settings.lang);
  applyI18n();
  fillSettings();
  bindEvents();
  renderPage();
  renderLink();
  await refreshQueue();
  await loadHistory();
  await refreshUsage();
  $('#scanBtn').textContent = t('page.scan');
}

boot();
