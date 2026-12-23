// 内容脚本：扫描当前 X 页面上的推文媒体 + 在媒体上注入下载按钮
(() => {
  if (window.__xmpContentLoaded) return;
  window.__xmpContentLoaded = true;

  const ARTICLE_SEL = 'article[data-testid="tweet"]';
  const BTN_CLASS = 'xmp-dl-btn';
  let lang = 'zh';

  try {
    chrome.storage.local.get('settings').then((res) => {
      const saved = res?.settings || {};
      if (saved.lang) lang = saved.lang;
    });
  } catch {
    /* ignore */
  }

  const L = (zh, en) => (lang === 'en' ? en : zh);

  function mediaKey(url) {
    try {
      const name = new URL(url).pathname.split('/').pop() || '';
      return name.split('.')[0];
    } catch {
      return '';
    }
  }

  function origUrl(url) {
    try {
      const u = new URL(url);
      if (u.hostname !== 'pbs.twimg.com') return url;
      const format = u.searchParams.get('format') || 'jpg';
      u.search = `?format=${format}&name=orig`;
      return u.toString();
    } catch {
      return url;
    }
  }

  function ownArticle(el, article) {
    return el.closest(ARTICLE_SEL) === article;
  }

  function getTweetId(article) {
    const links = article.querySelectorAll('a[href*="/status/"]');
    for (const a of links) {
      if (!a.querySelector('time')) continue;
      const m = (a.getAttribute('href') || '').match(/\/status(?:es)?\/(\d{5,25})/);
      if (m) return m[1];
    }
    for (const a of links) {
      const m = (a.getAttribute('href') || '').match(/\/status(?:es)?\/(\d{5,25})/);
      if (m) return m[1];
    }
    return null;
  }

  function getAuthor(article) {
    const block = article.querySelector('[data-testid="User-Name"]');
    if (!block) return { author: '', displayName: '' };
    for (const a of block.querySelectorAll('a[href^="/"]')) {
      const handle = (a.getAttribute('href') || '').replace(/^\//, '').split(/[/?]/)[0];
      if (handle && handle !== 'i') {
        const displayName = (block.innerText || '').split('\n')[0] || handle;
        return { author: handle, displayName };
      }
    }
    return { author: '', displayName: '' };
  }

  function collectTweet(article) {
    const tweetId = getTweetId(article);
    if (!tweetId) return null;
    const { author, displayName } = getAuthor(article);
    const textEl = article.querySelector('[data-testid="tweetText"]');
    const text = textEl ? textEl.innerText : '';
    const media = [];

    article.querySelectorAll('[data-testid="tweetPhoto"] img').forEach((img) => {
      if (!ownArticle(img, article)) return;
      const src = img.getAttribute('src') || '';
      if (!src.includes('pbs.twimg.com/media/')) return;
      const link = img.closest('a[href*="/photo/"]');
      let index = 0;
      if (link) {
        const m = (link.getAttribute('href') || '').match(/\/photo\/(\d+)/);
        if (m) index = Math.max(0, Number(m[1]) - 1);
      }
      media.push({ kind: 'photo', index, thumb: src, url: origUrl(src), key: mediaKey(src) });
    });

    article.querySelectorAll('[data-testid="videoComponent"]').forEach((comp) => {
      if (!ownArticle(comp, article)) return;
      const video = comp.querySelector('video');
      const poster = video?.getAttribute('poster') || '';
      media.push({
        kind: 'video',
        index: -1,
        thumb: poster,
        url: '',
        key: poster ? mediaKey(poster) : '',
      });
    });

    if (!media.length) return null;
    const hasVideo = media.some((m) => m.kind === 'video');
    const hasPhoto = media.some((m) => m.kind === 'photo');

    return {
      tweetId,
      author,
      displayName,
      text,
      tweetUrl: `https://x.com/${author || 'i'}/status/${tweetId}`,
      media,
      kind: hasVideo && hasPhoto ? 'mixed' : hasVideo ? 'video' : 'photo',
      count: media.length,
    };
  }

  function scanPage() {
    const seen = new Map();
    document.querySelectorAll(ARTICLE_SEL).forEach((article) => {
      const tweet = collectTweet(article);
      if (tweet && !seen.has(tweet.tweetId)) seen.set(tweet.tweetId, tweet);
    });
    return Array.from(seen.values());
  }

  function showToast(message) {
    const el = document.createElement('div');
    el.className = 'xmp-toast';
    el.textContent = message;
    document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add('xmp-toast-show'));
    setTimeout(() => {
      el.classList.remove('xmp-toast-show');
      setTimeout(() => el.remove(), 240);
    }, 1800);
  }

  async function quickDownload(article, target) {
    const tweet = collectTweet(article);
    if (!tweet) {
      showToast(L('未识别到推文', 'Tweet not recognized'));
      return;
    }
    const payload = {
      tweetId: tweet.tweetId,
      author: tweet.author,
      text: tweet.text,
    };
    if (target.kind === 'photo') {
      payload.indices = [target.index];
      payload.photoOnly = true;
      payload.fallback = [{ kind: 'photo', index: target.index, url: target.url, thumb: target.thumb }];
    } else {
      payload.pick = { thumbKey: target.key, kind: 'video' };
    }
    try {
      const result = await chrome.runtime.sendMessage({ type: 'ENQUEUE', items: [payload] });
      if (result && result.added > 0) showToast(L('已加入下载队列', 'Added to download queue'));
      else if (result && result.skipped > 0) showToast(L('已跳过：此前下载过', 'Skipped: already downloaded'));
      else showToast(L('下载失败，请重试', 'Download failed, try again'));
    } catch {
      showToast(L('下载失败，请重试', 'Download failed, try again'));
    }
  }

  const ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v10.2l3.6-3.6 1.4 1.4-6 6-6-6 1.4-1.4L10 13.2V3h2zM4 19h16v2H4z"/></svg>`;

  function ensurePositioned(el) {
    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  }

  function attachButton(container, article, target) {
    if (!container || container.querySelector(`:scope > .${BTN_CLASS}`)) return;
    ensurePositioned(container);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = BTN_CLASS;
    btn.title = L('下载该媒体', 'Download this media');
    btn.setAttribute('aria-label', L('下载该媒体', 'Download this media'));
    btn.innerHTML = ICON;
    btn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      quickDownload(article, target);
    });
    container.appendChild(btn);
  }

  function injectButtons() {
    document.querySelectorAll('[data-testid="tweetPhoto"]').forEach((photo) => {
      const article = photo.closest(ARTICLE_SEL);
      if (!article) return;
      const img = photo.querySelector('img');
      if (!img) return;
      const src = img.getAttribute('src') || '';
      if (!src.includes('pbs.twimg.com/media/')) return;
      const link = img.closest('a[href*="/photo/"]');
      let index = 0;
      if (link) {
        const m = (link.getAttribute('href') || '').match(/\/photo\/(\d+)/);
        if (m) index = Math.max(0, Number(m[1]) - 1);
      }
      attachButton(photo, article, { kind: 'photo', index, url: origUrl(src), thumb: src, key: mediaKey(src) });
    });

    document.querySelectorAll('[data-testid="videoComponent"]').forEach((comp) => {
      const article = comp.closest(ARTICLE_SEL);
      if (!article) return;
      const video = comp.querySelector('video');
      const poster = video?.getAttribute('poster') || '';
      attachButton(comp, article, { kind: 'video', key: poster ? mediaKey(poster) : '' });
    });
  }

  let injectTimer = null;
  function scheduleInject() {
    if (injectTimer) return;
    injectTimer = setTimeout(() => {
      injectTimer = null;
      injectButtons();
    }, 260);
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'SCAN_PAGE') {
      injectButtons();
      sendResponse({ url: location.href, tweets: scanPage() });
      return true;
    }
    return false;
  });

  if (document.body) {
    injectButtons();
    const observer = new MutationObserver(scheduleInject);
    observer.observe(document.body, { childList: true, subtree: true });
  }
})();
