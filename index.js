import * as THREE from 'three';
import { createNoise4D } from 'simplex-noise';

// ── Constants ─────────────────────────────────────────────────────────────────
const N             = 15000;     // particle count
const NOISE_SPEED   = 0.00010;   // noise field evolution rate
const NOISE_STR     = 0.10;      // tiny trembling — keeps shape readable
const ORBIT_RADIUS  = 2.0;       // camera orbit circle radius
const ORBIT_SPEED   = 0.00016;   // radians / ms
const PARALLAX      = 1.3;       // mouse-to-camera offset scale
const CAM_LERP      = 0.040;     // camera smoothing factor
const INFLUENCE_R   = 2.6;       // hover repulsion radius (world units)
const REPULSION_F   = 0.090;     // hover repulsion force
const OFFSET_DECAY  = 0.918;     // spring-back per frame (< 1)
const MORPH_MS      = 2500;      // shape transition duration
const AUTO_CYCLE_MS = 12000;     // auto-advance interval

const SHAPE_NAMES = ['HOPF FIBRATION', 'KLEIN BOTTLE', 'TREFOIL KNOT'];

// ── Color palette — white dominant, small neon accents ────────────────────────
const PALETTE = [
  new THREE.Color(0xffffff),
  new THREE.Color(0xffffff),
  new THREE.Color(0xffffff),
  new THREE.Color(0xffffff),
  new THREE.Color(0xd4e8ff),  // cool blue-white
  new THREE.Color(0xffe0ee),  // pale rose
  new THREE.Color(0xff6eb4),  // neon pink  (~12% of particles)
  new THREE.Color(0x80ccff),  // soft cyan  (~12% of particles)
];

// ── Shape generators ──────────────────────────────────────────────────────────
// Each returns a Float32Array of length N*3 (packed xyz).

function generateHopf(count) {
  const pts  = [];
  const PHI  = (1 + Math.sqrt(5)) / 2;   // golden ratio
  const FIBERS = 130;
  const PTS    = Math.floor(count / FIBERS);
  const S      = 2.5;  // stereographic scale

  for (let f = 0; f < FIBERS; f++) {
    // Fibonacci sphere — uniform base points on S²
    const bz = 1 - 2 * (f + 0.5) / FIBERS;
    const r  = Math.sqrt(Math.max(0, 1 - bz * bz));
    const th = 2 * Math.PI * f / PHI;
    const bx = Math.cos(th) * r;
    const by = Math.sin(th) * r;

    // Spinor decomposition of base point
    const z1 = Math.sqrt(Math.max(0, (1 + bz) / 2));
    if (z1 < 0.04) continue;       // skip near south pole (singularity)
    const z2r = bx / (2 * z1);
    const z2i = by / (2 * z1);

    for (let p = 0; p < PTS; p++) {
      const t    = (2 * Math.PI * p) / PTS;
      const cosT = Math.cos(t), sinT = Math.sin(t);

      // Point on the Hopf fiber in S³
      const q1 = z1  * cosT;
      const q2 = z1  * sinT;
      const q3 = z2r * cosT - z2i * sinT;
      const q4 = z2r * sinT + z2i * cosT;

      // Stereographic projection from north pole (0,0,0,1) → R³
      const d = 1 - q4;
      if (d < 0.06) continue;      // avoid singularity

      const x = (q1 / d) * S;
      const y = (q2 / d) * S;
      const z = (q3 / d) * S;

      if (x*x + y*y + z*z > 81) continue;   // clip r > 9

      pts.push(x, y, z);
    }
  }

  // Pad by jittering existing points so count is exact
  const base = pts.length;
  while (pts.length < count * 3) {
    const i = Math.floor(Math.random() * (base / 3));
    pts.push(
      pts[i*3]   + (Math.random() - 0.5) * 0.22,
      pts[i*3+1] + (Math.random() - 0.5) * 0.22,
      pts[i*3+2] + (Math.random() - 0.5) * 0.22
    );
  }
  return new Float32Array(pts.slice(0, count * 3));
}

function generateKlein(count) {
  const pts = [];
  const M   = Math.ceil(Math.sqrt(count * 1.5));
  const A   = 2;   // outer radius — classic figure-8 Klein bottle

  for (let ui = 0; ui < M; ui++) {
    for (let vi = 0; vi < M; vi++) {
      if (pts.length >= count * 3) break;
      const u = 2 * Math.PI * ui / M;
      const v = 2 * Math.PI * vi / M;

      // Figure-8 immersion: x,y ∈ [-4,4], z ∈ [-2,2] at A=2
      const cs = A + Math.cos(u/2)*Math.sin(v) - Math.sin(u/2)*Math.sin(2*v);
      pts.push(
        cs * Math.cos(u)                                              * 0.72,
        cs * Math.sin(u)                                              * 0.72,
        (Math.sin(u/2) * Math.sin(v) + Math.cos(u/2) * Math.sin(2*v)) * 0.90
      );
    }
  }

  const base = pts.length;
  while (pts.length < count * 3) {
    const i = Math.floor(Math.random() * (base / 3));
    pts.push(
      pts[i*3]   + (Math.random() - 0.5) * 0.18,
      pts[i*3+1] + (Math.random() - 0.5) * 0.18,
      pts[i*3+2] + (Math.random() - 0.5) * 0.18
    );
  }
  return new Float32Array(pts.slice(0, count * 3));
}

function generateTrefoil(count) {
  const pts = [];
  const NC  = 500;           // curve segments
  const PPC = Math.ceil(count / NC);  // points per segment
  const DT  = (2 * Math.PI) / NC;
  const TR  = 0.42;          // tube radius
  const SC  = 1.75;          // world scale

  for (let i = 0; i < NC && pts.length < count * 3; i++) {
    const t  = 2 * Math.PI * i / NC;
    const r  = 2 + Math.cos(3 * t);
    const cx = r * Math.cos(2 * t);
    const cy = r * Math.sin(2 * t);
    const cz = Math.sin(3 * t);

    // Tangent via forward finite difference
    const t2  = t + DT;
    const r2  = 2 + Math.cos(3 * t2);
    const cx2 = r2 * Math.cos(2 * t2);
    const cy2 = r2 * Math.sin(2 * t2);
    const cz2 = Math.sin(3 * t2);

    let tx = cx2 - cx, ty = cy2 - cy, tz = cz2 - cz;
    const tl = Math.sqrt(tx*tx + ty*ty + tz*tz) + 1e-9;
    tx /= tl; ty /= tl; tz /= tl;

    // Binormal B = T × up (choose up to avoid parallel case)
    let bx, by, bz;
    if (Math.abs(tz) < 0.85) {
      bx =  ty; by = -tx; bz = 0;    // T × (0,0,1)
    } else {
      bx = 0; by = tz; bz = -ty;     // T × (1,0,0)  [wait: T×(1,0,0) = (ty*0-tz*0, tz*1-tx*0, tx*0-ty*1) = (0, tz, -ty)]
    }
    const bl = Math.sqrt(bx*bx + by*by + bz*bz) + 1e-9;
    bx /= bl; by /= bl; bz /= bl;

    // Normal N = B × T
    const nx = by*tz - bz*ty;
    const ny = bz*tx - bx*tz;
    const nz = bx*ty - by*tx;

    for (let j = 0; j < PPC && pts.length < count * 3; j++) {
      const a  = 2 * Math.PI * j / PPC;
      const ca = Math.cos(a), sa = Math.sin(a);
      const tr = TR * (0.55 + 0.45 * Math.random());  // slight tube variation

      pts.push(
        (cx + tr * (ca*nx + sa*bx)) * SC,
        (cy + tr * (ca*ny + sa*by)) * SC,
        (cz + tr * (ca*nz + sa*bz)) * SC
      );
    }
  }

  while (pts.length < count * 3) {
    pts.push(
      (Math.random() - 0.5) * 4,
      (Math.random() - 0.5) * 4,
      (Math.random() - 0.5) * 4
    );
  }
  return new Float32Array(pts.slice(0, count * 3));
}

// ── Pre-generate all three shapes ─────────────────────────────────────────────
const shapes = [
  generateHopf(N),
  generateKlein(N),
  generateTrefoil(N),
];

// ── Renderer ──────────────────────────────────────────────────────────────────
const canvas   = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x030208, 1);
renderer.outputColorSpace = THREE.SRGBColorSpace;

// ── Scene + fog ────────────────────────────────────────────────────────────────
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x030208, 0.018);

// ── Camera ────────────────────────────────────────────────────────────────────
const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.1,
  200
);
camera.position.set(0, 0, 12);

// ── Particle geometry ──────────────────────────────────────────────────────────
const colors = new Float32Array(N * 3);
const sizes  = new Float32Array(N);
const seeds  = new Float32Array(N * 4);

for (let i = 0; i < N; i++) {
  const col    = PALETTE[Math.floor(Math.random() * PALETTE.length)];
  colors[i*3]  = col.r;
  colors[i*3+1]= col.g;
  colors[i*3+2]= col.b;

  sizes[i] = 0.3 + Math.random() * Math.random() * 2.6;  // skewed toward small

  seeds[i*4]   = Math.random() * 100;
  seeds[i*4+1] = Math.random() * 100;
  seeds[i*4+2] = Math.random() * 100;
  seeds[i*4+3] = Math.random() * 100;
}

const livePos = new Float32Array(shapes[0]);
const geo     = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(livePos, 3));
geo.setAttribute('aColor',   new THREE.BufferAttribute(colors, 3));
geo.setAttribute('aSize',    new THREE.BufferAttribute(sizes,  1));

// ── Particle shader ────────────────────────────────────────────────────────────
const mat = new THREE.ShaderMaterial({
  uniforms: {
    uTime:       { value: 0.0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
  },
  vertexShader: `
    attribute float aSize;
    attribute vec3  aColor;
    varying   vec3  vColor;
    uniform   float uTime;
    uniform   float uPixelRatio;

    void main() {
      vColor = aColor;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      // Depth attenuation + per-particle pulse (color channels as unique phase)
      float pulse = 1.0 + 0.18 * sin(uTime * 1.1 + aColor.r * 14.0 + aColor.b * 8.3);
      gl_PointSize = aSize * uPixelRatio * (280.0 / -mv.z) * pulse;
      gl_Position  = projectionMatrix * mv;
    }
  `,
  fragmentShader: `
    varying vec3 vColor;

    void main() {
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      // Soft glow falloff: bright center, wide halo
      float s = pow(1.0 - d * 2.0, 2.5);
      gl_FragColor = vec4(vColor * s, s);
    }
  `,
  blending:    THREE.AdditiveBlending,
  depthWrite:  false,     // critical: no dark bounding squares
  transparent: true,
});

const ptsObj = new THREE.Points(geo, mat);
scene.add(ptsObj);

// ── Morph system ───────────────────────────────────────────────────────────────
const shapeTargets = new Float32Array(shapes[0]);
const morphFrom    = new Float32Array(shapes[0]);
let   currentIdx   = 0;
let   morphProg    = 1.0;

function easeInOutCubic(t) {
  return t < 0.5 ? 4*t*t*t : 1 - Math.pow(-2*t + 2, 3) / 2;
}

function startMorph(toIdx) {
  morphFrom.set(shapeTargets);
  currentIdx = toIdx;
  morphProg  = 0;
}

function updateMorph(deltaMs) {
  if (morphProg >= 1) return;
  morphProg   = Math.min(1, morphProg + deltaMs / MORPH_MS);
  const e     = easeInOutCubic(morphProg);
  const toSh  = shapes[currentIdx];
  for (let i = 0; i < N * 3; i++) {
    shapeTargets[i] = morphFrom[i] + (toSh[i] - morphFrom[i]) * e;
  }
}

// ── Hover repulsion ────────────────────────────────────────────────────────────
const offsets   = new Float32Array(N * 3);
const raycaster = new THREE.Raycaster();
const mouse2D   = new THREE.Vector2(-10, -10);  // off-screen initially

function applyRepulsion() {
  raycaster.setFromCamera(mouse2D, camera);
  const { origin, direction } = raycaster.ray;

  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const px = shapeTargets[i3], py = shapeTargets[i3+1], pz = shapeTargets[i3+2];

    // Vector from camera origin to particle target
    const dx = px - origin.x, dy = py - origin.y, dz = pz - origin.z;

    // Project onto ray to find closest point on ray
    const t = dx*direction.x + dy*direction.y + dz*direction.z;
    if (t < 0) continue;  // behind camera

    // Vector from closest point on ray to particle (repulsion direction)
    const ux = dx - t*direction.x;
    const uy = dy - t*direction.y;
    const uz = dz - t*direction.z;
    const d2 = ux*ux + uy*uy + uz*uz;

    if (d2 < INFLUENCE_R * INFLUENCE_R && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      const f = (1 - d / INFLUENCE_R) * REPULSION_F;
      offsets[i3]   += (ux/d) * f;
      offsets[i3+1] += (uy/d) * f;
      offsets[i3+2] += (uz/d) * f;
    }
  }

  // Exponential decay toward zero (spring back to shape surface)
  for (let i = 0; i < N * 3; i++) offsets[i] *= OFFSET_DECAY;
}

// ── Simplex noise drift ────────────────────────────────────────────────────────
const noise4D = createNoise4D();

function updatePositions(elapsedMs) {
  const t    = elapsedMs * NOISE_SPEED;
  const attr = geo.attributes.position;

  for (let i = 0; i < N; i++) {
    const i3 = i * 3, i4 = i * 4;

    // Base = interpolated shape target + hover offset
    const bx = shapeTargets[i3]   + offsets[i3];
    const by = shapeTargets[i3+1] + offsets[i3+1];
    const bz = shapeTargets[i3+2] + offsets[i3+2];

    // Three independent noise samples for organic trembling
    const nx = noise4D(bx*0.4 + seeds[i4],      by*0.4 + seeds[i4+1],      bz*0.4 + seeds[i4+2],      t + seeds[i4+3]);
    const ny = noise4D(bx*0.4 + seeds[i4+1]+28, by*0.4 + seeds[i4+2]+11,   bz*0.4 + seeds[i4+3]+6,   t + seeds[i4]);
    const nz = noise4D(bx*0.4 + seeds[i4+2]+17, by*0.4 + seeds[i4+3]+42,   bz*0.4 + seeds[i4]+4,     t + seeds[i4+1]);

    attr.array[i3]   = bx + nx * NOISE_STR;
    attr.array[i3+1] = by + ny * NOISE_STR;
    attr.array[i3+2] = bz + nz * NOISE_STR;
  }

  attr.needsUpdate = true;
}

// ── Mouse tracking + cursor ────────────────────────────────────────────────────
const mouse    = { x: 0, y: 0 };
const camTgt   = { x: 0, y: 0 };
const cursorEl = document.getElementById('cursor');

document.addEventListener('mousemove', (e) => {
  mouse.x   = (e.clientX / window.innerWidth  - 0.5) * 2;
  mouse.y   = (e.clientY / window.innerHeight - 0.5) * 2;
  mouse2D.x =  mouse.x;
  mouse2D.y = -mouse.y;  // Three.js Y is flipped vs DOM
  cursorEl.style.left = e.clientX + 'px';
  cursorEl.style.top  = e.clientY + 'px';
});

document.addEventListener('mousedown',  () => cursorEl.classList.add('active'));
document.addEventListener('mouseup',    () => cursorEl.classList.remove('active'));
document.addEventListener('mouseleave', () => { cursorEl.style.opacity = '0'; mouse2D.set(-10, -10); });
document.addEventListener('mouseenter', () => { cursorEl.style.opacity = '1'; });

// ── Camera — slow orbit + mouse parallax ──────────────────────────────────────
function updateCamera(elapsed) {
  const a  = elapsed * ORBIT_SPEED;
  const ox = Math.sin(a) * ORBIT_RADIUS;
  const oz = Math.cos(a) * ORBIT_RADIUS + 10;      // stays in front
  const oy = Math.sin(a * 0.52) * 0.8;             // gentle vertical wave

  camTgt.x = ox + mouse.x * PARALLAX;
  camTgt.y = oy - mouse.y * PARALLAX;

  camera.position.x += (camTgt.x - camera.position.x) * CAM_LERP;
  camera.position.y += (camTgt.y - camera.position.y) * CAM_LERP;
  camera.position.z += (oz       - camera.position.z) * CAM_LERP * 0.45;

  camera.lookAt(0, 0, 0);
}

// ── UI — shape navigation ──────────────────────────────────────────────────────
const dotsEl  = document.querySelectorAll('.dot');
const labelEl = document.getElementById('shape-label');
let   autoTimer = 0;

function updateUI(idx) {
  dotsEl.forEach((d, i) => d.classList.toggle('active', i === idx));
  labelEl.classList.add('hidden');
  setTimeout(() => {
    labelEl.textContent = SHAPE_NAMES[idx];
    labelEl.classList.remove('hidden');
  }, 420);
}

dotsEl.forEach((dot, idx) => {
  dot.addEventListener('click', () => {
    if (idx === currentIdx && morphProg >= 1) return;
    startMorph(idx);
    updateUI(idx);
    autoTimer = performance.now();  // reset auto-cycle on manual interaction
  });
});

// ── Auto-cycle every AUTO_CYCLE_MS ────────────────────────────────────────────
function checkAutoCycle(ts) {
  if (morphProg < 1) return;
  if (ts - autoTimer > AUTO_CYCLE_MS) {
    const next = (currentIdx + 1) % 3;
    startMorph(next);
    updateUI(next);
    autoTimer = ts;
  }
}

// ── Glitch flash (JS-driven for frame-accurate timing) ────────────────────────
const chromEl   = document.getElementById('chromatic');
let   glitchNext = 0;

function checkGlitch(ts) {
  if (!glitchNext) { glitchNext = ts + 4000 + Math.random() * 5000; return; }
  if (ts < glitchNext) return;
  glitchNext = ts + 5000 + Math.random() * 7000;
  chromEl.classList.add('glitch');
  setTimeout(() => chromEl.classList.remove('glitch'), 55 + Math.random() * 80);
}

// ── Resize ────────────────────────────────────────────────────────────────────
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
});

// ── Animation loop ────────────────────────────────────────────────────────────
let lastT = 0;

function animate(ts) {
  requestAnimationFrame(animate);

  const dt = ts - lastT;
  lastT = ts;
  if (dt > 100) return;  // guard: skip catch-up frame after tab switch

  mat.uniforms.uTime.value = ts * 0.001;

  updateMorph(dt);       // interpolate shapeTargets toward current shape
  applyRepulsion();      // mouse hover pushes particles + decay spring back
  updatePositions(ts);   // noise trembling + write to GPU buffer

  updateCamera(ts);
  checkAutoCycle(ts);
  checkGlitch(ts);

  // Slow whole-field rotation — gives the "drifting through space" feel
  ptsObj.rotation.y += 0.000055;
  ptsObj.rotation.x  = Math.sin(ts * 0.000055) * 0.07;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
