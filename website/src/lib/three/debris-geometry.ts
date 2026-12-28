import * as THREE from "three";

export type DebrisClass =
  | "aluminum-shard"
  | "solar-fragment"
  | "structural-beam"
  | "fastener"
  | "mli-foil"
  | "micrometeoroid";

export interface DebrisClusterResult {
  group: THREE.Group;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createShardGeometry(rng: () => number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.11, 0.018, 0.075, 2, 1, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const taper = 0.55 + rng() * 0.65;
    pos.setXYZ(i, x * taper + (rng() - 0.5) * 0.02, y * (0.6 + rng() * 0.9), z * (0.6 + rng() * 0.7));
  }
  geo.computeVertexNormals();
  return geo;
}

function createSolarFragmentGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.09, -0.045);
  shape.lineTo(0.08, -0.055);
  shape.lineTo(0.1, 0.02);
  shape.lineTo(0.02, 0.06);
  shape.lineTo(-0.085, 0.04);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false });
  geo.center();
  return geo;
}

function createBeamGeometry(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(0.14, 0.014, 0.014);
}

function createFastenerGeometry(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(0.012, 0.012, 0.036, 6);
}

function createFoilGeometry(rng: () => number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.09, 0.07, 4, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, (rng() - 0.5) * 0.028);
  }
  geo.computeVertexNormals();
  return geo;
}

function createMeteoroidGeometry(rng: () => number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.032, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = 0.72 + rng() * 0.55;
    pos.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an orbital shell of distinct artificial debris + separately classified natural micrometeoroids.
 * Positions and visual scale are ILLUSTRATIVE (exaggerated for legibility in the / scroll story).
 */
function createSolarCellTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#16356b";
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "#7cb4f5";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 128; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(128, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  return tex;
}

export function buildProceduralDebrisField(
  shellRadius = 2.42,
  seed = 20261228
): DebrisClusterResult {
  const rng = mulberry32(seed);
  const group = new THREE.Group();
  group.name = "procedural-debris-field";
  const solarTex = createSolarCellTexture();

  const specs: Array<{
    cls: DebrisClass;
    count: number;
    geometry: THREE.BufferGeometry;
    material: THREE.Material;
    scaleRange: [number, number];
  }> = [
    {
      cls: "aluminum-shard",
      count: 140,
      geometry: createShardGeometry(rng),
      material: new THREE.MeshStandardMaterial({
        color: 0xc2ccd6,
        metalness: 0.88,
        roughness: 0.34,
      }),
      scaleRange: [0.24, 0.58],
    },
    {
      cls: "solar-fragment",
      count: 85,
      geometry: createSolarFragmentGeometry(),
      material: new THREE.MeshStandardMaterial({
        map: solarTex,
        color: 0x3b6cb8,
        emissive: 0x0a1c38,
        metalness: 0.72,
        roughness: 0.24,
      }),
      scaleRange: [0.26, 0.56],
    },
    {
      cls: "structural-beam",
      count: 75,
      geometry: createBeamGeometry(),
      material: new THREE.MeshStandardMaterial({
        color: 0x76828f,
        metalness: 0.82,
        roughness: 0.44,
      }),
      scaleRange: [0.24, 0.54],
    },
    {
      cls: "fastener",
      count: 120,
      geometry: createFastenerGeometry(),
      material: new THREE.MeshStandardMaterial({
        color: 0xd8e1ea,
        metalness: 0.92,
        roughness: 0.24,
      }),
      scaleRange: [0.26, 0.55],
    },
    {
      cls: "mli-foil",
      count: 65,
      geometry: createFoilGeometry(rng),
      material: new THREE.MeshStandardMaterial({
        color: 0xd5a846,
        metalness: 0.9,
        roughness: 0.28,
        side: THREE.DoubleSide,
      }),
      scaleRange: [0.24, 0.52],
    },
    {
      // Natural micrometeoroids — visually & semantically distinct from artificial debris
      cls: "micrometeoroid",
      count: 55,
      geometry: createMeteoroidGeometry(rng),
      material: new THREE.MeshStandardMaterial({
        color: 0x7f7061,
        metalness: 0.08,
        roughness: 0.92,
      }),
      scaleRange: [0.26, 0.54],
    },
  ];

  interface ParticleMeta {
    r: number;
    inc: number;
    raan: number;
    phase: number;
    speed: number;
    rot: THREE.Euler;
    rotSpeed: THREE.Vector3;
    scale: number;
  }

  const dummy = new THREE.Object3D();
  const batches: Array<{ mesh: THREE.InstancedMesh; items: ParticleMeta[] }> = [];

  for (const s of specs) {
    const mesh = new THREE.InstancedMesh(s.geometry, s.material, s.count);
    mesh.name = `debris-${s.cls}`;
    const items: ParticleMeta[] = [];
    for (let i = 0; i < s.count; i++) {
      const r = shellRadius + (rng() - 0.5) * 0.62;
      const inc = (rng() - 0.5) * Math.PI * 0.92;
      const raan = rng() * Math.PI * 2;
      const phase = rng() * Math.PI * 2;
      const speed = 0.04 + rng() * 0.055;
      const scale = s.scaleRange[0] + rng() * (s.scaleRange[1] - s.scaleRange[0]);
      const meta: ParticleMeta = {
        r,
        inc,
        raan,
        phase,
        speed,
        rot: new THREE.Euler(rng() * Math.PI, rng() * Math.PI, rng() * Math.PI),
        rotSpeed: new THREE.Vector3(
          (rng() - 0.5) * 0.9,
          (rng() - 0.5) * 0.9,
          (rng() - 0.5) * 0.9
        ),
        scale,
      };
      items.push(meta);
    }
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
    batches.push({ mesh, items });
  }

  const update = (elapsed: number) => {
    for (const batch of batches) {
      for (let i = 0; i < batch.items.length; i++) {
        const it = batch.items[i];
        const a = it.phase + elapsed * it.speed;
        const x0 = it.r * Math.cos(a);
        const z0 = it.r * Math.sin(a);
        const y = z0 * Math.sin(it.inc);
        const z1 = z0 * Math.cos(it.inc);
        const x = x0 * Math.cos(it.raan) - z1 * Math.sin(it.raan);
        const z = x0 * Math.sin(it.raan) + z1 * Math.cos(it.raan);
        dummy.position.set(x, y, z);
        dummy.rotation.set(
          it.rot.x + elapsed * it.rotSpeed.x,
          it.rot.y + elapsed * it.rotSpeed.y,
          it.rot.z + elapsed * it.rotSpeed.z
        );
        dummy.scale.setScalar(it.scale);
        dummy.updateMatrix();
        batch.mesh.setMatrixAt(i, dummy.matrix);
      }
      batch.mesh.instanceMatrix.needsUpdate = true;
    }
  };

  update(0);

  const dispose = () => {
    solarTex.dispose();
    for (const s of specs) {
      s.geometry.dispose();
      s.material.dispose();
    }
  };

  return { group, update, dispose };
}
