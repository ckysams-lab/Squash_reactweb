// src/features/competitions/feedParser.js — HK Squash 與 ASF 官方賽事公告純函式解析器（零外部依賴）

const JUNIOR_KEYWORDS = [
  'junior', 'ajss', 'youth', 'u11', 'u13', 'u15', 'u17', 'u19',
  'school', 'inter-school', 'hkssf', 'kids', '青少年', '學界', '小學', '兒童', '校際',
];

const TOURNAMENT_KEYWORDS = [
  'squash', 'open', 'championship', 'tournament', 'cup', 'series', 'ajss', 'junior',
  'classic', 'trophy', 'masters', 'circuit', 'league', 'entry', 'entries', 'draw',
  '壁球', '公開賽', '錦標賽', '計分賽', '青少年', '校際', '學界', '比賽', '賽事', '報名', '聯賽', '盃',
];

const IGNORE_TITLE_KEYWORDS = [
  'home', 'about us', 'contact', 'privacy', 'terms', 'login', 'register', 'search',
  'cookie', 'menu', 'skip to content', 'facebook', 'instagram', 'youtube', 'twitter',
  '主頁', '關於我們', '聯絡我們', '私隱政策', '登入', '搜尋',
];

/** 解碼常見 HTML 實體並去除標籤與多餘空白 */
export const cleanHtmlText = (raw = '') =>
  String(raw || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, ' ')
    .trim();

/** 判斷標題是否為青少年／適合小學生關注之賽事 */
export const isJuniorRelated = (text = '') => {
  const lower = String(text || '').toLowerCase();
  return JUNIOR_KEYWORDS.some((k) => lower.includes(k));
};

/** 判斷文字是否像賽事／公告標題（排除導覽列雜訊） */
export const looksLikeTournamentItem = (title = '', url = '') => {
  const t = cleanHtmlText(title);
  if (t.length < 6 || t.length > 180) return false;
  const lower = t.toLowerCase();
  if (IGNORE_TITLE_KEYWORDS.some((bad) => lower === bad)) return false;
  const combined = `${lower} ${String(url || '').toLowerCase()}`;
  return TOURNAMENT_KEYWORDS.some((k) => combined.includes(k));
};

const MONTH_MAP = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

/** 從任意文字或日期字串抽取 YYYY-MM-DD（抓不到回傳空字串） */
export const extractIsoDate = (text = '') => {
  const s = String(text || '');
  // 1. YYYY-MM-DD 或 YYYY/MM/DD
  const isoMatch = s.match(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  // 2. YYYY年M月D日
  const zhMatch = s.match(/(20\d{2})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日?/);
  if (zhMatch) {
    const [, y, m, d] = zhMatch;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  // 2b. DD – DD Mon YYYY (e.g. 8 – 13 Dec 2026 -> 2026-12-08)
  const rangeDmyMatch = s.match(/\b(\d{1,2})\s*(?:[–—-]|to)\s*\d{1,2}\s+([A-Za-z]{3,9})\s+(20\d{2})\b/i);
  if (rangeDmyMatch) {
    const [, startDay, mon, y] = rangeDmyMatch;
    const mm = MONTH_MAP[mon.toLowerCase()];
    if (mm) return `${y}-${mm}-${String(startDay).padStart(2, '0')}`;
  }
  // 2c. DD Mon – DD Mon YYYY (e.g. 28 Mar – 8 Apr 2027 -> 2027-03-28)
  const crossMonthMatch = s.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s*(?:[–—-]|to)\s*\d{1,2}\s+[A-Za-z]{3,9}\s+(20\d{2})\b/i);
  if (crossMonthMatch) {
    const [, startDay, mon, y] = crossMonthMatch;
    const mm = MONTH_MAP[mon.toLowerCase()];
    if (mm) return `${y}-${mm}-${String(startDay).padStart(2, '0')}`;
  }
  // 3. DD Mon YYYY (e.g. 15 Oct 2026 or 15 October 2026)
  const dmyMatch = s.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b/);
  if (dmyMatch) {
    const [, d, mon, y] = dmyMatch;
    const mm = MONTH_MAP[mon.toLowerCase()];
    if (mm) return `${y}-${mm}-${String(d).padStart(2, '0')}`;
  }
  // 4. Mon DD, YYYY (e.g. Oct 15, 2026)
  const mdyMatch = s.match(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(20\d{2})\b/);
  if (mdyMatch) {
    const [, mon, d, y] = mdyMatch;
    const mm = MONTH_MAP[mon.toLowerCase()];
    if (mm) return `${y}-${mm}-${String(d).padStart(2, '0')}`;
  }
  // 5. Fallback Date.parse for RFC-2822 / ISO timestamps
  if (/^\d{4}-\d{2}-\d{2}T/.test(s.trim()) || /(Mon|Tue|Wed|Thu|Fri|Sat|Sun),/.test(s)) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
  }
  return '';
};

/** 將相對路徑正規化為安全的 https:// 網址 */
export const resolveSafeUrl = (href, baseUrl) => {
  if (!href) return '';
  const trimmed = String(href).trim();
  if (/^(javascript|data|mailto|tel):/i.test(trimmed)) return '';
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') return '';
    return resolved.toString();
  } catch {
    return '';
  }
};

/** 解析 WordPress REST API (/wp-json/wp/v2/posts) JSON 陣列 */
export const parseWpPostsJson = (posts, { source, sourceLabel, baseUrl }) => {
  if (!Array.isArray(posts)) return [];
  const items = [];
  posts.forEach((post) => {
    const title = cleanHtmlText(post?.title?.rendered || post?.title || '');
    const url = resolveSafeUrl(post?.link || '', baseUrl);
    const excerpt = cleanHtmlText(post?.excerpt?.rendered || '');
    const date = extractIsoDate(title) || extractIsoDate(excerpt) || extractIsoDate(post?.date || '');
    if (!title || !url) return;
    items.push({
      id: `${source}_${url}`,
      source,
      sourceLabel,
      title,
      date,
      url,
      summary: excerpt.slice(0, 140),
      isJunior: isJuniorRelated(`${title} ${excerpt}`),
    });
  });
  return items;
};

/** 解析 RSS 2.0 / Atom XML Feed */
export const parseRssXml = (xml, { source, sourceLabel, baseUrl }) => {
  if (!xml || typeof xml !== 'string') return [];
  const items = [];
  const itemMatches = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  itemMatches.forEach((block) => {
    const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i);
    const pubDateMatch = block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);
    const descMatch = block.match(/<description[^>]*>([\s\S]*?)<\/description>/i);

    const title = cleanHtmlText(titleMatch?.[1] || '');
    const url = resolveSafeUrl(cleanHtmlText(linkMatch?.[1] || ''), baseUrl);
    const summary = cleanHtmlText(descMatch?.[1] || '').slice(0, 140);
    const date = extractIsoDate(title) || extractIsoDate(summary) || extractIsoDate(pubDateMatch?.[1] || '');

    if (!title || !url) return;
    items.push({
      id: `${source}_${url}`,
      source,
      sourceLabel,
      title,
      date,
      url,
      summary,
      isJunior: isJuniorRelated(`${title} ${summary}`),
    });
  });
  return items;
};

/** 從一般官網 HTML 頁面抽取賽事公告連結與鄰近日期 */
export const parseHtmlAnnouncements = (html, { source, sourceLabel, baseUrl, limit = 15, forceJunior = false }) => {
  if (!html || typeof html !== 'string') return [];
  const items = [];
  const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;

  while ((match = anchorRegex.exec(html)) !== null) {
    const href = match[1];
    const title = cleanHtmlText(match[2]);
    const url = resolveSafeUrl(href, baseUrl);
    if (!url || !looksLikeTournamentItem(title, url)) continue;

    // 往前後 220 字元尋找鄰近日期文字
    const start = Math.max(0, match.index - 220);
    const end = Math.min(html.length, match.index + match[0].length + 220);
    const surrounding = cleanHtmlText(html.slice(start, end));
    const date = extractIsoDate(title) || extractIsoDate(surrounding);

    items.push({
      id: `${source}_${url}`,
      source,
      sourceLabel,
      title,
      date,
      url,
      summary: '',
      isJunior: forceJunior || isJuniorRelated(`${title} ${surrounding}`),
    });
  }

  return deduplicateFeedItems(items).slice(0, limit);
};

/**
 * 專為 Asian Squash Federation (asiansquash.org/eventpage/*) Next.js 頁面設計的解析器：
 * 精準解析每張 <div class="il-eventBox"> 卡片的標題、日期、地點、截止日期與官方手冊/報名表連結。
 */
export const parseAsfEventBoxes = (html, { source = 'asf', sourceLabel = 'ASF 亞青巡迴賽 (AJSS)', baseUrl = 'https://www.asiansquash.org/eventpage/ajss-event', forceJunior = true } = {}) => {
  if (!html || typeof html !== 'string' || !html.includes('il-eventBox')) return [];
  const parts = html.split(/<div\b[^>]*class="[^"]*il-eventBox[^"]*"[^>]*>/i).slice(1);
  const items = [];

  parts.forEach((box, idx) => {
    const titleMatch = box.match(/<div\b[^>]*class="[^"]*il-title[^"]*"[^>]*>[\s\S]*?<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
    const title = cleanHtmlText(titleMatch?.[1] || '');
    if (!title) return;

    const dateMatch = box.match(/Date:<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
    const placeMatch = box.match(/Place:<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);
    const deadlineMatch = box.match(/Entry Deadline:<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/i);

    const rawDate = cleanHtmlText(dateMatch?.[1] || '');
    const place = cleanHtmlText(placeMatch?.[1] || '');
    const deadline = cleanHtmlText(deadlineMatch?.[1] || '');
    const date = extractIsoDate(rawDate) || extractIsoDate(title);

    const linkHolderMatch = box.match(/<ul\b[^>]*class="[^"]*il-linkHolder[^"]*"[^>]*>([\s\S]*?)<\/ul>/i);
    const firstLinkMatch = (linkHolderMatch?.[1] || box).match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>/i);
    const url = resolveSafeUrl(firstLinkMatch?.[1] || '', baseUrl) || baseUrl;

    const summaryParts = [];
    if (rawDate) summaryParts.push(`日期：${rawDate}`);
    if (place) summaryParts.push(`地點：${place}`);
    if (deadline) summaryParts.push(`截止：${deadline}`);

    items.push({
      id: `${source}_${idx}_${title.toLowerCase().replace(/\s+/g, '_')}`,
      source,
      sourceLabel,
      title,
      date,
      url,
      summary: summaryParts.join(' ｜ '),
      isJunior: forceJunior || isJuniorRelated(`${title} ${box}`),
    });
  });

  return deduplicateFeedItems(items);
};

/**
 * 專為 Asian Squash Federation 官方 Strapi JSON API (api.asiansquash.org/api/events) 設計的解析器：
 * 直接讀取結構化 JSON，零 HTML 解析風險，極速且穩定。
 */
export const parseAsfStrapiJson = (
  payload,
  {
    source = 'asf',
    sourceLabel = 'ASF 亞青巡迴賽 (AJSS)',
    portalUrl = 'https://www.asiansquash.org/eventpage/ajss-event',
    apiOrigin = 'https://api.asiansquash.org',
    forceJunior = true,
  } = {}
) => {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const items = [];

  rows.forEach((row) => {
    const attr = row?.attributes || row || {};
    const title = cleanHtmlText(attr.title || '');
    if (!title || title.length < 4) return;

    const rawDate = cleanHtmlText(attr.date || '');
    const place = cleanHtmlText(attr.place || '');
    const deadline = cleanHtmlText(attr.entrydeadline || '');
    const date = extractIsoDate(rawDate) || extractIsoDate(title);

    // 依序尋找官方手冊 PDF / 外部網站 / AJSS 活動頁連結
    let directUrl = '';
    if (Array.isArray(attr.link)) {
      for (const l of attr.link) {
        const fileUrl = l?.file?.data?.attributes?.url || l?.file?.url || '';
        const candidate = fileUrl || l?.url || '';
        const resolved = resolveSafeUrl(candidate, apiOrigin);
        if (resolved) {
          directUrl = resolved;
          break;
        }
      }
    }
    if (!directUrl && attr.website) {
      directUrl = resolveSafeUrl(attr.website, 'https://www.asiansquash.org/');
    }
    const url = directUrl || `${portalUrl}#event-${row?.id || items.length + 1}`;

    const summaryParts = [];
    if (rawDate) summaryParts.push(`日期：${rawDate}`);
    if (place) summaryParts.push(`地點：${place}`);
    if (deadline) summaryParts.push(`截止：${deadline}`);

    items.push({
      id: `${source}_strapi_${row?.id || title.toLowerCase().replace(/\s+/g, '_')}`,
      source,
      sourceLabel,
      title,
      date,
      url,
      summary: summaryParts.join(' ｜ '),
      isJunior: forceJunior || attr.category === 'ajss' || isJuniorRelated(title),
    });
  });

  return deduplicateFeedItems(items);
};

/**
 * 專為中國香港壁球總會 (hksquash.org.hk/public/index.php/tournaments/list/*) 設計的專用解析器：
 * 只擷取真正的 .competition-banner-info 與 .competition-box 比賽卡片，徹底排除導覽列、訓練班與註解內測試連結。
 */
export const parseHkSquashTournaments = (
  html,
  {
    source = 'hksquash',
    sourceLabel = 'HK Squash 港壁總',
    baseUrl = 'https://www.hksquash.org.hk/public/index.php/tournaments/list/pages_id/4.html',
  } = {}
) => {
  if (!html || typeof html !== 'string') return [];
  // 先移除 HTML 註解（避免誤抓官網註解裡的 Enrollment of Tournament Test 等測試連結）
  const cleanHtml = html.replace(/<!--[\s\S]*?-->/g, '');
  const items = [];

  // 1. 解析 .competition-banner-info 焦點賽事
  const bannerParts = cleanHtml.split(/<div\b[^>]*class="[^"]*competition-banner-info[^"]*"[^>]*>/i).slice(1);
  bannerParts.forEach((block) => {
    const snippet = block.slice(0, 1400);
    const titleMatch = snippet.match(/<div\b[^>]*class="[^"]*competition-banner-title[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const dateMatch = snippet.match(/<div\b[^>]*class="[^"]*competition-banner-date[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const venueMatch = snippet.match(/<div\b[^>]*class="[^"]*competition-banner-venue[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const linkMatch = snippet.match(/<a\b[^>]*href=["']([^"']*\/tournaments\/overview\/id\/\d+\.html[^"']*)["']/i);

    const title = cleanHtmlText(titleMatch?.[1] || '');
    const url = resolveSafeUrl(linkMatch?.[1] || '', baseUrl);
    if (!title || !url) return;

    const rawDate = cleanHtmlText(dateMatch?.[1] || '');
    const venue = cleanHtmlText(venueMatch?.[1] || '');
    const date = extractIsoDate(rawDate) || extractIsoDate(title);
    const summaryParts = [];
    if (rawDate) summaryParts.push(`日期：${rawDate}`);
    if (venue) summaryParts.push(`地點：${venue}`);

    items.push({
      id: `${source}_${url}`,
      source,
      sourceLabel,
      title,
      date,
      url,
      summary: summaryParts.join(' ｜ '),
      isJunior: isJuniorRelated(`${title} ${venue}`),
    });
  });

  // 2. 解析 .competition-box 列表賽事
  const boxParts = cleanHtml.split(/<div\b[^>]*class="[^"]*competition-box[^"]*"[^>]*>/i).slice(1);
  boxParts.forEach((block) => {
    const snippet = block.slice(0, 2200);
    const titleMatch = snippet.match(/<div\b[^>]*class="[^"]*competition-title[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const descMatch = snippet.match(/<div\b[^>]*class="[^"]*competition-desc[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    const linkMatch = snippet.match(/<a\b[^>]*href=["']([^"']*\/tournaments\/overview\/id\/\d+\.html[^"']*)["']/i);

    const title = cleanHtmlText(titleMatch?.[1] || '');
    const url = resolveSafeUrl(linkMatch?.[1] || '', baseUrl);
    if (!title || !url) return;

    const desc = cleanHtmlText(descMatch?.[1] || '');
    const venueMatch = snippet.match(/Venue<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/i);
    const dateFieldMatch = snippet.match(/Date<\/div>\s*<div[^>]*>([\s\S]*?)<\/div>/i);
    const rawDate = cleanHtmlText(dateFieldMatch?.[1] || '');
    const venue = cleanHtmlText(venueMatch?.[1] || '');
    const date = extractIsoDate(rawDate) || extractIsoDate(desc) || extractIsoDate(title);

    const summaryParts = [];
    if (rawDate) summaryParts.push(`日期：${rawDate}`);
    if (venue) summaryParts.push(`地點：${venue}`);
    if (summaryParts.length === 0 && desc) summaryParts.push(desc.slice(0, 120));

    items.push({
      id: `${source}_${url}`,
      source,
      sourceLabel,
      title,
      date,
      url,
      summary: summaryParts.join(' ｜ '),
      isJunior: isJuniorRelated(`${title} ${desc}`),
    });
  });

  return deduplicateFeedItems(items);
};

/** 依標題與獨立網址去重並按日期由新到舊排序 */
export const deduplicateFeedItems = (items = []) => {
  const seenUrls = new Set();
  const seenTitles = new Set();
  const unique = [];

  (items || []).forEach((item) => {
    if (!item || !item.title || !item.url) return;
    const normUrl = item.url.replace(/\/$/, '').toLowerCase();
    const normTitle = item.title.toLowerCase();
    if (seenTitles.has(normTitle)) return;
    if (!normUrl.includes('#event-') && seenUrls.has(normUrl)) return;
    seenUrls.add(normUrl);
    seenTitles.add(normTitle);
    unique.push(item);
  });

  return unique.sort((a, b) => {
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    return String(b.date || '').localeCompare(String(a.date || ''));
  });
};
