# ai-training/modal_app.py — 一鍵部署至 Modal Serverless NVIDIA T4 GPU（按秒計費，唔用 $0）
# 部署指令（只需 2 行）：
#   pip install modal
#   modal setup
#   modal deploy ai-training/modal_app.py
#
# 部署完成後會印出一條 HTTPS 網址（例如 https://ckysams-lab--squash-hawkeye-gpu-fastapi-app.modal.run），
# 將該網址貼入網站「鷹眼比賽分析」的雲端 GPU API 欄，或設為 Vercel 環境變數 VITE_HAWKEYE_API_URL 即可全校通用！

import json
import os
import secrets
import tempfile
import modal

app = modal.App("squash-hawkeye-gpu")

# 建置容器映像時預先下載 yolov8s.pt，大幅縮短冷啟動時間
image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("libgl1", "libglib2.0-0", "ffmpeg")
    .pip_install(
        "fastapi[standard]>=0.115.0",
        "python-multipart>=0.0.9",
        "ultralytics>=8.3.0",
        "opencv-python-headless>=4.10.0",
        "numpy>=1.26.0",
        "lapx>=0.5.5",
    )
    .run_commands('python -c "from ultralytics import YOLO; YOLO(\'yolov8s.pt\')"')
)


@app.function(
    image=image,
    gpu="T4",
    timeout=600,
    scaledown_window=60,
)
@modal.asgi_app()
def fastapi_app():
    import cv2
    import numpy as np
    from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
    from fastapi.middleware.cors import CORSMiddleware
    from ultralytics import YOLO

    web_app = FastAPI(title="Squash AI Hawk-Eye Modal GPU API")

    # 預設允許任意來源以確保不同 Vercel 預覽網域與自訂網域皆可連線；如需鎖定可設 ALLOWED_ORIGINS
    raw_origins = os.environ.get("ALLOWED_ORIGINS", "*").strip()
    allowed_origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]

    web_app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    api_key = os.environ.get("SQUASH_API_KEY", "").strip()
    model_path = os.environ.get("SQUASH_YOLO_MODEL", "yolov8s.pt")
    player_class_id = int(os.environ.get("SQUASH_PLAYER_CLASS_ID", "0"))
    max_upload_bytes = int(os.environ.get("MAX_UPLOAD_MB", "500")) * 1024 * 1024
    wsf_dst = np.array([[0, 0], [100, 0], [100, 152], [0, 152]], dtype=np.float32)

    model_holder = {"model": None}

    def get_model():
        if model_holder["model"] is None:
            model_holder["model"] = YOLO(model_path)
        return model_holder["model"]

    @web_app.get("/health")
    async def health():
        return {"status": "ok", "model": model_path, "gpu": "T4"}

    @web_app.post("/analyze")
    async def analyze_match_video(
        video: UploadFile = File(...),
        corners_json: str = Form(...),
        x_api_key: str = Header(default="", alias="X-API-Key"),
    ):
        if api_key and not secrets.compare_digest(x_api_key, api_key):
            raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key")

        try:
            corners = json.loads(corners_json)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid corners_json") from exc

        if not isinstance(corners, list) or len(corners) != 4:
            raise HTTPException(
                status_code=400,
                detail="corners_json must contain 4 normalized points [{x,y}, ...]",
            )

        content = await video.read()
        if len(content) > max_upload_bytes:
            raise HTTPException(status_code=413, detail="Uploaded video exceeds maximum allowed size")

        suffix = os.path.splitext(video.filename or ".mp4")[1] or ".mp4"
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
            tmp.write(content)
            tmp_path = tmp.name

        try:
            cap = cv2.VideoCapture(tmp_path)
            fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            if w <= 0 or h <= 0:
                raise HTTPException(status_code=400, detail="Unable to decode uploaded video")

            src_pts = np.array([[c["x"] * w, c["y"] * h] for c in corners], dtype=np.float32)
            H_mat, _ = cv2.findHomography(src_pts, wsf_dst)

            model = get_model()
            frames_out = []
            track_id_to_slot = {}
            frame_idx = 0

            # 每 3 幀取樣 1 幀（約 10fps），分析速度加快 50%，並由前端 60fps 線性插值保持流暢
            while True:
                ok, frame = cap.read()
                if not ok:
                    break
                if frame_idx % 3 == 0:
                    t_sec = round(frame_idx / fps, 3)
                    res = model.track(
                        frame,
                        persist=True,
                        classes=[player_class_id],
                        conf=0.35,
                        tracker="bytetrack.yaml",
                        verbose=False,
                    )
                    p1_pos = None
                    p2_pos = None
                    if res and res[0].boxes is not None and res[0].boxes.id is not None:
                        boxes = res[0].boxes.xyxy.cpu().numpy()
                        ids = res[0].boxes.id.int().cpu().tolist()
                        for box, tid in zip(boxes, ids):
                            fx = (box[0] + box[2]) / 2.0
                            fy = box[3]
                            pt = cv2.perspectiveTransform(
                                np.array([[[fx, fy]]], dtype=np.float32), H_mat
                            )[0][0]
                            if -5 <= pt[0] <= 105 and -5 <= pt[1] <= 158:
                                if tid not in track_id_to_slot and len(track_id_to_slot) < 2:
                                    track_id_to_slot[tid] = (
                                        "p1" if "p1" not in track_id_to_slot.values() else "p2"
                                    )
                                slot = track_id_to_slot.get(tid)
                                pos = {
                                    "x": round(float(np.clip(pt[0], 2, 98)), 2),
                                    "y": round(float(np.clip(pt[1], 4, 148)), 2),
                                }
                                if slot == "p1":
                                    p1_pos = pos
                                elif slot == "p2":
                                    p2_pos = pos
                    frames_out.append({"t": t_sec, "p1": p1_pos, "p2": p2_pos})
                frame_idx += 1

            cap.release()
            return {
                "version": "1.2",
                "model": f"Modal T4 ({model_path})",
                "frames": frames_out,
                "shots": [],
            }
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"GPU inference error: {exc}") from exc
        finally:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)

    return web_app
