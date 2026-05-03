# DANIJO — Immersive Art Site

A full-screen WebGL experience built around three mathematically rigorous 3D forms and pure visual sensation. No navigation. No prose. Just space.

---

## Artistic Vision

The site is a particle-based meditation on four themes declared in the UI itself:

> **consciousness · fractals · intelligence · life**

Each theme maps directly to a visual choice. The particle field breathes with organic noise (life). The shapes are drawn from topology and higher-dimensional mathematics (intelligence, fractals). The camera orbits endlessly without a destination (consciousness). Nothing is static; nothing explains itself.

The color language is restrained: ~75% of particles are pure white, with cool blue-white and pale rose making up the mid-tones, and small fractions of neon pink and soft cyan acting as accent sparks. The result reads as a star field with hidden warmth rather than an overt color show.

---

## The Three Figures

### 1 — Hopf Fibration (`HOPF FIBRATION`)

The Hopf fibration is a map from the 3-sphere S³ to the 2-sphere S², where every point on S² has an entire circle (fiber) in S³ pre-imaging it. The implementation:

- Distributes 130 base points uniformly on S² using the **Fibonacci sphere** construction (golden-ratio angular increment, equal-area latitude bands).
- For each base point, decomposes it into a spinor pair (z₁, z₂) in ℂ².
- Traces the corresponding Hopf fiber in S³ by rotating the spinor by angle `t ∈ [0, 2π)`.
- Projects from S³ to ℝ³ via **stereographic projection** from the north pole.
- Clips points beyond radius 9 to keep the cloud compact.

The result is a family of interlocking circles, each linking every other — a structure that has no self-intersections in 4D despite its visual complexity in 3D.

```
Fibonacci base:    bz = 1 − 2(f + 0.5)/FIBERS
Spinor:            z₁ = √((1+bz)/2),  z₂ = (bx + i·by)/(2z₁)
Fiber rotation:    q = (z₁·cosT, z₁·sinT, z₂ᵣ·cosT−z₂ᵢ·sinT, z₂ᵣ·sinT+z₂ᵢ·cosT)
Stereo projection: x = q₁/(1−q₄)·S,  y = q₂/(1−q₄)·S,  z = q₃/(1−q₄)·S
```

---

### 2 — Klein Bottle (`KLEIN BOTTLE`)

The Klein bottle is a non-orientable closed surface — it has no inside or outside. In 3D it must self-intersect because it cannot actually be embedded in three dimensions. The **figure-8 immersion** is used:

```
cs(u,v) = A + cos(u/2)·sin(v) − sin(u/2)·sin(2v)
x = cs·cos(u)
y = cs·sin(u)
z = sin(u/2)·sin(v) + cos(u/2)·sin(2v)
```

Where A = 2 is the outer tube radius, and u, v ∈ [0, 2π). Scale factors 0.72/0.90 compress the figure to balance it visually against the other two shapes. The self-intersection line becomes visible as a denser band of particles — an artifact that is left in because it is true to the surface's nature.

---

### 3 — Trefoil Knot (`TREFOIL KNOT`)

The trefoil is the simplest non-trivial knot: a closed curve in 3D that cannot be continuously deformed into a circle without cutting. Parametric form:

```
r(t)  = 2 + cos(3t)
cx(t) = r·cos(2t)
cy(t) = r·sin(2t)
cz(t) = sin(3t)
```

Rather than a single curve, the implementation builds a **tube** around it using a proper Frenet-ish frame:

- **Tangent T** — forward finite difference along the curve.
- **Binormal B** — T × world-up (switching up vector near the pole to avoid degeneracy).
- **Normal N** — B × T.

Each cross-section places `PPC` points distributed angularly around the tube, with a slight random radial variation (`TR * (0.55 + 0.45·rand)`) to give the tube a soft, organic thickness rather than a machined edge.

---

## Morphing System

All three shapes share the same 15,000 particles. When switching shapes, positions are interpolated using **cubic ease-in-out** over 2500 ms:

```
easeInOutCubic(t) = t < 0.5 ? 4t³ : 1 − (−2t+2)³/2
```

The system stores `morphFrom` (current live positions at morph start) and `shapeTargets` (the interpolated destination). Each frame advances the progress scalar `morphProg`, blends the position arrays, and writes to the GPU buffer. An auto-cycle advances the shape every 12 seconds if the user has not clicked a dot.

---

## Particle System

| Parameter | Value |
|---|---|
| Count | 15,000 |
| Blending | Additive |
| Depth write | Off (no dark squares) |
| Size range | 0.3 → 2.9 px (skewed toward small) |

**Vertex shader** — applies a per-particle pulse using the particle's own color channels as a phase offset, creating unsynchronized flickering across the field without any CPU involvement:

```glsl
float pulse = 1.0 + 0.18 * sin(uTime * 1.1 + aColor.r * 14.0 + aColor.b * 8.3);
gl_PointSize = aSize * uPixelRatio * (280.0 / -mv.z) * pulse;
```

**Fragment shader** — radial soft-glow falloff, discards outside the circle, power-2.5 roll-off for a wide halo:

```glsl
float d = length(gl_PointCoord - 0.5);
if (d > 0.5) discard;
float s = pow(1.0 - d * 2.0, 2.5);
gl_FragColor = vec4(vColor * s, s);
```

---

## Noise Drift

Each particle has a 4-component seed vector (`seeds[i*4..i*4+3]`) assigned once at init. Every frame, three independent 4D simplex noise samples are evaluated — one per axis — using the particle's world position and a shared time coordinate as the 4D input. The position offset from noise is small (`NOISE_STR = 0.10`) so the mathematical shape stays readable while the cloud breathes:

```js
nx = noise4D(bx*0.4 + seeds[i4],      …,  t + seeds[i4+3])
ny = noise4D(bx*0.4 + seeds[i4+1]+28, …,  t + seeds[i4])
nz = noise4D(bx*0.4 + seeds[i4+2]+17, …,  t + seeds[i4+1])
```

The seed offsets (28, 11, 6, 17, 42, 4…) break any spatial correlation between axes so the drift appears fully isotropic.

---

## Hover Repulsion

The mouse position is unprojected into a ray via `THREE.Raycaster`. For each particle, the perpendicular distance from the ray is computed. Particles within `INFLUENCE_R = 2.6` world units are pushed radially outward with a falloff force. Per-frame exponential decay (`OFFSET_DECAY = 0.918`) returns them to the shape surface, creating a spring-back trail behind the cursor.

---

## Camera

A slow auto-orbit (`ORBIT_SPEED = 0.00016 rad/ms`) traces a circle of radius 2.0 around the origin. A vertical sine wave at 52% of the orbit frequency adds a gentle rise-and-fall. Mouse position is added as a parallax offset (`PARALLAX = 1.3`) with `CAM_LERP = 0.040` smoothing, giving the scene a liquid feel on mouse movement. The camera always looks at the origin.

---

## CSS Post-Processing Layers

All post-processing is pure CSS — no WebGL passes, no extra render targets.

### Film Grain
An inline SVG `feTurbulence` filter (300×300 tile, 4-octave fractal noise, `baseFrequency = 0.75`) is animated with `steps(1)` keyframes — 12 discrete random translations over 0.8 s. `steps(1)` removes interpolation so the tile snaps rather than slides, mimicking the stochastic per-frame nature of real film grain. Opacity: 0.05.

### Cinematic Vignette
A radial-gradient overlay: transparent from center out to 32%, then transitioning to 96% opacity of the background color at the edges. This pushes focus toward the particle cloud and darkens all four corners.

### Chromatic Aberration
Inset `box-shadow` in four colors (hot pink, cyan, yellow, violet) at the screen edges simulate lens-prismatic color splitting. A `.glitch` class fires randomly every 5–12 seconds, running for 55–135 ms, applying `brightness(2.8) saturate(2.4) hue-rotate(12deg)` — a brief flash of oversaturation that reads as an analog malfunction.

### Custom Cursor
A 10×10 px circle with a deep-pink glow halo and faint cyan outer bloom, rendered in `mix-blend-mode: screen` so it adds light to whatever it passes over. On mouse-down it expands to 36 px at reduced opacity. The system cursor is hidden globally.

---

## Color Palette

| Color | Hex | Role | Frequency |
|---|---|---|---|
| White | `#ffffff` | Base starfield | ~50% |
| Cool blue-white | `#d4e8ff` | Depth variation | ~12% |
| Pale rose | `#ffe0ee` | Warmth undertone | ~12% |
| Neon pink | `#ff6eb4` | Accent spark | ~13% |
| Soft cyan | `#80ccff` | Accent spark | ~13% |

Background: `#030208` — near-black with a subtle violet cast that makes pure white particles read as luminous rather than chalky.

---

## Stack

| Layer | Technology |
|---|---|
| 3D rendering | Three.js r168 (ES module CDN) |
| Noise | simplex-noise v4 (4D) |
| Shader | Custom GLSL via `ShaderMaterial` |
| Post-processing | Pure CSS (no WebGL passes) |
| Font | Space Grotesk 300 (Google Fonts) |
| Build | None — single HTML/CSS/JS, ES importmap |

**To run:** Requires a local HTTP server (Chrome blocks ES modules on `file://`).

```sh
python -m http.server 8000
# then open http://localhost:8000
```

---

## Files

```
index.html   — Shell: importmap, canvas, CSS layers, UI markup
index.css    — Dark background, grain, vignette, chromatic, cursor, UI
index.js     — Three.js scene: shapes, particles, morph, noise, camera
cd823b61-…   — Surrealist collage artwork (1600×1201 jpg) — original reference
```
