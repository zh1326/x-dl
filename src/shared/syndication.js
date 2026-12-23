// 通过 X 的公开 syndication 接口解析推文媒体信息（无需登录）
import { photoOrigUrl, thumbUrl, pickVideoVariant } from './media.js';

const CACHE_TTL = 10 * 60 * 1000;
const cache = new Map();

function normalize(raw, fallbackId) {
  const user = raw.user || {};
  const rawMedia = Array.isArray(raw.mediaDetails)
    ? raw.mediaDetails
    : Array.isArray(raw.extended_entities?.media)
      ? raw.extended_entities.media
      : Array.isArray(raw.photos)
        ? raw.photos
        : [];

  const media = rawMedia
    .map((item) => {
      const base = item.media_url_https || item.media_url;
      if (!base) return null;
      const isPhoto = item.type === 'photo' || (!item.type && !item.video_info);
      if (isPhoto) {
        return {
          type: 'photo',
          thumb: thumbUrl(base),
          orig: photoOrigUrl(base),
          width: item.original_info?.width || 0,
          height: item.original_info?.height || 0,
        };
      }
      return {
        type: item.type === 'animated_gif' ? 'gif' : 'video',
        thumb: thumbUrl(base),
        variants: item.video_info?.variants || [],
        duration: item.video_info?.duration_millis || 0,
        width: item.original_info?.width || 0,
        height: item.original_info?.height || 0,
      };
    })
    .filter(Boolean);

  return {
    tweetId: String(raw.id_str || raw.id || fallbackId),
    author: user.screen_name || '',
    displayName: user.name || '',
    text: raw.text || raw.full_text || '',
    createdAt: raw.created_at || '',
    media,
  };
}

/** 解析单条推文；失败时抛错 */
export async function resolveTweet(tweetId, { force = false } = {}) {
  const id = String(tweetId || '').trim();
  if (!id) throw new Error('缺少推文 ID');

  const cached = cache.get(id);
  if (!force && cached && Date.now() - cached.at < CACHE_TTL) {
    if (cached.data) return cached.data;
    throw new Error(cached.error || '解析失败');
  }

  const url =
    `https://cdn.syndication.twimg.com/tweet-result?id=${encodeURIComponent(id)}` +
    `&lang=en&token=${Math.random().toString(36).slice(2, 10)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, {
      credentials: 'omit',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    if (!raw || (!raw.id_str && !raw.id)) throw new Error('推文不存在或不可访问');
    const data = normalize(raw, id);
    if (!data.media.length) throw new Error('该推文没有可下载的媒体');
    cache.set(id, { at: Date.now(), data });
    return data;
  } catch (error) {
    cache.set(id, { at: Date.now(), error: String(error?.message || error) });
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** 按设置把推文媒体转成可下载列表，索引与推文内媒体顺序保持一致（被过滤的项为 null） */
export function buildMediaList(tweet, settings) {
  return (tweet.media || []).map((item, index) => {
    if (!item) return null;
    if (item.type === 'photo') {
      if (!settings.includeImage) return null;
      return {
        kind: 'photo',
        index,
        url: item.orig,
        thumb: item.thumb,
        width: item.width,
        height: item.height,
      };
    }
    if (!settings.includeVideo) return null;
    const variant = pickVideoVariant(item.variants, settings.quality);
    if (!variant) return null;
    return {
      kind: item.type === 'gif' || item.type === 'animated_gif' ? 'gif' : 'video',
      index,
      url: variant.url,
      thumb: item.thumb,
      width: item.width,
      height: item.height,
      duration: item.duration,
    };
  });
}
