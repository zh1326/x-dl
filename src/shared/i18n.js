// 轻量 i18n：支持运行时切换中英文（chrome.i18n 无法运行时切换，故自建）
const dict = {
  zh: {
    'app.name': 'X Media Plucker',
    'app.subtitle': '图片视频批量下载器',
    'tab.page': '页面',
    'tab.link': '链接',
    'tab.queue': '队列',
    'tab.history': '历史',
    'tab.settings': '设置',

    'page.scan': '扫描当前页面',
    'page.scanning': '扫描中…',
    'page.rescan': '重新扫描',
    'page.hint': '扫描当前 X 页面上已加载的推文媒体，勾选后批量下载',
    'page.empty': '暂无扫描结果，点击上方按钮开始扫描',
    'page.unsupported': '请在 X(Twitter) 的页面上使用此功能',
    'page.selectAll': '全选',
    'page.clear': '清空',
    'page.selected': '已选 {n}',
    'page.download': '下载选中',
    'page.filterAll': '全部',
    'page.filterPhoto': '图片',
    'page.filterVideo': '视频',
    'page.mediaUnit': '{n} 项媒体',
    'page.noMedia': '未发现媒体',

    'link.hint': '粘贴推文链接批量下载，无需打开页面',
    'link.placeholder': '每行一个链接，例如：\nhttps://x.com/elonmusk/status/1234567890123456789',
    'link.parse': '解析',
    'link.parsing': '解析中…',
    'link.invalid': '没有识别到有效的推文链接',
    'link.fail': '解析失败（可能已删除、私密或受限）',
    'link.ready': '解析完成，勾选后下载',
    'link.dup': '已在列表中',

    'queue.empty': '队列为空，去「页面」或「链接」里添加下载任务吧',
    'queue.summary': '进行中 {active} · 等待 {queued} · 完成 {done} · 失败 {failed}',
    'queue.pauseAll': '暂停全部',
    'queue.resumeAll': '继续全部',
    'queue.clearDone': '清除已完成',
    'queue.retryFailed': '重试失败',
    'queue.statusQueued': '等待中',
    'queue.statusDownloading': '下载中',
    'queue.statusPaused': '已暂停',
    'queue.statusDone': '已完成',
    'queue.statusError': '失败',
    'queue.statusCanceled': '已取消',
    'queue.statusStarting': '准备中',
    'queue.cancel': '取消',
    'queue.retry': '重试',

    'history.search': '搜索文件名 / 作者 / 内容',
    'history.empty': '还没有下载记录',
    'history.exportJson': '导出 JSON',
    'history.exportCsv': '导出 CSV',
    'history.clear': '清空历史',
    'history.clearConfirm': '确定清空全部下载历史？（不会删除已下载的文件）',
    'history.confirmAgain': '再次点击确认',
    'history.delete': '删除记录',
    'history.openTweet': '打开原推文',
    'history.showInFolder': '在文件夹中显示',
    'history.kindAll': '全部',
    'history.kindPhoto': '图片',
    'history.kindVideo': '视频',

    'settings.naming': '文件命名',
    'settings.filename': '文件名模板',
    'settings.folder': '子文件夹模板',
    'settings.vars': '可用变量：{author} 作者 · {date} 日期 · {tweetId} 推文ID · {index} 序号 · {type} 类型 · {text} 文字',
    'settings.dateFormat': '日期格式',
    'settings.prefix': '文件名前缀',
    'settings.suffix': '文件名后缀',
    'settings.behavior': '下载行为',
    'settings.conflict': '同名文件',
    'settings.uniquify': '自动重命名',
    'settings.overwrite': '直接覆盖',
    'settings.dedupe': '跳过已下载过的媒体',
    'settings.concurrency': '同时下载数量',
    'settings.quality': '视频画质',
    'settings.qualityBest': '最高可用（直链 mp4）',
    'settings.qualitySmall': '较小体积',
    'settings.appearance': '外观与语言',
    'settings.theme': '主题',
    'settings.themeSystem': '跟随系统',
    'settings.themeLight': '浅色',
    'settings.themeDark': '深色',
    'settings.lang': '语言',
    'settings.data': '本地数据',
    'settings.exportSettings': '导出设置',
    'settings.importSettings': '导入设置',
    'settings.usage': '历史记录 {n} 条，约占用 {size}',
    'settings.clearHistory': '清空历史记录',
    'settings.saved': '设置已保存',
    'settings.privacy': '所有数据仅保存在本机浏览器，无账号、无服务器、无遥测。',

    'toast.enqueued': '新增 {added}，跳过 {skipped} 个重复，失败 {failed}',
    'toast.scanEmpty': '当前页面没有发现媒体',
    'toast.needX': '请先打开 X(Twitter) 页面',
    'toast.exported': '已导出',
    'toast.imported': '已导入设置',
    'toast.selectFirst': '请先勾选要下载的内容',
    'toast.historyCleared': '历史记录已清空',
    'toast.parseFail': '解析失败，请检查链接',
    'toast.failed': '操作失败',

    'common.cancel': '取消',
    'common.confirm': '确定',
    'common.retry': '重试',
    'common.close': '关闭',
  },
  en: {
    'app.name': 'X Media Plucker',
    'app.subtitle': 'Bulk image & video downloader',
    'tab.page': 'Page',
    'tab.link': 'Link',
    'tab.queue': 'Queue',
    'tab.history': 'History',
    'tab.settings': 'Settings',

    'page.scan': 'Scan this page',
    'page.scanning': 'Scanning…',
    'page.rescan': 'Rescan',
    'page.hint': 'Scan media in tweets loaded on the current X page, then pick what to download',
    'page.empty': 'No results yet — click the button above to scan',
    'page.unsupported': 'Open this on an X (Twitter) page',
    'page.selectAll': 'Select all',
    'page.clear': 'Clear',
    'page.selected': '{n} selected',
    'page.download': 'Download selected',
    'page.filterAll': 'All',
    'page.filterPhoto': 'Photos',
    'page.filterVideo': 'Videos',
    'page.mediaUnit': '{n} media',
    'page.noMedia': 'No media',

    'link.hint': 'Paste tweet links to download without opening them',
    'link.placeholder': 'One link per line, e.g.\nhttps://x.com/elonmusk/status/1234567890123456789',
    'link.parse': 'Parse',
    'link.parsing': 'Parsing…',
    'link.invalid': 'No valid tweet link found',
    'link.fail': 'Failed (deleted, private or restricted)',
    'link.ready': 'Parsed — pick what to download',
    'link.dup': 'Already in list',

    'queue.empty': 'Queue is empty — add tasks from Page or Link',
    'queue.summary': '{active} active · {queued} waiting · {done} done · {failed} failed',
    'queue.pauseAll': 'Pause all',
    'queue.resumeAll': 'Resume all',
    'queue.clearDone': 'Clear finished',
    'queue.retryFailed': 'Retry failed',
    'queue.statusQueued': 'Waiting',
    'queue.statusDownloading': 'Downloading',
    'queue.statusPaused': 'Paused',
    'queue.statusDone': 'Done',
    'queue.statusError': 'Failed',
    'queue.statusCanceled': 'Canceled',
    'queue.statusStarting': 'Starting',
    'queue.cancel': 'Cancel',
    'queue.retry': 'Retry',

    'history.search': 'Search filename / author / text',
    'history.empty': 'No downloads yet',
    'history.exportJson': 'Export JSON',
    'history.exportCsv': 'Export CSV',
    'history.clear': 'Clear history',
    'history.clearConfirm': 'Clear all download history? (downloaded files stay on disk)',
    'history.confirmAgain': 'Click again to confirm',
    'history.delete': 'Delete record',
    'history.openTweet': 'Open tweet',
    'history.showInFolder': 'Show in folder',
    'history.kindAll': 'All',
    'history.kindPhoto': 'Photos',
    'history.kindVideo': 'Videos',

    'settings.naming': 'File naming',
    'settings.filename': 'Filename template',
    'settings.folder': 'Subfolder template',
    'settings.vars': 'Variables: {author} · {date} · {tweetId} · {index} · {type} · {text}',
    'settings.dateFormat': 'Date format',
    'settings.prefix': 'Filename prefix',
    'settings.suffix': 'Filename suffix',
    'settings.behavior': 'Download behavior',
    'settings.conflict': 'Name conflict',
    'settings.uniquify': 'Auto rename',
    'settings.overwrite': 'Overwrite',
    'settings.dedupe': 'Skip media already downloaded',
    'settings.concurrency': 'Concurrent downloads',
    'settings.quality': 'Video quality',
    'settings.qualityBest': 'Best available (direct mp4)',
    'settings.qualitySmall': 'Smaller file',
    'settings.appearance': 'Appearance & language',
    'settings.theme': 'Theme',
    'settings.themeSystem': 'System',
    'settings.themeLight': 'Light',
    'settings.themeDark': 'Dark',
    'settings.lang': 'Language',
    'settings.data': 'Local data',
    'settings.exportSettings': 'Export settings',
    'settings.importSettings': 'Import settings',
    'settings.usage': '{n} history records, ~{size}',
    'settings.clearHistory': 'Clear history',
    'settings.saved': 'Settings saved',
    'settings.privacy': 'Everything stays in this browser. No account, no server, no telemetry.',

    'toast.enqueued': 'Added {added}, skipped {skipped} duplicates, failed {failed}',
    'toast.scanEmpty': 'No media found on this page',
    'toast.needX': 'Open an X (Twitter) page first',
    'toast.exported': 'Exported',
    'toast.imported': 'Settings imported',
    'toast.selectFirst': 'Select something first',
    'toast.historyCleared': 'History cleared',
    'toast.parseFail': 'Parsing failed, check the link',
    'toast.failed': 'Operation failed',

    'common.cancel': 'Cancel',
    'common.confirm': 'OK',
    'common.retry': 'Retry',
    'common.close': 'Close',
  },
};

let currentLang = 'zh';

export function getLang() {
  return currentLang;
}

export function setLang(lang) {
  currentLang = dict[lang] ? lang : 'zh';
  if (typeof document !== 'undefined') {
    document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
  }
  return currentLang;
}

export function t(key, vars) {
  const table = dict[currentLang] || dict.zh;
  let text = table[key] ?? dict.zh[key] ?? key;
  if (vars) {
    text = text.replace(/\{(\w+)\}/g, (match, name) =>
      vars[name] === undefined ? match : String(vars[name])
    );
  }
  return text;
}

export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    el.setAttribute('placeholder', t(el.dataset.i18nPh));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  });
}
