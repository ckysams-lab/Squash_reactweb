import { describe, it, expect } from 'vitest';
import {
  cleanHtmlText,
  extractIsoDate,
  parseWpPostsJson,
  parseRssXml,
  parseHtmlAnnouncements,
  parseHkSquashTournaments,
  parseAsfEventBoxes,
  parseAsfStrapiJson,
  deduplicateFeedItems,
} from './feedParser';

describe('competitions official feed parser', () => {
  it('cleans HTML entities and tags safely', () => {
    expect(cleanHtmlText('<b>Hong Kong &amp; Asian Junior Open</b>')).toBe('Hong Kong & Asian Junior Open');
  });

  it('extracts ISO dates from ISO, Chinese, and English formats', () => {
    expect(extractIsoDate('比賽日期：2026年11月8日')).toBe('2026-11-08');
    expect(extractIsoDate('15 Oct 2026 - Hong Kong Junior Open')).toBe('2026-10-15');
    expect(extractIsoDate('Nov 3, 2026 AJSS Platinum')).toBe('2026-11-03');
    expect(extractIsoDate('2026/09/05')).toBe('2026-09-05');
  });

  it('parses WordPress JSON posts from ASF', () => {
    const items = parseWpPostsJson(
      [
        {
          title: { rendered: 'Asian Junior Super Series &#8211; Hong Kong Open' },
          link: 'https://www.asiansquash.org/ajss-hk-2026/',
          date: '2026-10-01T09:00:00',
          excerpt: { rendered: '<p>Entries open for U13 and U15 junior players.</p>' },
        },
      ],
      { source: 'asf', sourceLabel: 'ASF 亞洲壁聯', baseUrl: 'https://www.asiansquash.org/' }
    );
    expect(items).toHaveLength(1);
    expect(items[0].date).toBe('2026-10-01');
    expect(items[0].isJunior).toBe(true);
  });

  it('parses RSS XML items', () => {
    const xml = `
      <rss><channel>
        <item>
          <title><![CDATA[Asian Junior Individual Championships 2026]]></title>
          <link>https://www.asiansquash.org/junior-champs-2026</link>
          <pubDate>Thu, 15 Oct 2026 08:00:00 +0000</pubDate>
          <description><![CDATA[Official tournament announcement]]></description>
        </item>
      </channel></rss>
    `;
    const items = parseRssXml(xml, { source: 'asf', sourceLabel: 'ASF 亞洲壁聯', baseUrl: 'https://www.asiansquash.org/' });
    expect(items).toHaveLength(1);
    expect(items[0].date).toBe('2026-10-15');
    expect(items[0].isJunior).toBe(true);
  });

  it('extracts HK Squash tournament links from HTML and filters nav noise', () => {
    const html = `
      <nav><a href="/home">Home</a><a href="/contact">Contact</a></nav>
      <div class="list">
        <div class="row"><span>2026-12-18</span> <a href="/tournaments/hk-junior-open-2026">2026 香港青少年壁球公開賽報名公告</a></div>
        <div class="row"><span>2026-12-18</span> <a href="/tournaments/hk-junior-open-2026">2026 香港青少年壁球公開賽報名公告</a></div>
      </div>
    `;
    const items = parseHtmlAnnouncements(html, {
      source: 'hksquash',
      sourceLabel: 'HK Squash 港壁總',
      baseUrl: 'https://www.hksquash.org.hk/',
    });
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe('https://www.hksquash.org.hk/tournaments/hk-junior-open-2026');
    expect(items[0].date).toBe('2026-12-18');
    expect(items[0].isJunior).toBe(true);
    expect(deduplicateFeedItems(items)).toHaveLength(1);
  });

  it('parses real Asian Squash Federation il-eventBox cards accurately', () => {
    const asfHtml = `
      <div class="il-eventBox m-2 p-3">
        <div class="il-title"><h2>HKFC International Junior Squash Open 2026 (AJSS Platinum Event)</h2></div>
        <div class="il-info">
          <table><tbody>
            <tr><td>Date:</td><td>24 – 29 Dec 2026</td></tr>
            <tr><td>Place:</td><td>Hong Kong, China</td></tr>
            <tr><td>Entry Deadline:</td><td>11 Nov 2026, 12pm (HK Time)</td></tr>
          </tbody></table>
        </div>
        <ul class="il-linkHolder">
          <li><a href="https://api.asiansquash.org/uploads/HKFC_2026.pdf">Event Info</a></li>
        </ul>
      </div>
    `;
    const items = parseAsfEventBoxes(asfHtml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe('HKFC International Junior Squash Open 2026 (AJSS Platinum Event)');
    expect(items[0].date).toBe('2026-12-24');
    expect(items[0].url).toBe('https://api.asiansquash.org/uploads/HKFC_2026.pdf');
    expect(items[0].summary).toContain('Hong Kong, China');
    expect(items[0].isJunior).toBe(true);
  });

  it('parses official ASF Strapi JSON API payload directly', () => {
    const strapiPayload = {
      data: [
        {
          id: 985,
          attributes: {
            title: 'HKFC International Junior Squash Open 2026 (AJSS Platinum Event)',
            date: '24 – 29 Dec 2026',
            place: 'Hong Kong, China',
            entrydeadline: '11 Nov 2026, 12pm (HK Time)',
            category: 'ajss',
            link: [{ linktitle: 'Event Info', file: { data: { attributes: { url: '/uploads/HKFC_2026.pdf' } } } }],
          },
        },
        {
          id: 992,
          attributes: {
            title: '2027 Australian Junior Open (AJSS Silver Event)',
            date: '21 – 24 Apr 2027',
            place: 'Melbourne, Australia',
            entrydeadline: '1 Apr 2027',
            category: 'ajss',
            link: [],
          },
        },
      ],
    };
    const items = parseAsfStrapiJson(strapiPayload);
    expect(items).toHaveLength(2);
    expect(items[0].title).toContain('Australian Junior Open');
    expect(items[0].date).toBe('2027-04-21');
    expect(items[1].url).toBe('https://api.asiansquash.org/uploads/HKFC_2026.pdf');
    expect(items[1].isJunior).toBe(true);
  });

  it('parses real HK Squash tournament cards and ignores commented test links', () => {
    const hkHtml = `
      <!-- <a href="/public/index.php/enrollment/tournament/competition/320.html">Enrollment of Tournament Test</a> -->
      <div class="competition-banner-info">
        <div class="competition-banner-title">Fujifilm Easy Mini Squash Scheme 2026/2027 - Inter-School Mini Squash Competition</div>
        <div class="competition-banner-date">2027-02-14 ~ 2027-02-27</div>
        <div class="competition-banner-venue">Cornwall Street Squash and Table Tennis Centre (CSPSC)</div>
        <a href="/public/index.php/tournaments/overview/id/397.html" class="competition-banner-btn">Details</a>
      </div>
    `;
    const items = parseHkSquashTournaments(hkHtml);
    expect(items).toHaveLength(1);
    expect(items[0].title).toContain('Inter-School Mini Squash Competition');
    expect(items[0].date).toBe('2027-02-14');
    expect(items[0].url).toBe('https://www.hksquash.org.hk/public/index.php/tournaments/overview/id/397.html');
    expect(items[0].isJunior).toBe(true);
  });
});
