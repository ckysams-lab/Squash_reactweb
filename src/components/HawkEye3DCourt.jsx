// src/components/HawkEye3DCourt.jsx — Two Dots AI 風格深色 3D 玻璃球場數位孿生（可動 3D 真人骨架 ＋ 真實壁球追蹤）
import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';

const COURT_W_M = 6.4;
const COURT_L_M = 9.75;
const FRONT_H = 4.57;
const SERVICE_H = 1.78;
const TIN_H = 0.48;
const BACK_H = 2.13;
const SHORT_LINE_Z = 5.44;
const BOX_SIZE = 1.6;

// 13 個關節索引對照：0:頭, 1:左肩, 2:右肩, 3:左肘, 4:右肘, 5:左腕, 6:右腕, 7:左髖, 8:右髖, 9:左膝, 10:右膝, 11:左踝, 12:右踝
const SKELETON_BONES = [
  [1, 2, 0.055],   // 肩線
  [7, 8, 0.058],   // 骨盆線
  [1, 7, 0.062],   // 左側軀幹
  [2, 8, 0.062],   // 右側軀幹
  [1, 3, 0.044],   // 左上臂
  [3, 5, 0.038],   // 左前臂
  [2, 4, 0.044],   // 右上臂
  [4, 6, 0.038],   // 右前臂
  [7, 9, 0.056],   // 左大腿
  [9, 11, 0.046],  // 左小腿
  [8, 10, 0.056],  // 右大腿
  [10, 12, 0.046], // 右小腿
];

// 各關節微調前後景深（單位：公尺，負值朝向前牆），令拖曳 3D 鏡頭時更具立體感
const JOINT_DEPTH_Z = [
  -0.02, // 0 head
  0.0,   // 1 lShoulder
  0.0,   // 2 rShoulder
  -0.09, // 3 lElbow
  -0.09, // 4 rElbow
  -0.18, // 5 lWrist
  -0.18, // 6 rWrist
  0.02,  // 7 lHip
  0.02,  // 8 rHip
  -0.05, // 9 lKnee
  -0.05, // 10 rKnee
  0.0,   // 11 lAnkle
  0.0,   // 12 rAnkle
];

const UP_AXIS = new THREE.Vector3(0, 1, 0);

function logicalToWorld(pt) {
  const x = ((pt?.x ?? 50) / 100 - 0.5) * COURT_W_M;
  const z = ((pt?.y ?? 85) / 152) * COURT_L_M;
  return new THREE.Vector3(x, 0, z);
}

/** 建立柔和放射狀地板發光貼圖（模擬 Two Dots AI 腳底光暈） */
function createGlowTexture(rgbaInner, rgbaMid) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, rgbaInner);
  grad.addColorStop(0.45, rgbaMid);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/** 將一根單位長度圓柱骨骼精準對齊至空間中兩點 a -> b */
function alignCylinderBone(mesh, a, b) {
  const diff = new THREE.Vector3().subVectors(b, a);
  const len = diff.length();
  if (len < 0.02) {
    mesh.visible = false;
    return;
  }
  mesh.visible = true;
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.scale.set(1, len, 1);
  mesh.quaternion.setFromUnitVectors(UP_AXIS, diff.normalize());
}

/** 建立支援「可動 3D 真人骨架」與「固定風格化人偶回退」的雙模式球員物件 */
function createStylizedPlayer(hexColor, glowInner, glowMid) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: hexColor,
    emissive: hexColor,
    emissiveIntensity: 0.34,
    roughness: 0.32,
    metalness: 0.14,
  });
  const jointMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: hexColor,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });

  // 地板柔和光暈
  const glowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 1.9),
    new THREE.MeshBasicMaterial({
      map: createGlowTexture(glowInner, glowMid),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  glowPlane.rotation.x = -Math.PI / 2;
  glowPlane.position.y = 0.015;
  root.add(glowPlane);

  // 腳底霓虹圓環
  const haloRing = new THREE.Mesh(
    new THREE.RingGeometry(0.32, 0.38, 36),
    new THREE.MeshBasicMaterial({ color: hexColor, side: THREE.DoubleSide, transparent: true, opacity: 0.95 })
  );
  haloRing.rotation.x = -Math.PI / 2;
  haloRing.position.y = 0.025;
  root.add(haloRing);

  // ===== 模式 A：回退用靜態人偶（Demo 或無骨架資料時使用） =====
  const figure = new THREE.Group();
  const legGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.72, 10);
  const leftLeg = new THREE.Mesh(legGeo, bodyMat);
  leftLeg.position.set(-0.14, 0.36, 0.02);
  leftLeg.rotation.z = 0.12;
  figure.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, bodyMat);
  rightLeg.position.set(0.14, 0.36, -0.02);
  rightLeg.rotation.z = -0.12;
  figure.add(rightLeg);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.54, 12), bodyMat);
  torso.position.y = 0.96;
  figure.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), bodyMat);
  head.position.y = 1.38;
  figure.add(head);

  const armGeo = new THREE.CylinderGeometry(0.045, 0.04, 0.44, 8);
  const leftArm = new THREE.Mesh(armGeo, bodyMat);
  leftArm.position.set(-0.24, 0.96, -0.08);
  leftArm.rotation.z = 0.55;
  leftArm.rotation.x = -0.35;
  figure.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, bodyMat);
  rightArm.position.set(0.24, 0.96, -0.14);
  rightArm.rotation.z = -0.5;
  rightArm.rotation.x = -0.55;
  figure.add(rightArm);

  const staticRacket = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 18), outlineMat);
  staticRacket.position.set(0.36, 0.92, -0.34);
  staticRacket.rotation.x = Math.PI / 3;
  figure.add(staticRacket);
  root.add(figure);

  // ===== 模式 B：真人 13 點可動 3D 骨架 =====
  const skeletonGroup = new THREE.Group();
  skeletonGroup.visible = false;

  const skelHead = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 16), bodyMat);
  skeletonGroup.add(skelHead);

  const skelCore = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.095, 1, 10), bodyMat);
  skeletonGroup.add(skelCore);

  const skelBones = SKELETON_BONES.map(([, , radius]) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.9, 1, 8), bodyMat);
    skeletonGroup.add(mesh);
    return mesh;
  });

  const skelJoints = Array.from({ length: 13 }, (_, idx) => {
    const r = idx === 0 ? 0.01 : idx === 5 || idx === 6 ? 0.048 : 0.042;
    const sp = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 10), jointMat);
    sp.visible = idx !== 0;
    skeletonGroup.add(sp);
    return sp;
  });

  // 動態握於主力手腕的 3D 壁球拍（球拍桿＋拍框）
  const dynamicRacket = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.34, 8), outlineMat);
  shaft.position.y = 0.17;
  dynamicRacket.add(shaft);
  const headFrame = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.015, 8, 20), outlineMat);
  headFrame.scale.set(0.86, 1.18, 1);
  headFrame.position.y = 0.44;
  dynamicRacket.add(headFrame);
  skeletonGroup.add(dynamicRacket);

  root.add(skeletonGroup);

  const smoothJoints = Array.from({ length: 13 }, () => null);
  root.userData = {
    figure,
    leftLeg,
    rightLeg,
    rightArm,
    glowPlane,
    skeletonGroup,
    skelHead,
    skelCore,
    skelBones,
    skelJoints,
    dynamicRacket,
    smoothJoints,
  };
  return root;
}

/** 以真實 13 點骨架資料平滑更新 3D 骨架姿勢 */
function updatePlayerArticulatedPose(playerRoot, poseArr) {
  const ud = playerRoot.userData;
  const validCount = Array.isArray(poseArr) ? poseArr.filter((j) => Array.isArray(j) && j.length >= 2).length : 0;
  if (validCount < 4) {
    ud.figure.visible = true;
    ud.skeletonGroup.visible = false;
    return false;
  }

  ud.figure.visible = false;
  ud.skeletonGroup.visible = true;

  // 平滑插值 13 個關節位置（公尺）
  for (let i = 0; i < 13; i += 1) {
    const raw = poseArr[i];
    if (Array.isArray(raw) && Number.isFinite(raw[0]) && Number.isFinite(raw[1])) {
      const target = new THREE.Vector3(raw[0], raw[1], JOINT_DEPTH_Z[i] || 0);
      if (!ud.smoothJoints[i]) {
        ud.smoothJoints[i] = target;
      } else {
        ud.smoothJoints[i].lerp(target, 0.38);
      }
      if (i > 0) {
        ud.skelJoints[i].visible = true;
        ud.skelJoints[i].position.copy(ud.smoothJoints[i]);
      }
    } else if (i > 0 && !ud.smoothJoints[i]) {
      ud.skelJoints[i].visible = false;
    }
  }

  const pts = ud.smoothJoints;

  // 頭部位置（若鼻點缺漏，由雙肩中點往上推 0.24m）
  if (pts[0]) {
    ud.skelHead.visible = true;
    ud.skelHead.position.copy(pts[0]);
  } else if (pts[1] && pts[2]) {
    ud.skelHead.visible = true;
    ud.skelHead.position.addVectors(pts[1], pts[2]).multiplyScalar(0.5);
    ud.skelHead.position.y += 0.24;
  } else {
    ud.skelHead.visible = false;
  }

  // 核心軀幹（雙髖中點 -> 雙肩中點）
  if (pts[1] && pts[2] && pts[7] && pts[8]) {
    const shMid = new THREE.Vector3().addVectors(pts[1], pts[2]).multiplyScalar(0.5);
    const hipMid = new THREE.Vector3().addVectors(pts[7], pts[8]).multiplyScalar(0.5);
    alignCylinderBone(ud.skelCore, hipMid, shMid);
  } else {
    ud.skelCore.visible = false;
  }

  // 12 條骨架連桿
  SKELETON_BONES.forEach(([aIdx, bIdx], idx) => {
    const a = pts[aIdx];
    const b = pts[bIdx];
    if (a && b) {
      alignCylinderBone(ud.skelBones[idx], a, b);
    } else {
      ud.skelBones[idx].visible = false;
    }
  });

  // 動態球拍：預設附著於右手腕 (6)，若右手腕缺漏則改左手腕 (5)，並沿前臂延伸方向自然指向
  const wrist = pts[6] || pts[5];
  const elbow = pts[6] ? pts[4] : pts[3];
  if (wrist) {
    ud.dynamicRacket.visible = true;
    ud.dynamicRacket.position.copy(wrist);
    if (elbow) {
      const dir = new THREE.Vector3().subVectors(wrist, elbow);
      if (dir.length() > 0.03) {
        dir.normalize();
        ud.dynamicRacket.quaternion.setFromUnitVectors(UP_AXIS, dir);
      }
    }
  } else {
    ud.dynamicRacket.visible = false;
  }

  return true;
}

export default function HawkEye3DCourt({
  p1Pos = null, // { x: 0..100, y: 0..152 }
  p2Pos = null,
  p1Pose = null, // 13 個歸一化骨架關節 [[dx_m, dy_m], ...]
  p2Pose = null,
  ballPos = null, // 真實偵測到的壁球 3D 座標 { x: 0..100, y: 0..152, z: meters }
  ballTrail = [], // 近 0.65 秒真實壁球飛行軌跡點
  activeShot = null, // { from: {x,y,z}, wall: {x,y,z}, bounce: {x,y,z}, progress: 0..1 }
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({ p1Pos, p2Pos, p1Pose, p2Pose, ballPos, ballTrail, activeShot });
  stateRef.current = { p1Pos, p2Pos, p1Pose, p2Pose, ballPos, ballTrail, activeShot };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 340;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0a101d');

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    let orbitYaw = -0.16;
    let orbitPitch = 0.58;
    const orbitDist = 14.2;
    const targetCenter = new THREE.Vector3(0, 0.9, COURT_L_M * 0.5);

    const updateCamera = () => {
      camera.position.set(
        targetCenter.x + Math.sin(orbitYaw) * Math.cos(orbitPitch) * orbitDist,
        targetCenter.y + Math.sin(orbitPitch) * orbitDist,
        targetCenter.z + Math.cos(orbitYaw) * Math.cos(orbitPitch) * orbitDist
      );
      camera.lookAt(targetCenter);
    };
    updateCamera();

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const dirLight = new THREE.DirectionalLight(0xe2e8f0, 0.95);
    dirLight.position.set(4, 12, 10);
    scene.add(dirLight);

    // ===== 1. 深色 3D 玻璃球場地板與線框 =====
    const halfW = COURT_W_M / 2;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(COURT_W_M, COURT_L_M),
      new THREE.MeshStandardMaterial({ color: '#142033', roughness: 0.78, metalness: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, COURT_L_M / 2);
    scene.add(floor);

    const glassMat = new THREE.MeshBasicMaterial({
      color: '#1e293b',
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(COURT_W_M, FRONT_H), glassMat);
    frontWall.position.set(0, FRONT_H / 2, 0);
    scene.add(frontWall);

    const addLine = (pts, color, opacity = 0.75) => {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      scene.add(new THREE.Line(geo, mat));
    };

    const edgeColor = '#64748b';
    const redLine = '#f87171';

    addLine([[-halfW, 0.01, 0], [halfW, 0.01, 0], [halfW, 0.01, COURT_L_M], [-halfW, 0.01, COURT_L_M], [-halfW, 0.01, 0]], edgeColor, 0.85);
    addLine([[-halfW, 0, 0], [-halfW, FRONT_H, 0], [halfW, FRONT_H, 0], [halfW, 0, 0]], edgeColor, 0.85);
    addLine([[-halfW, FRONT_H, 0], [-halfW, BACK_H, COURT_L_M], [-halfW, 0, COURT_L_M]], edgeColor, 0.7);
    addLine([[halfW, FRONT_H, 0], [halfW, BACK_H, COURT_L_M], [halfW, 0, COURT_L_M]], edgeColor, 0.7);
    addLine([[-halfW, BACK_H, COURT_L_M], [halfW, BACK_H, COURT_L_M]], edgeColor, 0.55);

    addLine([[-halfW, SERVICE_H, 0.01], [halfW, SERVICE_H, 0.01]], redLine, 0.85);
    addLine([[-halfW, TIN_H, 0.01], [halfW, TIN_H, 0.01]], redLine, 0.9);
    addLine([[-halfW, 0.015, SHORT_LINE_Z], [halfW, 0.015, SHORT_LINE_Z]], '#94a3b8', 0.65);
    addLine([[0, 0.015, SHORT_LINE_Z], [0, 0.015, COURT_L_M]], '#94a3b8', 0.65);
    addLine([[-halfW, 0.015, SHORT_LINE_Z + BOX_SIZE], [-halfW + BOX_SIZE, 0.015, SHORT_LINE_Z + BOX_SIZE], [-halfW + BOX_SIZE, 0.015, SHORT_LINE_Z]], '#94a3b8', 0.55);
    addLine([[halfW, 0.015, SHORT_LINE_Z + BOX_SIZE], [halfW - BOX_SIZE, 0.015, SHORT_LINE_Z + BOX_SIZE], [halfW - BOX_SIZE, 0.015, SHORT_LINE_Z]], '#94a3b8', 0.55);

    // ===== 2. 紫方 A & 橘方 B 可動 3D 骨架人偶 =====
    const p1Mesh = createStylizedPlayer(0xa78bfa, 'rgba(167,139,250,0.62)', 'rgba(139,92,246,0.22)');
    const p2Mesh = createStylizedPlayer(0xfb923c, 'rgba(251,146,60,0.62)', 'rgba(249,115,22,0.22)');
    p1Mesh.position.copy(logicalToWorld({ x: 35, y: 112 }));
    p2Mesh.position.copy(logicalToWorld({ x: 60, y: 84 }));
    scene.add(p1Mesh);
    scene.add(p2Mesh);

    // ===== 3. 真實壁球 3D 追蹤球體 ＋ 飛行尾跡 ＋ 地板投影點 =====
    const liveBallGroup = new THREE.Group();
    const liveBallCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xecff3b })
    );
    liveBallGroup.add(liveBallCore);
    const liveBallHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.28 })
    );
    liveBallGroup.add(liveBallHalo);
    liveBallGroup.visible = false;
    scene.add(liveBallGroup);

    const liveBallShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.11, 16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.45 })
    );
    liveBallShadow.rotation.x = -Math.PI / 2;
    liveBallShadow.position.y = 0.02;
    liveBallShadow.visible = false;
    scene.add(liveBallShadow);

    const liveTrailGeo = new THREE.BufferGeometry();
    const liveTrailLine = new THREE.Line(
      liveTrailGeo,
      new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.85 })
    );
    liveTrailLine.visible = false;
    scene.add(liveTrailLine);

    // ===== 4. 戰術推算球路弧線（開關控制，無真實球時同步動畫） =====
    const shotGroup = new THREE.Group();
    scene.add(shotGroup);

    const ballSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.105, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    ballSphere.visible = false;
    scene.add(ballSphere);

    const wallDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    wallDot.visible = false;
    scene.add(wallDot);

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e) => {
      if (!dragging) return;
      orbitYaw -= (e.clientX - lastX) * 0.006;
      orbitPitch = Math.max(0.25, Math.min(1.15, orbitPitch + (e.clientY - lastY) * 0.005));
      lastX = e.clientX;
      lastY = e.clientY;
      updateCamera();
    };
    const onUp = () => {
      dragging = false;
    };
    const dom = renderer.domElement;
    dom.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);

    let lastShotKey = '';
    let rafId = null;
    const clock = new THREE.Clock();

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const {
        p1Pos: curP1,
        p2Pos: curP2,
        p1Pose: curP1Pose,
        p2Pose: curP2Pose,
        ballPos: curBall,
        ballTrail: curBallTrail,
        activeShot: shot,
      } = stateRef.current;

      // 更新紫方 A（位置＋真人 13 點可動骨架）
      if (curP1) {
        const target = logicalToWorld(curP1);
        const speed = target.distanceTo(p1Mesh.position);
        p1Mesh.position.lerp(target, 0.28);
        const hasRealPose = updatePlayerArticulatedPose(p1Mesh, curP1Pose);
        if (hasRealPose) {
          p1Mesh.rotation.y = 0;
        } else {
          p1Mesh.rotation.y = THREE.MathUtils.lerp(p1Mesh.rotation.y, Math.PI, 0.12);
          const stride = Math.min(0.45, speed * 2.2) * Math.sin(t * 14);
          p1Mesh.userData.leftLeg.rotation.x = stride;
          p1Mesh.userData.rightLeg.rotation.x = -stride;
        }
      }

      // 更新橘方 B（位置＋真人 13 點可動骨架）
      if (curP2) {
        const target = logicalToWorld(curP2);
        const speed = target.distanceTo(p2Mesh.position);
        p2Mesh.position.lerp(target, 0.28);
        const hasRealPose = updatePlayerArticulatedPose(p2Mesh, curP2Pose);
        if (hasRealPose) {
          p2Mesh.rotation.y = 0;
        } else {
          p2Mesh.rotation.y = THREE.MathUtils.lerp(p2Mesh.rotation.y, Math.PI, 0.12);
          const stride = Math.min(0.45, speed * 2.2) * Math.sin(t * 14 + 1.5);
          p2Mesh.userData.leftLeg.rotation.x = stride;
          p2Mesh.userData.rightLeg.rotation.x = -stride;
        }
      }

      // 更新真實追蹤到的 3D 壁球與即時拖尾
      const hasLiveBall = Boolean(curBall && Number.isFinite(curBall.x) && Number.isFinite(curBall.y));
      if (hasLiveBall) {
        const worldBall = logicalToWorld(curBall);
        worldBall.y = Math.max(0.06, Math.min(FRONT_H, Number(curBall.z) || 0.5));
        if (!liveBallGroup.visible) {
          liveBallGroup.position.copy(worldBall);
        } else {
          liveBallGroup.position.lerp(worldBall, 0.48);
        }
        liveBallGroup.visible = true;
        liveBallShadow.visible = true;
        liveBallShadow.position.set(liveBallGroup.position.x, 0.02, liveBallGroup.position.z);

        if (Array.isArray(curBallTrail) && curBallTrail.length >= 2) {
          const trailPts = curBallTrail.map((bp) => {
            const wp = logicalToWorld(bp);
            wp.y = Math.max(0.06, Math.min(FRONT_H, Number(bp.z) || 0.5));
            return wp;
          });
          liveTrailGeo.setFromPoints(trailPts);
          liveTrailLine.visible = true;
        } else {
          liveTrailLine.visible = false;
        }
      } else {
        liveBallGroup.visible = false;
        liveBallShadow.visible = false;
        liveTrailLine.visible = false;
      }

      // 更新戰術 3D 球路弧線
      const shotKey = shot ? `${shot.id}` : '';
      if (shotKey !== lastShotKey) {
        lastShotKey = shotKey;
        while (shotGroup.children.length > 0) {
          const child = shotGroup.children.pop();
          child.geometry?.dispose();
          child.material?.dispose();
        }
        if (shot && shot.from && shot.wall && shot.bounce) {
          const pFrom = logicalToWorld(shot.from);
          pFrom.y = shot.from.z ?? 1.05;
          const pWall = logicalToWorld(shot.wall);
          pWall.y = shot.wall.z ?? 2.35;
          pWall.z = 0.04;
          const pBounce = logicalToWorld(shot.bounce);
          pBounce.y = 0.08;

          const curvePath = new THREE.CurvePath();
          curvePath.add(new THREE.LineCurve3(pFrom, pWall));
          curvePath.add(new THREE.LineCurve3(pWall, pBounce));
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(curvePath, 24, 0.032, 8, false),
            new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
          );
          shotGroup.add(tube);

          const dropGeo = new THREE.BufferGeometry().setFromPoints([
            pFrom.clone(),
            new THREE.Vector3(pFrom.x, 0.02, pFrom.z),
          ]);
          const dropLine = new THREE.Line(
            dropGeo,
            new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.45 })
          );
          shotGroup.add(dropLine);

          wallDot.position.copy(pWall);
          wallDot.visible = true;
          ballSphere.position.copy(pFrom);
          ballSphere.visible = !hasLiveBall;
        } else {
          wallDot.visible = false;
          ballSphere.visible = false;
        }
      }

      if (shot && shot.from && shot.wall && shot.bounce) {
        const ageMs = performance.now() - shot.createdAt;
        if (ageMs > 1800) {
          wallDot.visible = false;
          ballSphere.visible = false;
          shotGroup.visible = false;
        } else {
          shotGroup.visible = true;
          const fade = ageMs > 1250 ? Math.max(0, 1 - (ageMs - 1250) / 550) : 1;
          shotGroup.children.forEach((child) => {
            if (child.material) {
              child.material.transparent = true;
              child.material.opacity = fade * (child.isLine ? 0.45 : 0.85);
            }
          });
          // 若已有真實追蹤壁球，隱藏模擬球點避免出現兩粒球
          ballSphere.visible = !hasLiveBall;
          if (!hasLiveBall) {
            const elapsed = Math.min(1, Math.max(0, ageMs / 950));
            const pFrom = logicalToWorld(shot.from);
            pFrom.y = shot.from.z ?? 1.05;
            const pWall = logicalToWorld(shot.wall);
            pWall.y = shot.wall.z ?? 2.35;
            pWall.z = 0.04;
            const pBounce = logicalToWorld(shot.bounce);
            pBounce.y = 0.08;
            if (elapsed < 0.48) {
              ballSphere.position.lerpVectors(pFrom, pWall, elapsed / 0.48);
            } else {
              ballSphere.position.lerpVectors(pWall, pBounce, (elapsed - 0.48) / 0.52);
            }
          }
        }
      }

      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 360;
      const h = container.clientHeight || 340;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      renderer.dispose();
    };
  }, []);

  return (
    <div
      ref={mountRef}
      className="w-full h-[330px] sm:h-[380px] rounded-2xl overflow-hidden cursor-grab active:cursor-grabbing select-none"
      title="可拖曳微調 3D 球場視角"
    />
  );
}
