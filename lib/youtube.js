// YouTube channel lookup (stalk) — free route only.
// Channel page HTML parse: https://www.youtube.com/@handle/about
// (ytInitialData JSON: pageHeaderRenderer / channelMetadataRenderer /
// aboutChannelRenderer). Videos from /videos (lockupViewModel, with
// old videoRenderer/gridVideoRenderer fallback). No API key for YouTube,
// no paid service. Parsing is defensive: YouTube changes renderers often,
// so every field falls back through several shapes and ends as null.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// ---------- input ----------

// Accepts: "@handle", "handle", channel URL
// (youtube.com/@handle, /channel/UC..., /c/name, /user/name, with or
// without scheme / trailing tab), or a bare channel ID (UC...).
// Returns a youtube.com path like "/@YouTube" or "/channel/UC...", or null.
function normalizeInput(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;

  if (/^UC[A-Za-z0-9_-]{22}$/.test(raw)) return '/channel/' + raw;

  let path = raw;
  if (/^(https?:\/\/)?(www\.|m\.|music\.)?youtube\.com\//i.test(raw) || /^youtu\.be\//i.test(raw)) {
    try {
      const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw);
      path = decodeURIComponent(url.pathname || '');
    } catch {
      return null;
    }
  }

  path = path.replace(/\/+$/, '');
  let m = path.match(/^\/?(@[A-Za-z0-9._-]{3,30})(?:\/.*)?$/);
  if (m) return '/' + m[1];
  m = path.match(/^\/?channel\/(UC[A-Za-z0-9_-]{22})(?:\/.*)?$/i);
  if (m) return '/channel/' + m[1];
  m = path.match(/^\/?(c|user)\/([A-Za-z0-9._-]{1,60})(?:\/.*)?$/i);
  if (m) return '/' + m[1].toLowerCase() + '/' + m[2];
  // Bare handle without @
  if (/^[A-Za-z0-9._-]{3,30}$/.test(path)) return '/@' + path;
  return null;
}

// ---------- fetching / ytInitialData ----------

async function fetchPage(path) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('https://www.youtube.com' + path, {
      headers: {
        'user-agent': UA,
        'accept-language': 'en-US,en;q=0.9',
        cookie: 'CONSENT=YES+cb.20240101-00-p0.en+FX+100; SOCS=CAI',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    return { status: res.status, html: await res.text() };
  } finally {
    clearTimeout(timer);
  }
}

// Brace-balanced scan so a "</script>" or ";" inside a string in the JSON
// cannot cut it short.
function extractInitialData(html) {
  const marker = 'var ytInitialData = ';
  let start = html.indexOf(marker);
  if (start === -1) return null;
  start += marker.length;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

// ---------- generic defensive helpers ----------

function findAll(obj, key, out = []) {
  if (!obj || typeof obj !== 'object') return out;
  for (const [k, v] of Object.entries(obj)) {
    if (k === key) out.push(v);
    findAll(v, key, out);
  }
  return out;
}

function findFirst(obj, key) {
  const all = findAll(obj, key);
  return all.length ? all[0] : null;
}

// Text from any YouTube text shape: "plain", {simpleText}, {runs:[{text}]},
// {content} (view-model text).
function textOf(node) {
  if (!node) return null;
  if (typeof node === 'string') return node.trim() || null;
  if (typeof node.simpleText === 'string') return node.simpleText.trim() || null;
  if (Array.isArray(node.runs)) {
    const t = node.runs.map((r) => (r && r.text) || '').join('').trim();
    return t || null;
  }
  if (typeof node.content === 'string') return node.content.trim() || null;
  return null;
}

// Largest image URL from {thumbnails:[...]} or {sources:[...]} or an array.
function bestImage(node) {
  if (!node) return null;
  const list = Array.isArray(node) ? node : node.thumbnails || node.sources || [];
  let best = null;
  for (const img of list) {
    if (!img || typeof img.url !== 'string') continue;
    if (!best || (img.width || 0) > (best.width || 0)) best = img;
  }
  if (!best) return null;
  return best.url.startsWith('//') ? 'https:' + best.url : best.url;
}

// "46.9M subscribers" -> 46900000, "1,771 videos" -> 1771,
// "1,463,148,114 views" -> 1463148114, "46.9 million" -> 46900000.
// Abbreviated counts are approximate, exactly as YouTube shows them.
function parseCount(text) {
  if (!text) return null;
  const m = String(text).replace(/,/g, '').match(/([\d.]+)\s*([KMB]|thousand|million|billion)?/i);
  if (!m) return null;
  const mult = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 }[
    (m[2] || '').toLowerCase()
  ] || 1;
  const n = Math.round(parseFloat(m[1]) * mult);
  return Number.isFinite(n) ? n : null;
}

function fail(status, code, message) {
  return { ok: false, status, error: { code, message } };
}

// Fetch a channel tab page and return its ytInitialData, or an error result.
async function loadChannelPage(input, tab) {
  const path = normalizeInput(input);
  if (!path) {
    return {
      error: fail(400, 'bad_request', 'Give username as @handle, channel URL, or channel ID'),
    };
  }
  let page;
  try {
    page = await fetchPage(path + tab);
  } catch {
    return { error: fail(502, 'upstream_error', 'Could not reach YouTube, try again later') };
  }
  if (page.status === 404) {
    return { error: fail(404, 'not_found', 'Channel not found') };
  }
  const data = page.status === 200 ? extractInitialData(page.html) : null;
  if (!data || (!data.metadata && !data.header)) {
    return { error: fail(502, 'upstream_error', 'YouTube page could not be read, try again later') };
  }
  return { path, data };
}

// ---------- channel ----------

async function channel(input) {
  const loaded = await loadChannelPage(input, '/about');
  if (loaded.error) return loaded.error;
  const { path, data } = loaded;

  const meta = (data.metadata && data.metadata.channelMetadataRenderer) || {};
  const micro =
    (data.microformat && data.microformat.microformatDataRenderer) || {};
  const headerVm = findFirst(data.header || {}, 'pageHeaderViewModel') || {};
  const c4 = findFirst(data.header || {}, 'c4TabbedHeaderRenderer') || {};
  const aboutVm = findFirst(data, 'aboutChannelViewModel') || {};
  const aboutOld = findFirst(data, 'aboutChannelRenderer') || {};

  // Header metadata rows: parts like "@YouTube" and one part whose
  // accessibilityLabel reads "46.9 million subscribers, 1.7K videos".
  const headerParts = [];
  const rows =
    (headerVm.metadata &&
      headerVm.metadata.contentMetadataViewModel &&
      headerVm.metadata.contentMetadataViewModel.metadataRows) ||
    [];
  for (const row of rows) {
    for (const part of row.metadataParts || []) headerParts.push(part);
  }
  const headerHandle = headerParts
    .map((p) => textOf(p.text))
    .find((t) => t && t.startsWith('@'));
  const headerStats = headerParts
    .map((p) => p.accessibilityLabel || '')
    .find((t) => /subscriber/i.test(t));

  let handle = headerHandle || null;
  if (!handle) {
    const urls = [...(meta.ownerUrls || []), aboutVm.canonicalChannelUrl || ''];
    for (const u of urls) {
      const m = String(u).match(/youtube\.com\/(@[A-Za-z0-9._-]+)/i);
      if (m) {
        handle = m[1];
        break;
      }
    }
  }
  if (!handle && path.startsWith('/@')) handle = path.slice(1);

  const subscribersText =
    textOf(aboutVm.subscriberCountText) ||
    textOf(aboutOld.subscriberCountText) ||
    textOf(c4.subscriberCountText) ||
    (headerStats ? headerStats.split(',')[0].trim() : null);

  let totalVideos = parseCount(
    textOf(aboutVm.videoCountText) || textOf(c4.videosCountText)
  );
  if (totalVideos == null && headerStats) {
    const m = headerStats.match(/([\d.,]+\s*[KMB]?)\s*videos/i);
    if (m) totalVideos = parseCount(m[1]);
  }

  const joinedRaw =
    textOf(aboutVm.joinedDateText) ||
    textOf(aboutOld.joinedDateText) ||
    textOf(findFirst(data, 'joinedDateText'));

  const channelId = meta.externalId || aboutVm.channelId || null;

  const result = {
    name:
      meta.title ||
      textOf(headerVm.title && headerVm.title.dynamicTextViewModel && headerVm.title.dynamicTextViewModel.text) ||
      (data.header &&
        data.header.pageHeaderRenderer &&
        data.header.pageHeaderRenderer.pageTitle) ||
      textOf(c4.title) ||
      micro.title ||
      null,
    handle: handle || null,
    channelId,
    avatar:
      bestImage(meta.avatar) ||
      bestImage(
        headerVm.image &&
          headerVm.image.decoratedAvatarViewModel &&
          headerVm.image.decoratedAvatarViewModel.avatar &&
          headerVm.image.decoratedAvatarViewModel.avatar.avatarViewModel &&
          headerVm.image.decoratedAvatarViewModel.avatar.avatarViewModel.image
      ) ||
      bestImage(c4.avatar) ||
      bestImage(micro.thumbnail) ||
      null,
    banner:
      bestImage(
        headerVm.banner &&
          headerVm.banner.imageBannerViewModel &&
          headerVm.banner.imageBannerViewModel.image
      ) ||
      bestImage(findFirst(data.header || {}, 'imageBannerViewModel')?.image) ||
      bestImage(c4.banner) ||
      null,
    subscribers: parseCount(subscribersText),
    subscribersText: subscribersText || null,
    totalVideos,
    totalViews: parseCount(
      textOf(aboutVm.viewCountText) || textOf(aboutOld.viewCountText)
    ),
    description:
      textOf(aboutVm.description) ||
      textOf(aboutOld.description) ||
      (meta.description ? String(meta.description).trim() || null : null),
    country: textOf(aboutVm.country) || textOf(aboutOld.country) || null,
    joined: joinedRaw ? joinedRaw.replace(/^Joined\s+/i, '') : null,
    url: handle
      ? 'https://www.youtube.com/' + handle
      : meta.channelUrl ||
        (channelId ? 'https://www.youtube.com/channel/' + channelId : null),
  };

  if (!result.name && !result.channelId) {
    return fail(404, 'not_found', 'Channel not found');
  }
  return { ok: true, result };
}

// ---------- videos ----------

function videoFromLockup(lockup) {
  const id = lockup.contentId;
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  if (lockup.contentType && !/VIDEO/.test(lockup.contentType)) return null;

  const metaVm =
    (lockup.metadata && lockup.metadata.lockupMetadataViewModel) || {};
  const title = textOf(metaVm.title);

  const thumbVm =
    lockup.contentImage && lockup.contentImage.thumbnailViewModel;
  const thumbnail =
    bestImage(thumbVm && thumbVm.image) ||
    'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';

  let durationText = null;
  for (const badge of findAll(thumbVm || {}, 'thumbnailBadgeViewModel')) {
    if (badge && /^\d+:\d{2}(:\d{2})?$/.test(badge.text || '')) {
      durationText = badge.text;
      break;
    }
  }

  let viewsText = null;
  let publishedText = null;
  const rows =
    (metaVm.metadata &&
      metaVm.metadata.contentMetadataViewModel &&
      metaVm.metadata.contentMetadataViewModel.metadataRows) ||
    [];
  for (const row of rows) {
    for (const part of row.metadataParts || []) {
      const content = textOf(part.text);
      const label = part.accessibilityLabel || '';
      if (!viewsText && /views/i.test(label)) {
        viewsText =
          content && /view/i.test(content) ? content : (content || label).trim();
        if (viewsText && !/view/i.test(viewsText)) viewsText += ' views';
      } else if (
        !publishedText &&
        (/\bago\b/i.test(label) || /\bago\b/i.test(content || '') ||
          /^(streamed|premiered)/i.test(label))
      ) {
        publishedText = label || content;
      }
    }
  }

  return {
    id,
    title: title || null,
    url: 'https://www.youtube.com/watch?v=' + id,
    thumbnail,
    viewsText: viewsText || null,
    publishedText: publishedText || null,
    durationText,
  };
}

// Old renderer shape, kept as fallback if lockups disappear.
function videoFromRenderer(v) {
  if (!v || !v.videoId) return null;
  return {
    id: v.videoId,
    title: textOf(v.title),
    url: 'https://www.youtube.com/watch?v=' + v.videoId,
    thumbnail:
      bestImage(v.thumbnail) ||
      'https://i.ytimg.com/vi/' + v.videoId + '/hqdefault.jpg',
    viewsText: textOf(v.viewCountText) || textOf(v.shortViewCountText),
    publishedText: textOf(v.publishedTimeText),
    durationText: textOf(v.lengthText),
  };
}

async function videos(input, limit) {
  const loaded = await loadChannelPage(input, '/videos');
  if (loaded.error) return loaded.error;
  const { data } = loaded;

  const cap = Math.min(Math.max(parseInt(limit, 10) || 30, 1), 30);
  const seen = new Set();
  const list = [];

  for (const lockup of findAll(data, 'lockupViewModel')) {
    const video = videoFromLockup(lockup);
    if (video && !seen.has(video.id)) {
      seen.add(video.id);
      list.push(video);
    }
    if (list.length >= cap) break;
  }
  if (!list.length) {
    for (const key of ['videoRenderer', 'gridVideoRenderer']) {
      for (const renderer of findAll(data, key)) {
        const video = videoFromRenderer(renderer);
        if (video && !seen.has(video.id)) {
          seen.add(video.id);
          list.push(video);
        }
        if (list.length >= cap) break;
      }
      if (list.length) break;
    }
  }

  return { ok: true, result: list };
}

module.exports = { channel, videos, normalizeInput };
