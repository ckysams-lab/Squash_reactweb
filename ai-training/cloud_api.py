# ai-training/cloud_api.py — 雲端 GPU 壁球 AI 分析 API（FastAPI + YOLOv8 + ByteTrack）
# 可部署於 Modal / RunPod / 本機 GPU 電腦，直接供本網站「比賽鷹眼分析」一鍵呼叫。
# 啟動指令：
#   pip install fastapi uvicorn python-multipart ultralytics opencv-python-headless numpy
#   uvicorn cloud_api:app --host 0.0.0.0 --port 8000

import json
import os
import tempfile
import cv2
import numpy as np
from fastapi import FastAPI, File, Form, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO

app = FastAPI(title="Squash AI Hawk-Eye Tracker API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

MODEL_PATH = os.environ.get("SQUASH_YOLO_MODEL", "yolov8s.pt")
PLAYER_CLASS_ID = int(os.environ.get("SQUASH_PLAYER_CLASS_ID", "0"))
WSF_DST = np.array([[0, 0], [100, 0], [100, 152], [0, 152]], dtype=np.float32)

_model = None


def get_model():
    global _model
    if _model is None:
        _model = YOLO(MODEL_PATH)
    return _model


@app.post("/analyze")
async def analyze_match_video(
    video: UploadFile = File(...),
    corners_json: str = Form(...),
):
    corners = json.loads(corners_json)
    if not isinstance(corners, list) or len(corners) != 4:
        return {"error": "corners_json must contain 4 normalized points [{x,y}, ...]"}

    suffix = os.path.splitext(video.filename or ".mp4")[1] or ".mp4"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await video.read())
        tmp_path = tmp.name

    try:
        cap = cv2.VideoCapture(tmp_path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
        h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

        src_pts = np.array([[c["x"] * w, c["y"] * h] for c in corners], dtype=np.float32)
        H_mat, _ = cv2.findHomography(src_pts, WSF_DST)

        model = get_model()
        frames_out = []
        track_id_to_slot = {}
        frame_idx = 0

        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if frame_idx % 2 == 0:
                t_sec = round(frame_idx / fps, 3)
                res = model.track(
                    frame,
                    persist=True,
                    classes=[PLAYER_CLASS_ID],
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
        return {"version": "1.0", "model": MODEL_PATH, "frames": frames_out, "shots": []}
    finally:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
