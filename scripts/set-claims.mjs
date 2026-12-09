// scripts/set-claims.mjs
// ---------------------------------------------------------------------------
// 為授權帳號寫入 Custom Claims（tenantId / role）。
//
// 為什麼需要這支腳本：
//   firestore.rules 以 token 內的 tenantId / role 作為唯一授權來源。
//   若帳號沒有這些 Claims，規則會一律拒絕 —— 全站會被鎖死。
//   因此部署規則「之前」必須先執行本腳本。
//
// 使用方式（需 Firebase Admin 憑證，切勿把金鑰提交進 repo）：
//   1) 於 Firebase Console → 專案設定 → 服務帳戶 → 產生新的私密金鑰
//   2) export GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccount.json
//   3) export ADMIN_EMAILS="coach1@school.edu.hk,coach2@school.edu.hk"
//      (可選) export ADMIN_UIDS="uid1,uid2"
//   4) node scripts/set-claims.mjs
//
// 安全設計：
//   - 必須明確透過 ADMIN_EMAILS 或 ADMIN_UIDS 指定教練帳號白名單；
//     不再把「任何非 @bcklas.squash 結尾的 Email」自動設為 admin，
//     避免陌生帳號或測試帳號提權。
//   - 學生帳號（*@bcklas.squash）→ role: 'student'
//   - 未知非白名單帳號 → 跳過並發出警告（不自動賦權）。
// ---------------------------------------------------------------------------

import { initializeApp, cert, applicationDefault } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const TENANT_ID = process.env.TENANT_ID || 'bcklas-squash-core-v1';
const STUDENT_DOMAIN = '@bcklas.squash';

const adminEmails = new Set(
  (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);
const adminUids = new Set(
  (process.env.ADMIN_UIDS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

if (adminEmails.size === 0 && adminUids.size === 0) {
  console.error('❌ 安全保護：請先設定 ADMIN_EMAILS 或 ADMIN_UIDS 環境變數，明確指定教練/管理員白名單。');
  console.error('   範例：ADMIN_EMAILS="coach@example.com" node scripts/set-claims.mjs');
  process.exit(1);
}

const app = initializeApp({
  credential: process.env.GOOGLE_APPLICATION_CREDENTIALS
    ? cert(process.env.GOOGLE_APPLICATION_CREDENTIALS)
    : applicationDefault(),
});

const auth = getAuth(app);

async function main() {
  let nextPageToken;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  do {
    const page = await auth.listUsers(1000, nextPageToken);
    for (const user of page.users) {
      const email = (user.email || '').trim().toLowerCase();
      let role = null;

      if (adminUids.has(user.uid) || (email && adminEmails.has(email))) {
        role = 'admin';
      } else if (email.endsWith(STUDENT_DOMAIN)) {
        role = 'student';
      } else {
        skipped += 1;
        console.warn(`⚠ 已跳過未知帳號（未列入 ADMIN_EMAILS/ADMIN_UIDS 且非學生網域）：${email || user.uid}`);
        continue;
      }

      try {
        await auth.setCustomUserClaims(user.uid, { tenantId: TENANT_ID, role });
        updated += 1;
        console.log(`✓ ${email || user.uid} → { tenantId: '${TENANT_ID}', role: '${role}' }`);
      } catch (err) {
        failed += 1;
        console.error(`✗ ${email || user.uid}: ${err.message}`);
      }
    }
    nextPageToken = page.pageToken;
  } while (nextPageToken);

  console.log(`\n完成：${updated} 個帳號已更新，${skipped} 個未授權帳號已跳過，${failed} 個失敗。`);
  console.log('提醒：使用者需重新登入（或 token 過期後）才會取得新 Claims。');
}

main().catch((err) => {
  console.error('執行失敗：', err);
  process.exit(1);
});
