// 后台：下载队列、去重、命名、历史落库（全部本地）
import { addHistory, hasHistory } from './shared/db.js';
import { DEFAULT_SETTINGS, getSettings, onSettingsChanged } from './shared/settings.js';
import { buildMediaList, resolveTweet } from './shared/syndication.js';
import { buildTargetPath, formatDate, mediaKey } from './shared/media.js';

const QUEUE_KEY = 'queue';
const MAX_QUEUE = 400;

let queue = [];
let settings = { ...DEFAULT_SETTINGS };
let tickTimer = null;
let pumpScheduled = false;
let persistTimer = null;

async function init() {
  settings = await getSettings();
  try {
    const stored = await chrome.storage.session.get(QUEUE_KEY);
    queue = Array.isArray(stored[QUEUE_KEY]) ? stored[QUEUE_KEY] : [];
  } catch {
    queue = [];
  }
  // Service Worker 重启后，没拿到 downloadId 的条目重新排队
  for (const item of queue) {
    if (item.status === 'starting' && !item.downloadId) item.status = 'queued';
  }
  pump();
  startTicker();
}

const ready = init();

onSettingsChanged((next) => {
  settings = next;
  pump();
});

function persist() {
  if (persistTimer) return;
  persistTimer = setTimeout(async () => {
    persistTimer = null;
    if (queue.length > MAX_QUEUE) queue = queue.slice(-MAX_QUEUE);
    try {
      await chrome.storage.session.set({ [QUEUE_KEY]: queue });
    } catch {
      /* session 存储不可用时忽略 */
    }
    updateBadge();
  }, 80);
}

function updateBadge() {
  const active = queue.filter((q) => ['queued', 'starting', 'downloading', 'paused'].includes(q.status)).length;
  try {
    chrome.action.setBadgeBackgroundColor({ color: '#1d9bf0' });
    chrome.action.setBadgeText({ text: active ? String(active) : '' });
  } catch {
    /* ignore */
  }
}

function uniquePath(path) {
  const used = new Set(queue.map((q) => String(q.filename || '').toLowerCase()));
  if (!used.has(path.toLowerCase())) return path;
  const dot = path.lastIndexOf('.');
  const base = dot > -1 ? path.slice(0, dot) : path;
  const ext = dot > -1 ? path.slice(dot) : '';
  let i = 2;
  while (used.has(`${base} (${i})${ext}`.toLowerCase())) i += 1;
  return `${base} (${i})${ext}`;
}

async function enqueue(requests) {
  await ready;
  let added = 0;
  let skipped = 0;
  let failed = 0;
  const queuedKeys = new Set(queue.map((q) => q.key));

  for (const req of (requests || []).slice(0, 80)) {
    if (!req || !req.tweetId) continue;

    const fallbackPhotos = (req.fallback || []).filter((m) => m && m.url && m.kind === 'photo');

    let tweet = null;
    let media = [];

    // 纯图片请求直接用页面上的地址，免去一次接口解析
    const useDomDirectly = Boolean(req.photoOnly) && fallbackPhotos.length > 0;
    if (!useDomDirectly) {
      try {
        tweet = await resolveTweet(req.tweetId);
      } catch {
        tweet = null;
      }
      if (tweet) media = buildMediaList(tweet, settings);
    }

    if (!media.some(Boolean)) {
      if (!fallbackPhotos.length) {
        failed += 1;
        continue;
      }
      const maxIndex = Math.max(...fallbackPhotos.map((m) => Number(m.index) || 0));
      media = new Array(maxIndex + 1).fill(null);
      for (const m of fallbackPhotos) {
        const index = Number(m.index) || 0;
        media[index] = { kind: 'photo', index, url: m.url, thumb: m.thumb || m.url };
      }
      if (!tweet) {
        tweet = {
          tweetId: String(req.tweetId),
          author: req.author || 'unknown',
          displayName: req.author || '',
          text: req.text || '',
          media: [],
        };
      }
    }

    let indices;
    if (req.pick && req.pick.thumbKey) {
      const found = media.findIndex((m) => m && mediaKey(m.thumb) === req.pick.thumbKey);
      indices = found >= 0 ? [found] : [];
    } else if (Array.isArray(req.indices) && req.indices.length) {
      indices = req.indices;
    } else {
      indices = media.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
    }

    let requestAdded = 0;
    let requestSkipped = 0;
    for (const index of indices) {
      const item = media[index];
      if (!item) continue;
      const key = `${tweet.tweetId}:${index}`;
      if (queuedKeys.has(key)) {
        skipped += 1;
        requestSkipped += 1;
        continue;
      }
      if (settings.skipDuplicates) {
        let exists = false;
        try {
          exists = await hasHistory(key);
        } catch {
          exists = false;
        }
        if (exists) {
          skipped += 1;
          requestSkipped += 1;
          continue;
        }
      }
      const target = uniquePath(
        buildTargetPath(settings, item, {
          author: tweet.author,
          tweetId: tweet.tweetId,
          text: tweet.text,
          date: formatDate(new Date(), settings.dateFormat),
        })
      );

      queue.push({
        id: crypto.randomUUID(),
        key,
        tweetId: tweet.tweetId,
        mediaIndex: index,
        kind: item.kind,
        url: item.url,
        thumb: item.thumb,
        author: tweet.author,
        displayName: tweet.displayName,
        text: tweet.text,
        tweetUrl: `https://x.com/${tweet.author || 'i'}/status/${tweet.tweetId}`,
        filename: target,
        status: 'queued',
        bytes: 0,
        total: 0,
        createdAt: Date.now(),
      });
      queuedKeys.add(key);
      added += 1;
      requestAdded += 1;
    }

    if (!requestAdded && !requestSkipped) failed += 1;
  }

  persist();
  pump();
  return { added, skipped, failed };
}

function pump() {
  if (pumpScheduled) return;
  pumpScheduled = true;
  setTimeout(() => {
    pumpScheduled = false;
    runPump();
  }, 0);
}

function runPump() {
  const limit = Math.max(1, Math.min(8, Number(settings.concurrency) || 3));
  const active = queue.filter((q) => q.status === 'downloading' || q.status === 'starting').length;
  const slots = limit - active;
  if (slots <= 0) return;
  queue
    .filter((q) => q.status === 'queued')
    .slice(0, slots)
    .forEach((item) => startItem(item));
}

async function startItem(item) {
  if (item.status !== 'queued') return;
  item.status = 'starting';
  item.startedAt = Date.now();
  item.error = '';
  try {
    const downloadId = await chrome.downloads.download({
      url: item.url,
      filename: item.filename,
      conflictAction: settings.conflictAction === 'overwrite' ? 'overwrite' : 'uniquify',
      saveAs: false,
    });
    item.downloadId = downloadId;
    item.status = 'downloading';
    startTicker();
  } catch (error) {
    item.status = 'error';
    item.error = String(error?.message || error);
  }
  persist();
  pump();
}

function startTicker() {
  if (tickTimer) return;
  tickTimer = setInterval(tick, 800);
}

function stopTicker() {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

async function finishItem(item, download) {
  if (item.status === 'done') return;
  item.status = 'done';
  item.finishedAt = Date.now();
  item.filename = download.filename || item.filename;
  item.bytes = download.fileSize > 0 ? download.fileSize : download.bytesReceived || item.bytes;
  item.total = item.bytes;
  try {
    await addHistory({
      key: item.key,
      tweetId: item.tweetId,
      mediaIndex: item.mediaIndex,
      kind: item.kind,
      author: item.author,
      displayName: item.displayName,
      text: item.text,
      tweetUrl: item.tweetUrl,
      thumb: item.thumb,
      filename: item.filename,
      file: String(item.filename).split(/[\\/]/).pop(),
      size: item.bytes,
      savedAt: item.finishedAt,
      downloadId: item.downloadId,
    });
  } catch {
    /* 历史写入失败不影响下载 */
  }
}

async function tick() {
  const items = queue.filter(
    (q) => q.downloadId && ['downloading', 'paused', 'starting'].includes(q.status)
  );
  if (!items.length) {
    stopTicker();
    return;
  }
  let changed = false;
  for (const item of items) {
    let download;
    try {
      [download] = await chrome.downloads.search({ id: item.downloadId });
    } catch {
      continue;
    }
    if (!download) continue;
    if (download.bytesReceived !== item.bytes || download.fileSize !== item.total) {
      item.bytes = download.bytesReceived || 0;
      if (download.fileSize > 0) item.total = download.fileSize;
      changed = true;
    }
    if (download.state === 'complete') {
      await finishItem(item, download);
      changed = true;
    } else if (download.state === 'interrupted') {
      if (item.status !== 'error') {
        item.status = 'error';
        item.error = download.error || 'interrupted';
        changed = true;
      }
    } else if (download.paused) {
      if (item.status !== 'paused') {
        item.status = 'paused';
        changed = true;
      }
    } else if (item.status !== 'downloading') {
      item.status = 'downloading';
      changed = true;
    }
  }
  if (changed) persist();
  pump();
  if (!queue.some((q) => ['downloading', 'paused'].includes(q.status))) stopTicker();
}

chrome.downloads.onChanged.addListener(() => {
  tick();
});

async function cancelItem(id) {
  const item = queue.find((q) => q.id === id);
  if (!item) return;
  if (item.downloadId) {
    try {
      await chrome.downloads.cancel(item.downloadId);
    } catch {
      /* ignore */
    }
  }
  item.status = 'canceled';
  item.error = '';
  persist();
  pump();
}

async function retryItem(id) {
  const item = queue.find((q) => q.id === id);
  if (!item) return;
  item.status = 'queued';
  item.error = '';
  item.bytes = 0;
  item.total = 0;
  item.downloadId = undefined;
  persist();
  pump();
}

async function pauseAll() {
  for (const item of queue) {
    if (item.status === 'downloading' && item.downloadId) {
      try {
        await chrome.downloads.pause(item.downloadId);
        item.status = 'paused';
      } catch {
        /* ignore */
      }
    }
  }
  persist();
}

async function resumeAll() {
  for (const item of queue) {
    if (item.status === 'paused' && item.downloadId) {
      try {
        await chrome.downloads.resume(item.downloadId);
        item.status = 'downloading';
      } catch {
        /* ignore */
      }
    }
  }
  persist();
  startTicker();
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    await ready;
    try {
      switch (message?.type) {
        case 'ENQUEUE':
          sendResponse(await enqueue(message.items));
          break;
        case 'QUEUE_STATE':
          sendResponse({ queue, settings });
          break;
        case 'QUEUE_CANCEL':
          await cancelItem(message.id);
          sendResponse({ ok: true });
          break;
        case 'QUEUE_RETRY':
          await retryItem(message.id);
          sendResponse({ ok: true });
          break;
        case 'QUEUE_PAUSE_ALL':
          await pauseAll();
          sendResponse({ ok: true });
          break;
        case 'QUEUE_RESUME_ALL':
          await resumeAll();
          sendResponse({ ok: true });
          break;
        case 'QUEUE_CLEAR_DONE':
          queue = queue.filter((q) => !['done', 'canceled'].includes(q.status));
          persist();
          sendResponse({ ok: true });
          break;
        case 'SHOW_IN_FOLDER': {
          const item = queue.find((q) => q.id === message.id || q.downloadId === message.downloadId);
          if (item?.downloadId) {
            try {
              chrome.downloads.show(item.downloadId);
            } catch {
              /* ignore */
            }
          }
          sendResponse({ ok: true });
          break;
        }
        case 'PING':
          sendResponse({ ok: true });
          break;
        default:
          sendResponse({ ok: false, error: 'unknown message' });
      }
    } catch (error) {
      sendResponse({ ok: false, error: String(error?.message || error) });
    }
  })();
  return true;
});

// 右键菜单：下载当前推文的全部媒体
chrome.runtime.onInstalled.addListener(() => {
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'xbd-download-tweet',
        title: '下载该推文的媒体 / Download tweet media',
        contexts: ['image', 'video', 'link', 'page'],
        documentUrlPatterns: ['https://x.com/*', 'https://twitter.com/*'],
      });
    });
  } catch {
    /* ignore */
  }
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== 'xbd-download-tweet') return;
  const candidates = [info.linkUrl, info.pageUrl, info.srcUrl];
  const match = candidates
    .filter(Boolean)
    .map((url) => String(url).match(/\/status(?:es)?\/(\d{5,25})/))
    .find(Boolean);
  if (!match) return;
  await enqueue([{ tweetId: match[1] }]);
});
