"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { LANDING_FEATURED_MODELS } from "@/data/model-registry/satellites";
import { buildProceduralDebrisField } from "@/lib/three/debris-geometry";

interface Props {
  scrollProgressRef: React.MutableRefObject<number>;
  reducedMotion?: boolean;
}

const EARTH_R = 1.95;

// Real Indian ground station coordinates from CodeRed_Doomsday/outputs/demo/meta.json
const STATIONS = [
  { name: "RADAR-EAST", kind: "radar", lat: 13.72, lon: 80.23, color: 0x50dc78 },
  { name: "RADAR-NORTH", kind: "radar", lat: 28.6, lon: 77.2, color: 0x50dc78 },
  { name: "OPTICAL-HANLE", kind: "optical", lat: 32.78, lon: 78.96, color: 0xc878ff },
  { name: "OPTICAL-ABU", kind: "optical", lat: 24.65, lon: 72.78, color: 0xc878ff },
  { name: "LIDAR-SOUTH", kind: "lidar", lat: 13.03, lon: 77.57, color: 0x69d8ea },
  { name: "LIDAR-NORTH", kind: "lidar", lat: 32.78, lon: 78.96, color: 0x69d8ea },
];

function latLonToVec3(latDeg: number, lonDeg: number, r: number): THREE.Vector3 {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -r * Math.sin(phi) * Math.cos(theta),
    r * Math.cos(phi),
    r * Math.sin(phi) * Math.sin(theta)
  );
}

/**
 * Generates a rich aerospace-grade fallback Earth texture (deep oceans, bathymetry, stylized continents,
 * subtle city-light specks around populated latitudes) so the hero never shows an empty sphere offline.
 */
function buildFallbackEarthTextures(): { day: THREE.CanvasTexture; night: THREE.CanvasTexture } {
  const w = 1024;
  const h = 512;
  const dayC = document.createElement("canvas");
  dayC.width = w;
  dayC.height = h;
  const ctx = dayC.getContext("2d")!;

  const ocean = ctx.createLinearGradient(0, 0, 0, h);
  ocean.addColorStop(0, "#102845");
  ocean.addColorStop(0.15, "#0d2e52");
  ocean.addColorStop(0.5, "#09213c");
  ocean.addColorStop(0.85, "#0c2b4e");
  ocean.addColorStop(1, "#142c44");
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, w, h);

  // Subtle continental mass silhouettes (approximated equirectangular coordinates)
  const continents: Array<[number, number, number, number, string]> = [
    // [lon, lat, rxDeg, ryDeg, color]
    [79, 21, 14, 15, "#234a3c"], // India
    [95, 42, 42, 22, "#24473c"], // Eurasia
    [20, 48, 22, 12, "#285042"], // Europe
    [22, 6, 20, 26, "#2c4d3b"], // Africa
    [134, -25, 19, 13, "#3b4f3a"], // Australia
    [-102, 46, 32, 18, "#254a3e"], // N America
    [-60, -18, 16, 24, "#244b3c"], // S America
    [-42, 72, 18, 9, "#6d859c"], // Greenland
    [0, -82, 180, 10, "#9ab2c8"], // Antarctica
  ];
  for (const [lon, lat, rx, ry, col] of continents) {
    const cx = ((lon + 180) / 360) * w;
    const cy = ((90 - lat) / 180) * h;
    ctx.save();
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.ellipse(cx, cy, (rx / 360) * w, (ry / 180) * h, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Night city lights canvas
  const nightC = document.createElement("canvas");
  nightC.width = w;
  nightC.height = h;
  const nctx = nightC.getContext("2d")!;
  nctx.fillStyle = "#000000";
  nctx.fillRect(0, 0, w, h);
  const clusters: Array<[number, number, number, number]> = [
    [77.2, 28.6, 8, 90], // Northern India
    [77.6, 13.0, 6, 70], // Southern India
    [72.8, 19.0, 5, 50], // West India
    [10, 49, 18, 120], // Europe
    [116, 35, 16, 110], // East Asia
    [-82, 38, 18, 100], // US East
    [-118, 35, 10, 60], // US West
    [52, 26, 8, 45], // Gulf
  ];
  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (const [lon, lat, spread, count] of clusters) {
    for (let i = 0; i < count; i++) {
      const lx = (((lon + (rand() - 0.5) * spread * 2 + 180) % 360) / 360) * w;
      const ly = ((90 - (lat + (rand() - 0.5) * spread * 1.4)) / 180) * h;
      const r = 0.6 + rand() * 1.7;
      nctx.fillStyle = rand() > 0.35 ? "rgba(255, 198, 112, 0.85)" : "rgba(255, 232, 185, 0.9)";
      nctx.beginPath();
      nctx.arc(lx, ly, r, 0, Math.PI * 2);
      nctx.fill();
    }
  }

  const day = new THREE.CanvasTexture(dayC);
  day.colorSpace = THREE.SRGBColorSpace;
  const night = new THREE.CanvasTexture(nightC);
  night.colorSpace = THREE.SRGBColorSpace;
  return { day, night };
}

function makeOrbitRing(radius: number, incDeg: number, raanDeg: number, color: number, opacity: number): THREE.Line {
  const pts: THREE.Vector3[] = [];
  const segs = 128;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  const line = new THREE.Line(geo, mat);
  line.rotation.x = (incDeg * Math.PI) / 180;
  line.rotation.y = (raanDeg * Math.PI) / 180;
  return line;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function OrbitalScene({ scrollProgressRef, reducedMotion = false }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070b);

    // Procedural orbital IBL environment so gold MLI foil, copper solar wings & metallic hulls gleam richly
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x081326);
    const envSun = new THREE.Mesh(
      new THREE.SphereGeometry(2.2, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffdf9e })
    );
    envSun.position.set(8, 5, 6);
    envScene.add(envSun);
    const envEarthBounce = new THREE.Mesh(
      new THREE.SphereGeometry(12, 16, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5),
      new THREE.MeshBasicMaterial({ color: 0x1e66bd, side: THREE.BackSide })
    );
    envScene.add(envEarthBounce);
    const envRim = new THREE.Mesh(
      new THREE.SphereGeometry(2.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x56c6ff })
    );
    envRim.position.set(-7, 2, -6);
    envScene.add(envRim);
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, container.clientWidth / container.clientHeight, 0.08, 120);
    camera.position.set(0, 0.55, 6.2);

    // Lighting — warm key sun + camera-side soft fill (eliminates black silhouettes) + sapphire rim
    const sun = new THREE.DirectionalLight(0xffe9c2, 2.85);
    sun.position.set(7.0, 3.4, 6.2);
    scene.add(sun);

    const frontFill = new THREE.DirectionalLight(0xd9ecff, 1.05);
    frontFill.position.set(-2.2, 1.2, 7.5);
    scene.add(frontFill);

    const rimLight = new THREE.DirectionalLight(0x4fc8ff, 1.1);
    rimLight.position.set(-6, 1.6, -4.5);
    scene.add(rimLight);

    const ambient = new THREE.AmbientLight(0x1f3148, 0.36);
    scene.add(ambient);
    const hemi = new THREE.HemisphereLight(0x9bd2ff, 0x1a4b8c, 0.42);
    scene.add(hemi);

    // Deep starfield
    const starCount = 1400;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 28 + Math.random() * 44;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph);
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xcfe2f5, size: 0.075, transparent: true, opacity: 0.72 })
    );
    scene.add(stars);

    // Earth group (rotated so India sits prominently in the hero view)
    const earthGroup = new THREE.Group();
    earthGroup.rotation.y = -Math.PI * 0.94; // India ~78E facing camera
    earthGroup.rotation.x = 0.24;
    scene.add(earthGroup);

    const { day: fallbackDay, night: fallbackNight } = buildFallbackEarthTextures();
    const earthMat = new THREE.MeshStandardMaterial({
      map: fallbackDay,
      emissiveMap: fallbackNight,
      emissive: new THREE.Color(0xffb868),
      emissiveIntensity: 0.65,
      roughness: 0.68,
      metalness: 0.08,
    });
    const earthMesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 72, 72), earthMat);
    earthGroup.add(earthMesh);

    // Upgrade to high-res Earth textures if reachable (fails silently to crisp canvas fallback offline)
    const texLoader = new THREE.TextureLoader();
    texLoader.setCrossOrigin("anonymous");
    texLoader.load(
      "https://unpkg.com/three-globe@2.31.1/example/img/earth-blue-marble.jpg",
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        earthMat.map = tex;
        earthMat.needsUpdate = true;
      },
      undefined,
      () => {}
    );
    texLoader.load(
      "https://unpkg.com/three-globe@2.31.1/example/img/earth-night.jpg",
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        earthMat.emissiveMap = tex;
        earthMat.emissiveIntensity = 0.35;
        earthMat.needsUpdate = true;
      },
      undefined,
      () => {}
    );

    // Soft photographic outer-edge Rayleigh atmosphere (ZERO hard donut ring!)
    // On a BackSide sphere, vNormal points inward; -dot(vNormal, viewDir) is 0.0 at the outer limb
    // and peaks near Earth's horizon, so pow() fades invisibly to 0 at the outer silhouette.
    const atmosMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x63b8ff) },
      },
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
          float alpha = pow(inward, 5.2) * 0.85;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    const atmos = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.18, 64, 64), atmosMat);
    earthGroup.add(atmos);

    // Subtle crisp inner horizon haze on FrontSide
    const limbMat = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x7fd4ff) } },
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
          float fres = pow(clamp(1.0 - max(dot(vNormal, vViewDir), 0.0), 0.0, 1.0), 4.0);
          gl_FragColor = vec4(uColor, fres * 0.48);
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      transparent: true,
      depthWrite: false,
    });
    earthGroup.add(new THREE.Mesh(new THREE.SphereGeometry(EARTH_R * 1.004, 64, 64), limbMat));

    // Orbital shell rings
    const orbitsGroup = new THREE.Group();
    const orbitSpecs: Array<[number, number, number, number, number]> = [
      [2.32, 97.4, 20, 0x69d8ea, 0.32],
      [2.44, 53.0, 110, 0x93a2b1, 0.24],
      [2.56, 78.0, 210, 0xc8f36b, 0.34],
      [2.72, 28.5, 65, 0x69d8ea, 0.2],
      [2.85, 86.0, 155, 0x93a2b1, 0.18],
    ];
    orbitSpecs.forEach(([r, inc, raan, col, op]) => orbitsGroup.add(makeOrbitRing(r, inc, raan, col, op)));
    scene.add(orbitsGroup);

    // Real NASA GLB satellite fleet (auto-normalized via Box3)
    const fleetGroup = new THREE.Group();
    scene.add(fleetGroup);
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath("/draco/");
    const gltfLoader = new GLTFLoader();
    gltfLoader.setDRACOLoader(dracoLoader);
    interface FleetItem {
      pivot: THREE.Group;
      mesh: THREE.Object3D;
      u: THREE.Vector3;
      v: THREE.Vector3;
      radius: number;
      speed: number;
    }
    const fleet: FleetItem[] = [];
    // Exact orthonormal orbital bases so t=0 places ISS & vibrant spacecraft cleanly along Earth's dark-space limb
    const makeOrbitBasis = (start: [number, number, number], tangentHint: [number, number, number]) => {
      const u = new THREE.Vector3(...start).normalize();
      const hint = new THREE.Vector3(...tangentHint);
      const v = hint.addScaledVector(u, -hint.dot(u)).normalize();
      return { u, v, radius: new THREE.Vector3(...start).length() };
    };
    const fleetConfigs = [
      // ISS — iconic upper-right against deep space & glowing blue limb
      { ...makeOrbitBasis([2.05, 1.25, 0.85], [0.4, -0.25, -0.9]), speed: 0.06, rot: [0.38, -0.45, -0.22] as [number, number, number] },
      // Sentinel-6 — vivid orange foil + gold trim, right foreground limb
      { ...makeOrbitBasis([2.5, -0.15, 0.72], [-0.15, 0.9, -0.35]), speed: 0.11, rot: [0.25, 0.85, 0.18] as [number, number, number] },
      // ICESat-2 — gleaming gold + amber, top horizon
      { ...makeOrbitBasis([0.28, 2.08, 0.92], [1.0, -0.1, -0.25]), speed: -0.09, rot: [0.18, 0.45, -0.1] as [number, number, number] },
      // CALIPSO — electric cobalt-violet wings, upper-left space
      { ...makeOrbitBasis([-0.92, 1.88, 1.05], [0.9, 0.35, -0.25]), speed: 0.1, rot: [0.42, 0.55, 0.2] as [number, number, number] },
      // TRMM — burnt-orange microwave body, lower-right limb
      { ...makeOrbitBasis([1.68, -1.52, 0.95], [0.7, 0.6, -0.4]), speed: 0.085, rot: [-0.25, 0.95, 0.12] as [number, number, number] },
      // GPM Core — gold + deep sapphire solar, mid-lower right rim
      { ...makeOrbitBasis([-0.05, -2.02, 1.08], [1.0, 0.12, -0.3]), speed: 0.105, rot: [0.32, 0.3, -0.25] as [number, number, number] },
    ];

    const hslTmp = { h: 0, s: 0, l: 0 };
    LANDING_FEATURED_MODELS.slice(0, 6).forEach((spec, idx) => {
      gltfLoader.load(
        spec.file,
        (gltf) => {
          const obj = gltf.scene;
          const box = new THREE.Box3().setFromObject(obj);
          const size = new THREE.Vector3();
          const center = new THREE.Vector3();
          box.getSize(size);
          box.getCenter(center);
          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const s = spec.targetScale / maxDim;
          obj.scale.setScalar(s);
          obj.position.sub(center.multiplyScalar(s));
          obj.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              for (const m of mats) {
                if (m instanceof THREE.MeshStandardMaterial) {
                  const name = (m.name || "").toLowerCase();
                  m.side = THREE.DoubleSide;
                  m.transparent = false;
                  m.opacity = 1.0;

                  if (spec.id === "iss") {
                    m.envMapIntensity = 0.85;
                    if (name.includes("shiny_panel") || name.includes("panel")) {
                      // Iconic NASA copper-gold Kapton solar array wings
                      m.color.setHex(0xe89b32);
                      m.metalness = 0.58;
                      m.roughness = 0.28;
                      m.emissive.setHex(0x6b3a06);
                      m.emissiveIntensity = 0.32;
                    } else if (name === "white" || name.includes("white") || name.includes("foil_silver")) {
                      m.color.setHex(0xeaf2ff);
                      m.metalness = 0.2;
                      m.roughness = 0.38;
                    } else if (name.includes("olive") || name.includes("base_metal")) {
                      m.color.setHex(0xc8a96e);
                      m.metalness = 0.62;
                      m.roughness = 0.34;
                    }
                  } else {
                    m.envMapIntensity = m.metalness > 0.4 ? 1.15 : 0.72;
                    const isSolar = name.includes("solar") || name.includes("array") || name.includes("wing");
                    const isGold = name.includes("gold") || name.includes("foil") || name.includes("orange") || name.includes("bronze") || name.includes("microwave");
                    if (isGold) {
                      m.color.getHSL(hslTmp);
                      m.color.setHSL(hslTmp.h, Math.max(0.72, Math.min(0.96, hslTmp.s * 1.35)), Math.max(0.46, Math.min(0.62, hslTmp.l)));
                      m.metalness = 0.68;
                      m.roughness = 0.28;
                      m.emissive.copy(m.color);
                      m.emissiveIntensity = 0.16;
                    } else if (isSolar && !name.includes("trim")) {
                      m.color.getHSL(hslTmp);
                      m.color.setHSL(Math.max(0.58, Math.min(0.72, hslTmp.h || 0.63)), Math.max(0.72, Math.min(0.95, hslTmp.s * 1.35)), Math.max(0.32, Math.min(0.48, hslTmp.l)));
                      m.metalness = 0.48;
                      m.roughness = 0.26;
                      m.emissive.setHex(0x0d3278);
                      m.emissiveIntensity = 0.28;
                    } else if (!m.map) {
                      m.color.getHSL(hslTmp);
                      if (hslTmp.s > 0.08) {
                        m.color.setHSL(hslTmp.h, Math.min(0.95, hslTmp.s * 1.35 + 0.08), Math.max(0.28, Math.min(0.66, hslTmp.l)));
                      }
                    }
                  }
                }
              }
            }
          });

          const pivot = new THREE.Group();
          pivot.add(obj);
          const cfg = fleetConfigs[idx % fleetConfigs.length];
          obj.rotation.set(...cfg.rot);
          fleetGroup.add(pivot);
          fleet.push({ pivot, mesh: obj, u: cfg.u, v: cfg.v, radius: cfg.radius, speed: cfg.speed });
        },
        undefined,
        () => {}
      );
    });

    // Procedural orbital debris + separately classified natural micrometeoroids
    const debris = buildProceduralDebrisField(2.42);
    scene.add(debris.group);

    // Collision encounter pair + 3-sigma covariance ellipsoid
    const encounterGroup = new THREE.Group();
    const encPos = new THREE.Vector3(1.12, 1.18, 1.96);
    encounterGroup.position.copy(encPos);
    const covMat = new THREE.MeshBasicMaterial({
      color: 0xff626a,
      wireframe: true,
      transparent: true,
      opacity: 0.0,
    });
    const covEllipsoid = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), covMat);
    covEllipsoid.scale.set(1.65, 0.65, 0.8);
    encounterGroup.add(covEllipsoid);

    const hbrMat = new THREE.MeshBasicMaterial({ color: 0xff626a, transparent: true, opacity: 0 });
    const hbrDot = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 16), hbrMat);
    encounterGroup.add(hbrDot);

    const satAMat = new THREE.LineBasicMaterial({ color: 0xc8f36b, transparent: true, opacity: 0 });
    const satBMat = new THREE.LineBasicMaterial({ color: 0xff626a, transparent: true, opacity: 0 });
    const lineA = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.9, -0.35, -0.45),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.9, 0.35, 0.45),
      ]),
      satAMat
    );
    const lineB = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.8, 0.42, -0.2),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.8, -0.42, 0.2),
      ]),
      satBMat
    );
    encounterGroup.add(lineA, lineB);
    scene.add(encounterGroup);

    // Indian ground station markers + sensor beams attached to Earth rotation frame
    const sensorGroup = new THREE.Group();
    const beamMats: THREE.Material[] = [];
    let lidarBeamMat: THREE.LineBasicMaterial | null = null;
    for (const st of STATIONS) {
      const p = latLonToVec3(st.lat, st.lon, EARTH_R + 0.012);
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.032, 12, 12),
        new THREE.MeshBasicMaterial({ color: st.color })
      );
      marker.position.copy(p);
      sensorGroup.add(marker);

      const dir = p.clone().normalize();
      const end = p.clone().addScaledVector(dir, st.kind === "lidar" ? 1.1 : 0.72);
      const mat = new THREE.LineBasicMaterial({ color: st.color, transparent: true, opacity: 0 });
      beamMats.push(mat);
      if (st.name === "LIDAR-NORTH") lidarBeamMat = mat;
      sensorGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([p, end]), mat));
    }
    earthGroup.add(sensorGroup);

    // Resize listener
    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    // Animation loop — coordinated with scrollProgressRef (0..1)
    let raf = 0;
    const clock = new THREE.Clock();
    const targetCamPos = new THREE.Vector3();
    const targetLook = new THREE.Vector3();
    const currentLook = new THREE.Vector3(0, 0, 0);

    const animate = () => {
      raf = requestAnimationFrame(animate);
      const elapsed = reducedMotion ? 0 : clock.getElapsedTime();
      const p = reducedMotion ? 0 : Math.max(0, Math.min(1, scrollProgressRef.current));

      // Gentle Earth drift + scroll rotation
      earthGroup.rotation.y = -Math.PI * 0.94 + elapsed * 0.025 + p * 0.55;
      stars.rotation.y = elapsed * 0.004;

      // Update fleet satellites smoothly along orthonormal tilted orbital arcs
      for (const f of fleet) {
        const a = elapsed * f.speed;
        const ca = Math.cos(a) * f.radius;
        const sa = Math.sin(a) * f.radius;
        f.pivot.position.set(
          f.u.x * ca + f.v.x * sa,
          f.u.y * ca + f.v.y * sa,
          f.u.z * ca + f.v.z * sa
        );
        f.mesh.rotation.y += reducedMotion ? 0 : 0.005;
      }

      // Fade in debris field & fleet smoothly by scroll act (clean hero, rich debris act)
      const orbitFade = 0.28 + smoothstep(0.05, 0.22, p) * 0.72;
      orbitsGroup.children.forEach((c, idx) => {
        const m = (c as THREE.Line).material as THREE.LineBasicMaterial;
        m.opacity = orbitSpecs[idx][4] * orbitFade;
      });
      debris.group.visible = p > 0.14 && p < 0.74;
      if (debris.group.visible) debris.update(elapsed);
      sensorGroup.visible = p > 0.44 && p < 0.88;

      // Collision encounter act STRICTLY during Section 04-05 (0.40 -> 0.64), NOT during Debris!
      const encVis = smoothstep(0.39, 0.46, p) * (1 - smoothstep(0.63, 0.70, p));
      covMat.opacity = encVis * 0.52;
      hbrMat.opacity = encVis * 0.95;
      satAMat.opacity = encVis * 0.9;
      satBMat.opacity = encVis * 0.9;

      // Sensor beams act (0.48 -> 0.82)
      const sensVis = smoothstep(0.47, 0.54, p) * (1 - smoothstep(0.80, 0.88, p));
      for (const m of beamMats) {
        (m as THREE.LineBasicMaterial).opacity = sensVis * 0.62;
      }
      // LiDAR retasking pulse shrinks uncertainty ellipsoid visually
      const lidarVis = smoothstep(0.55, 0.62, p) * (1 - smoothstep(0.75, 0.82, p));
      if (lidarBeamMat) {
        lidarBeamMat.opacity = Math.max(sensVis * 0.55, lidarVis * 0.95);
      }
      const shrink = 1 - lidarVis * 0.72;
      covEllipsoid.scale.set(1.65 * shrink, 0.65 * shrink, 0.8 * shrink);

      // Camera choreography — aspect-aware scaling keeps full Earth, ISS & covariance ellipse cleanly visible
      // across phone (0.46), tablet (0.75), split-screen (1.37), laptop (1.6), desktop (1.78) & ultrawide (2.37)
      const aspect = camera.aspect || 1.6;
      const isNarrow = aspect < 0.85;
      const isSplit = aspect < 1.48;
      const aspectZoom =
        aspect < 0.6 ? 1.92 : aspect < 0.9 ? 1.42 : aspect < 1.45 ? 1.24 : aspect > 2.1 ? 0.96 : 1.0;
      const heroZ = 6.75 * aspectZoom;
      const midZ = 5.95 * aspectZoom;
      const encZ = 5.45 * aspectZoom;
      const endZ = 6.95 * aspectZoom;
      const xShift = isNarrow ? 0.0 : isSplit ? 0.55 : 1.0;

      if (p < 0.22) {
        const t = smoothstep(0, 0.22, p);
        targetCamPos.set(
          THREE.MathUtils.lerp(0.35 * xShift, 1.15 * xShift, t),
          THREE.MathUtils.lerp(0.25, 0.55, t),
          THREE.MathUtils.lerp(heroZ, midZ, t)
        );
        targetLook.set(THREE.MathUtils.lerp(-0.4 * xShift, -0.25 * xShift, t), 0, 0);
      } else if (p < 0.42) {
        const t = smoothstep(0.22, 0.42, p);
        targetCamPos.set(
          THREE.MathUtils.lerp(1.15 * xShift, 1.65 * xShift, t),
          THREE.MathUtils.lerp(0.55, 0.9, t),
          THREE.MathUtils.lerp(midZ, encZ, t)
        );
        targetLook.set(
          THREE.MathUtils.lerp(-0.25 * xShift, 0.35 * xShift, t),
          THREE.MathUtils.lerp(0, 0.2, t),
          THREE.MathUtils.lerp(0, 0.4, t)
        );
      } else if (p < 0.64) {
        const t = smoothstep(0.42, 0.64, p);
        targetCamPos.set(
          THREE.MathUtils.lerp(1.65 * xShift, -1.2 * xShift, t),
          THREE.MathUtils.lerp(0.9, 0.72, t),
          THREE.MathUtils.lerp(encZ, midZ * 0.98, t)
        );
        targetLook.set(
          THREE.MathUtils.lerp(0.35 * xShift, 0.1 * xShift, t),
          THREE.MathUtils.lerp(0.2, 0.08, t),
          THREE.MathUtils.lerp(0.4, 0.12, t)
        );
      } else {
        const t = smoothstep(0.64, 1.0, p);
        targetCamPos.set(
          THREE.MathUtils.lerp(-1.2 * xShift, 0.0, t),
          THREE.MathUtils.lerp(0.72, 0.48, t),
          THREE.MathUtils.lerp(midZ * 0.98, endZ, t)
        );
        targetLook.set(THREE.MathUtils.lerp(0.1 * xShift, 0, t), THREE.MathUtils.lerp(0.08, 0, t), 0);
      }

      camera.position.lerp(targetCamPos, 0.065);
      currentLook.lerp(targetLook, 0.065);
      camera.lookAt(currentLook);

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      debris.dispose();
      starGeo.dispose();
      earthMat.dispose();
      fallbackDay.dispose();
      fallbackNight.dispose();
      atmosMat.dispose();
      limbMat.dispose();
      envRT.dispose();
      dracoLoader.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [scrollProgressRef, reducedMotion]);

  if (webglFailed) {
    return (
      <div className="fixed inset-0 z-0 flex items-center justify-center bg-[radial-gradient(circle_at_50%_40%,#0d2542_0%,#05070b_68%)]">
        <div className="rounded border border-white/10 bg-[#0D131B]/80 px-5 py-3 text-xs text-[#93A2B1]">
          WebGL hardware acceleration is unavailable — 2-D narrative & live data remain active.
        </div>
      </div>
    );
  }

  return <div ref={containerRef} className="pointer-events-none fixed inset-0 z-0 h-screen w-screen" aria-hidden="true" />;
}
