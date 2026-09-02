# NEON HORIZON — 3D Particle Hero

A cinematic hero section built with Next.js 15, React 19, Three.js and Tailwind CSS v4. A field of exactly 3000 particles (pink/cyan alternating), a procedural liquid-glass torus knot with iridescent env lighting, neon typography with per-character animation, and a mouse-following glow — all in one self-contained client component.

## Run locally

> npm is not available on this machine. pnpm 10.34.5 ships inside the DSH install; invoke it via its bundled node:

```powershell
# install (sandbox only allows writes under E:\Deepseek, so point the store there)
& "C:\Program Files\DSH Desktop\resources\app\node_modules\node\bin\node.exe" `
  "C:\Program Files\DSH Desktop\resources\app\node_modules\pnpm\bin\pnpm.cjs" `
  install --store-dir "E:\Deepseek\.pnpm-store"

# dev server
& "C:\Program Files\DSH Desktop\resources\app\node_modules\node\bin\node.exe" `
  "C:\Program Files\DSH Desktop\resources\app\node_modules\pnpm\bin\pnpm.cjs" dev

# typecheck (run tsc directly; pnpm exec pipes can EPERM in the sandbox)
& "C:\Program Files\DSH Desktop\resources\app\node_modules\node\bin\node.exe" `
  "E:\Deepseek\neon-hero\node_modules\typescript\bin\tsc" --noEmit -p E:\Deepseek\neon-hero

# production build (same: direct node invocation)
& "C:\Program Files\DSH Desktop\resources\app\node_modules\node\bin\node.exe" `
  "E:\Deepseek\neon-hero\node_modules\next\dist\bin\next" build
```

## Performance design

| Technique | Why |
| --- | --- |
| Dynamic `import('three')` inside `useEffect` | Three.js (~600 kB) is only fetched after hydration, keeping the first paint light. Target: **first contentful render ≤ 800 ms** on a mid-range device — HTML + CSS ship immediately; WebGL starts in the background and never blocks layout. |
| DPR capped at `min(devicePixelRatio, 2)` | Rendering a fullscreen particle field at 3× DPR would cost ~4× more fragments than necessary for no perceptual gain. The cap keeps fill-rate within budget so the scene holds **≥ 50 fps** on typical laptops/phones. |
| Single rAF loop + `document.hidden` pause | One animation loop drives particles, glass object, lights and parallax together (no competing timers). When the tab is hidden the loop suspends entirely — zero CPU/GPU work in background tabs. |
| Shared scene graph | Particles, the glass torus knot and its two orbiting point lights live in one scene / one renderer pass; everything reacts to the same mouse state via a single lerped target (factor 0.05/frame). |
| Additive blending + `depthWrite: false` | Cheap particle glow without depth-buffer contention. |

## Performance HUD & parameter console

`app/page.tsx` renders `HeroExperience`, which pairs the hero with a collapsible glass panel (bottom-left) that shows live performance metrics and exposes the scene parameters as sliders/inputs. All defaults match the original hardcoded values, so the out-of-the-box look is unchanged.

**Metrics shown:**

| Metric | Source / basis |
| --- | --- |
| **FPS** | Instantaneous frame rate from the rAF loop, smoothed with an EMA (`fps = fps*0.9 + inst*0.1`), reported ~4 Hz. In reduced-motion mode it displays `STATIC`. Target ≥ 50 fps (OK/MISS badge). |
| **FCP** | Browser paint timing: `performance.getEntriesByType("paint")` → `first-contentful-paint`. |
| **GL first frame** | Absolute `performance.now()` timestamp of the first WebGL render (reported once via `onGlFirstFrame`). Target ≤ 800 ms (OK/MISS badge). |

**Controls:** particle count (100–10,000; buffers pre-allocated at 10k and trimmed with `setDrawRange`, so slider changes cost zero rebuilds), colorA / colorB (`<input type="color">`), rotation speed (0–3), parallax lerp (0–0.2), glass intensity (0–5, drives `envMapIntensity`), glow-follow checkbox, and a motion select (`system` = matchMedia-driven default behavior, `full`, `reduced`).

## Accessibility

- **Reduced motion**: when `matchMedia('(prefers-reduced-motion: reduce)')` matches, particles render a single static frame (no rAF loop), the title is shown fully at once (no stagger/flicker), the subtitle renders its full text immediately with no typewriter/cursor, and CSS animations (`neon-flicker`, `neon-pulse`, `blink`) are all disabled via a media query in `globals.css`.
- **SSR text**: the `<h1>` carries an `aria-label` (screen readers get "NEON HORIZON" as one phrase; per-character spans are `aria-hidden`). Without JavaScript, the h1 text, subtitle and CTA label still exist complete in the server-rendered HTML — motion only enhances.
- **Keyboard**: the CTA is a real `<button>` with an explicit `focus-visible` ring (cyan outline) plus its neon-pulse animation; hover/tap scaling comes from Motion's `whileHover`/`whileTap`.

## Liquid-glass asset (optional)

The glass element is fully procedural by default. To layer a pre-rendered 4K transparent PNG on top, generate it with this prompt and drop the result at `public/liquid-glass.png`:

> "Generate a 3D liquid glass abstract shape, Apple-style frosted glass aesthetic, translucent with refractive edges, iridescent tint shifting between magenta and cyan, floating in dark space #0A0A0A, soft rim lighting, depth and shadow, 4K 3840x2160, PNG with alpha channel, style: premium tech product visualization, minimal, elegant, cinematic, no text, no logos."

Then pass it to the component:

```tsx
<Hero glassImageSrc="/liquid-glass.png" />
```

The image renders as a `mix-blend-mode: screen` overlay behind the text panel.
