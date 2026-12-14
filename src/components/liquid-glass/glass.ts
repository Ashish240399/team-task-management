import * as THREE from "three";
import { gsap } from "@/components/motion/gsap";

/** Shapes one surface can fuse together. */
const MAX = 8;

const vert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
/** Rounded boxes joined by a smooth union, shaded as dark smoked glass with a rim light and a colour flood. */
const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform vec2 uSize;
uniform vec4 uShape[${MAX}];  // x, y, halfW, halfH (px, origin = centre, y down)
uniform vec2 uRK[${MAX}];     // corner radius, smooth-union k
uniform vec3 uTint, uGlowCol;
uniform float uMix, uEdge, uLine;
uniform vec4 uGlow;           // x, y, radius, strength

float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.) + length(max(q, 0.)) - r; }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float map(vec2 p){
  float d = 1e4;
  for (int i = 0; i < ${MAX}; i++){
    vec4 s = uShape[i];
    if (s.z <= 0.) continue;
    d = smin(d, box(p - s.xy, s.zw, min(uRK[i].x, min(s.z, s.w))), max(uRK[i].y, .001));
  }
  return d;
}
void main(){
  vec2 p = (vUv - .5) * uSize; p.y = -p.y;
  float d = map(p);
  vec2 n = normalize(vec2(map(p + vec2(1., 0.)) - d, map(p + vec2(0., 1.)) - d) + 1e-6);
  float inside = smoothstep(.75, -.75, d);
  float depth = clamp(-d / 14., 0., 1.);
  float up = -n.y;
  // Colour floods only the main pill (shape 0) and whatever is fused to it.
  float d0 = box(p - uShape[0].xy, uShape[0].zw, min(uRK[0].x, min(uShape[0].z, uShape[0].w)));
  float fill = uMix * (1. - smoothstep(-1., 1., p.x - uEdge)) * smoothstep(16., 10., d0);

  vec3 smoke = vec3(.085, .09, .115) + .05 * up * (1. - depth);
  vec3 tint = uTint * (.72 + .33 * depth) + .12 * up * (1. - depth);
  vec3 col = mix(smoke, tint, fill);
  vec2 q = p - uGlow.xy;
  col += uGlowCol * uGlow.w * exp(-dot(q, q) / (uGlow.z * uGlow.z));
  col += (uTint * .6 + .5) * uLine * uMix * exp(-abs(p.x - uEdge) / 1.6);
  col += smoothstep(3., .5, -d) * (.07 + .30 * max(up, 0.) + .06 * max(-up, 0.));

  float shadow = max(.55 * smoothstep(16., -6., map(p - vec2(0., 7.))), .85 * smoothstep(2.5, 0., d));
  float a = mix(shadow, 1., inside);
  gl_FragColor = vec4(mix(uTint * .25 * fill, col, inside) * a, a);
}`;

export const rgb = (hex: string) => {
  const [r, g, b] = gsap.utils.splitColor(hex);
  return { x: r / 255, y: g / 255, z: b / 255 };
};

const svg = (d: string) => `<svg class="lg-ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  trash: svg('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>'),
  sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3L7 7M17 17l1.7 1.7M18.7 5.3L17 7M7 17l-1.7 1.7"/>'),
  moon: svg('<path d="M19.5 14.5a8 8 0 0 1-10-10 8 8 0 1 0 10 10z"/>'),
};

export type Shape = { x: number; y: number; w: number; h: number; r: number; k: number };

/**
 * A smoked-glass surface: Three.js draws the liquid shape from up to eight fusing pills, GSAP
 * tweens them (`shapes`, `s`), and ordinary DOM on top carries the text, icons and hit targets.
 * The host element needs the `lg` class. Throws when WebGL is unavailable, so callers can keep a
 * plain control instead.
 */
export class Glass {
  /** Tween these directly; w = 0 hides a shape, shapes[0] is the main pill. */
  readonly shapes: Shape[] = Array.from({ length: MAX }, () => ({ x: 0, y: 0, w: 0, h: 0, r: 999, k: 1 }));
  /** Colour flood (mix, edge, meniscus line) and the glow spot. */
  readonly s = { mix: 0, edge: 1e4, line: 0, glowX: 0, glowY: 0, glowR: 46, glowA: 0 };
  readonly glowCol = new THREE.Vector3();
  private readonly tint = new THREE.Vector3();
  private readonly renderer: THREE.WebGLRenderer;
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly camera = new THREE.Camera();
  private readonly layer = document.createElement("div");
  private readonly uniforms;
  private doneEl: HTMLElement | null = null;
  private readonly live = new Set<gsap.core.Animation>();

  constructor(readonly el: HTMLElement, { w = 340, h = 220 } = {}) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true });
    Object.assign(el.style, { width: `${w}px`, height: `${h}px` });
    this.uniforms = {
      uSize: { value: new THREE.Vector2(w, h) },
      uShape: { value: this.shapes.map(() => new THREE.Vector4()) },
      uRK: { value: this.shapes.map(() => new THREE.Vector2()) },
      uTint: { value: this.tint },
      uGlowCol: { value: this.glowCol },
      uMix: { value: 0 }, uEdge: { value: 0 }, uLine: { value: 0 }, uGlow: { value: new THREE.Vector4() },
    };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, blending: THREE.NoBlending, depthTest: false }));
    this.mesh.frustumCulled = false;
    this.layer.className = "lg-layer";
    el.append(this.renderer.domElement, this.layer);
    gsap.ticker.add(this.render);
  }

  private render = () => {
    const { uniforms: u, s } = this;
    this.shapes.forEach((o, i) => { u.uShape.value[i].set(o.x, o.y, o.w / 2, o.h / 2); u.uRK.value[i].set(o.r, o.k); });
    u.uMix.value = s.mix; u.uEdge.value = s.edge; u.uLine.value = s.line;
    u.uGlow.value.set(s.glowX, s.glowY, s.glowR, s.glowA);
    this.renderer.render(this.mesh, this.camera);
  };

  /** Remember an animation so destroy() can stop it. */
  track<T extends gsap.core.Animation>(animation: T) { this.live.add(animation); return animation; }

  destroy() {
    gsap.ticker.remove(this.render);
    this.live.forEach((animation) => animation.kill());
    gsap.killTweensOf([this.s, this.tint, this.glowCol, ...this.shapes]);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.el.replaceChildren();
  }

  setTint(hex: string, duration = 0) {
    this.el.style.setProperty("--lg-accent", `color-mix(in srgb, ${hex}, white 35%)`);
    gsap.to(this.tint, { ...rgb(hex), duration });
  }

  /** Text or icons placed on the glass; x and y are from the centre of the surface. */
  add(html: string, x = 0, y = 0, cls = "", tag = "div") {
    const d = document.createElement(tag);
    d.className = `lg-item ${cls}`;
    d.innerHTML = html;
    this.layer.append(d);
    gsap.set(d, { x, y, xPercent: -50, yPercent: -50 });
    return d;
  }

  /** A focusable button over a region of the glass. */
  hit(x: number, y: number, w: number, h: number, label: string) {
    const b = this.add("", x, y, "lg-hit", "button") as HTMLButtonElement;
    Object.assign(b.style, { width: `${w}px`, height: `${h}px` });
    b.setAttribute("aria-label", label);
    b.type = "button";
    return b;
  }

  bubbles(x: number, y: number, hex: string) {
    for (let i = 0; i < 3; i++) {
      const b = this.add("", x + i * 9 - 9, y + (i % 2) * 8, "lg-bubble");
      b.style.setProperty("--c", hex);
      this.track(gsap.fromTo(b, { scale: 0 }, { scale: 1 - i * 0.25, y: `-=${22 + i * 8}`, x: `+=${6 - i * 5}`, duration: 0.9, delay: i * 0.08, ease: "power2.out" }));
      this.track(gsap.to(b, { autoAlpha: 0, duration: 0.4, delay: 0.7 + i * 0.08, onComplete: () => b.remove() }));
    }
  }

  /** The shared confirmed state: the pill floods with colour, shrinks around "✓ text", pops bubbles, then restores. */
  done({ text, hex, hide = [], hold = 1.8, then }: { text: string; hex: string; hide?: HTMLElement[]; hold?: number; then?: () => void }) {
    const p = this.shapes[0], w0 = p.w;
    const el = (this.doneEl ??= this.add(`${ICON.check}<span></span>`, 0, 0, "lg-done"));
    el.lastElementChild!.textContent = text;
    const w = (el.offsetWidth || 100) + 52;
    this.setTint(hex, 0.2);
    const tl = this.track(gsap.timeline());
    if (hide.length) tl.to(hide, { autoAlpha: 0, duration: 0.15 }, 0);
    tl.to(this.s, { mix: 1, edge: 400, line: 0, duration: 0.25 }, 0)
      .to(p, { w, duration: 0.5, ease: "back.out(1.6)" }, 0.1)
      .fromTo(el, { autoAlpha: 0, scale: 0.6, x: p.x, y: p.y }, { autoAlpha: 1, scale: 1, duration: 0.35, ease: "back.out(2)" }, 0.25)
      .add(() => this.bubbles(p.x + w / 2 - 8, p.y - p.h / 2 - 14, hex), 0.45)
      .to(el, { autoAlpha: 0, duration: 0.2 }, `+=${hold}`)
      .to(this.s, { mix: 0, duration: 0.3 }, "<")
      .to(p, { w: w0, duration: 0.5, ease: "power3.inOut" }, "<");
    if (hide.length) tl.to(hide, { autoAlpha: 1, duration: 0.25 });
    return tl.add(() => then?.());
  }
}
