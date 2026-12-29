// src/components/RealisticTrophy.jsx
// 寫實金屬光澤 3D 質感獎盃與獎牌（支援冠軍金盃、亞軍銀盃、季軍銅盃、優異獎牌）
// 採用多段式金屬高光漸層、曲面反光帶、浮雕星章、雙耳雕花握柄與實木階梯底座

import React, { useId } from 'react';

const METALS = {
  gold: {
    c1: '#FFF8D6',
    c2: '#F9D45B',
    c3: '#D99B16',
    c4: '#925B05',
    c5: '#FCE38A',
    rim: '#FFFBEB',
    handleOuter: '#EAB308',
    handleInner: '#854D0E',
    plaque1: '#FEF08A',
    plaque2: '#CA8A04',
    baseTop: '#4A2511',
    baseFront: '#2A1206',
    baseDark: '#160802',
    starFill: '#FFFBEB',
    glow: 'drop-shadow(0 10px 16px rgba(234, 179, 8, 0.42))',
  },
  silver: {
    c1: '#FFFFFF',
    c2: '#E2E8F0',
    c3: '#94A3B8',
    c4: '#475569',
    c5: '#F1F5F9',
    rim: '#FFFFFF',
    handleOuter: '#CBD5E1',
    handleInner: '#475569',
    plaque1: '#F8FAFC',
    plaque2: '#94A3B8',
    baseTop: '#263244',
    baseFront: '#141B29',
    baseDark: '#090D16',
    starFill: '#FFFFFF',
    glow: 'drop-shadow(0 10px 16px rgba(203, 213, 225, 0.35))',
  },
  bronze: {
    c1: '#FFE8D1',
    c2: '#E59555',
    c3: '#B45A22',
    c4: '#632908',
    c5: '#F5B882',
    rim: '#FFF1E6',
    handleOuter: '#D97736',
    handleInner: '#6B2D0C',
    plaque1: '#FDBA74',
    plaque2: '#9A3412',
    baseTop: '#3E2012',
    baseFront: '#241108',
    baseDark: '#120703',
    starFill: '#FFEDD5',
    glow: 'drop-shadow(0 10px 16px rgba(234, 128, 60, 0.38))',
  },
};

export function RealisticTrophy({ tier = 'gold', size = 84, className = '' }) {
  const uid = useId().replace(/:/g, '');

  // 優異／殿軍：皇家金藍絲帶獎牌
  if (tier === 'merit') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 128"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        style={{ filter: 'drop-shadow(0 10px 14px rgba(59, 130, 246, 0.38))' }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`ribL-${uid}`} x1="25" y1="6" x2="60" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#1D4ED8" />
            <stop offset="55%" stopColor="#0B1B3A" />
            <stop offset="100%" stopColor="#1E3A8A" />
          </linearGradient>
          <linearGradient id={`ribR-${uid}`} x1="95" y1="6" x2="60" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="55%" stopColor="#132B5B" />
            <stop offset="100%" stopColor="#071329" />
          </linearGradient>
          <linearGradient id={`medRing-${uid}`} x1="26" y1="48" x2="94" y2="116" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF7CC" />
            <stop offset="30%" stopColor="#EAB308" />
            <stop offset="68%" stopColor="#A16207" />
            <stop offset="100%" stopColor="#FDE68A" />
          </linearGradient>
          <radialGradient id={`medFace-${uid}`} cx="38%" cy="32%" r="70%">
            <stop offset="0%" stopColor="#60A5FA" />
            <stop offset="48%" stopColor="#1D4ED8" />
            <stop offset="100%" stopColor="#0B1B3A" />
          </radialGradient>
        </defs>

        {/* 底部柔和投影 */}
        <ellipse cx="60" cy="121" rx="26" ry="4.5" fill="#000000" fillOpacity="0.45" />

        {/* V 字型皇家藍金織帶 */}
        <path d="M26 8H49L65 52H47L26 8Z" fill={`url(#ribL-${uid})`} />
        <path d="M31 8H35L53 52H49L31 8Z" fill="#F3D98B" fillOpacity="0.85" />
        <path d="M94 8H71L55 52H73L94 8Z" fill={`url(#ribR-${uid})`} />
        <path d="M89 8H85L67 52H71L89 8Z" fill="#F3D98B" fillOpacity="0.85" />

        {/* 金屬扣環 */}
        <rect x="51" y="45" width="18" height="8" rx="3" fill={`url(#medRing-${uid})`} />
        <circle cx="60" cy="54" r="5" stroke={`url(#medRing-${uid})`} strokeWidth="3" />

        {/* 獎牌金屬外圈 */}
        <circle cx="60" cy="84" r="32" fill={`url(#medRing-${uid})`} />
        <circle cx="60" cy="84" r="27" fill={`url(#medFace-${uid})`} stroke="#FDE68A" strokeWidth="1.5" strokeOpacity="0.7" />

        {/* 曲面高光反光帶 */}
        <path
          d="M40 69C46 60 58 58 69 61C57 63 48 70 43 82C40 77 39 73 40 69Z"
          fill="#FFFFFF"
          fillOpacity="0.28"
        />

        {/* 中央浮雕五角星 */}
        <path
          d="M60 66L64.6 76.2L75.6 77.4L67.4 84.8L69.6 95.6L60 90.1L50.4 95.6L52.6 84.8L44.4 77.4L55.4 76.2L60 66Z"
          fill={`url(#medRing-${uid})`}
          stroke="#FFFBEB"
          strokeWidth="1"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const m = METALS[tier] || METALS.gold;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 132"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      style={{ filter: m.glow }}
      aria-hidden="true"
    >
      <defs>
        {/* 盃身主金屬曲面漸層 */}
        <linearGradient id={`cup-${uid}`} x1="28" y1="18" x2="92" y2="74" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={m.c1} />
          <stop offset="22%" stopColor={m.c2} />
          <stop offset="56%" stopColor={m.c3} />
          <stop offset="82%" stopColor={m.c4} />
          <stop offset="100%" stopColor={m.c5} />
        </linearGradient>

        {/* 盃口深邃內壁 */}
        <linearGradient id={`rimIn-${uid}`} x1="30" y1="14" x2="90" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={m.c4} />
          <stop offset="50%" stopColor={m.c3} />
          <stop offset="100%" stopColor={m.c4} />
        </linearGradient>

        {/* 盃腳立體漸層 */}
        <linearGradient id={`stem-${uid}`} x1="46" y1="74" x2="74" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={m.c1} />
          <stop offset="35%" stopColor={m.c2} />
          <stop offset="72%" stopColor={m.c4} />
          <stop offset="100%" stopColor={m.c3} />
        </linearGradient>

        {/* 底座銘牌 */}
        <linearGradient id={`plaque-${uid}`} x1="42" y1="104" x2="78" y2="116" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={m.plaque1} />
          <stop offset="50%" stopColor={m.c1} />
          <stop offset="100%" stopColor={m.plaque2} />
        </linearGradient>

        {/* 垂直高光反光帶 */}
        <linearGradient id={`shine-${uid}`} x1="41" y1="22" x2="48" y2="68" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.82" />
          <stop offset="65%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* 層板接觸陰影 */}
      <ellipse cx="60" cy="124" rx="34" ry="5.5" fill="#000000" fillOpacity="0.55" />

      {/* 左側雕花金屬雙耳握柄 */}
      <path
        d="M32 24C14 24 11 45 21 56C27 62 35 61 40 57"
        stroke={m.handleInner}
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <path
        d="M32 24C14 24 11 45 21 56C27 62 35 61 40 57"
        stroke={m.handleOuter}
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path
        d="M29 25C17 26 15 41 22 51"
        stroke={m.rim}
        strokeWidth="1.4"
        strokeOpacity="0.7"
        strokeLinecap="round"
      />

      {/* 右側雕花金屬雙耳握柄 */}
      <path
        d="M88 24C106 24 109 45 99 56C93 62 85 61 80 57"
        stroke={m.handleInner}
        strokeWidth="7.5"
        strokeLinecap="round"
      />
      <path
        d="M88 24C106 24 109 45 99 56C93 62 85 61 80 57"
        stroke={m.handleOuter}
        strokeWidth="4.5"
        strokeLinecap="round"
      />
      <path
        d="M91 25C103 26 105 41 98 51"
        stroke={m.rim}
        strokeWidth="1.4"
        strokeOpacity="0.6"
        strokeLinecap="round"
      />

      {/* 實木階梯底座（上層＋下層） */}
      <path d="M36 96H84L88 103H32L36 96Z" fill={m.baseTop} />
      <rect x="32" y="103" width="56" height="14" rx="2.5" fill={m.baseFront} />
      <path d="M26 117H94L96 123H24L26 117Z" fill={m.baseDark} />
      {/* 底座邊緣微光 */}
      <line x1="33" y1="103.5" x2="87" y2="103.5" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="1" />

      {/* 底座金屬刻字銘牌 */}
      <rect x="43" y="106.5" width="34" height="7" rx="1.5" fill={`url(#plaque-${uid})`} />
      <line x1="48" y1="110" x2="72" y2="110" stroke={m.baseFront} strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />

      {/* 盃柱與底座金屬法蘭 */}
      <ellipse cx="60" cy="96" rx="18" ry="4" fill={`url(#stem-${uid})`} />
      <path d="M53 72H67L64 89C68 91 72 93 74 96H46C48 93 52 91 56 89L53 72Z" fill={`url(#stem-${uid})`} />
      {/* 盃柱中段裝飾球節 */}
      <ellipse cx="60" cy="80" rx="8.5" ry="4" fill={`url(#cup-${uid})`} stroke={m.rim} strokeOpacity="0.4" strokeWidth="0.8" />

      {/* 獎盃主體（古典聖盃弧線） */}
      <path
        d="M29 18H91L88 43C86 60 75 73 60 75C45 73 34 60 32 43L29 18Z"
        fill={`url(#cup-${uid})`}
      />

      {/* 盃口立體橢圓內壁與高亮金邊 */}
      <ellipse cx="60" cy="18" rx="31" ry="5.5" fill={`url(#rimIn-${uid})`} stroke={m.rim} strokeWidth="1.8" />

      {/* 左側金屬曲面鏡面反光帶 */}
      <path
        d="M38 24H46L48 45C49 56 52 64 56 70C46 66 40 56 39 44L38 24Z"
        fill={`url(#shine-${uid})`}
      />

      {/* 右側細微環境反光 */}
      <path
        d="M82 26C81 40 77 56 69 66"
        stroke={m.rim}
        strokeOpacity="0.35"
        strokeWidth="2"
        strokeLinecap="round"
      />

      {/* 盃身中央浮雕五角星 */}
      <path
        d="M60 33L63.1 40.2L70.9 40.9L65 46L66.8 53.6L60 49.6L53.2 53.6L55 46L49.1 40.9L56.9 40.2L60 33Z"
        fill={m.starFill}
        fillOpacity="0.9"
        stroke={m.c4}
        strokeOpacity="0.35"
        strokeWidth="0.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default RealisticTrophy;
