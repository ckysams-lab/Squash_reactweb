# 正覺壁球校隊管理系統 (BCKLAS Squash Team Management System)

專為學校壁球校隊打造的現代化全端管理平台（React 18 + Vite + Tailwind CSS v4 + Firebase Auth & Firestore），整合日常訓練點名、Elo 積分排行、小組/淘汰賽賽程引擎、即時裁判轉播台、戰術落點熱區分析、球員成長日誌與財務攤分管理。

---

## 核心功能模組

- **比賽與公告 (`/competitions`)**：發佈最新賽事公告、外部報名連結安全驗證、一鍵依積分生成推薦出賽名單。
- **球隊動態牆 (`/feed`)**：教練與隊員雙向互動貼文、訓練照片分享、按讚與留言。
- **積分排行榜 (`/rankings`)**：頒獎台視覺化、小分制 Elo 動態結算、手動微調與初始評級校正、球員能力卡匯出。
- **聯賽與大賽專區 (`/league`)**：
  - 日常單循環聯賽、單場友誼賽、積分榜海報 PNG 一鍵匯出、手動修正比分。
  - 大賽引擎（個人賽 / 團體賽、蛇形分組循環賽 → 自動晉級單敗淘汰賽含季軍戰）。
  - **Pro Umpire Console** 即時裁判計分與全站 Live 轉播橫幅、**Tactical Board** 落點紀錄與戰術畫板。
- **球員個人儀表板 (`/my-dashboard` & 隊員檢視)**：落點熱區圖、五維體測雷達圖、擊球效益分析、雙向成長日誌、A4 PDF 運動員履歷匯出、個人勳章展示牆。
- **榮譽殿堂與歷年賽季 (`/wall-of-fame`, `/season-archives`)**：歷屆團體獎盃櫃、傳奇校友錄、學年賽季封存與新賽季底分重置。
- **教練後台工具 (`/dashboard`, `/admin/*`)**：日程連動快速點名與防公式注入 CSV 報表匯出、隊員名單管理與學員帳號建立、綜合體能與技術評估、校外賽批量登錄、每月之星海報生成、動態財務收支與學費攤分計算機。

---

## 快速開始 (Local Development)

### 1. 安裝依賴
```bash
npm install
```

### 2. 設定環境變數
複製 `.env.example` 為 `.env.local`（已被 `.gitignore` 忽略，請勿提交真實驗證金鑰）：
```bash
cp .env.example .env.local
```
於 `.env.local` 填入 Firebase Web SDK 設定與租戶 ID：
```dotenv
VITE_FIREBASE_CONFIG='{"apiKey":"...","authDomain":"...","projectId":"...","storageBucket":"...","messagingSenderId":"...","appId":"..."}'
VITE_APP_ID='bcklas-squash-core-v1'
VITE_APP_VERSION='1.19'
```

### 3. 啟動開發伺服器與測試
```bash
npm run dev      # 啟動本地開發環境
npm test         # 執行 Vitest 單元測試
npm run lint     # 執行 ESLint 程式碼檢查
npm run build    # 打包正式環境靜態檔案至 dist/
```

---

## 安全性與部署指南 (Security & Firestore Rules)

本系統以 [firestore.rules](./firestore.rules) 搭配 **Firebase Auth Custom Claims (`tenantId`, `role`)** 作為唯一授權邊界：

1. **設定 API Key 限制**：於 Google Cloud Console 將 Firebase Web API Key 限制僅允許正式網域（HTTP Referrers）及必要之 Firebase APIs。
2. **寫入帳號 Custom Claims（部署規則前必做）**：
   於 Firebase Console 下載 Service Account 私密金鑰（切勿放入專案目錄或提交 Git），並明確指定教練白名單電郵：
   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="/path/to/serviceAccount.json"
   export ADMIN_EMAILS="coach1@school.edu.hk,coach2@school.edu.hk"
   node scripts/set-claims.mjs
   ```
   - 列入 `ADMIN_EMAILS` / `ADMIN_UIDS` 之帳號 → `{ tenantId, role: 'admin' }`
   - 學員網域（`*@bcklas.squash`）帳號 → `{ tenantId, role: 'student' }`
   - 其他未知帳號將自動跳過並發出警告，不會自動賦予管理員權限。
3. **部署 Firestore 安全規則**：
   ```bash
   firebase deploy --only firestore:rules
   ```

---

## 專案結構

```text
├── firestore.rules          # Firestore 多租戶與角色最小權限安全規則
├── vercel.json              # CSP / 安全標頭、快取策略與 SPA 路由重寫
├── firebase.json            # Firebase Hosting 與 Firestore 設定
├── public/                  # PWA manifest 與 Network-first Service Worker
├── scripts/
│   └── set-claims.mjs       # 管理員白名單與學員 Custom Claims 批次設定腳本
└── src/
    ├── config.js            # 租戶 ID 與版本號單一來源 (Single Source of Truth)
    ├── firebase.js          # Firebase Auth 與多視窗離線快取 Firestore 初始化
    ├── context/
    │   └── FeedbackContext.jsx # 全站 Toast 通知、Confirm 與 Prompt 互動對話框系統
    ├── hooks/
    │   └── useFirebaseData.js  # 驗證 Claims 後之即時資料訂閱管理
    ├── features/league/     # 抽離之聯賽純函式模型、單元測試與子元件
    ├── components/          # 裁判台、戰術板、球員卡、PDF 履歷與各式互動 Modal
    ├── pages/               # 各功能頁面元件
    └── utils/               # URL/CSV 安全清理、影像壓縮、排程演算法與單元測試
```
