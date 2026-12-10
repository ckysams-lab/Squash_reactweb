// api/squash-feed.js — Vercel Serverless Function：自動抓取 HK Squash 與 Asian Squash Federation 最新賽事公告
import {
  parseHtmlAnnouncements,
  parseAsfEventBoxes,
  deduplicateFeedItems,
} from '../src/features/competitions/feedParser.js';

const FETCH_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; BCKLAS-Squash-Portal/1.0; +https://github.com/ckysams-lab/Squash_reactweb)',
  Accept: 'application/json, application/rss+xml, application/xml, text/html;q=0.9, */*;q=0.8',
  'Accept-Language': 'zh-HK,zh-TW;q=0.9,en-US;q=0.8,en;q=0.7',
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
  const candidates = [
    { url: 'https://www.asiansquash.org/eventpage/ajss-event', type: 'asf_box', sourceLabel: 'ASF 亞青巡迴賽 (AJSS)', forceJunior: true },
    { url: 'https://www.asiansquash.org/eventpage/asian-championships-major-games', type: 'asf_box', sourceLabel: 'ASF 亞洲錦標賽', forceJunior: false },
  ];

  const collected = [];
  let anySucceeded = false;

  for (const target of candidates) {
    try {
      const raw = await fetchWithTimeout(target.url, 9500);
      anySucceeded = true;
      let items = parseAsfEventBoxes(raw, {
        source: 'asf',
        sourceLabel: target.sourceLabel,
        baseUrl: target.url,
        forceJunior: target.forceJunior,
      });
      if (items.length === 0) {
        items = parseHtmlAnnouncements(raw, {
          source: 'asf',
          sourceLabel: target.sourceLabel,
          baseUrl: target.url,
          limit: 12,
          forceJunior: target.forceJunior,
        });
      }
      collected.push(...items);
    } catch {
      // 自動嘗試下一個來源
    }
  }

  const finalItems = deduplicateFeedItems(collected).slice(0, 15);
  return {
    ok: anySucceeded && finalItems.length > 0,
    reachable: anySucceeded,
    portalUrl,
    items: finalItems,
  };
}

export default async function handler(req, res) {
  if (req.method && req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Vercel Edge 快取 6 小時，背景 12 小時自動更新（避免重複抓取官網）
  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=43200');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    const [hk, asf] = await Promise.all([fetchHkSquashFeed(), fetchAsfFeed()]);
    const items = deduplicateFeedItems([...hk.items, ...asf.items]);

    return res.status(200).json({
      updatedAt: new Date().toISOString(),
      sources: {
        hksquash: { ok: hk.ok, reachable: hk.reachable, count: hk.items.length, portalUrl: hk.portalUrl },
        asf: { ok: asf.ok, reachable: asf.reachable, count: asf.items.length, portalUrl: asf.portalUrl },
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
