// src/components/HawkEye3DCourt.jsx — Two Dots AI 風格深色 3D 玻璃球場數位孿生（Three.js WebGL）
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

/** 建立 Two Dots 風格極簡 3D 擬真骨架人偶（含腳底光環＋發光地板暈影） */
function createStylizedPlayer(hexColor, glowInner, glowMid) {
  const root = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({
    color: hexColor,
    emissive: hexColor,
    emissiveIntensity: 0.32,
    roughness: 0.35,
    metalness: 0.15,
  });
  const outlineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });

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

  const figure = new THREE.Group();

  // 雙腿（微蹲預備姿勢）
  const legGeo = new THREE.CylinderGeometry(0.06, 0.05, 0.72, 10);
  const leftLeg = new THREE.Mesh(legGeo, bodyMat);
  leftLeg.position.set(-0.14, 0.36, 0.02);
  leftLeg.rotation.z = 0.12;
  figure.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, bodyMat);
  rightLeg.position.set(0.14, 0.36, -0.02);
  rightLeg.rotation.z = -0.12;
  figure.add(rightLeg);

  // 軀幹
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.54, 12), bodyMat);
  torso.position.y = 0.96;
  figure.add(torso);

  // 頭部
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), bodyMat);
  head.position.y = 1.38;
  figure.add(head);

  // 雙臂＋持拍手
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

  // 簡約發光球拍
  const racket = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 8, 18), outlineMat);
  racket.position.set(0.36, 0.92, -0.34);
  racket.rotation.x = Math.PI / 3;
  figure.add(racket);

  root.add(figure);
  root.userData = { figure, leftLeg, rightLeg, rightArm, glowPlane };
  return root;
}

export default function HawkEye3DCourt({
  p1Pos = null, // { x: 0..100, y: 0..152 }
  p2Pos = null,
  activeShot = null, // { from: {x,y,z}, wall: {x,y,z}, bounce: {x,y,z}, progress: 0..1 }
  p1Trail = [],
  p2Trail = [],
}) {
  const mountRef = useRef(null);
  const stateRef = useRef({ p1Pos, p2Pos, activeShot, p1Trail, p2Trail });
  stateRef.current = { p1Pos, p2Pos, activeShot, p1Trail, p2Trail };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return undefined;

    const width = container.clientWidth || 360;
    const height = container.clientHeight || 340;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0a101d');

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 80);
    // Two Dots AI 標誌性高角度微斜後牆視角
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

    // 柔和攝影棚光線
    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dirLight = new THREE.DirectionalLight(0xe2e8f0, 0.9);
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

    // 半透明暗色玻璃牆面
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

    // 線框輔助函式
    const addLine = (pts, color, opacity = 0.75) => {
      const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
      const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
      scene.add(new THREE.Line(geo, mat));
    };

    const edgeColor = '#64748b';
    const redLine = '#f87171';

    // 球場外框（地板＋前牆＋斜側牆＋後牆）
    addLine([[-halfW, 0.01, 0], [halfW, 0.01, 0], [halfW, 0.01, COURT_L_M], [-halfW, 0.01, COURT_L_M], [-halfW, 0.01, 0]], edgeColor, 0.85);
    addLine([[-halfW, 0, 0], [-halfW, FRONT_H, 0], [halfW, FRONT_H, 0], [halfW, 0, 0]], edgeColor, 0.85);
    addLine([[-halfW, FRONT_H, 0], [-halfW, BACK_H, COURT_L_M], [-halfW, 0, COURT_L_M]], edgeColor, 0.7);
    addLine([[halfW, FRONT_H, 0], [halfW, BACK_H, COURT_L_M], [halfW, 0, COURT_L_M]], edgeColor, 0.7);
    addLine([[-halfW, BACK_H, COURT_L_M], [halfW, BACK_H, COURT_L_M]], edgeColor, 0.55);

    // WSF 標線（前牆發球線、Tin 線、地板短線、中線與左右發球格）
    addLine([[-halfW, SERVICE_H, 0.01], [halfW, SERVICE_H, 0.01]], redLine, 0.85);
    addLine([[-halfW, TIN_H, 0.01], [halfW, TIN_H, 0.01]], redLine, 0.9);
    addLine([[-halfW, 0.015, SHORT_LINE_Z], [halfW, 0.015, SHORT_LINE_Z]], '#94a3b8', 0.65);
    addLine([[0, 0.015, SHORT_LINE_Z], [0, 0.015, COURT_L_M]], '#94a3b8', 0.65);
    // 左發球格
    addLine([[-halfW, 0.015, SHORT_LINE_Z + BOX_SIZE], [-halfW + BOX_SIZE, 0.015, SHORT_LINE_Z + BOX_SIZE], [-halfW + BOX_SIZE, 0.015, SHORT_LINE_Z]], '#94a3b8', 0.55);
    // 右發球格
    addLine([[halfW, 0.015, SHORT_LINE_Z + BOX_SIZE], [halfW - BOX_SIZE, 0.015, SHORT_LINE_Z + BOX_SIZE], [halfW - BOX_SIZE, 0.015, SHORT_LINE_Z]], '#94a3b8', 0.55);

    // ===== 2. 紫方 A & 橘方 B 3D 骨架人偶 =====
    const p1Mesh = createStylizedPlayer(0xa78bfa, 'rgba(167,139,250,0.62)', 'rgba(139,92,246,0.22)');
    const p2Mesh = createStylizedPlayer(0xfb923c, 'rgba(251,146,60,0.62)', 'rgba(249,115,22,0.22)');
    p1Mesh.position.copy(logicalToWorld({ x: 35, y: 112 }));
    p2Mesh.position.copy(logicalToWorld({ x: 60, y: 84 }));
    scene.add(p1Mesh);
    scene.add(p2Mesh);

    // 地板近 1.5 秒移動光暈痕跡
    const trailGroup = new THREE.Group();
    scene.add(trailGroup);

    // ===== 3. 黃色 3D 球路弧線＋前牆落點＋垂直落點線 =====
    const shotGroup = new THREE.Group();
    scene.add(shotGroup);

    const ballSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 16, 16),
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

    // 拖曳微調 3D 鏡頭角度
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
      const { p1Pos: curP1, p2Pos: curP2, activeShot: shot } = stateRef.current;

      // 平滑追蹤紫方 A
      if (curP1) {
        const target = logicalToWorld(curP1);
        const speed = target.distanceTo(p1Mesh.position);
        p1Mesh.position.lerp(target, 0.22);
        // 面向前牆微偏移動方向
        p1Mesh.rotation.y = THREE.MathUtils.lerp(p1Mesh.rotation.y, Math.PI, 0.12);
        const stride = Math.min(0.45, speed * 2.2) * Math.sin(t * 14);
        p1Mesh.userData.leftLeg.rotation.x = stride;
        p1Mesh.userData.rightLeg.rotation.x = -stride;
      }

      // 平滑追蹤橘方 B
      if (curP2) {
        const target = logicalToWorld(curP2);
        const speed = target.distanceTo(p2Mesh.position);
        p2Mesh.position.lerp(target, 0.22);
        p2Mesh.rotation.y = THREE.MathUtils.lerp(p2Mesh.rotation.y, Math.PI, 0.12);
        const stride = Math.min(0.45, speed * 2.2) * Math.sin(t * 14 + 1.5);
        p2Mesh.userData.leftLeg.rotation.x = stride;
        p2Mesh.userData.rightLeg.rotation.x = -stride;
      }

      // 更新 3D 黃色反彈球路（Two Dots 經典折線＋垂直落點線）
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

          // 發光黃色球路管線
          const curvePath = new THREE.CurvePath();
          curvePath.add(new THREE.LineCurve3(pFrom, pWall));
          curvePath.add(new THREE.LineCurve3(pWall, pBounce));
          const tube = new THREE.Mesh(
            new THREE.TubeGeometry(curvePath, 24, 0.036, 8, false),
            new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
          );
          shotGroup.add(tube);

          // 垂直白色落點參照線（從擊球點垂落到地板，如同 Two Dots AI）
          const dropGeo = new THREE.BufferGeometry().setFromPoints([
            pFrom.clone(),
            new THREE.Vector3(pFrom.x, 0.02, pFrom.z),
          ]);
          const dropLine = new THREE.Line(
            dropGeo,
            new THREE.LineBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.5 })
          );
          shotGroup.add(dropLine);

          wallDot.position.copy(pWall);
          wallDot.visible = true;
          ballSphere.position.copy(pFrom);
          ballSphere.visible = true;
        } else {
          wallDot.visible = false;
          ballSphere.visible = false;
        }
      }

      if (shot && ballSphere.visible && shot.from && shot.wall && shot.bounce) {
        const ageMs = performance.now() - shot.createdAt;
        // 1.8 秒後自動淡出並隱藏，絕不在沒擊球時殘留假線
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
              child.material.opacity = fade * (child.isLine ? 0.5 : 0.95);
            }
          });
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
