import * as THREE from 'three';
import { createNoise4D } from 'simplex-noise';

const IMAGE_SRC = 'cd823b61-05d2-4c20-b516-32d1cb2ca9b6.jpg';
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isMobile = window.matchMedia('(max-width: 820px)').matches;

const N = prefersReducedMotion ? 2400 : isMobile ? 4200 : 6800;
const NOISE_SPEED = prefersReducedMotion ? 0.000015 : 0.000055;
const NOISE_STR = prefersReducedMotion ? 0.012 : 0.045;
const MORPH_LERP = prefersReducedMotion ? 0.22 : 0.075;
const CAMERA_LERP = prefersReducedMotion ? 0.18 : 0.045;
const HOVER_RADIUS = isMobile ? 0 : 1.55;
const HOVER_FORCE = 0.035;
const OFFSET_DECAY = 0.92;

const CHAPTERS = [
  { label: 'Origin', form: 'Hopf Fibration', theme: 'consciousness / linked fields' },
  { label: 'Structure', form: 'Klein Bottle', theme: 'fractals / impossible surface' },
  { label: 'Signal', form: 'Trefoil Knot', theme: 'intelligence / resolved gesture' },
  { label: 'Memory', form: 'Image Field', theme: 'life / image as residue' },
];

const PALETTE = [
  new THREE.Color(0xffffff),
  new THREE.Color(0xffffff),
  new THREE.Color(0xf6f8ff),
  new THREE.Color(0xdce8ff),
  new THREE.Color(0xffe4ee),
  new THREE.Color(0xbddcff),
];

const body = document.body;
const canvas = document.getElementById('c');
const cursorEl = document.getElementById('cursor');
const imageRevealEl = document.getElementById('image-reveal');
const activationEl = document.getElementById('activation');
const formEl = document.getElementById('active-form');
const themeEl = document.getElementById('active-theme');
const chapterLinks = [...document.querySelectorAll('.chapter-link')];

if (prefersReducedMotion) body.classList.add('is-reduced-motion');

if (!hasWebGL()) {
  body.classList.add('no-webgl', 'is-activated');
} else {
  boot();
}

async function boot() {
  const imageTarget = await createImageTarget(N);
  const shapes = [
    generateHopf(N),
    generateKlein(N),
    generateTrefoil(N),
    imageTarget,
  ];

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.35 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x020204, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x020204, 0.022);

  const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.1, 160);
  camera.position.set(0, 0.2, isMobile ? 13.8 : 12.2);

  const colors = new Float32Array(N * 3);
  const sizes = new Float32Array(N);
  const seeds = new Float32Array(N * 4);
  const live = new Float32Array(N * 3);
  const target = new Float32Array(shapes[0]);
  const offsets = new Float32Array(N * 3);

  for (let i = 0; i < N; i++) {
    const color = chooseColor();
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
    sizes[i] = 0.24 + Math.random() * Math.random() * (isMobile ? 1.95 : 2.35);
    seeds[i * 4] = Math.random() * 100;
    seeds[i * 4 + 1] = Math.random() * 100;
    seeds[i * 4 + 2] = Math.random() * 100;
    seeds[i * 4 + 3] = Math.random() * 100;
  }

  live.set(shapes[0]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(live, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: renderer.getPixelRatio() },
      uGlobalAlpha: { value: 0.0 },
    },
    vertexShader: `
      attribute float aSize;
      attribute vec3 aColor;
      varying vec3 vColor;
      uniform float uTime;
      uniform float uPixelRatio;

      void main() {
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float pulse = 1.0 + 0.08 * sin(uTime * 0.85 + aColor.b * 10.0);
        gl_PointSize = aSize * uPixelRatio * (260.0 / -mv.z) * pulse;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      uniform float uGlobalAlpha;

      void main() {
        float d = length(gl_PointCoord - 0.5);
        if (d > 0.5) discard;
        float core = pow(1.0 - d * 2.0, 2.2);
        gl_FragColor = vec4(vColor * core, core * uGlobalAlpha);
      }
    `,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });

  const points = new THREE.Points(geometry, material);
  scene.add(points);

  const noise4D = createNoise4D();
  const raycaster = new THREE.Raycaster();
  const mouse2D = new THREE.Vector2(-10, -10);
  const mouse = { x: 0, y: 0 };
  const smooth = { scroll: 0, chapter: 0, image: 0, alpha: 0 };
  let active = false;
  let currentChapter = 0;
  let lastTs = 0;

  setupActivation();
  setupInput(mouse, mouse2D);
  setupNavigation();

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.35 : 1.75));
    material.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  });

  requestAnimationFrame(animate);

  function animate(ts) {
    requestAnimationFrame(animate);
    const dt = Math.min(48, ts - lastTs || 16);
    lastTs = ts;

    const rawScroll = getScrollProgress();
    smooth.scroll += (rawScroll - smooth.scroll) * (prefersReducedMotion ? 0.24 : 0.085);
    smooth.alpha += ((active ? 1 : 0.035) - smooth.alpha) * 0.06;
    smooth.image = smoothstep(0.78, 1, smooth.scroll);

    updateChapter(smooth.scroll);
    composeTarget(shapes, target, smooth.scroll);
    applyHover(offsets, target, raycaster, mouse2D, camera);
    updateParticles(geometry, live, target, offsets, seeds, noise4D, ts, smooth.scroll, smooth.image);
    updateCamera(camera, mouse, smooth.scroll, ts);

    points.rotation.y = Math.sin(ts * 0.00008) * 0.13 + smooth.scroll * 0.7;
    points.rotation.x = Math.sin(ts * 0.000055) * 0.045 - smooth.scroll * 0.1;
    material.uniforms.uTime.value = ts * 0.001;
    material.uniforms.uGlobalAlpha.value = smooth.alpha * (1 - smooth.image * 0.25);
    imageRevealEl.style.setProperty('--image-opacity', String(Math.max(0, (smooth.image - 0.34) / 0.66)));

    renderer.render(scene, camera);
  }

  function setupActivation() {
    const activate = (intentDelta = 0) => {
      if (active) return;
      active = true;
      body.classList.add('is-activated');
      if (intentDelta > 0) {
        requestAnimationFrame(() => window.scrollBy({ top: Math.min(intentDelta, window.innerHeight * 0.32), behavior: 'smooth' }));
      }
    };

    activationEl.addEventListener('click', () => activate());
    window.addEventListener('wheel', (event) => activate(event.deltaY), { passive: true });
    window.addEventListener('touchmove', () => activate(window.innerHeight * 0.22), { passive: true, once: true });
    window.addEventListener('keydown', (event) => {
      if (['ArrowDown', 'PageDown', ' ', 'Enter'].includes(event.key)) activate(window.innerHeight * 0.22);
    });
  }

  function setupNavigation() {
    chapterLinks.forEach((link, idx) => {
      link.addEventListener('click', () => {
        if (!active) body.classList.add('is-activated');
        active = true;
        currentChapter = idx;
        setChapterUi(idx);
      });
    });
  }

  function updateChapter(scroll) {
    const idx = Math.min(3, Math.floor(scroll * 4.02));
    if (idx === currentChapter) return;
    currentChapter = idx;
    setChapterUi(idx);
  }
}

function composeTarget(shapes, target, scroll) {
  const imageMix = smoothstep(0.76, 1, scroll);
  const formT = clamp(scroll / 0.76, 0, 1) * 2;
  const from = Math.min(2, Math.floor(formT));
  const to = Math.min(2, from + 1);
  const local = easeInOutCubic(formT - from);
  const imageEase = easeInOutCubic(imageMix);

  for (let i = 0; i < N * 3; i++) {
    const sculptural = shapes[from][i] + (shapes[to][i] - shapes[from][i]) * local;
    target[i] = sculptural + (shapes[3][i] - sculptural) * imageEase;
  }
}

function updateParticles(geometry, live, target, offsets, seeds, noise4D, elapsedMs, scroll, imageMix) {
  const t = elapsedMs * NOISE_SPEED;
  const attr = geometry.attributes.position;
  const noiseScale = 0.42 - imageMix * 0.24;
  const drift = NOISE_STR * (1 - imageMix * 0.62);
  const settle = MORPH_LERP + imageMix * 0.08;

  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const i4 = i * 4;
    const bx = target[i3] + offsets[i3];
    const by = target[i3 + 1] + offsets[i3 + 1];
    const bz = target[i3 + 2] + offsets[i3 + 2];
    const nx = noise4D(bx * noiseScale + seeds[i4], by * noiseScale + seeds[i4 + 1], bz * noiseScale + seeds[i4 + 2], t + seeds[i4 + 3]);
    const ny = noise4D(bx * noiseScale + seeds[i4 + 1] + 23, by * noiseScale + seeds[i4 + 2] + 9, bz * noiseScale + seeds[i4 + 3] + 31, t + seeds[i4]);
    const nz = noise4D(bx * noiseScale + seeds[i4 + 2] + 17, by * noiseScale + seeds[i4 + 3] + 41, bz * noiseScale + seeds[i4] + 5, t + seeds[i4 + 1]);

    live[i3] += (bx + nx * drift - live[i3]) * settle;
    live[i3 + 1] += (by + ny * drift - live[i3 + 1]) * settle;
    live[i3 + 2] += (bz + nz * drift - live[i3 + 2]) * settle;
  }

  attr.needsUpdate = true;
}

function applyHover(offsets, target, raycaster, mouse2D, camera) {
  if (!HOVER_RADIUS) return;
  raycaster.setFromCamera(mouse2D, camera);
  const { origin, direction } = raycaster.ray;

  for (let i = 0; i < N; i++) {
    const i3 = i * 3;
    const dx = target[i3] - origin.x;
    const dy = target[i3 + 1] - origin.y;
    const dz = target[i3 + 2] - origin.z;
    const t = dx * direction.x + dy * direction.y + dz * direction.z;
    if (t < 0) continue;

    const ux = dx - t * direction.x;
    const uy = dy - t * direction.y;
    const uz = dz - t * direction.z;
    const d2 = ux * ux + uy * uy + uz * uz;
    if (d2 < HOVER_RADIUS * HOVER_RADIUS && d2 > 0.0001) {
      const d = Math.sqrt(d2);
      const force = (1 - d / HOVER_RADIUS) * HOVER_FORCE;
      offsets[i3] += (ux / d) * force;
      offsets[i3 + 1] += (uy / d) * force;
      offsets[i3 + 2] += (uz / d) * force;
    }
  }

  for (let i = 0; i < N * 3; i++) offsets[i] *= OFFSET_DECAY;
}

function updateCamera(camera, mouse, scroll, elapsed) {
  const orbit = elapsed * (prefersReducedMotion ? 0.000015 : 0.000045);
  const radius = 1.1 + scroll * 0.7;
  const z = (isMobile ? 13.8 : 12.2) - scroll * 2.2;
  const targetX = Math.sin(orbit) * radius + mouse.x * 0.72;
  const targetY = Math.sin(orbit * 0.7) * 0.42 - mouse.y * 0.55 + scroll * 0.18;

  camera.position.x += (targetX - camera.position.x) * CAMERA_LERP;
  camera.position.y += (targetY - camera.position.y) * CAMERA_LERP;
  camera.position.z += (z - camera.position.z) * CAMERA_LERP * 0.65;
  camera.lookAt(0, scroll * -0.12, 0);
}

function setupInput(mouse, mouse2D) {
  document.addEventListener('mousemove', (event) => {
    mouse.x = (event.clientX / window.innerWidth - 0.5) * 2;
    mouse.y = (event.clientY / window.innerHeight - 0.5) * 2;
    mouse2D.x = mouse.x;
    mouse2D.y = -mouse.y;
    cursorEl.style.left = `${event.clientX}px`;
    cursorEl.style.top = `${event.clientY}px`;
  });

  document.addEventListener('mousedown', () => cursorEl.classList.add('active'));
  document.addEventListener('mouseup', () => cursorEl.classList.remove('active'));
  document.addEventListener('mouseleave', () => {
    cursorEl.style.opacity = '0';
    mouse2D.set(-10, -10);
  });
  document.addEventListener('mouseenter', () => {
    cursorEl.style.opacity = '1';
  });
}

function setChapterUi(idx) {
  chapterLinks.forEach((link, i) => link.classList.toggle('active', i === idx));
  formEl.textContent = CHAPTERS[idx].form;
  themeEl.textContent = CHAPTERS[idx].theme;
}

function getScrollProgress() {
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  return clamp(window.scrollY / max, 0, 1);
}

function chooseColor() {
  const r = Math.random();
  if (r < 0.72) return PALETTE[Math.floor(Math.random() * 3)];
  if (r < 0.9) return PALETTE[3];
  if (r < 0.97) return PALETTE[4];
  return PALETTE[5];
}

function generateHopf(count) {
  const pts = [];
  const phi = (1 + Math.sqrt(5)) / 2;
  const fibers = 78;
  const perFiber = Math.ceil(count / fibers);
  const scale = 2.15;

  for (let f = 0; f < fibers; f++) {
    const bz = 1 - 2 * (f + 0.5) / fibers;
    const r = Math.sqrt(Math.max(0, 1 - bz * bz));
    const theta = 2 * Math.PI * f / phi;
    const bx = Math.cos(theta) * r;
    const by = Math.sin(theta) * r;
    const z1 = Math.sqrt(Math.max(0, (1 + bz) / 2));
    if (z1 < 0.05) continue;
    const z2r = bx / (2 * z1);
    const z2i = by / (2 * z1);

    for (let p = 0; p < perFiber && pts.length < count * 3; p++) {
      const t = (2 * Math.PI * p) / perFiber;
      const cosT = Math.cos(t);
      const sinT = Math.sin(t);
      const q1 = z1 * cosT;
      const q2 = z1 * sinT;
      const q3 = z2r * cosT - z2i * sinT;
      const q4 = z2r * sinT + z2i * cosT;
      const d = 1 - q4;
      if (d < 0.06) continue;

      const x = (q1 / d) * scale;
      const y = (q2 / d) * scale;
      const z = (q3 / d) * scale;
      if (x * x + y * y + z * z < 48) pts.push(x, y, z);
    }
  }

  return fitCount(pts, count, 0.08);
}

function generateKlein(count) {
  const pts = [];
  const uSteps = Math.ceil(Math.sqrt(count * 1.1));
  const vSteps = uSteps;
  const outer = 2;

  for (let uIdx = 0; uIdx < uSteps; uIdx++) {
    for (let vIdx = 0; vIdx < vSteps && pts.length < count * 3; vIdx++) {
      const u = 2 * Math.PI * uIdx / uSteps;
      const v = 2 * Math.PI * vIdx / vSteps;
      const cs = outer + Math.cos(u / 2) * Math.sin(v) - Math.sin(u / 2) * Math.sin(2 * v);
      pts.push(
        cs * Math.cos(u) * 0.68,
        cs * Math.sin(u) * 0.68,
        (Math.sin(u / 2) * Math.sin(v) + Math.cos(u / 2) * Math.sin(2 * v)) * 0.86
      );
    }
  }

  return fitCount(pts, count, 0.07);
}

function generateTrefoil(count) {
  const pts = [];
  const segments = 360;
  const perCross = Math.ceil(count / segments);
  const tubeRadius = 0.34;
  const scale = 1.58;
  const dt = (2 * Math.PI) / segments;

  for (let i = 0; i < segments && pts.length < count * 3; i++) {
    const t = 2 * Math.PI * i / segments;
    const p = trefoilPoint(t);
    const p2 = trefoilPoint(t + dt);
    let tx = p2.x - p.x;
    let ty = p2.y - p.y;
    let tz = p2.z - p.z;
    const tl = Math.hypot(tx, ty, tz) + 1e-9;
    tx /= tl; ty /= tl; tz /= tl;

    let bx = Math.abs(tz) < 0.86 ? ty : 0;
    let by = Math.abs(tz) < 0.86 ? -tx : tz;
    let bz = Math.abs(tz) < 0.86 ? 0 : -ty;
    const bl = Math.hypot(bx, by, bz) + 1e-9;
    bx /= bl; by /= bl; bz /= bl;

    const nx = by * tz - bz * ty;
    const ny = bz * tx - bx * tz;
    const nz = bx * ty - by * tx;

    for (let j = 0; j < perCross && pts.length < count * 3; j++) {
      const a = 2 * Math.PI * j / perCross;
      const tr = tubeRadius * (0.62 + 0.22 * Math.random());
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pts.push(
        (p.x + tr * (ca * nx + sa * bx)) * scale,
        (p.y + tr * (ca * ny + sa * by)) * scale,
        (p.z + tr * (ca * nz + sa * bz)) * scale
      );
    }
  }

  return fitCount(pts, count, 0.04);
}

function trefoilPoint(t) {
  const r = 2 + Math.cos(3 * t);
  return {
    x: r * Math.cos(2 * t),
    y: r * Math.sin(2 * t),
    z: Math.sin(3 * t),
  };
}

async function createImageTarget(count) {
  const img = await loadImage(IMAGE_SRC);
  const sampleW = 560;
  const sampleH = Math.max(1, Math.round(sampleW * img.naturalHeight / img.naturalWidth));
  const canvas2d = document.createElement('canvas');
  const ctx = canvas2d.getContext('2d', { willReadFrequently: true });
  canvas2d.width = sampleW;
  canvas2d.height = sampleH;
  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);
  const candidates = [];

  for (let y = 0; y < sampleH; y += 2) {
    for (let x = 0; x < sampleW; x += 2) {
      const idx = (y * sampleW + x) * 4;
      const lum = data[idx] * 0.2126 + data[idx + 1] * 0.7152 + data[idx + 2] * 0.0722;
      if (lum > 28 && Math.random() < Math.min(0.92, lum / 210)) candidates.push([x, y, lum]);
    }
  }

  const pts = new Float32Array(count * 3);
  const aspect = sampleW / sampleH;
  const scale = isMobile ? 5.5 : 7.0;
  for (let i = 0; i < count; i++) {
    const pick = candidates[Math.floor(Math.random() * candidates.length)] || [Math.random() * sampleW, Math.random() * sampleH, 90];
    const jitterX = (Math.random() - 0.5) * 0.006;
    const jitterY = (Math.random() - 0.5) * 0.006;
    pts[i * 3] = ((pick[0] / sampleW - 0.5) * aspect + jitterX) * scale;
    pts[i * 3 + 1] = (0.5 - pick[1] / sampleH + jitterY) * scale;
    pts[i * 3 + 2] = (Math.random() - 0.5) * 0.34 + (pick[2] / 255 - 0.5) * 0.18;
  }
  return pts;
}

function fitCount(pts, count, jitter) {
  const base = Math.max(1, pts.length / 3);
  while (pts.length < count * 3) {
    const i = Math.floor(Math.random() * base);
    pts.push(
      pts[i * 3] + (Math.random() - 0.5) * jitter,
      pts[i * 3 + 1] + (Math.random() - 0.5) * jitter,
      pts[i * 3 + 2] + (Math.random() - 0.5) * jitter
    );
  }
  return new Float32Array(pts.slice(0, count * 3));
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function hasWebGL() {
  try {
    const test = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (test.getContext('webgl') || test.getContext('experimental-webgl')));
  } catch {
    return false;
  }
}

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
