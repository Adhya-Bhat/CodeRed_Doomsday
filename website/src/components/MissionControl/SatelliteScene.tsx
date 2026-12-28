"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import type { SatelliteProfile } from "./aphelionData";

interface Props {
  satellite: SatelliteProfile;
  zoomDelta: number;
  resetSignal: number;
  showOrbits: boolean;
  showSignal: boolean;
  onAnchorUpdate: (pt: { x: number; y: number; visible: boolean }) => void;
  onYawUpdate: (deg: number) => void;
}

function buildCanvasEarthTextures(): {
  day: THREE.CanvasTexture;
  night: THREE.CanvasTexture;
  clouds: THREE.CanvasTexture;
} {
  const w = 1024;
  const h = 512;

  const dayC = document.createElement("canvas");
  dayC.width = w;
  dayC.height = h;
  const ctx = dayC.getContext("2d")!;
  const ocean = ctx.createLinearGradient(0, 0, 0, h);
  ocean.addColorStop(0, "#102844");
  ocean.addColorStop(0.28, "#0d355e");
  ocean.addColorStop(0.55, "#092644");
  ocean.addColorStop(1, "#0f2c48");
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, w, h);

  const masses: Array<[number, number, number, number, string]> = [
    [16, 54, 24, 15, "#2b4d3f"],
    [68, 48, 38, 18, "#334d3d"],
    [22, 12, 18, 22, "#3a4f38"],
    [79, 20, 12, 13, "#2d513e"],
    [134, -24, 16, 11, "#4c4936"],
    [-98, 44, 28, 16, "#2c4c3d"],
    [-62, -16, 14, 22, "#2f533e"],
    [-38, 72, 18, 8, "#8da2b5"],
  ];
  for (const [lon, lat, rx, ry, col] of masses) {
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.88;
    ctx.beginPath();
    ctx.ellipse(((lon + 180) / 360) * w, ((90 - lat) / 180) * h, (rx / 360) * w, (ry / 180) * h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const cloudC = document.createElement("canvas");
  cloudC.width = w;
  cloudC.height = h;
  const cctx = cloudC.getContext("2d")!;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 200; i++) {
    const x = rand() * w;
    const y = 60 + rand() * (h - 120);
    const rw = 24 + rand() * 82;
    const rh = 4 + rand() * 14;
    const g = cctx.createRadialGradient(x, y, 2, x, y, rw);
    g.addColorStop(0, `rgba(220, 236, 255, ${0.09 + rand() * 0.12})`);
    g.addColorStop(1, "rgba(220, 236, 255, 0)");
    cctx.save();
    cctx.translate(x, y);
    cctx.scale(1, rh / rw);
    cctx.fillStyle = g;
    cctx.beginPath();
    cctx.arc(0, 0, rw, 0, Math.PI * 2);
    cctx.fill();
    cctx.restore();
  }

  const nightC = document.createElement("canvas");
  nightC.width = w;
  nightC.height = h;
  const nctx = nightC.getContext("2d")!;
  nctx.fillStyle = "#000";
  nctx.fillRect(0, 0, w, h);
  for (const [lon, lat, spread, count] of [
    [14, 50, 16, 130],
    [77, 22, 10, 95],
    [116, 34, 14, 100],
    [-82, 38, 15, 95],
  ] as Array<[number, number, number, number]>) {
    for (let i = 0; i < count; i++) {
      const lx = (((lon + (rand() - 0.5) * spread * 2 + 180) % 360) / 360) * w;
      const ly = ((90 - (lat + (rand() - 0.5) * spread * 1.4)) / 180) * h;
      nctx.fillStyle = rand() > 0.3 ? "rgba(255, 200, 118, 0.85)" : "rgba(255, 238, 198, 0.9)";
      nctx.beginPath();
      nctx.arc(lx, ly, 0.7 + rand() * 1.5, 0, Math.PI * 2);
      nctx.fill();
    }
  }

  const day = new THREE.CanvasTexture(dayC);
  day.colorSpace = THREE.SRGBColorSpace;
  const night = new THREE.CanvasTexture(nightC);
  night.colorSpace = THREE.SRGBColorSpace;
  const clouds = new THREE.CanvasTexture(cloudC);
  clouds.colorSpace = THREE.SRGBColorSpace;
  return { day, night, clouds };
}

/**
 * Detailed procedural aerospace bus shown instantaneously at frame 0 while the real NASA GLB streams in,
 * so the hero spacecraft is never empty or invisible.
 */
function buildProceduralSpacecraft(): THREE.Group {
  const g = new THREE.Group();

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd4a448,
    metalness: 0.72,
    roughness: 0.34,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xc2cbd6,
    metalness: 0.78,
    roughness: 0.28,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x202731,
    metalness: 0.45,
    roughness: 0.55,
  });

  // Solar panel grid texture
  const pc = document.createElement("canvas");
  pc.width = 256;
  pc.height = 128;
  const pctx = pc.getContext("2d")!;
  pctx.fillStyle = "#12243f";
  pctx.fillRect(0, 0, 256, 128);
  pctx.strokeStyle = "#3d74b0";
  pctx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    pctx.beginPath();
    pctx.moveTo(x, 0);
    pctx.lineTo(x, 128);
    pctx.stroke();
  }
  for (let y = 0; y <= 128; y += 21) {
    pctx.beginPath();
    pctx.moveTo(0, y);
    pctx.lineTo(256, y);
    pctx.stroke();
  }
  const panelTex = new THREE.CanvasTexture(pc);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  const panelMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    metalness: 0.5,
    roughness: 0.25,
    emissive: new THREE.Color(0x0c2444),
    emissiveIntensity: 0.35,
  });

  // Central octagonal MLI gold bus
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.92, 8), goldMat);
  bus.rotation.z = Math.PI / 2;
  g.add(bus);

  // Structural adapter collars
  const collarL = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.08, 16), metalMat);
  collarL.rotation.z = Math.PI / 2;
  collarL.position.x = -0.44;
  g.add(collarL);

  const collarR = collarL.clone();
  collarR.position.x = 0.44;
  g.add(collarR);

  // Optical payload baffle / instrument housing
  const optics = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.48, 0.52), darkMat);
  optics.position.set(-0.22, -0.34, 0.05);
  g.add(optics);

  const lensRing = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.08, 24), metalMat);
  lensRing.position.set(-0.22, -0.59, 0.05);
  g.add(lensRing);

  // Dual solar wing booms + segmented photovoltaic arrays
  for (const dir of [-1, 1]) {
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.46, 8), metalMat);
    boom.rotation.x = Math.PI / 2;
    boom.position.set(0.06, 0.0, dir * 0.62);
    g.add(boom);

    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.028, 1.38), panelMat);
    wing.position.set(0.06, 0.0, dir * 1.48);
    g.add(wing);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.015, 1.42), metalMat);
    frame.position.set(0.06, -0.015, dir * 1.48);
    g.add(frame);
  }

  // High-gain Ka-band parabolic dish
  const dishPts = Array.from({ length: 10 }, (_, i) => {
    const t = i / 9;
    return new THREE.Vector2(t * 0.36, t * t * 0.14);
  });
  const dish = new THREE.Mesh(new THREE.LatheGeometry(dishPts, 28), new THREE.MeshStandardMaterial({
    color: 0xe6ecf3,
    metalness: 0.35,
    roughness: 0.38,
    side: THREE.DoubleSide,
  }));
  dish.position.set(0.56, 0.28, -0.06);
  dish.rotation.z = -0.85;
  g.add(dish);

  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 0.28, 8), metalMat);
  feed.position.set(0.66, 0.38, -0.06);
  feed.rotation.z = -0.85;
  g.add(feed);

  // Subtle attitude star-tracker & S-band whip
  const whip = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.5, 8), metalMat);
  whip.position.set(0.32, 0.44, 0.22);
  g.add(whip);

  return g;
}

export function SatelliteScene({
  satellite,
  zoomDelta,
  resetSignal,
  showOrbits,
  showSignal,
  onAnchorUpdate,
  onYawUpdate,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const satRootRef = useRef<THREE.Group | null>(null);
  const activeModelRef = useRef<THREE.Object3D | null>(null);
  const orbitGroupRef = useRef<THREE.Group | null>(null);
  const beamRef = useRef<THREE.Line | null>(null);
  const loadSeqRef = useRef(0);
  const targetDistRef = useRef(5.9);
  const yawRef = useRef(-0.62);
  const pitchRef = useRef(0.24);
  const onAnchorRef = useRef(onAnchorUpdate);
  const onYawRef = useRef(onYawUpdate);
  const [webglError, setWebglError] = useState(false);

  onAnchorRef.current = onAnchorUpdate;
  onYawRef.current = onYawUpdate;

  useEffect(() => {
    targetDistRef.current = Math.max(3.0, Math.min(7.4, targetDistRef.current - zoomDelta * 0.55));
  }, [zoomDelta]);

  useEffect(() => {
    if (resetSignal > 0) {
      targetDistRef.current = 5.9;
      yawRef.current = -0.62;
      pitchRef.current = 0.24;
    }
  }, [resetSignal]);

  useEffect(() => {
    if (orbitGroupRef.current) orbitGroupRef.current.visible = showOrbits;
  }, [showOrbits]);

  useEffect(() => {
    if (beamRef.current) beamRef.current.visible = showSignal;
  }, [showSignal]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      setWebglError(true);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.8);
    renderer.setPixelRatio(dpr);
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050609);

    const camera = new THREE.PerspectiveCamera(38, host.clientWidth / Math.max(host.clientHeight, 1), 0.08, 120);
    camera.position.set(0, 0.45, 5.9);

    // Rich 4-source aerospace lighting (zero PMREM SwiftShader flakiness!)
    const hemi = new THREE.HemisphereLight(0xaad8ff, 0x1e4a7d, 0.95);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5e2, 3.6);
    sun.position.set(6.0, 4.8, 5.2);
    scene.add(sun);

    const earthshine = new THREE.DirectionalLight(0x63b8ff, 1.65);
    earthshine.position.set(-1.5, -5.5, 3.2);
    scene.add(earthshine);

    const rim = new THREE.DirectionalLight(0xe0f0ff, 1.25);
    rim.position.set(-5.0, 2.8, -4.0);
    scene.add(rim);

    // Starfield
    const starCount = 1300;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 34 + Math.random() * 42;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph);
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xd9e8fb, size: 0.085, transparent: true, opacity: 0.72 })));

    // Curved Earth horizon angled to show deep blue oceans & coastlines (NO pole pinch!)
    const EARTH_R = 7.2;
    const earthGroup = new THREE.Group();
    earthGroup.position.set(0.15, -7.85, -3.5);
    earthGroup.rotation.x = -0.52;
    earthGroup.rotation.y = -2.15;
    earthGroup.rotation.z = 0.14;
    scene.add(earthGroup);

    const { day, night, clouds } = buildCanvasEarthTextures();
    const earthMat = new THREE.MeshStandardMaterial({
      map: day,
      emissiveMap: night,
      emissive: new THREE.Color(0xffbd72),
      emissiveIntensity: 0.28,
      roughness: 0.76,
      metalness: 0.05,
    });
    earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 96, 96), earthMat));

    const cloudMesh = new THREE.Mesh(
      new THREE.SphereGeometry(EARTH_R * 1.005, 72, 72),
      new THREE.MeshStandardMaterial({
        map: clouds,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        roughness: 0.9,
      })
    );
    earthGroup.add(cloudMesh);

    // Upgrade to NASA Blue Marble + Night lights when reachable
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin("anonymous");
    texLoader.load(
      "https://unpkg.com/three-globe@2.31.1/example/img/earth-blue-marble.jpg",
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        earthMat.map = t;
        earthMat.needsUpdate = true;
      },
      undefined,
      () => {}
    );
    texLoader.load(
      "https://unpkg.com/three-globe@2.31.1/example/img/earth-night.jpg",
      (t) => {
        t.colorSpace = THREE.SRGBColorSpace;
        earthMat.emissiveMap = t;
        earthMat.emissiveIntensity = 0.26;
        earthMat.needsUpdate = true;
      },
      undefined,
      () => {}
    );

    // Soft photographic outer-edge Rayleigh atmosphere glow
    const atmosMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x5ab2ff) } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float inward = clamp(-dot(vNormal, vViewDir), 0.0, 1.0);
          float alpha = pow(inward, 4.9) * 0.9;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.072, 72, 72), atmosMat));

    // Inner bright horizon haze
    const limbMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x88d4ff) } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewDir = normalize(-mv.xyz);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float fres = pow(clamp(1.0 - max(dot(vNormal, vViewDir), 0.0), 0.0, 1.0), 3.6);
          gl_FragColor = vec4(uColor, fres * 0.56);
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      transparent: true,
      depthWrite: false,
    });
    earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.003, 72, 72), limbMat));

    // Subtle orbital arcs hugging Earth limb
    const orbitGroup = new THREE.Group();
    for (const [rad, rx, rz, col, op] of [
      [EARTH_R + 1.05, 0.24, -0.1, 0xb7f34b, 0.4],
      [EARTH_R + 1.45, 0.34, 0.25, 0x72b7ff, 0.24],
    ] as Array<[number, number, number, number, number]>) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 160; i++) {
        const a = (i / 160) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * rad, 0, Math.sin(a) * rad));
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op })
      );
      line.rotation.x = rx;
      line.rotation.z = rz;
      orbitGroup.add(line);
    }
    earthGroup.add(orbitGroup);
    orbitGroupRef.current = orbitGroup;

    // Hero spacecraft root (instant detailed procedural bus until real NASA GLB decodes!)
    const satRoot = new THREE.Group();
    satRoot.position.set(-0.18, 0.48, 0.15);
    scene.add(satRoot);
    satRootRef.current = satRoot;

    const proc = buildProceduralSpacecraft();
    proc.scale.setScalar(0.76);
    satRoot.add(proc);
    activeModelRef.current = proc;

    // Nadir RF/downlink line
    const beamGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.18, 0.28, 0.15),
      new THREE.Vector3(0.22, -1.65, -0.65),
    ]);
    const beamLine = new THREE.Line(
      beamGeo,
      new THREE.LineDashedMaterial({ color: 0xb7f34b, dashSize: 0.12, gapSize: 0.08, transparent: true, opacity: 0.52 })
    );
    beamLine.computeLineDistances();
    scene.add(beamLine);
    beamRef.current = beamLine;

    // Trigger real NASA GLB load with offline DRACOLoader
    const seq = ++loadSeqRef.current;
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath("/draco/");
    const loader = new GLTFLoader();
    loader.setDRACOLoader(dracoLoader);
    loader.load(
      satellite.modelFile,
      (gltf) => {
        if (seq !== loadSeqRef.current || satRootRef.current !== satRoot) return;
        const model = gltf.scene;
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
        const scale = 2.65 / maxDim;
        model.scale.setScalar(scale);
        model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
        model.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            obj.frustumCulled = false;
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) {
              if (m instanceof THREE.MeshStandardMaterial) {
                m.side = THREE.DoubleSide;
                if (m.metalness > 0.7) m.metalness = 0.52;
                if (m.roughness < 0.22) m.roughness = 0.28;
              }
            }
          }
        });
        if (activeModelRef.current) satRoot.remove(activeModelRef.current);
        satRoot.add(model);
        activeModelRef.current = model;
      },
      undefined,
      (err) => {
        console.warn("NASA GLB load failed, keeping procedural bus:", err);
      }
    );

    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    const onDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yawRef.current -= dx * 0.006;
      pitchRef.current = Math.max(-0.55, Math.min(0.65, pitchRef.current - dy * 0.005));
    };
    const onUp = () => {
      dragging = false;
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);

    const onResize = () => {
      if (!host) return;
      camera.aspect = host.clientWidth / Math.max(host.clientHeight, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(host);

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const anchorLocal = new THREE.Vector3(0.95, 0.22, 0.25);
    const proj = new THREE.Vector3();
    let curDist = targetDistRef.current;
    let lastCompassEmit = 0;
    let raf = 0;
    const t0 = performance.now();

    const animate = (now: number) => {
      raf = requestAnimationFrame(animate);
      const t = (now - t0) / 1000;

      earthGroup.rotation.y = -2.15 + (reduced ? 0 : t * 0.01);
      cloudMesh.rotation.y = reduced ? 0 : t * 0.016;
      if (!reduced) {
        satRoot.rotation.y = yawRef.current + Math.sin(t * 0.25) * 0.055;
        satRoot.rotation.x = pitchRef.current + Math.cos(t * 0.22) * 0.028;
        satRoot.position.y = 0.52 + Math.sin(t * 0.5) * 0.04;
      } else {
        satRoot.rotation.y = yawRef.current;
        satRoot.rotation.x = pitchRef.current;
      }

      curDist += (targetDistRef.current - curDist) * 0.08;
      camera.position.set(0, 0.5, curDist);
      camera.lookAt(0.04, 0.2, 0);

      renderer.render(scene, camera);

      proj.copy(anchorLocal);
      satRoot.localToWorld(proj);
      proj.project(camera);
      const w = host.clientWidth;
      const h = host.clientHeight;
      onAnchorRef.current({
        x: (proj.x * 0.5 + 0.5) * w,
        y: (-proj.y * 0.5 + 0.5) * h,
        visible: proj.z < 1 && proj.x > -1 && proj.x < 1 && proj.y > -1 && proj.y < 1,
      });

      if (now - lastCompassEmit > 90) {
        lastCompassEmit = now;
        onYawRef.current(((satRoot.rotation.y * 180) / Math.PI + 360) % 360);
      }
    };
    raf = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      dracoLoader.dispose();
      renderer.dispose();
      if (satRootRef.current === satRoot) satRootRef.current = null;
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
    };
    // Re-init cleanly when switching spacecraft GLB file
  }, [satellite.modelFile]);

  if (webglError) {
    return (
      <div className="absolute inset-0 flex items-center justify-center bg-[#050609] text-xs text-[#A0A7B1]">
        WebGL unavailable — simulated spacecraft canvas fallback active.
      </div>
    );
  }

  return <div ref={hostRef} className="absolute inset-0 cursor-grab active:cursor-grabbing" />;
}
