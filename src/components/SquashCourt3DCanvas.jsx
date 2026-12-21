// src/components/SquashCourt3DCanvas.jsx — 世界級 Three.js WebGL 3D 玻璃壁球場引擎
// 真實 WSF 比例 (6.4m × 9.75m × 4.57m)、360° 自由運鏡、4 大 PSA 轉播機位、3D Raycaster 點擊與光影

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { COURT_W, COURT_H, SHORT_LINE_Y, T_POINT, simplifyPlayerPath } from '../features/tactics/patterns';
import {
  playRacketStrike,
  playWallImpact,
  playFloorBounce,
  playTinClank,
  playWinnerChime,
} from '../features/tactics/squashAudio';

// WSF 真實公尺尺寸（X: -3.2..+3.2, Z: 0..9.75 前牆在 Z=0, Y: 0..4.57 高度）
const W_M = 6.4;
const L_M = 9.75;
const H_FRONT_M = 4.57;
const H_BACK_M = 2.13;
const TIN_H_M = 0.48;
const SERVICE_H_M = 1.78;
const SHORT_Z_M = (SHORT_LINE_Y / COURT_H) * L_M; // ~5.45m
const BOX_SIZE_M = 1.6;

export const CAMERA_PRESETS = [
  { id: 'broadcast', label: '標準視角', theta: 0, phi: 0.46, radius: 13.8, targetZ: 4.5 },
  { id: 'eagle', label: '俯視全場', theta: 0, phi: 1.05, radius: 13.0, targetZ: 4.8 },
  { id: 'side', label: '側視高度', theta: 0.92, phi: 0.34, radius: 13.2, targetZ: 4.4 },
];

// WSF 邏輯座標 (x: 0..100, y: 0..152, z: 0..68) -> Three.js 世界座標 (m)
function wsfToWorld(x = 50, y = 85, z = 0) {
  const wx = ((x / COURT_W) - 0.5) * W_M;
  const wz = (y / COURT_H) * L_M;
  const wy = (z / 68) * H_FRONT_M;
  return new THREE.Vector3(wx, wy, wz);
}

// Three.js 世界座標 (wx, wz) -> WSF 邏輯座標 (x: 0..100, y: 0..152)
function worldToWsf(wx, wz) {
  return {
    x: Math.max(4, Math.min(96, Math.round(((wx / W_M) + 0.5) * COURT_W))),
    y: Math.max(8, Math.min(148, Math.round((wz / L_M) * COURT_H))),
  };
}

/** 建立程序化地板紋理（PSA 冠軍藍面板 / 經典楓木長條地板） */
function createFloorTexture(skin = 'psa') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (skin === 'psa') {
    ctx.fillStyle = '#0e2954';
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 32) {
      ctx.fillStyle = x % 64 === 0 ? 'rgba(56, 189, 248, 0.05)' : 'rgba(15, 23, 42, 0.12)';
      ctx.fillRect(x, 0, 32, 512);
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
  } else {
    ctx.fillStyle = '#e8c488';
    ctx.fillRect(0, 0, 512, 512);
    for (let x = 0; x < 512; x += 24) {
      ctx.fillStyle = (x / 24) % 2 === 0 ? 'rgba(180, 83, 9, 0.07)' : 'rgba(255, 251, 235, 0.1)';
      ctx.fillRect(x, 0, 24, 512);
    }
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x < 512; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 3);
  return tex;
}

/** 建立 3D 壁球運動員模型（含身體、頭部、球拍與腳下陰影圈） */
function createAthleteMesh(primaryHex) {
  const group = new THREE.Group();

  // 腳下發光光圈
  const ringGeo = new THREE.RingGeometry(0.28, 0.36, 28);
  const ringMat = new THREE.MeshBasicMaterial({ color: primaryHex, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  group.add(ring);

  // 身體軀幹（流線運動員身形）
  const bodyGeo = new THREE.CapsuleGeometry(0.18, 0.75, 8, 16);
  const bodyMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.35, metalness: 0.15 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 0.72;
  body.castShadow = true;
  group.add(body);

  // 頭部
  const headGeo = new THREE.SphereGeometry(0.15, 16, 16);
  const headMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 1.38;
  head.castShadow = true;
  group.add(head);

  // 壁球拍（拍柄＋淚滴形拍框）
  const racket = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.016, 0.016, 0.42, 8),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.2 })
  );
  shaft.position.y = 0.21;
  racket.add(shaft);

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.13, 0.018, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.5, roughness: 0.25 })
  );
  rim.position.y = 0.52;
  rim.scale.set(0.85, 1.15, 1);
  racket.add(rim);

  racket.position.set(0.26, 0.82, -0.15);
  racket.rotation.set(-0.55, 0, -0.35);
  group.add(racket);
  group.userData.racket = racket;

  return group;
}

export default function SquashCourt3DCanvas({
  courtSkin = 'psa',
  p1 = { x: 24, y: 112 },
  p2 = { x: 52, y: 84 },
  ball = { x: 50, y: 85, z: 12 },
  ballTrail = [], // [{ x, y, z }]
  trailColor = '#38bdf8',
  aimPreview = [], // [{ x, y, z }]
  aimColor = '#38bdf8',
  hoverPoint = null, // { x, y, scatterR, color }
  openZone = null, // { x, y }
  conflictPoint = null, // { x, y }
  heatmapZones = [], // [{ x, y, winners, errors, total }]
  quizOptions = [], // [{ id, x, y, ... }]
  p1Path = [], // [{ x, y }] 藍方自訂跑動路線
  p2Path = [], // [{ x, y }] 紅方自訂跑動路線
  pathDrawMode = null, // null | 'p1' | 'p2'（啟用時拖曳地板直接畫球員跑動路線，不轉鏡頭）
  onPlayerPathDrawn = null,
  hitter = 1,
  shotType = 'drive',
  progress = 0,
  outcome = 'normal',
  isPlaying = false,
  interactive = false,
  onFloorClick = null,
  onFloorHover = null,
  onQuizOptionClick = null,
  heightClass = 'h-[360px] sm:h-[430px]',
}) {
  const containerRef = useRef(null);
  const [cameraPreset, setCameraPreset] = useState('broadcast');
  const [soundOn, setSoundOn] = useState(false); // 預設靜音，一鍵開啟擬真場館音效
  const [webglError, setWebglError] = useState(false);

  // 記錄每一拍已觸發的音效事件，避免同拍重複播放
  const audioFlagsRef = useRef({ lastProgress: 1, struck: false, wallHit: false, bounced: false, won: false });

  useEffect(() => {
    if (!soundOn || !isPlaying) return;
    const f = audioFlagsRef.current;
    // 新一拍開始（progress 歸零重跑）
    if (progress < f.lastProgress - 0.15) {
      f.struck = false;
      f.wallHit = false;
      f.bounced = false;
      f.won = false;
    }
    f.lastProgress = progress;

    if (!f.struck && progress >= 0.02 && progress < 0.25) {
      f.struck = true;
      playRacketStrike(shotType);
    }

    const hasWallPoint = Array.isArray(ballTrail) && ballTrail.some((pt) => pt.y <= 4.5);
    if (!f.wallHit && hasWallPoint) {
      f.wallHit = true;
      if (outcome === 'error') playTinClank();
      else playWallImpact(shotType);
    }

    const wallIdx = Array.isArray(ballTrail) ? ballTrail.findIndex((pt) => pt.y <= 4.5) : -1;
    const hasFloorBounce = wallIdx >= 0 && ballTrail.slice(wallIdx + 1).some((pt) => (pt.z ?? 10) <= 1.2);
    if (!f.bounced && hasFloorBounce) {
      f.bounced = true;
      playFloorBounce();
    }

    if (!f.won && outcome === 'winner' && progress >= 0.72) {
      f.won = true;
      playWinnerChime();
    }
  }, [progress, isPlaying, soundOn, shotType, outcome, ballTrail]);

  // 保存最新 props 供 60fps render loop 與 pointer raycasting 讀取，避免重開 WebGL Context
  const stateRef = useRef({});
  const drawingPathRef = useRef({ active: false, points: [] });
  stateRef.current = {
    p1, p2, ball, ballTrail, trailColor, aimPreview, aimColor,
    hoverPoint, openZone, conflictPoint, heatmapZones, quizOptions,
    p1Path, p2Path, pathDrawMode, onPlayerPathDrawn,
    hitter, shotType, progress, outcome, cameraPreset,
    interactive, onFloorClick, onFloorHover, onQuizOptionClick,
  };

  // 相機軌道參數（支援滑鼠／觸控 360° 自由旋轉與滾輪縮放）
  const camRef = useRef({
    theta: CAMERA_PRESETS[0].theta,
    phi: CAMERA_PRESETS[0].phi,
    radius: CAMERA_PRESETS[0].radius,
    targetZ: CAMERA_PRESETS[0].targetZ,
    goalTheta: CAMERA_PRESETS[0].theta,
    goalPhi: CAMERA_PRESETS[0].phi,
    goalRadius: CAMERA_PRESETS[0].radius,
    goalTargetZ: CAMERA_PRESETS[0].targetZ,
    dragging: false,
    moved: false,
    lastX: 0,
    lastY: 0,
  });

  const floorMatRef = useRef(null);
  const frontWallMatRef = useRef(null);

  const applyPreset = (preset) => {
    setCameraPreset(preset.id);
    camRef.current.goalTheta = preset.theta;
    camRef.current.goalPhi = preset.phi;
    camRef.current.goalRadius = preset.radius;
    camRef.current.goalTargetZ = preset.targetZ;
  };

  // 動態切換 PSA 冠軍藍 / 經典楓木地板材質
  useEffect(() => {
    if (floorMatRef.current) {
      const oldMap = floorMatRef.current.map;
      floorMatRef.current.map = createFloorTexture(courtSkin);
      floorMatRef.current.needsUpdate = true;
      if (oldMap) oldMap.dispose();
    }
    if (frontWallMatRef.current) {
      frontWallMatRef.current.color.set(courtSkin === 'psa' ? '#10284e' : '#e2e8f0');
    }
  }, [courtSkin]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      setWebglError(true);
      return undefined;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040914');
    scene.fog = new THREE.Fog('#040914', 18, 36);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 60);

    // ===== 體育館級專業燈光系統 =====
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.72));

    const keyLight = new THREE.SpotLight(0xffffff, 85, 30, Math.PI / 3.2, 0.45, 1.2);
    keyLight.position.set(0, 10.5, 5.2);
    keyLight.target.position.set(0, 0, 4.6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    scene.add(keyLight);
    scene.add(keyLight.target);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimLight.position.set(-6, 6, -3);
    scene.add(rimLight);

    const warmFill = new THREE.DirectionalLight(0xfef3c7, 0.45);
    warmFill.position.set(6, 5, 11);
    scene.add(warmFill);

    // ===== 1. 地板 (6.4m × 9.75m) =====
    const floorMat = new THREE.MeshStandardMaterial({
      map: createFloorTexture(courtSkin),
      roughness: 0.32,
      metalness: 0.08,
    });
    floorMatRef.current = floorMat;
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(W_M, L_M), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.position.set(0, 0, L_M / 2);
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // ===== 2. 前牆 + 紅色 Tin 板 + 發球線 + Out Line =====
    const frontWallMat = new THREE.MeshStandardMaterial({
      color: courtSkin === 'psa' ? '#10284e' : '#e2e8f0',
      roughness: 0.48,
      metalness: 0.05,
    });
    frontWallMatRef.current = frontWallMat;
    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(W_M, H_FRONT_M), frontWallMat);
    frontWall.position.set(0, H_FRONT_M / 2, 0);
    frontWall.receiveShadow = true;
    scene.add(frontWall);

    // 紅色金屬 Tin 板 (0.48m 高)
    const tinMesh = new THREE.Mesh(
      new THREE.BoxGeometry(W_M, TIN_H_M, 0.06),
      new THREE.MeshStandardMaterial({ color: '#be123c', roughness: 0.35, metalness: 0.25 })
    );
    tinMesh.position.set(0, TIN_H_M / 2, 0.03);
    scene.add(tinMesh);

    // 輔助畫 3D 紅線函式
    const redLineMat = new THREE.MeshBasicMaterial({ color: '#f43f5e' });
    const addBar = (pA, pB, thickness = 0.045) => {
      const dist = pA.distanceTo(pB);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(thickness, thickness, dist), redLineMat);
      bar.position.copy(pA).add(pB).multiplyScalar(0.5);
      bar.lookAt(pB);
      scene.add(bar);
    };

    // 前牆三條線（Tin 上緣、發球線、頂部 Out Line）
    addBar(new THREE.Vector3(-W_M / 2, TIN_H_M, 0.06), new THREE.Vector3(W_M / 2, TIN_H_M, 0.06), 0.05);
    addBar(new THREE.Vector3(-W_M / 2, SERVICE_H_M, 0.02), new THREE.Vector3(W_M / 2, SERVICE_H_M, 0.02), 0.045);
    addBar(new THREE.Vector3(-W_M / 2, H_FRONT_M, 0.02), new THREE.Vector3(W_M / 2, H_FRONT_M, 0.02), 0.06);

    // 地板 WSF 紅線（短線、中線、左右發球格）
    addBar(new THREE.Vector3(-W_M / 2, 0.015, SHORT_Z_M), new THREE.Vector3(W_M / 2, 0.015, SHORT_Z_M), 0.05);
    addBar(new THREE.Vector3(0, 0.015, SHORT_Z_M), new THREE.Vector3(0, 0.015, L_M), 0.05);
    // 左發球格
    addBar(new THREE.Vector3(-W_M / 2 + BOX_SIZE_M, 0.015, SHORT_Z_M), new THREE.Vector3(-W_M / 2 + BOX_SIZE_M, 0.015, SHORT_Z_M + BOX_SIZE_M), 0.045);
    addBar(new THREE.Vector3(-W_M / 2, 0.015, SHORT_Z_M + BOX_SIZE_M), new THREE.Vector3(-W_M / 2 + BOX_SIZE_M, 0.015, SHORT_Z_M + BOX_SIZE_M), 0.045);
    // 右發球格
    addBar(new THREE.Vector3(W_M / 2 - BOX_SIZE_M, 0.015, SHORT_Z_M), new THREE.Vector3(W_M / 2 - BOX_SIZE_M, 0.015, SHORT_Z_M + BOX_SIZE_M), 0.045);
    addBar(new THREE.Vector3(W_M / 2, 0.015, SHORT_Z_M + BOX_SIZE_M), new THREE.Vector3(W_M / 2 - BOX_SIZE_M, 0.015, SHORT_Z_M + BOX_SIZE_M), 0.045);

    // 球場四周外框線
    addBar(new THREE.Vector3(-W_M / 2, 0.015, 0), new THREE.Vector3(-W_M / 2, 0.015, L_M), 0.05);
    addBar(new THREE.Vector3(W_M / 2, 0.015, 0), new THREE.Vector3(W_M / 2, 0.015, L_M), 0.05);
    addBar(new THREE.Vector3(-W_M / 2, 0.015, L_M), new THREE.Vector3(W_M / 2, 0.015, L_M), 0.05);

    // ===== 3. 半透明玻璃側牆與後牆（含斜邊 Out Line） =====
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.12,
      roughness: 0.1,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });

    const makeSideWall = (xPos) => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(L_M, 0);
      shape.lineTo(L_M, H_BACK_M);
      shape.lineTo(0, H_FRONT_M);
      shape.closePath();
      const geo = new THREE.ShapeGeometry(shape);
      const mesh = new THREE.Mesh(geo, glassMat);
      mesh.rotation.y = -Math.PI / 2;
      mesh.position.set(xPos, 0, 0);
      scene.add(mesh);
      // 側牆頂部斜紅線
      addBar(new THREE.Vector3(xPos, H_FRONT_M, 0), new THREE.Vector3(xPos, H_BACK_M, L_M), 0.055);
    };
    makeSideWall(-W_M / 2);
    makeSideWall(W_M / 2);

    // 後玻璃牆（低不透明度確保觀賞視野清晰）
    const backGlass = new THREE.Mesh(
      new THREE.PlaneGeometry(W_M, H_BACK_M),
      new THREE.MeshPhysicalMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.07, side: THREE.DoubleSide })
    );
    backGlass.position.set(0, H_BACK_M / 2, L_M);
    scene.add(backGlass);
    addBar(new THREE.Vector3(-W_M / 2, H_BACK_M, L_M), new THREE.Vector3(W_M / 2, H_BACK_M, L_M), 0.045);

    // T-Zone 3D 發光目標圈
    const tRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.62, 32),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.42 })
    );
    tRing.rotation.x = -Math.PI / 2;
    tRing.position.set(0, 0.018, SHORT_Z_M);
    scene.add(tRing);

    // ===== 4. 動態物件：兩名 3D 運動員、壁球、陰影、尾跡、瞄準線、空檔圈、衝突圈、熱區、測驗球 =====
    const p1Mesh = createAthleteMesh(0x2563eb);
    const p2Mesh = createAthleteMesh(0xe11d48);
    scene.add(p1Mesh);
    scene.add(p2Mesh);

    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 18, 18),
      new THREE.MeshStandardMaterial({ color: '#fde047', emissive: '#facc15', emissiveIntensity: 0.6, roughness: 0.2 })
    );
    ballMesh.castShadow = true;
    scene.add(ballMesh);

    const ballShadowMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 18),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.45 })
    );
    ballShadowMesh.rotation.x = -Math.PI / 2;
    ballShadowMesh.position.y = 0.02;
    scene.add(ballShadowMesh);

    // 空檔雷達發光圈
    const openRing = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.72, 32),
      new THREE.MeshBasicMaterial({ color: '#10b981', side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
    );
    openRing.rotation.x = -Math.PI / 2;
    openRing.position.y = 0.025;
    openRing.visible = false;
    scene.add(openRing);

    // 衝突干擾警示圈
    const conflictRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.62, 1.6, 28, 1, true),
      new THREE.MeshBasicMaterial({ color: '#f43f5e', side: THREE.DoubleSide, transparent: true, opacity: 0.28 })
    );
    conflictRing.visible = false;
    scene.add(conflictRing);

    // 滑鼠懸停失衡散射圈
    const hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.52, 32),
      new THREE.MeshBasicMaterial({ color: '#38bdf8', side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
    );
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.position.y = 0.03;
    hoverRing.visible = false;
    scene.add(hoverRing);

    // 動態線條與標記容器
    const dynamicGroup = new THREE.Group();
    scene.add(dynamicGroup);
    const quizMeshes = [];

    // Raycaster（精準 3D 地板與測驗球點擊）
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();

    const updateNdc = (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const onPointerDown = (e) => {
      const st = stateRef.current;
      // 若正在「手繪藍／紅球員跑動路線」模式，直接射線偵測地板起點而不旋轉鏡頭
      if (st.pathDrawMode) {
        updateNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        const fHits = raycaster.intersectObject(floorMesh);
        if (fHits.length > 0) {
          drawingPathRef.current = { active: true, points: [worldToWsf(fHits[0].point.x, fHits[0].point.z)] };
        }
        return;
      }
      camRef.current.dragging = true;
      camRef.current.moved = false;
      camRef.current.lastX = e.clientX;
      camRef.current.lastY = e.clientY;
    };

    const onPointerMove = (e) => {
      const st = stateRef.current;
      if (drawingPathRef.current.active && st.pathDrawMode) {
        updateNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        const fHits = raycaster.intersectObject(floorMesh);
        if (fHits.length > 0) {
          const pt = worldToWsf(fHits[0].point.x, fHits[0].point.z);
          const pts = drawingPathRef.current.points;
          const last = pts[pts.length - 1];
          if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2) {
            pts.push(pt);
          }
        }
        return;
      }
      if (camRef.current.dragging) {
        const dx = e.clientX - camRef.current.lastX;
        const dy = e.clientY - camRef.current.lastY;
        if (Math.hypot(dx, dy) > 3) camRef.current.moved = true;
        camRef.current.lastX = e.clientX;
        camRef.current.lastY = e.clientY;
        camRef.current.goalTheta -= dx * 0.0065;
        camRef.current.goalPhi = Math.max(0.14, Math.min(1.28, camRef.current.goalPhi + dy * 0.005));
      } else if (st.interactive && st.onFloorHover) {
        updateNdc(e);
        raycaster.setFromCamera(pointerNdc, camera);
        const hits = raycaster.intersectObject(floorMesh);
        if (hits.length > 0) {
          st.onFloorHover(worldToWsf(hits[0].point.x, hits[0].point.z));
        } else {
          st.onFloorHover(null);
        }
      }
    };

    const onPointerUp = (e) => {
      const st = stateRef.current;
      if (drawingPathRef.current.active && st.pathDrawMode) {
        const raw = drawingPathRef.current.points;
        drawingPathRef.current = { active: false, points: [] };
        const simplified = simplifyPlayerPath(raw, 14);
        if (simplified.length >= 2 && st.onPlayerPathDrawn) {
          st.onPlayerPathDrawn(st.pathDrawMode, simplified);
        }
        return;
      }
      const wasMoved = camRef.current.moved;
      camRef.current.dragging = false;
      if (wasMoved) return;

      updateNdc(e);
      raycaster.setFromCamera(pointerNdc, camera);

      // 先檢查是否點中 3D 測驗目標球
      if (quizMeshes.length > 0 && st.onQuizOptionClick) {
        const qHits = raycaster.intersectObjects(quizMeshes, false);
        if (qHits.length > 0 && qHits[0].object.userData?.quizOpt) {
          st.onQuizOptionClick(qHits[0].object.userData.quizOpt);
          return;
        }
      }

      // 再檢查 3D 地板點擊（人機對弈／教練自訂編排）
      if (st.interactive && st.onFloorClick) {
        const fHits = raycaster.intersectObject(floorMesh);
        if (fHits.length > 0) {
          st.onFloorClick(worldToWsf(fHits[0].point.x, fHits[0].point.z));
        }
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      camRef.current.goalRadius = Math.max(7.2, Math.min(20, camRef.current.goalRadius + e.deltaY * 0.008));
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 420;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    // ===== 60fps 主渲染迴圈 =====
    let rafId;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const tNow = clock.getElapsedTime();
      const st = stateRef.current;

      // 更新 3D 壁球與陰影（先算 bW 供跟球運鏡與球員面向使用）
      const bW = wsfToWorld(st.ball?.x ?? 50, st.ball?.y ?? 85, st.ball?.z ?? 10);
      ballMesh.position.copy(bW);
      ballShadowMesh.position.set(bW.x, 0.02, bW.z);

      // 鏡頭平滑阻尼插值（支援第 5 機位：🎬 跟球電影運鏡）
      const c = camRef.current;
      if (st.cameraPreset === 'follow' && !c.dragging && st.ball) {
        c.goalTheta = Math.max(-0.52, Math.min(0.52, bW.x * 0.14));
        c.goalTargetZ = Math.max(2.6, Math.min(6.4, bW.z * 0.52 + 1.8));
      }
      c.theta += (c.goalTheta - c.theta) * 0.12;
      c.phi += (c.goalPhi - c.phi) * 0.12;
      c.radius += (c.goalRadius - c.radius) * 0.12;
      c.targetZ += (c.goalTargetZ - c.targetZ) * 0.12;

      camera.position.set(
        Math.sin(c.theta) * Math.cos(c.phi) * c.radius,
        Math.max(1.2, Math.sin(c.phi) * c.radius + 1.0),
        c.targetZ + Math.cos(c.theta) * Math.cos(c.phi) * c.radius
      );
      const lookX = st.cameraPreset === 'follow' && st.ball ? bW.x * 0.35 : 0;
      camera.lookAt(lookX, 1.05, c.targetZ - 0.6);

      // 更新兩名 3D 球員位置、動態面向來球轉身＋擊球揮拍動畫
      const p1W = wsfToWorld(st.p1?.x ?? 24, st.p1?.y ?? 112, 0);
      const p2W = wsfToWorld(st.p2?.x ?? 52, st.p2?.y ?? 84, 0);
      p1Mesh.position.set(p1W.x, 0, p1W.z);
      p2Mesh.position.set(p2W.x, 0, p2W.z);

      // 面向目標（優先看球，柔和轉身）
      const aim1X = bW.x - p1W.x;
      const aim1Z = Math.min(-0.6, bW.z - p1W.z);
      const aim2X = bW.x - p2W.x;
      const aim2Z = Math.min(-0.6, bW.z - p2W.z);
      p1Mesh.rotation.y = Math.atan2(aim1X, -aim1Z) * 0.55;
      p2Mesh.rotation.y = Math.atan2(aim2X, -aim2Z) * 0.55;

      // 3D 壁球拍擊球瞬間揮拍動畫（progress 0..0.24）
      const swingPhase = st.progress > 0 && st.progress < 0.24 ? Math.sin((st.progress / 0.24) * Math.PI) : 0;
      const p1Racket = p1Mesh.userData.racket;
      const p2Racket = p2Mesh.userData.racket;
      if (p1Racket) {
        const s1 = st.hitter === 1 ? swingPhase : 0;
        p1Racket.rotation.set(-0.55 - s1 * 1.15, s1 * 0.55, -0.35 + s1 * 0.65);
      }
      if (p2Racket) {
        const s2 = st.hitter === 2 ? swingPhase : 0;
        p2Racket.rotation.set(-0.55 - s2 * 1.15, s2 * 0.55, -0.35 + s2 * 0.65);
      }

      // 更新空檔雷達
      if (st.openZone) {
        const oz = wsfToWorld(st.openZone.x, st.openZone.y, 0);
        openRing.visible = true;
        openRing.position.set(oz.x, 0.025, oz.z);
        const pulse = 1 + Math.sin(tNow * 5) * 0.12;
        openRing.scale.set(pulse, pulse, 1);
      } else {
        openRing.visible = false;
      }

      // 更新干擾衝突圈
      if (st.conflictPoint) {
        const cp = wsfToWorld(st.conflictPoint.x, st.conflictPoint.y, 0);
        conflictRing.visible = true;
        conflictRing.position.set(cp.x, 0.8, cp.z);
      } else {
        conflictRing.visible = false;
      }

      // 更新滑鼠懸停散射圈
      if (st.hoverPoint) {
        const hp = wsfToWorld(st.hoverPoint.x, st.hoverPoint.y, 0);
        hoverRing.visible = true;
        hoverRing.position.set(hp.x, 0.03, hp.z);
        const s = Math.max(0.45, (st.hoverPoint.scatterR || 4) / 7);
        hoverRing.scale.set(s, s, 1);
        hoverRing.material.color.set(st.hoverPoint.color || '#38bdf8');
      } else {
        hoverRing.visible = false;
      }

      // 重建動態軌跡線、瞄準弧線、熱區與測驗球
      while (dynamicGroup.children.length > 0) {
        const child = dynamicGroup.children.pop();
        if (child.geometry) child.geometry.dispose();
        if (child.material) child.material.dispose();
      }
      quizMeshes.length = 0;

      // 1. 3D 球路發光軌跡管（使用分段 LineCurve3 構成 CurvePath，確保前牆／側牆反彈角銳利不穿牆！）
      if (Array.isArray(st.ballTrail) && st.ballTrail.length >= 2) {
        const pts = st.ballTrail.map((pt) => wsfToWorld(pt.x, pt.y, pt.z ?? 12));
        const curvePath = new THREE.CurvePath();
        for (let i = 0; i < pts.length - 1; i += 1) {
          if (pts[i].distanceTo(pts[i + 1]) > 0.005) {
            curvePath.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
          }
        }
        if (curvePath.curves.length > 0) {
          const tubeGeo = new THREE.TubeGeometry(curvePath, Math.max(24, curvePath.curves.length * 3), 0.04, 8, false);
          const tubeMat = new THREE.MeshBasicMaterial({ color: st.trailColor || '#38bdf8', transparent: true, opacity: 0.92 });
          dynamicGroup.add(new THREE.Mesh(tubeGeo, tubeMat));
        }

        // 1b. 鷹眼級「前牆撞擊點光環」＋「第一彈點地板光環」
        const wallIdx = st.ballTrail.findIndex((pt) => pt.y <= 4.5);
        if (wallIdx >= 0) {
          const wp = wsfToWorld(st.ballTrail[wallIdx].x, 0.5, st.ballTrail[wallIdx].z ?? 18);
          const pulse = 1 + Math.sin(tNow * 8) * 0.14;
          const wallRing = new THREE.Mesh(
            new THREE.RingGeometry(0.14, 0.24, 24),
            new THREE.MeshBasicMaterial({
              color: st.outcome === 'error' ? '#f43f5e' : '#38bdf8',
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.9,
            })
          );
          wallRing.position.set(wp.x, Math.max(0.18, wp.y), 0.04);
          wallRing.scale.set(pulse, pulse, 1);
          dynamicGroup.add(wallRing);

          // 尋找撞牆後的第一地板彈跳點 (z <= 1.2)
          const postWall = st.ballTrail.slice(wallIdx + 1);
          const bouncePt = postWall.find((pt) => (pt.z ?? 10) <= 1.2);
          if (bouncePt) {
            const bp = wsfToWorld(bouncePt.x, bouncePt.y, 0);
            const isDeepOrTight = bouncePt.y > 112 || bouncePt.x < 16 || bouncePt.x > 84 || bouncePt.y < 38;
            const bounceRing = new THREE.Mesh(
              new THREE.RingGeometry(0.18, 0.3, 24),
              new THREE.MeshBasicMaterial({
                color: st.outcome === 'winner' ? '#fbbf24' : isDeepOrTight ? '#10b981' : '#f59e0b',
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.85,
              })
            );
            bounceRing.rotation.x = -Math.PI / 2;
            bounceRing.position.set(bp.x, 0.032, bp.z);
            dynamicGroup.add(bounceRing);
          }
        }
      }

      // 2. 3D 瞄準預覽虛線
      if (Array.isArray(st.aimPreview) && st.aimPreview.length >= 2) {
        const pts = st.aimPreview.map((pt) => wsfToWorld(pt.x, pt.y, pt.z ?? 14));
        const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
        const lineMat = new THREE.LineBasicMaterial({ color: st.aimColor || '#fbbf24', transparent: true, opacity: 0.85 });
        dynamicGroup.add(new THREE.Line(lineGeo, lineMat));
      }

      // 2b. 藍方 A / 紅方 B 自訂地板跑動路線光帶（含手繪中即時預覽）
      const drawFloorRibbon = (ptsArr, hexColor) => {
        if (!Array.isArray(ptsArr) || ptsArr.length < 2) return;
        const wPts = ptsArr.map((pt) => wsfToWorld(pt.x, pt.y, 0.7));
        const cp = new THREE.CurvePath();
        for (let i = 0; i < wPts.length - 1; i += 1) {
          if (wPts[i].distanceTo(wPts[i + 1]) > 0.01) {
            cp.add(new THREE.LineCurve3(wPts[i], wPts[i + 1]));
          }
        }
        if (cp.curves.length > 0) {
          const geo = new THREE.TubeGeometry(cp, Math.max(16, cp.curves.length * 3), 0.032, 6, false);
          const mat = new THREE.MeshBasicMaterial({ color: hexColor, transparent: true, opacity: 0.78 });
          dynamicGroup.add(new THREE.Mesh(geo, mat));
        }
      };

      const activeP1Path =
        drawingPathRef.current.active && st.pathDrawMode === 'p1'
          ? drawingPathRef.current.points
          : st.p1Path;
      const activeP2Path =
        drawingPathRef.current.active && st.pathDrawMode === 'p2'
          ? drawingPathRef.current.points
          : st.p2Path;
      drawFloorRibbon(activeP1Path, '#3b82f6');
      drawFloorRibbon(activeP2Path, '#f43f5e');

      // 3. 3D 實戰熱區圓盤
      if (Array.isArray(st.heatmapZones) && st.heatmapZones.length > 0) {
        st.heatmapZones.forEach((hz) => {
          const hp = wsfToWorld(hz.x, hz.y, 0);
          const isWin = hz.winners >= hz.errors;
          const r = Math.min(1.05, 0.45 + hz.total * 0.08);
          const disc = new THREE.Mesh(
            new THREE.CircleGeometry(r, 24),
            new THREE.MeshBasicMaterial({
              color: isWin ? '#10b981' : '#f43f5e',
              transparent: true,
              opacity: 0.38,
              side: THREE.DoubleSide,
            })
          );
          disc.rotation.x = -Math.PI / 2;
          disc.position.set(hp.x, 0.022, hp.z);
          dynamicGroup.add(disc);
        });
      }

      // 4. 3D 決策測驗目標光球（可直接點擊！）
      if (Array.isArray(st.quizOptions) && st.quizOptions.length > 0) {
        st.quizOptions.forEach((opt) => {
          const qp = wsfToWorld(opt.x, opt.y, 8);
          const orb = new THREE.Mesh(
            new THREE.SphereGeometry(0.32, 20, 20),
            new THREE.MeshStandardMaterial({
              color: '#fbbf24',
              emissive: '#f59e0b',
              emissiveIntensity: 0.55,
              roughness: 0.25,
            })
          );
          orb.position.set(qp.x, 0.45 + Math.sin(tNow * 4) * 0.08, qp.z);
          orb.userData = { quizOpt: opt };
          dynamicGroup.add(orb);
          quizMeshes.push(orb);
        });
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
    };
  }, []);

  if (webglError) {
    return (
      <div className="p-8 rounded-2xl bg-slate-900 text-slate-300 text-center text-xs font-bold">
        此裝置暫不支援 WebGL 3D 渲染，請點擊上方切換「2D 俯視」模式。
      </div>
    );
  }

  return (
    <div className="relative rounded-2xl overflow-hidden border-2 border-slate-800 bg-slate-950 shadow-2xl">
      {/* 3D WebGL 畫布容器 */}
      <div
        ref={containerRef}
        className={`w-full ${heightClass} ${
          pathDrawMode || interactive ? 'cursor-crosshair touch-none' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* 左上角：3 個核心教學視角（簡潔不擋畫面） */}
      <div className="absolute top-2.5 left-2.5 flex items-center gap-1 bg-slate-950/75 backdrop-blur-md p-1 rounded-xl border border-white/10">
        {CAMERA_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold transition-all ${
              cameraPreset === p.id ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => applyPreset(CAMERA_PRESETS[0])}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          title="重設視角"
        >
          <RotateCcw size={11} />
        </button>
      </div>

      {/* 右上角：精簡音效開關 */}
      <button
        type="button"
        onClick={() => setSoundOn((s) => !s)}
        className={`absolute top-2.5 right-2.5 p-1.5 rounded-xl border backdrop-blur-md transition-all ${
          soundOn
            ? 'bg-emerald-500/90 text-slate-950 border-emerald-300'
            : 'bg-slate-950/75 text-slate-300 border-white/10 hover:text-white'
        }`}
        title={soundOn ? '關閉擊球音效' : '開啟擊球音效'}
      >
        {soundOn ? <Volume2 size={13} /> : <VolumeX size={13} />}
      </button>
    </div>
  );
}
