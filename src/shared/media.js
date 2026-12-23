// 媒体相关的纯函数：链接解析、原图地址、清晰度选择、文件名渲染

const ILLEGAL_CHARS = /[\\/:*?"<>|\u0000-\u001f]/g;
const RESERVED_NAMES = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** 从推文链接中解析出 tweetId，支持 x.com / twitter.com / 纯数字 ID */
export function parseTweetUrl(input) {
  const text = String(input || '').trim();
  if (!text) return null;
  const idOnly = text.match(/^(\d{1,25})$/);
  if (idOnly) return { tweetId: idOnly[1], author: null };
  const m = text.match(
    /(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/(?:#!\/)?([A-Za-z0-9_]{1,20})\/status(?:es)?\/(\d{1,25})/i
  );
  if (!m) return null;
  return { author: m[1], tweetId: m[2] };
}

/** 解析文本中所有推文链接（去重） */
export function parseTweetUrls(input) {
  const result = [];
  const seen = new Set();
  for (const line of String(input || '').split(/\s+/)) {
    const parsed = parseTweetUrl(line);
    if (parsed && !seen.has(parsed.tweetId)) {
      seen.add(parsed.tweetId);
      result.push(parsed);
    }
  }
  return result;
}

/** 把 pbs.twimg.com 的图片地址转成原图 */
export function photoOrigUrl(url) {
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

/** 缩略图地址（用于预览和历史列表） */
export function thumbUrl(url) {
  try {
    const u = new URL(url);
    if (u.hostname !== 'pbs.twimg.com') return url;
    const format = u.searchParams.get('format') || 'jpg';
    u.search = `?format=${format}&name=small`;
    return u.toString();
  } catch {
    return url;
  }
}

/** 在 mp4 变体里按设置挑选清晰度：best = 最高码率，small = 最低码率 */
export function pickVideoVariant(variants = [], quality = 'best') {
  const mp4 = (variants || []).filter((v) => v && v.url && /mp4/i.test(v.content_type || ''));
  if (!mp4.length) return null;
  mp4.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
  return quality === 'small' ? mp4[mp4.length - 1] : mp4[0];
}

/** 根据媒体类型和地址推断扩展名 */
export function extFor(kind, url) {
  if (kind === 'photo') {
    try {
      const format = new URL(url).searchParams.get('format');
      if (format) return format.replace('jpeg', 'jpg');
    } catch {
      /* ignore */
    }
    const m = /\.(jpg|jpeg|png|webp|gif)(?:$|\?)/i.exec(String(url));
    return m ? m[1].toLowerCase().replace('jpeg', 'jpg') : 'jpg';
  }
  return 'mp4';
}

/** 推文链接中的媒体唯一标识（图片/视频缩略图文件名去扩展名） */
export function mediaKey(url) {
  try {
    const name = new URL(url).pathname.split('/').pop() || '';
    return name.split('.')[0];
  } catch {
    return '';
  }
}

export function formatDate(date = new Date(), fmt = 'YYYY-MM-DD') {
  const pad = (n) => String(n).padStart(2, '0');
  return String(fmt || 'YYYY-MM-DD')
    .replace(/YYYY/g, date.getFullYear())
    .replace(/MM/g, pad(date.getMonth() + 1))
    .replace(/DD/g, pad(date.getDate()))
    .replace(/HH/g, pad(date.getHours()))
    .replace(/mm/g, pad(date.getMinutes()))
    .replace(/ss/g, pad(date.getSeconds()));
}

/** 单个路径段清洗：去掉非法字符、首尾点空格，限制长度 */
export function safeSegment(input, max = 80) {
  let s = String(input ?? '')
    .replace(ILLEGAL_CHARS, '_')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/^[.\s]+|[.\s]+$/g, '');
  s = s.slice(0, max).trim();
  if (!s || RESERVED_NAMES.test(s)) s = s ? `_${s}` : '';
  return s;
}

export function renderTemplate(template, context) {
  return String(template || '').replace(/\{(\w+)\}/g, (match, key) => {
    const value = context[key];
    return value === undefined || value === null ? '' : String(value);
  });
}

function buildContext({ author, tweetId, index, kind, text, date }) {
  return {
    author: author || 'unknown',
    tweetId: tweetId || '',
    index: String((index ?? 0) + 1),
    type: kind || 'media',
    text: String(text || '').replace(/https?:\/\/\S+/g, '').trim().slice(0, 24),
    date: date || formatDate(new Date(), 'YYYY-MM-DD'),
  };
}

/** 生成 downloads API 使用的相对路径，如 "X Media Plucker/elonmusk/xxx_2026-12-23_1.jpg" */
export function buildTargetPath(settings, media, meta) {
  const context = buildContext({
    author: meta.author,
    tweetId: meta.tweetId,
    index: media.index,
    kind: media.kind,
    text: meta.text,
    date: meta.date,
  });

  let base = renderTemplate(settings.filenameTemplate, context);
  if (settings.prefix) base = `${settings.prefix}${base}`;
  if (settings.suffix) base = `${base}${settings.suffix}`;
  base = safeSegment(base, 90);
  if (!base) base = safeSegment(`${context.author}_${context.tweetId}_${context.index}`, 90) || 'media';

  const folder = String(settings.folderTemplate || '')
    .split('/')
    .map((seg) => safeSegment(renderTemplate(seg, context), 40))
    .filter(Boolean)
    .join('/');

  const filename = `${base}.${extFor(media.kind, media.url)}`;
  return folder ? `${folder}/${filename}` : filename;
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), units.length - 1);
  const value = n / Math.pow(1024, i);
  return `${value >= 10 || i === 0 ? Math.round(value) : value.toFixed(1)} ${units[i]}`;
}

export function kindLabel(kind) {
  if (kind === 'photo') return 'IMG';
  if (kind === 'gif') return 'GIF';
  return 'VID';
}
