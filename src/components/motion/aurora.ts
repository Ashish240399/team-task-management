import * as THREE from "three";
import { themeColor } from "./gsap";

type RGB = [number, number, number];
const hex = (value: number): RGB => [(value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255];
type Palette = { blobs: RGB[]; strength: number; tint: RGB; tintAlpha: number; rim: RGB; rimAlpha: number; shine: number };
const PALETTES: Record<"light" | "dark", Palette> = {
  // Glass only looks like glass over something worth refracting: sky, lilac and mint on the pale
  // page. The dark page is flat ash instead, so the lime accent is the only colour on it.
  // Small water drops float over both: clear, bending what is behind them, with a lit edge (sky on
  // the pale page, a faint lime on the ash one) and a bright glint.
  light: { blobs: [hex(0x6fb6f2), hex(0xffffff), hex(0xbfa8f0), hex(0x8fe3cf)], strength: 0.95, tint: hex(0xffffff), tintAlpha: 0.22, rim: hex(0x3f8fd0), rimAlpha: 0.55, shine: 0.95 },
  dark: { blobs: [hex(0x17181a), hex(0x17181a), hex(0x17181a), hex(0x17181a)], strength: 0, tint: hex(0x34363b), tintAlpha: 0.55, rim: hex(0xc8f03c), rimAlpha: 0.3, shine: 0.6 },
};

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/**
 * Four orbs of colour drifting slowly behind the glass, nudged a little by the pointer: they are what
 * the panels blur. Small water drops float over them.
 */
const fragmentShader = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uPointer;
uniform vec3 uBase;
uniform vec3 uBlob[4];
uniform float uStrength;
uniform float uNarrow;
uniform vec3 uTint;
uniform float uTintAlpha;
uniform vec3 uRim;
uniform float uRimAlpha;
uniform float uShine;
varying vec2 vUv;

const int DROPS = 28;
// Each drop's centre (xy) and radius (z), worked out once per frame on the CPU (dropLayout below),
// so a pixel does only a little arithmetic per drop instead of a dozen sines and cosines.
uniform vec3 uDrops[DROPS];

// On a tall, narrow screen the orbs shrink with it, or they would flood the whole page.
float field(vec2 p, vec2 c, float r) { vec2 d = p - c; r *= uNarrow; return exp(-dot(d, d) / (r * r)); }

vec3 scene(vec2 p, float aspect, float t, vec2 lean) {
  vec3 col = uBase;
  col = mix(col, uBlob[0], field(p, vec2(aspect * (0.18 + 0.12 * sin(t * 1.3)), 0.86 + 0.08 * cos(t * 1.1)) + lean, 0.40) * uStrength);
  col = mix(col, uBlob[1], field(p, vec2(aspect * (0.86 + 0.10 * cos(t * 0.9)), 0.70 + 0.14 * sin(t * 1.4)) - lean, 0.34) * uStrength);
  col = mix(col, uBlob[2], field(p, vec2(aspect * (0.64 + 0.15 * sin(t * 0.7 + 2.0)), 0.16 + 0.12 * cos(t * 1.2)) + lean * 0.5, 0.42) * uStrength);
  col = mix(col, uBlob[3], field(p, vec2(aspect * (0.14 + 0.10 * cos(t * 1.6 + 1.0)), 0.34 + 0.12 * sin(t * 0.8)) - lean * 0.5, 0.30) * uStrength * 0.8);
  return col;
}

// The drops, as one liquid field: x is how deep inside a drop the point is (1 at its edge), yz the
// field's slope. Two drops that meet bulge together and merge.
vec3 drops(vec2 p) {
  vec3 acc = vec3(0.0);
  for (int i = 0; i < DROPS; i++) {
    vec3 drop = uDrops[i];
    vec2 d = p - drop.xy;
    float dd = max(dot(d, d), 1e-7);
    float f = (drop.z * drop.z) / dd;
    acc.x += f;
    acc.yz -= 2.0 * f * d / dd;
  }
  return acc;
}

void main() {
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(vUv.x * aspect, vUv.y);
  float t = uTime * 0.11;
  vec2 lean = (uPointer - 0.5) * 0.08;
  vec3 col = scene(p, aspect, t, lean);

  vec3 dr = drops(p);
  float f = dr.x;
  // A crisp edge, about a pixel wide whatever the screen.
  // (Measured on a capped field: it spikes at a drop's very centre, which would blur that pixel.)
  float fc = min(f, 2.0);
  float w = fwidth(fc);
  float body = smoothstep(1.0 - w, 1.0 + w, fc);
  if (body > 0.0) {
    // Treat each drop as a bead: its surface leans outwards towards the edge.
    vec2 out2 = -normalize(dr.yz + 1e-6);
    float q = sqrt(clamp(1.0 / f, 0.0, 1.0));
    vec3 n = vec3(out2 * q, sqrt(max(0.0, 1.0 - q * q)));
    // Water bends what is behind it, flipped and drawn in, like a tiny lens.
    vec3 behind = scene(p + n.xy * 0.035, aspect, t, lean);
    vec3 drop = mix(behind, uTint, uTintAlpha);
    float edge = pow(1.0 - n.z, 2.5);
    drop = mix(drop, uRim, edge * uRimAlpha);
    // A bright glint where the light from the top left catches it, and a softer one opposite.
    float glint = pow(max(dot(n, normalize(vec3(-0.5, 0.55, 0.67))), 0.0), 70.0);
    float bounce = pow(max(dot(n, normalize(vec3(0.45, -0.6, 0.66))), 0.0), 18.0);
    drop += vec3(1.0) * (glint * uShine + bounce * uShine * 0.15);
    col = mix(col, drop, body);
  }
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(col + (grain - 0.5) / 255.0, 1.0);
}
`;

const DROPS = 28;
const hash = (n: number) => { const x = Math.sin(n) * 43758.5453; return x - Math.floor(x); };
const DROP_SEEDS = Array.from({ length: DROPS }, (_, i) => ({ a: hash(i * 12.9898), b: hash(i * 78.233), c: hash(i * 39.425) }));

/** Where each drop is at `seconds`: its own slow loop, nudged by the pointer. Smaller drops travel a little faster. */
function dropLayout(out: THREE.Vector3[], seconds: number, aspect: number, narrow: number, pointer: THREE.Vector2) {
  const t = seconds * 0.03;
  const leanX = (pointer.x - 0.5) * 0.04, leanY = (pointer.y - 0.5) * 0.04;
  DROP_SEEDS.forEach(({ a, b, c }, i) => {
    const speed = (0.45 + a * 0.6) * (1.25 - b * 0.5);
    const x = aspect * (0.5 + 0.48 * Math.sin(t * speed + i * 1.7 + b * 6.283) * Math.cos(t * speed * 0.31 + c * 3)) + leanX * (0.4 + b);
    const y = 0.5 + 0.48 * Math.cos(t * speed * 0.79 + i * 2.3 + c * 6.283) + leanY * (0.4 + b);
    out[i].set(x, y, (0.005 + 0.011 * b * b) * (1 + (narrow - 1) * 0.5));
  });
}

/**
 * Full-screen animated background. It draws at 20fps (the motion is slow, so nobody can tell) and
 * draws a single still frame when motion is reduced.
 * Returns a cleanup, or null when WebGL is unavailable and the CSS gradient stays in place.
 */
export function createAurora(animate: boolean): (() => void) | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "low-power" });
  } catch {
    return null;
  }
  const canvas = renderer.domElement;
  canvas.className = "tt-aurora";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);

  const uniforms = {
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uPointer: { value: new THREE.Vector2(0.5, 0.5) },
    uBase: { value: new THREE.Vector3() },
    uBlob: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
    uStrength: { value: 1 },
    uNarrow: { value: 1 },
    uDrops: { value: Array.from({ length: DROPS }, () => new THREE.Vector3()) },
    uTint: { value: new THREE.Vector3() },
    uTintAlpha: { value: 0 },
    uRim: { value: new THREE.Vector3() },
    uRimAlpha: { value: 0 },
    uShine: { value: 0 },
  };
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  const camera = new THREE.Camera();
  const draw = () => {
    dropLayout(uniforms.uDrops.value, uniforms.uTime.value, uniforms.uRes.value.x / uniforms.uRes.value.y, uniforms.uNarrow.value, uniforms.uPointer.value);
    renderer.render(scene, camera);
  };

  const applyTheme = () => {
    const palette = PALETTES[document.documentElement.classList.contains("dark") ? "dark" : "light"];
    uniforms.uBase.value.fromArray(themeColor("--background", [0.95, 0.95, 0.98]));
    palette.blobs.forEach((rgb, i) => uniforms.uBlob.value[i].fromArray(rgb));
    uniforms.uStrength.value = palette.strength;
    uniforms.uTint.value.fromArray(palette.tint);
    uniforms.uTintAlpha.value = palette.tintAlpha;
    uniforms.uRim.value.fromArray(palette.rim);
    uniforms.uRimAlpha.value = palette.rimAlpha;
    uniforms.uShine.value = palette.shine;
    draw();
  };
  const resize = () => {
    // Three quarters of the screen's resolution: enough for the small drops to stay crisp (their
    // edges are smoothed per pixel), a little over half the work of full resolution.
    renderer.setPixelRatio(Math.min(0.75, window.devicePixelRatio || 1));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    uniforms.uRes.value.set(window.innerWidth, window.innerHeight);
    uniforms.uNarrow.value = Math.min(1, Math.max(0.5, (window.innerWidth / window.innerHeight) * 1.05));
    draw();
  };
  const theme = new MutationObserver(applyTheme);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  window.addEventListener("resize", resize);
  resize();
  applyTheme();

  const target = new THREE.Vector2(0.5, 0.5);
  const point = (event: PointerEvent) => target.set(event.clientX / window.innerWidth, 1 - event.clientY / window.innerHeight);
  let frame = 0;
  let last = 0;
  // The still first frame shows at once; the drops start moving a moment later, so the page gets the
  // processor to itself while it loads and comes alive. Nothing is drawn while the tab is hidden.
  const wakeAt = performance.now() + 1200;
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (now < wakeAt || document.hidden || now - last < 50) return;
    last = now;
    uniforms.uTime.value = now / 1000;
    uniforms.uPointer.value.lerp(target, 0.04);
    draw();
  };
  if (animate) {
    window.addEventListener("pointermove", point, { passive: true });
    frame = requestAnimationFrame(loop);
  }

  return () => {
    cancelAnimationFrame(frame);
    theme.disconnect();
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", point);
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    canvas.remove();
  };
}
