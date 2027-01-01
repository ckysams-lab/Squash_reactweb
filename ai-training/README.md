# 壁球專屬 AI 模型訓練與推論套件（YOLOv8 + ByteTrack + 3D 數位孿生對接）

本資料夾提供將真實壁球比賽影片訓練成專屬神經網路模型（類似 Two Dots AI / SwingVision 架構），並無縫接回本網站 **3D 比賽數位孿生分析室** 的完整工具。

---

## 完整 4 步驟流程（免費 Google Colab GPU 即可跑完）

### 步驟 1：收集與標註壁球影片（約 1–2 小時）
1. 準備 **5～10 段** 從後牆玻璃拍攝的壁球比賽影片（建議涵蓋不同球館光線與球衣顏色）。
2. 前往免費標註平台 [Roboflow](https://roboflow.com/) 建立專案（類型選 **Object Detection**）：
   - 建立兩個類別：`player`（整個人＋球鞋外框）與 `ball`（40mm 壁球）。
   - 上傳影片並選擇每秒抽 1～2 幀，標註約 **1,000～2,000 張畫面**。
   - 按 **Generate Version → Export Dataset → YOLOv8**，記下您的 Roboflow API Key 與專案下載指令。

### 步驟 2：開啟 Google Colab 免費 T4 GPU 訓練模型
1. 將本資料夾的 `train_squash_yolo.ipynb` 上傳至 [Google Colab](https://colab.research.google.com/)。
2. 在 Colab 上方選單點選 **執行階段 → 變更執行階段類型 → T4 GPU**。
3. 依序執行 Cell 1～4：
   - 採用 `imgsz=1280` 高解析度訓練 `YOLOv8s`（專為 40mm 小黑球與遠處前牆球員最佳化）。
   - 約 40～90 分鐘後會產出您的專屬權重檔 `best.pt` 與 `best.onnx`。

### 步驟 3：對任意比賽影片跑 AI 追蹤，產出 `squash_ai_track.json`
- 直接執行 Colab 的 **Cell 5 & Cell 6**：
  - 上傳一段比賽影片並填入地板 4 角座標，程式會以 **YOLOv8 + ByteTrack** 逐幀追蹤雙球員與球路，輸出 `squash_ai_track.json`。
- 回到本網站的 **「比賽鷹眼分析」** 頁面：
  1. 上傳同一段比賽影片。
  2. 點選 **「匯入 AI 追蹤檔 (.json)」** 選擇剛下載的 `squash_ai_track.json`。
  3. 按播放即可享受 **Two Dots AI 等級 60fps 精準 3D 雙人走位與球路同步回放！**

### 步驟 4（推薦 · 3 分鐘一鍵上線）：部署至 Modal Serverless GPU（按秒計費，唔用 \$0）
免自己標註訓練、免寫 Dockerfile！直接用本資料夾的 `modal_app.py` 即可啟用 NVIDIA T4 GPU ＋ YOLOv8 + ByteTrack（Modal 每月送 US\$30 免費額度，夠小學壁球校隊分析數百段比賽片）：

1. 安裝並登入 Modal（在自己電腦或 GitHub Codespaces 執行）：
   ```bash
   pip install modal
   modal setup
   ```
2. 一鍵部署雲端 GPU API：
   ```bash
   modal deploy ai-training/modal_app.py
   ```
3. 部署完成後，終端機會顯示專屬 HTTPS 網址（例如 `https://<你的帳號>--squash-hawkeye-gpu-fastapi-app.modal.run`）。
4. **連接到你的網站（二選一）**：
   - **即時測試**：直接把網址貼進網站「鷹眼比賽分析」的「雲端 GPU API 網址」欄位，按「測試連線」顯示綠燈即可使用！
   - **全校永久預設**：在 Vercel 專案後台 **Settings → Environment Variables** 新增 `VITE_HAWKEYE_API_URL` = 你的 Modal 網址，重新部署後全校教練打開網站即自動連線！
