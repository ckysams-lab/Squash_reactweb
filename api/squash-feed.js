// api/squash-feed.js — Vercel Serverless Function：自動抓取 HK Squash 與 Asian Squash Federation 最新賽事公告
import {
  parseHtmlAnnouncements,
  parseAsfEventBoxes,
  parseAsfStrapiJson,
  deduplicateFeedItems,
} from '../src/features/competitions/feedParser.js';

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,zh-HK;q=0.8',
};

async function fetchWithTimeout(url, timeoutMs = 8500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      headers: FETCH_HEADERS,
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function fetchHkSquashFeed() {
  const portalUrl = 'https://www.hksquash.org.hk/public/index.php/en/tournaments/local-tournaments';
  const candidates = [
    { url: 'https://www.hksquash.org.hk/public/index.php/zh-tw/tournaments/local-tournaments', type: 'html' },
    { url: 'https://www.hksquash.org.hk/public/index.php/en/tournaments/local-tournaments', type: 'html' },
    { url: 'https://www.hksquash.org.hk/public/index.php/zh-tw/news', type: 'html' },
    { url: 'https://www.hksquash.org.hk/', type: 'html' },
  ];

  const collected = [];
  let anySucceeded = false;

  for (const target of candidates) {
    try {
      const raw = await fetchWithTimeout(target.url);
      anySucceeded = true;
      const items = parseHtmlAnnouncements(raw, {
        source: 'hksquash',
        sourceLabel: 'HK Squash 港壁總',
        baseUrl: target.url,
        limit: 12,
      });
      collected.push(...items);
      if (deduplicateFeedItems(collected).length >= 8) break;
    } catch {
      // 單一網址逾時或改版時自動嘗試下一個後備網址
    }
  }

  const finalItems = deduplicateFeedItems(collected).slice(0, 12);
  return {
    ok: anySucceeded && finalItems.length > 0,
    reachable: anySucceeded,
    portalUrl,
    items: finalItems,
  };
}

async function fetchAsfFeed() {
  const portalUrl = 'https://www.asiansquash.org/eventpage/ajss-event';
  const strapiUrls = [
    'https://api.asiansquash.org/api/events?filters[category][$eq]=ajss&filters[type][$eq]=coming&populate[link][populate]=*&sort=id:desc&pagination[pageSize]=20',
    'https://api.asiansquash.org/api/events?filters[category][$eq]=ajss&populate=*&sort=id:desc&pagination[pageSize]=20',
  ];

  let reachable = false;
  let items = [];
  let errorMsg = null;

  // 1. 優先直連 ASF 官方 Strapi JSON API（毫秒級回傳，不受 HTML 改版影響）
  for (const apiUrl of strapiUrls) {
    try {
      const rawJson = await fetchWithTimeout(apiUrl, 8500);
      reachable = true;
      const parsed = parseAsfStrapiJson(JSON.parse(rawJson), {
        source: 'asf',
        sourceLabel: 'ASF 亞青巡迴賽 (AJSS)',
        portalUrl,
        forceJunior: true,
      });
      if (parsed.length > 0) {
        items = parsed;
        errorMsg = null;
        break;
      }
    } catch (err) {
      errorMsg = err?.message || 'strapi fetch failed';
    }
  }

  // 2. 後備：若 API 暫時無法連線，改抓 AJSS 官網 HTML 頁面
  if (items.length === 0) {
    try {
      const rawHtml = await fetchWithTimeout(portalUrl, 9000);
      reachable = true;
      items = parseAsfEventBoxes(rawHtml, {
        source: 'asf',
        sourceLabel: 'ASF 亞青巡迴賽 (AJSS)',
        baseUrl: portalUrl,
        forceJunior: true,
      });
      if (items.length > 0) errorMsg = null;
    } catch (err) {
      errorMsg = err?.message || errorMsg || 'html fetch failed';
    }
  }

  const finalItems = deduplicateFeedItems(items).slice(0, 15);
  return {
    ok: reachable && finalItems.length > 0,
    reachable,
    portalUrl,
    error: finalItems.length > 0 ? null : errorMsg,
    items: finalItems,
  };
}

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const isForceRefresh = Boolean(req.query?.t);
  // 正常存取由 Vercel Edge 快取 6 小時；手動點「立即同步」則繞過快取即時重抓
  res.setHeader(
    'Cache-Control',
    isForceRefresh ? 'no-store' : 'public, s-maxage=21600, stale-while-revalidate=43200'
  );
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    const [hk, asf] = await Promise.all([fetchHkSquashFeed(), fetchAsfFeed()]);
    const items = deduplicateFeedItems([...hk.items, ...asf.items]);

    return res.status(200).json({
      updatedAt: new Date().toISOString(),
      sources: {
        hksquash: { ok: hk.ok, reachable: hk.reachable, count: hk.items.length, portalUrl: hk.portalUrl },
        asf: { ok: asf.ok, reachable: asf.reachable, count: asf.items.length, portalUrl: asf.portalUrl, error: asf.error },
      },
      items,
    });
  } catch (err) {
    console.error('[api/squash-feed] unexpected error:', err);
    return res.status(200).json({
      updatedAt: new Date().toISOString(),
      sources: {
        hksquash: { ok: false, reachable: false, count: 0, portalUrl: 'https://www.hksquash.org.hk/' },
        asf: { ok: false, reachable: false, count: 0, portalUrl: 'https://www.asiansquash.org/eventpage/ajss-event' },
      },
      items: [],
      error: '暫時無法連接官方網站',
    });
  }
}
