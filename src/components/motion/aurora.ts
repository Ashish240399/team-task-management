import * as THREE from "three";
import { themeColor } from "./gsap";

type RGB = [number, number, number];
const hex = (value: number): RGB => [(value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255];
const PALETTES: Record<"light" | "dark", { blobs: RGB[]; strength: number }> = {
  // Glass only looks like glass over something worth refracting: sky, lilac and mint on the pale
  // page; deep blue, teal and indigo on the dark one, kept dim enough that small grey text stays readable.
  light: { blobs: [hex(0x6fb6f2), hex(0xffffff), hex(0xbfa8f0), hex(0x8fe3cf)], strength: 0.95 },
  dark: { blobs: [hex(0x1b477f), hex(0x0e5560), hex(0x322c7c), hex(0x235488)], strength: 0.62 },
};

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Four orbs of colour drifting slowly behind the glass, nudged a little by the pointer: they are what the panels blur. */
const fragmentShader = /* glsl */ `
precision highp float;
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uPointer;
uniform vec3 uBase;
uniform vec3 uBlob[4];
uniform float uStrength;
uniform float uNarrow;
varying vec2 vUv;

// On a tall, narrow screen the orbs shrink with it, or they would flood the whole page.
float field(vec2 p, vec2 c, float r) { vec2 d = p - c; r *= uNarrow; return exp(-dot(d, d) / (r * r)); }

void main() {
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(vUv.x * aspect, vUv.y);
  float t = uTime * 0.11;
  vec2 lean = (uPointer - 0.5) * 0.08;
  vec3 col = uBase;
  col = mix(col, uBlob[0], field(p, vec2(aspect * (0.18 + 0.12 * sin(t * 1.3)), 0.86 + 0.08 * cos(t * 1.1)) + lean, 0.40) * uStrength);
  col = mix(col, uBlob[1], field(p, vec2(aspect * (0.86 + 0.10 * cos(t * 0.9)), 0.70 + 0.14 * sin(t * 1.4)) - lean, 0.34) * uStrength);
  col = mix(col, uBlob[2], field(p, vec2(aspect * (0.64 + 0.15 * sin(t * 0.7 + 2.0)), 0.16 + 0.12 * cos(t * 1.2)) + lean * 0.5, 0.42) * uStrength);
  col = mix(col, uBlob[3], field(p, vec2(aspect * (0.14 + 0.10 * cos(t * 1.6 + 1.0)), 0.34 + 0.12 * sin(t * 0.8)) - lean * 0.5, 0.30) * uStrength * 0.8);
  float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor = vec4(col + (grain - 0.5) / 255.0, 1.0);
}
`;

/**
 * Full-screen animated background. It draws at half resolution and 30fps (the fields are soft, so
 * nobody can tell) and draws a single still frame when motion is reduced.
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
  };
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const geometry = new THREE.PlaneGeometry(2, 2);
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry, material));
  const camera = new THREE.Camera();
  const draw = () => renderer.render(scene, camera);

  const applyTheme = () => {
    const palette = PALETTES[document.documentElement.classList.contains("dark") ? "dark" : "light"];
    uniforms.uBase.value.fromArray(themeColor("--background", [0.95, 0.95, 0.98]));
    palette.blobs.forEach((rgb, i) => uniforms.uBlob.value[i].fromArray(rgb));
    uniforms.uStrength.value = palette.strength;
    draw();
  };
  const resize = () => {
    renderer.setPixelRatio(0.5);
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
  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    if (now - last < 33) return;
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
