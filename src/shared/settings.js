// 设置项：全部存储在 chrome.storage.local，不涉及任何账号
export const DEFAULT_SETTINGS = {
  // 命名与目录
  filenameTemplate: '{author}_{date}_{tweetId}_{index}',
  folderTemplate: 'X Media Plucker/{author}',
  dateFormat: 'YYYY-MM-DD',
  prefix: '',
  suffix: '',
  // 下载行为
  conflictAction: 'uniquify', // uniquify | overwrite
  skipDuplicates: true,
  concurrency: 3,
  quality: 'best', // best | small
  includeImage: true,
  includeVideo: true,
  // 外观
  theme: 'system',
  lang: 'zh',
};

const KEY = 'settings';

export async function getSettings() {
  try {
    const res = await chrome.storage.local.get(KEY);
    return { ...DEFAULT_SETTINGS, ...(res[KEY] || {}) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [KEY]: next });
  return next;
}

export function onSettingsChanged(callback) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY]) {
      callback({ ...DEFAULT_SETTINGS, ...(changes[KEY].newValue || {}) });
    }
  });
}
