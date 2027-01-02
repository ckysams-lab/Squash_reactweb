# ai-training/modal_app.py — 高精度非同步 Modal NVIDIA T4 GPU 壁球鷹眼引擎
# 版本 3.0：真人可動 3D 骨架 (YOLO11m-Pose) ＋ 專職壁球偵測 (skahessay/squash-ball-s + 影格差分雙保險)
#
# 核心升級：
#   1. yolo11m-pose.pt (imgsz=960, conf=0.20)：前牆遠景骨架更精準，每格輸出 13 個歸一化關節 (k1/k2) 驅動前端真實 3D 骨架動作
#   2. HSV 色相球衣配對 ＋ 短暫遮擋補間：克服場館光暗變化，P1/P2 T點交叉更穩定
#   3. 專職壁球偵測雙引擎：優先載入 Hugging Face 開源壁球模型 skahessay/squash-ball-s，漏檢時自動以三格影格差分＋深色細點濾波補漏
#   4. 真實 3D 壁球座標 b=[x, y, z]：結合 4 角校正與前牆高度推算，真實呈現發球前拍地與實戰飛行軌跡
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

POSE_MODEL_DEFAULT = "yolo11m-pose.pt"
BALL_HF_REPO_DEFAULT = "skahessay/squash-ball-s"
BALL_CACHE_DIR = "/models/squash_ball"

web_image = modal.Image.debian_slim(python_version="3.11").pip_install(
    "fastapi[standard]>=0.115.0",
    "python-multipart>=0.0.9",
)

PRECACHE_BALL_SCRIPT = """
import os
from huggingface_hub import list_repo_files, hf_hub_download

repo_id = os.environ.get("SQUASH_BALL_HF_REPO", "skahessay/squash-ball-s")
out_dir = "/models/squash_ball"
os.makedirs(out_dir, exist_ok=True)
try:
    files = list_repo_files(repo_id)
    candidates = [f for f in files if f.endswith(".pt")] + [f for f in files if f.endswith(".onnx")]
    if candidates:
        chosen = candidates[0]
        path = hf_hub_download(repo_id=repo_id, filename=chosen, local_dir=out_dir)
        print(f"Pre-cached squash ball model: {repo_id}/{chosen} -> {path}")
    else:
        print(f"No .pt/.onnx weights found in {repo_id}: {files}")
except Exception as exc:
    print(f"Optional squash ball pre-cache skipped ({repo_id}): {exc}")
"""

gpu_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("libgl1", "libglib2.0-0", "ffmpeg")
    .pip_install(
        "ultralytics>=8.3.0",
        "opencv-python-headless>=4.10.0",
        "numpy>=1.26.0",
        "huggingface_hub>=0.25.0",
    )
    .run_commands(
        f'python -c "from ultralytics import YOLO; YOLO(\'{POSE_MODEL_DEFAULT}\')"',
        f"python -c {json.dumps(PRECACHE_BALL_SCRIPT)}",
    )
)

# 13 個用於驅動前端 3D 真人可動骨架的 COCO 關鍵點索引：
# 0:頭/鼻, 1:左肩, 2:右肩, 3:左肘, 4:右肘, 5:左腕, 6:右腕, 7:左髖, 8:右髖, 9:左膝, 10:右膝, 11:左踝, 12:右踝
EXPORT_KP_INDICES = (0, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16)


def _load_ball_model():
    """優先載入預先快取的 skahessay/squash-ball-s 權重；若尚未快取則即時嘗試下載"""
    from ultralytics import YOLO

    custom_path = os.environ.get("SQUASH_BALL_MODEL_PATH", "").strip()
    if custom_path and os.path.exists(custom_path):
        return YOLO(custom_path), f"Custom ({os.path.basename(custom_path)})"

    if os.path.isdir(BALL_CACHE_DIR):
        for root_dir, _, filenames in os.walk(BALL_CACHE_DIR):
            for ext in (".pt", ".onnx"):
                for fn in filenames:
                    if fn.endswith(ext):
                        full = os.path.join(root_dir, fn)
                        try:
                            return YOLO(full), f"HF:{BALL_HF_REPO_DEFAULT} ({fn})"
                        except Exception:
                            pass

    repo_id = os.environ.get("SQUASH_BALL_HF_REPO", BALL_HF_REPO_DEFAULT).strip()
    if repo_id:
        try:
            from huggingface_hub import hf_hub_download, list_repo_files

            files = list_repo_files(repo_id)
            candidates = [f for f in files if f.endswith(".pt")] + [f for f in files if f.endswith(".onnx")]
            if candidates:
                os.makedirs(BALL_CACHE_DIR, exist_ok=True)
                local_path = hf_hub_download(repo_id=repo_id, filename=candidates[0], local_dir=BALL_CACHE_DIR)
                return YOLO(local_path), f"HF:{repo_id} ({candidates[0]})"
        except Exception as exc:
            print(f"[BallModel] Fallback to motion detector because HF load failed: {exc}")

    return None, "3-Frame Motion Diff"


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
    pose_model_path = os.environ.get("SQUASH_YOLO_MODEL", POSE_MODEL_DEFAULT)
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

        # 建立「球場地板＋前牆＋側牆」有效偵測遮罩（排除玻璃門外觀眾區）
        fl, fr, br, bl = src_pts[0], src_pts[1], src_pts[2], src_pts[3]
        front_w_px = max(20.0, float(np.hypot(fr[0] - fl[0], fr[1] - fl[1])))
        front_wall_h_px = front_w_px * (4.57 / 6.4)
        top_fl = [max(0.0, fl[0] - front_w_px * 0.08), max(0.0, fl[1] - front_wall_h_px * 1.05)]
        top_fr = [min(float(w - 1), fr[0] + front_w_px * 0.08), max(0.0, fr[1] - front_wall_h_px * 1.05)]
        court_roi_poly = np.array([top_fl, top_fr, br, bl], dtype=np.int32)
        court_roi_mask = np.zeros((h, w), dtype=np.uint8)
        cv2.fillConvexPoly(court_roi_mask, court_roi_poly, 255)

        pose_model = YOLO(pose_model_path)
        ball_model, ball_engine_label = _load_ball_model()

        frames_out = []
        last_p1 = None
        last_p2 = None
        last_w1 = None
        last_w2 = None
        last_t = None
        p1_hsv = None
        p2_hsv = None

        prev_gray_2 = None
        prev_gray_1 = None
        last_ball_px = None
        last_ball_3d = None
        ball_hits_model = 0
        ball_hits_motion = 0
        frame_idx = 0

        def extract_torso_hsv(img_bgr, kps, x1, y1, x2, y2):
            torso_pts = []
            if kps is not None:
                for idx in (5, 6, 11, 12):
                    if kps[idx][2] >= 0.22:
                        torso_pts.append((float(kps[idx][0]), float(kps[idx][1])))
            if len(torso_pts) >= 3:
                xs = [p[0] for p in torso_pts]
                ys = [p[1] for p in torso_pts]
                pad_x = max(2.0, (max(xs) - min(xs)) * 0.16)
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
            hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV).reshape(-1, 3)
            # 過濾反光過曝像素，取中位數 HSV
            med = np.median(hsv, axis=0)
            return (float(med[0]), float(med[1]), float(med[2]))

        def hsv_distance(c1, c2):
            if c1 is None or c2 is None:
                return 0.0
            dh = min(abs(c1[0] - c2[0]), 180.0 - abs(c1[0] - c2[0])) / 90.0
            ds = abs(c1[1] - c2[1]) / 255.0
            dv = abs(c1[2] - c2[2]) / 255.0
            # 若兩者皆低飽和度（如白衣 vs 黑衣），加重明度權重；否則以色相＋飽和度為主
            if c1[1] < 45 and c2[1] < 45:
                return dv * 1.4 + ds * 0.4
            return dh * 1.15 + ds * 0.75 + dv * 0.45

        def blend_hsv(old_c, new_c):
            if new_c is None:
                return old_c
            if old_c is None:
                return new_c
            # 圓形色相平滑
            a0 = np.deg2rad(old_c[0] * 2.0)
            a1 = np.deg2rad(new_c[0] * 2.0)
            ang = np.arctan2(
                0.86 * np.sin(a0) + 0.14 * np.sin(a1),
                0.86 * np.cos(a0) + 0.14 * np.cos(a1),
            )
            h_blend = (np.rad2deg(ang) % 360.0) / 2.0
            return (
                float(h_blend),
                old_c[1] * 0.86 + new_c[1] * 0.14,
                old_c[2] * 0.86 + new_c[2] * 0.14,
            )

        def extract_foot_point(kps, x1, y1, x2, y2):
            bh = max(1.0, y2 - y1)
            if kps is not None:
                la_x, la_y, la_c = float(kps[15][0]), float(kps[15][1]), float(kps[15][2])
                ra_x, ra_y, ra_c = float(kps[16][0]), float(kps[16][1]), float(kps[16][2])
                if la_c >= 0.25 and ra_c >= 0.25:
                    fx = (la_x + ra_x) / 2.0
                    fy = (max(la_y, ra_y) * 0.65 + min(la_y, ra_y) * 0.35) + bh * 0.025
                    return fx, min(float(h - 1), fy)
                if la_c >= 0.25:
                    return la_x, min(float(h - 1), la_y + bh * 0.025)
                if ra_c >= 0.25:
                    return ra_x, min(float(h - 1), ra_y + bh * 0.025)
            return (x1 + x2) / 2.0, y2

        def extract_normalized_pose(kps, fx, fy, y1, y2):
            """
            輸出 13 個相對於球員腳底原點 (fx, fy) 的真實米數座標 [dx_m, dy_m]：
            dx_m: 左右偏移（公尺，正值偏右），dy_m: 離地高度（公尺，約 0.02..2.2m）
            同時回傳主力手腕相對高度比 wrist_height_ratio（用來辨識低手拍波落地 vs 實戰擊球）
            """
            if kps is None:
                return None, 0.75
            bh = max(24.0, y2 - y1)
            # 若有頭部(0)或雙肩(5,6)，以實際站姿高度推算身高尺度（避免舉拍拉長 bbox 導致縮放失真）
            head_y = float(kps[0][1]) if kps[0][2] >= 0.25 else None
            sh_ys = [float(kps[idx][1]) for idx in (5, 6) if kps[idx][2] >= 0.25]
            if head_y is not None and fy - head_y > bh * 0.45:
                scale_h = max(30.0, (fy - head_y) * 1.10)
            elif sh_ys and fy - min(sh_ys) > bh * 0.4:
                scale_h = max(30.0, (fy - min(sh_ys)) * 1.24)
            else:
                scale_h = max(30.0, bh * 0.92)

            ref_height_m = 1.58
            joints = []
            for idx in EXPORT_KP_INDICES:
                jx, jy, jc = float(kps[idx][0]), float(kps[idx][1]), float(kps[idx][2])
                if jc >= 0.22:
                    dx_m = float(np.clip(((jx - fx) / scale_h) * ref_height_m, -1.25, 1.25))
                    dy_m = float(np.clip(((fy - jy) / scale_h) * ref_height_m, 0.02, 2.35))
                    joints.append([round(dx_m, 3), round(dy_m, 3)])
                else:
                    joints.append(None)

            # 雙手腕 (joints[5], joints[6]) 離地高度比（> 0.58 通常高於髖部，低於 0.48 多為低手拍地）
            wrist_ys = [j[1] for j in (joints[5], joints[6]) if j is not None]
            wh_ratio = round(max(wrist_ys) / ref_height_m, 2) if wrist_ys else 0.7
            return joints, wh_ratio

        def extract_wrists(kps):
            if kps is None:
                return (None, None)
            lw = (float(kps[9][0]) / w, float(kps[9][1]) / h) if kps[9][2] >= 0.22 else None
            rw = (float(kps[10][0]) / w, float(kps[10][1]) / h) if kps[10][2] >= 0.22 else None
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

        def pair_cost(cand, prev_pos, ref_hsv):
            pos_c = 0.0
            if prev_pos is not None:
                pos_c = float(
                    np.hypot(cand["pos"]["x"] - prev_pos["x"], cand["pos"]["y"] - prev_pos["y"])
                ) / 52.0
            col_c = hsv_distance(cand["hsv"], ref_hsv) * 2.4 if (cand["hsv"] and ref_hsv) else 0.0
            return pos_c + col_c

        def project_ball_to_3d(bx, by, p1_cand, p2_cand):
            """將偵測到的 2D 壁球像素 (bx, by) 轉換為 WSF 3D 球場座標 [x:0..100, y:0..152, z:0.05..4.55m]"""
            # 計算該 x 對應的前牆底線 y 座標
            denom_x = max(1.0, float(fr[0] - fl[0]))
            frac_front = float(np.clip((bx - fl[0]) / denom_x, 0.0, 1.0))
            front_floor_y = float(fl[1] + (fr[1] - fl[1]) * frac_front)

            if by < front_floor_y - 4.0:
                # 球體高於前牆底線：位於前牆撞擊或高空飛行階段
                x_log = round(frac_front * 100.0, 2)
                z_m = float(np.clip(((front_floor_y - by) / max(40.0, front_wall_h_px)) * 4.57, 0.18, 4.50))
                # 若前一幀球在後場，保留平滑深度過渡；否則貼近前牆
                if last_ball_3d is not None and last_ball_3d[1] > 45:
                    y_log = round(max(4.0, last_ball_3d[1] * 0.55), 2)
                else:
                    y_log = 6.0
                return [x_log, y_log, round(z_m, 2)]

            # 球體落於地板透視區域：透過 Homography 投影
            pt = cv2.perspectiveTransform(np.array([[[bx, by]]], dtype=np.float32), H_mat)[0][0]
            x_log = round(float(np.clip(pt[0], 1.5, 98.5)), 2)
            y_log = round(float(np.clip(pt[1], 2.0, 150.0)), 2)

            # 估算球體離地高度 z_m：若緊鄰任一球員手腕，則採用該球員手腕/拍地高度
            z_m = 0.55
            for cand in (p1_cand, p2_cand):
                if cand is None:
                    continue
                bx1, by1, bx2, by2 = cand["box"]
                if (bx1 - 35) <= bx <= (bx2 + 35) and (by1 - 25) <= by <= (by2 + 25):
                    bh = max(20.0, by2 - by1)
                    z_m = float(np.clip(((by2 - by) / bh) * 1.58, 0.06, 2.2))
                    break
            else:
                if y_log < 22:
                    z_m = 0.95
                elif last_ball_3d is not None:
                    z_m = float(np.clip(last_ball_3d[2] * 0.72 + 0.18, 0.06, 2.8))

            return [x_log, y_log, round(z_m, 2)]

        def detect_ball_motion_fallback(gray_curr, player_boxes):
            """當專職模型漏檢高速動態模糊壁球時，以三格影格差分＋深色細點過濾自動補漏"""
            if prev_gray_1 is None or prev_gray_2 is None:
                return None
            d1 = cv2.absdiff(prev_gray_1, gray_curr)
            d2 = cv2.absdiff(prev_gray_2, prev_gray_1)
            motion = cv2.bitwise_and(d1, d2)
            motion = cv2.bitwise_and(motion, court_roi_mask)

            # 遮蔽兩位球員身體核心區（內縮 10%，保留球拍周邊區域）
            for bx1, by1, bx2, by2 in player_boxes:
                pw = max(1.0, bx2 - bx1)
                ph = max(1.0, by2 - by1)
                cv2.rectangle(
                    motion,
                    (int(bx1 + pw * 0.10), int(by1 + ph * 0.08)),
                    (int(bx2 - pw * 0.10), int(by2 - ph * 0.05)),
                    0,
                    -1,
                )

            _, thresh = cv2.threshold(motion, 22, 255, cv2.THRESH_BINARY)
            num_labels, _, stats, centroids = cv2.connectedComponentsWithStats(thresh, connectivity=8)
            best_pt = None
            best_score = -1e9
            for lbl in range(1, num_labels):
                area = int(stats[lbl, cv2.CC_STAT_AREA])
                bw_c = int(stats[lbl, cv2.CC_STAT_WIDTH])
                bh_c = int(stats[lbl, cv2.CC_STAT_HEIGHT])
                if area < 5 or area > 260:
                    continue
                aspect = max(bw_c, bh_c) / max(1, min(bw_c, bh_c))
                if aspect > 4.2:
                    continue
                cx, cy = float(centroids[lbl][0]), float(centroids[lbl][1])
                # 檢查是否偏深色（標準黑球在白牆或木地板上通常亮度偏低）
                ix = int(np.clip(cx, 0, w - 1))
                iy = int(np.clip(cy, 0, h - 1))
                lum = float(gray_curr[iy, ix])
                score = (180.0 - lum) * 0.5 - abs(area - 28) * 0.35
                if last_ball_px is not None:
                    dist_px = float(np.hypot(cx - last_ball_px[0], cy - last_ball_px[1]))
                    if dist_px > max(w, h) * 0.42:
                        continue
                    score -= dist_px * 0.35
                if score > best_score:
                    best_score = score
                    best_pt = (cx, cy)
            return best_pt

        # 10fps 高精度取樣＋T4 FP16 推論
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

                # 1. 球員 17 點骨架偵測 (YOLO11m-Pose @ imgsz=960)
                pose_res = pose_model.predict(
                    frame,
                    conf=0.20,
                    imgsz=960,
                    half=True,
                    device=0,
                    verbose=False,
                )
                candidates = []
                if pose_res and pose_res[0].boxes is not None and len(pose_res[0].boxes) > 0:
                    boxes = pose_res[0].boxes.xyxy.cpu().numpy()
                    kps_all = (
                        pose_res[0].keypoints.data.cpu().numpy()
                        if pose_res[0].keypoints is not None and pose_res[0].keypoints.data is not None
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
                            pose_joints, wh_ratio = extract_normalized_pose(kps, fx, fy, y1, y2)
                            candidates.append(
                                {
                                    "pos": {
                                        "x": round(float(np.clip(pt[0], 2, 98)), 2),
                                        "y": round(float(np.clip(pt[1], 4, 148)), 2),
                                    },
                                    "box": (x1, y1, x2, y2),
                                    "hsv": extract_torso_hsv(frame, kps, x1, y1, x2, y2),
                                    "wrists": extract_wrists(kps),
                                    "pose": pose_joints,
                                    "wh": wh_ratio,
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
                        keep = pair_cost(a, last_p1, p1_hsv) + pair_cost(b, last_p2, p2_hsv)
                        swap = pair_cost(b, last_p1, p1_hsv) + pair_cost(a, last_p2, p2_hsv)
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
                        c1 = pair_cost(c0, last_p1, p1_hsv)
                        c2 = pair_cost(c0, last_p2, p2_hsv)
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
                    p1_hsv = blend_hsv(p1_hsv, p1_cand["hsv"])
                if p2_cand is not None:
                    s2 = calc_wrist_speed(last_w2, p2_cand["wrists"], dt)
                    last_p2 = p2_cand["pos"]
                    last_w2 = p2_cand["wrists"]
                    p2_hsv = blend_hsv(p2_hsv, p2_cand["hsv"])

                # 2. 專職壁球偵測（優先 skahessay/squash-ball-s，漏檢時以影格差分補漏）
                ball_px = None
                if ball_model is not None:
                    try:
                        b_res = ball_model.predict(
                            frame,
                            conf=0.14,
                            imgsz=960,
                            half=True,
                            device=0,
                            verbose=False,
                        )
                        if b_res and b_res[0].boxes is not None and len(b_res[0].boxes) > 0:
                            b_boxes = b_res[0].boxes.xyxy.cpu().numpy()
                            b_confs = b_res[0].boxes.conf.cpu().numpy()
                            best_b_score = -1.0
                            for bi, bb in enumerate(b_boxes):
                                bcx = float((bb[0] + bb[2]) * 0.5)
                                bcy = float((bb[1] + bb[3]) * 0.5)
                                b_ix = int(np.clip(bcx, 0, w - 1))
                                b_iy = int(np.clip(bcy, 0, h - 1))
                                if court_roi_mask[b_iy, b_ix] == 0:
                                    continue
                                conf_v = float(b_confs[bi])
                                if conf_v > best_b_score:
                                    best_b_score = conf_v
                                    ball_px = (bcx, bcy)
                            if ball_px is not None:
                                ball_hits_model += 1
                    except Exception:
                        ball_px = None

                gray_curr = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                if ball_px is None:
                    p_boxes = [c["box"] for c in (p1_cand, p2_cand) if c is not None]
                    ball_px = detect_ball_motion_fallback(gray_curr, p_boxes)
                    if ball_px is not None:
                        ball_hits_motion += 1

                prev_gray_2 = prev_gray_1
                prev_gray_1 = gray_curr

                ball_3d = None
                if ball_px is not None:
                    cand_3d = project_ball_to_3d(ball_px[0], ball_px[1], p1_cand, p2_cand)
                    # 過濾單幀異常瞬移雜訊
                    if last_ball_3d is not None:
                        jump = float(np.hypot(cand_3d[0] - last_ball_3d[0], cand_3d[1] - last_ball_3d[1]))
                        if jump <= 72.0:
                            ball_3d = cand_3d
                    else:
                        ball_3d = cand_3d
                    if ball_3d is not None:
                        last_ball_px = ball_px
                        last_ball_3d = ball_3d

                frames_out.append(
                    {
                        "t": t_sec,
                        "p1": p1_cand["pos"] if p1_cand is not None else None,
                        "p2": p2_cand["pos"] if p2_cand is not None else None,
                        "s1": s1,
                        "s2": s2,
                        "wh1": p1_cand["wh"] if p1_cand is not None else None,
                        "wh2": p2_cand["wh"] if p2_cand is not None else None,
                        "k1": p1_cand["pose"] if p1_cand is not None else None,
                        "k2": p2_cand["pose"] if p2_cand is not None else None,
                        "b": ball_3d,
                    }
                )
            frame_idx += 1

        cap.release()

        # 短暫遮擋補間（<= 3 幀即 0.3 秒內的球員漏檢自動線性補齊）
        for key in ("p1", "p2"):
            n_f = len(frames_out)
            i = 0
            while i < n_f:
                if frames_out[i][key] is None:
                    j = i
                    while j < n_f and frames_out[j][key] is None:
                        j += 1
                    gap = j - i
                    if 0 < gap <= 3 and i > 0 and j < n_f:
                        a = frames_out[i - 1][key]
                        b = frames_out[j][key]
                        for k in range(i, j):
                            frac = (k - i + 1) / (gap + 1)
                            frames_out[k][key] = {
                                "x": round(a["x"] + (b["x"] - a["x"]) * frac, 2),
                                "y": round(a["y"] + (b["y"] - a["y"]) * frac, 2),
                            }
                    i = j
                else:
                    i += 1

        total_f = max(1, len(frames_out))
        ball_tracked = sum(1 for fr in frames_out if fr.get("b") is not None)
        ball_pct = round((ball_tracked / total_f) * 100, 1)

        return {
            "version": "3.0-pose-ball",
            "model": f"Modal T4 ({pose_model_path} + {ball_engine_label})",
            "ballEngine": ball_engine_label,
            "ballTrackedPct": ball_pct,
            "ballHitsModel": ball_hits_model,
            "ballHitsMotion": ball_hits_motion,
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

    web_app = FastAPI(title="Squash AI Hawk-Eye Modal Pose + Ball API")

    raw_origins = os.environ.get("ALLOWED_ORIGINS", "*").strip()
    allowed_origins = ["*"] if raw_origins == "*" else [o.strip() for o in raw_origins.split(",") if o.strip()]

    web_app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    api_key = os.environ.get("SQUASH_API_KEY", "").strip()
    pose_model_path = os.environ.get("SQUASH_YOLO_MODEL", POSE_MODEL_DEFAULT)
    ball_repo = os.environ.get("SQUASH_BALL_HF_REPO", BALL_HF_REPO_DEFAULT)
    max_upload_bytes = int(os.environ.get("MAX_UPLOAD_MB", "500")) * 1024 * 1024

    @web_app.get("/health")
    async def health():
        return {
            "status": "ok",
            "model": f"{pose_model_path} + {ball_repo}",
            "gpu": "T4",
            "mode": "async-pose-ball-10fps",
        }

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
