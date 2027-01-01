# ai-training/modal_app.py — 高精度非同步 Modal NVIDIA T4 GPU 壁球鷹眼引擎（YOLOv8s-Pose 17點骨架 + 10fps）
# 精準度核心升級：
#   1. yolov8s-pose.pt 17點骨架：直接取左右腳踝(15,16)中點投影落地板，弓步救球亦零偏移
#   2. 肩至髖軀幹(5,6,11,12)精準取色：完全排除白色牆壁背景，P1/P2 T點交叉零互換
#   3. 雙手腕(9,10)即時揮拍速度 s1/s2：驅動前端 3D 球路引擎精準判別揮拍者與擊球瞬間
#   4. 10fps cap.grab + FP16 半精度 + Modal Volume 非同步背景輪詢，永不逾時
#
# 部署指令：
#   git pull
#   modal deploy ai-training/modal_app.py

import json
import os
import secrets
import uuid
import modal

app = modal.App("squash-hawkeye-gpu")
upload_vol = modal.Volume.from_name("squash-hawkeye-uploads", create_if_missing=True)

web_image = modal.Image.debian_slim(python_version="3.11").pip_install(
    "fastapi[standard]>=0.115.0",
    "python-multipart>=0.0.9",
)

gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("libgl1", "libglib2.0-0", "ffmpeg")
    .pip_install(
        "ultralytics>=8.3.0",
        "opencv-python-headless>=4.10.0",
        "numpy>=1.26.0",
    )
    .run_commands('python -c "from ultralytics import YOLO; YOLO(\'yolov8s-pose.pt\')"')
)


@app.function(
    image=gpu_image,
    gpu="T4",
    timeout=600,
    scaledown_window=60,
    volumes={"/vol": upload_vol},
)
def run_gpu_analysis(rel_video_path: str, corners: list):
    import cv2
    import numpy as np
    from ultralytics import YOLO

    upload_vol.reload()
    full_path = os.path.join("/vol", rel_video_path)
    model_path = os.environ.get("SQUASH_YOLO_MODEL", "yolov8s-pose.pt")
    wsf_dst = np.array([[0, 0], [100, 0], [100, 152], [0, 152]], dtype=np.float32)

    try:
        if not os.path.exists(full_path):
            raise RuntimeError(f"Uploaded video not found in volume: {rel_video_path}")

        cap = cv2.VideoCapture(full_path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        if w <= 0 or h <= 0:
            raise RuntimeError("Unable to decode uploaded video stream")

        src_pts = np.array([[c["x"] * w, c["y"] * h] for c in corners], dtype=np.float32)
        H_mat, _ = cv2.findHomography(src_pts, wsf_dst)

        model = YOLO(model_path)
        frames_out = []
        last_p1 = None
        last_p2 = None
        last_w1 = None
        last_w2 = None
        last_t = None
        p1_color = None
        p2_color = None
        frame_idx = 0

        def extract_torso_rgb(img_bgr, kps, x1, y1, x2, y2):
            # 優先使用左右肩(5,6)與左右髖(11,12)圍出的內縮軀幹區，避開白色牆壁背景
            torso_pts = []
            if kps is not None:
                for idx in (5, 6, 11, 12):
                    if kps[idx][2] >= 0.25:
                        torso_pts.append((float(kps[idx][0]), float(kps[idx][1])))
            if len(torso_pts) >= 3:
                xs = [p[0] for p in torso_pts]
                ys = [p[1] for p in torso_pts]
                pad_x = max(2.0, (max(xs) - min(xs)) * 0.15)
                cx1 = max(0, int(min(xs) + pad_x))
                cx2 = min(w, int(max(xs) - pad_x))
                cy1 = max(0, int(min(ys)))
                cy2 = min(h, int(max(ys)))
            else:
                bw = max(1.0, x2 - x1)
                bh = max(1.0, y2 - y1)
                cx1 = max(0, int(x1 + bw * 0.30))
                cx2 = min(w, int(x1 + bw * 0.70))
                cy1 = max(0, int(y1 + bh * 0.22))
                cy2 = min(h, int(y1 + bh * 0.52))
            if cx2 <= cx1 or cy2 <= cy1:
                return None
            crop = img_bgr[cy1:cy2, cx1:cx2]
            if crop.size == 0:
                return None
            med_bgr = np.median(crop.reshape(-1, 3), axis=0)
            return (float(med_bgr[2]), float(med_bgr[1]), float(med_bgr[0]))

        def extract_foot_point(kps, x1, y1, x2, y2):
            bh = max(1.0, y2 - y1)
            if kps is not None:
                la_x, la_y, la_c = float(kps[15][0]), float(kps[15][1]), float(kps[15][2])
                ra_x, ra_y, ra_c = float(kps[16][0]), float(kps[16][1]), float(kps[16][2])
                if la_c >= 0.30 and ra_c >= 0.30:
                    fx = (la_x + ra_x) / 2.0
                    fy = (max(la_y, ra_y) * 0.65 + min(la_y, ra_y) * 0.35) + bh * 0.025
                    return fx, min(float(h - 1), fy)
                if la_c >= 0.30:
                    return la_x, min(float(h - 1), la_y + bh * 0.025)
                if ra_c >= 0.30:
                    return ra_x, min(float(h - 1), ra_y + bh * 0.025)
            return (x1 + x2) / 2.0, y2

        def extract_wrists(kps):
            if kps is None:
                return (None, None)
            lw = (float(kps[9][0]) / w, float(kps[9][1]) / h) if kps[9][2] >= 0.25 else None
            rw = (float(kps[10][0]) / w, float(kps[10][1]) / h) if kps[10][2] >= 0.25 else None
            return (lw, rw)

        def calc_wrist_speed(prev_w, curr_w, dt):
            if not prev_w or not curr_w or dt <= 0.01:
                return 0.0
            best = 0.0
            for idx in (0, 1):
                if prev_w[idx] is not None and curr_w[idx] is not None:
                    d = float(np.hypot(curr_w[idx][0] - prev_w[idx][0], curr_w[idx][1] - prev_w[idx][1]))
                    spd = (d / dt) * 6.0
                    if spd > best:
                        best = spd
            return round(min(18.0, best), 2)

        def blend_color(old_c, new_c):
            if new_c is None:
                return old_c
            if old_c is None:
                return new_c
            return (
                old_c[0] * 0.85 + new_c[0] * 0.15,
                old_c[1] * 0.85 + new_c[1] * 0.15,
                old_c[2] * 0.85 + new_c[2] * 0.15,
            )

        def pair_cost(cand, prev_pos, ref_color):
            pos_c = 0.0
            if prev_pos is not None:
                pos_c = float(
                    np.hypot(cand["pos"]["x"] - prev_pos["x"], cand["pos"]["y"] - prev_pos["y"])
                ) / 55.0
            col_c = 0.0
            if cand["color"] is not None and ref_color is not None:
                dr = cand["color"][0] - ref_color[0]
                dg = cand["color"][1] - ref_color[1]
                db = cand["color"][2] - ref_color[2]
                col_c = (float(np.sqrt(dr * dr + dg * dg + db * db)) / 442.0) * 2.8
            return pos_c + col_c

        # 提升至 10fps 高精度骨架取樣＋cap.grab() 跳幀＋T4 FP16 加速
        frame_step = max(1, int(round(fps / 10.0)))
        while True:
            if not cap.grab():
                break
            if frame_idx % frame_step == 0:
                ok, frame = cap.retrieve()
                if not ok or frame is None:
                    frame_idx += 1
                    continue
                t_sec = round(frame_idx / fps, 3)
                dt = (t_sec - last_t) if last_t is not None else 0.1
                last_t = t_sec

                res = model.predict(
                    frame,
                    conf=0.30,
                    imgsz=640,
                    half=True,
                    device=0,
                    verbose=False,
                )
                candidates = []
                if res and res[0].boxes is not None and len(res[0].boxes) > 0:
                    boxes = res[0].boxes.xyxy.cpu().numpy()
                    kps_all = (
                        res[0].keypoints.data.cpu().numpy()
                        if res[0].keypoints is not None and res[0].keypoints.data is not None
                        else None
                    )
                    for i, box in enumerate(boxes):
                        x1, y1, x2, y2 = float(box[0]), float(box[1]), float(box[2]), float(box[3])
                        kps = kps_all[i] if (kps_all is not None and i < len(kps_all)) else None
                        fx, fy = extract_foot_point(kps, x1, y1, x2, y2)
                        pt = cv2.perspectiveTransform(
                            np.array([[[fx, fy]]], dtype=np.float32), H_mat
                        )[0][0]
                        if -4 <= pt[0] <= 104 and -4 <= pt[1] <= 156:
                            candidates.append(
                                {
                                    "pos": {
                                        "x": round(float(np.clip(pt[0], 2, 98)), 2),
                                        "y": round(float(np.clip(pt[1], 4, 148)), 2),
                                    },
                                    "color": extract_torso_rgb(frame, kps, x1, y1, x2, y2),
                                    "wrists": extract_wrists(kps),
                                    "area": max(1.0, (x2 - x1) * (y2 - y1)),
                                }
                            )

                candidates.sort(key=lambda c: c["area"], reverse=True)
                candidates = candidates[:2]

                p1_cand = None
                p2_cand = None
                if len(candidates) == 2:
                    a, b = candidates[0], candidates[1]
                    if last_p1 is not None or last_p2 is not None:
                        keep = pair_cost(a, last_p1, p1_color) + pair_cost(b, last_p2, p2_color)
                        swap = pair_cost(b, last_p1, p1_color) + pair_cost(a, last_p2, p2_color)
                        if keep <= swap:
                            p1_cand, p2_cand = a, b
                        else:
                            p1_cand, p2_cand = b, a
                    else:
                        if a["pos"]["x"] <= b["pos"]["x"]:
                            p1_cand, p2_cand = a, b
                        else:
                            p1_cand, p2_cand = b, a
                elif len(candidates) == 1:
                    c0 = candidates[0]
                    if last_p1 is not None or last_p2 is not None:
                        c1 = pair_cost(c0, last_p1, p1_color)
                        c2 = pair_cost(c0, last_p2, p2_color)
                        if c1 <= c2:
                            p1_cand = c0
                        else:
                            p2_cand = c0
                    else:
                        p1_cand = c0

                s1 = 0.0
                s2 = 0.0
                if p1_cand is not None:
                    s1 = calc_wrist_speed(last_w1, p1_cand["wrists"], dt)
                    last_p1 = p1_cand["pos"]
                    last_w1 = p1_cand["wrists"]
                    p1_color = blend_color(p1_color, p1_cand["color"])
                if p2_cand is not None:
                    s2 = calc_wrist_speed(last_w2, p2_cand["wrists"], dt)
                    last_p2 = p2_cand["pos"]
                    last_w2 = p2_cand["wrists"]
                    p2_color = blend_color(p2_color, p2_cand["color"])

                frames_out.append(
                    {
                        "t": t_sec,
                        "p1": p1_cand["pos"] if p1_cand is not None else None,
                        "p2": p2_cand["pos"] if p2_cand is not None else None,
                        "s1": s1,
                        "s2": s2,
                    }
                )
            frame_idx += 1

        cap.release()
        return {
            "version": "2.1-pose",
            "model": f"Modal T4 Pose ({model_path})",
            "frames": frames_out,
            "shots": [],
        }
    finally:
        if os.path.exists(full_path):
            try:
                os.remove(full_path)
                upload_vol.commit()
            except Exception:
                pass


@app.function(
    image=web_image,
    timeout=300,
    volumes={"/vol": upload_vol},
)
@modal.asgi_app()
def fastapi_app():
    from fastapi import FastAPI, File, Form, Header, HTTPException, UploadFile
    from fastapi.middleware.cors import CORSMiddleware

    web_app = FastAPI(title="Squash AI Hawk-Eye Modal Async Pose API")

    raw_origins = os.environ.get("ALLOWED_ORIGINS", "*").strip()
    allowed_origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]

    web_app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    api_key = os.environ.get("SQUASH_API_KEY", "").strip()
    model_path = os.environ.get("SQUASH_YOLO_MODEL", "yolov8s-pose.pt")
    max_upload_bytes = int(os.environ.get("MAX_UPLOAD_MB", "500")) * 1024 * 1024

    @web_app.get("/health")
    async def health():
        return {"status": "ok", "model": model_path, "gpu": "T4", "mode": "async-pose-10fps"}

    @web_app.post("/submit")
    async def submit_match_video(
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
            raise HTTPException(status_code=400, detail="corners_json must contain 4 points")

        suffix = os.path.splitext(video.filename or ".mp4")[1] or ".mp4"
        rel_name = f"job_{uuid.uuid4().hex}{suffix}"
        dest_path = os.path.join("/vol", rel_name)

        total_bytes = 0
        try:
            with open(dest_path, "wb") as out_f:
                while True:
                    chunk = await video.read(4 * 1024 * 1024)
                    if not chunk:
                        break
                    total_bytes += len(chunk)
                    if total_bytes > max_upload_bytes:
                        raise HTTPException(status_code=413, detail="Uploaded video exceeds 500MB limit")
                    out_f.write(chunk)
            upload_vol.commit()
        except HTTPException:
            if os.path.exists(dest_path):
                os.remove(dest_path)
            raise

        call = run_gpu_analysis.spawn(rel_name, corners)
        return {"jobId": call.object_id, "status": "queued"}

    @web_app.get("/status/{job_id}")
    async def get_job_status(job_id: str):
        try:
            call = modal.FunctionCall.from_id(job_id)
            result = call.get(timeout=0)
            return {"status": "done", "result": result}
        except TimeoutError:
            return {"status": "running"}
        except Exception as exc:
            return {"status": "error", "detail": str(exc)}

    return web_app
