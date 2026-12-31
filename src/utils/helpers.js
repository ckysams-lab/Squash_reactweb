// src/utils/helpers.js

/**
 * 驗證外部連結是否為安全的 http/https URL，防止 javascript: 等危險協定注入。
 * @param {string} rawUrl
 * @returns {string|null} 合法則回傳正規化 URL，否則回傳 null
 */
export const sanitizeHttpUrl = (rawUrl) => {
    if (!rawUrl || typeof rawUrl !== 'string') return null;
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;
    try {
        const parsed = new URL(trimmed);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.toString();
        }
        return null;
    } catch {
        return null;
    }
};

/**
 * 防止試算表公式注入（CSV Formula Injection）並妥善處理逗號/換行/雙引號跳脫。
 */
export const sanitizeCsvCell = (value) => {
    const raw = value === null || value === undefined ? '' : String(value);
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    if (/[",\n\r]/.test(neutralized)) {
        return `"${neutralized.replace(/"/g, '""')}"`;
    }
    return neutralized;
};

/**
 * 解析單行 CSV（支援雙引號包裹含逗號的欄位與 "" 跳脫）。
 * @param {string} line
 * @returns {string[]}
 */
export const parseCsvRow = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            result.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    result.push(current.trim());
    return result;
};

/**
 * 安全解析 Firestore Timestamp / Date / ISO 字串，回傳 Date 物件或 null。
 */
export const parseTimestamp = (value) => {
    if (!value) return null;
    if (typeof value?.toDate === 'function') return value.toDate();
    if (typeof value?.seconds === 'number') return new Date(value.seconds * 1000);
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
};

export const toDataURL = (url) => {
    return new Promise((resolve) => {
        if (!url || url.startsWith('data:image')) { resolve(url); return; }
        const img = new Image();
        img.crossOrigin = 'Anonymous';
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            try {
              const dataURL = canvas.toDataURL('image/png');
              resolve(dataURL);
            } catch (e) { console.error("Canvas toDataURL failed:", e); resolve(null); }
        };
        img.onerror = () => { console.error("Image toDataURL failed to load:", url); resolve(null); };
        img.src = url;
    });
};

/**
 * 取得香港時區（Asia/Hong_Kong, UTC+8）的 YYYY-MM-DD 日期字串。
 * 避免香港早上 00:00–07:59（例如早訓點名）使用 toISOString() 回傳英國 UTC 昨日日期。
 */
export const getHkTodayStr = (dateInput = new Date()) => {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    const hkMs = d.getTime() + 8 * 60 * 60 * 1000;
    const hk = new Date(hkMs);
    const yyyy = hk.getUTCFullYear();
    const mm = String(hk.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(hk.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
};

export const getAcademicYear = (dateString) => {
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-11
    if (month >= 8) { // Sept (8) to Dec (11)
        return `${year}-${(year + 1).toString().slice(-2)}`;
    } else { // Jan (0) to Aug (7)
        return `${year - 1}-${year.toString().slice(-2)}`;
    }
};

export const readCSVFile = (file, encoding) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const buffer = event.target.result;
        const decoder = new TextDecoder(encoding === 'BIG5' ? 'big5' : 'utf-8');
        const text = decoder.decode(new Uint8Array(buffer));
        resolve(text);
      };
      reader.onerror = reject;
      reader.readAsArrayBuffer(file);
    });
};

export const compressImage = (file, quality = 0.7) => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.readAsDataURL(file);
      reader.onerror = reject;
      reader.onload = (event) => {
        const img = new Image();
        img.src = event.target.result;
        img.onerror = reject;
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_WIDTH = 1280;
          const MAX_HEIGHT = 1280;
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > MAX_WIDTH) {
              height *= MAX_WIDTH / width;
              width = MAX_WIDTH;
            }
          } else {
            if (height > MAX_HEIGHT) {
              width *= MAX_HEIGHT / height;
              height = MAX_HEIGHT;
            }
          }
          canvas.width = Math.max(1, Math.round(width));
          canvas.height = Math.max(1, Math.round(height));
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          // 優先輸出更輕量的 WebP（約省 30%–45% 體積），不支援時自動回退 JPEG
          let dataUrl = '';
          try {
            const webp = canvas.toDataURL('image/webp', quality);
            if (webp && webp.startsWith('data:image/webp')) {
              dataUrl = webp;
            }
          } catch {
            // fallback to jpeg
          }
          if (!dataUrl) {
            dataUrl = canvas.toDataURL('image/jpeg', quality);
          }
          resolve(dataUrl);
        };
      };
    });
};

export const getYouTubeEmbedUrl = (url) => {
    if (!url || typeof url !== 'string') return null;
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? `https://www.youtube.com/embed/${match[2]}` : null;
};
