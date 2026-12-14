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
uniform vec3 uFrost;          // clear glass: the pane's own colour and how much of it shows
uniform float uFrostA;
uniform float uShade;         // a darker refracted edge, which glass shows over a pale page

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

  // Clean, clear glass: a faint pane of the theme's colour that the page shows through, brighter
  // at the top than the bottom, with the highlights real glass has: a crisp bright rim, a glossy
  // band of light just inside the top edge, a glint near the top-left and a soft bounce of sky
  // light inside the bottom edge. Where colour floods in (a confirmation, a fill) it turns solid.
  vec4 s0 = uShape[0];
  float rel = clamp((p.y - s0.y) / max(s0.w, 1.), -1., 1.);     // -1 top of the pill, +1 bottom
  float inner = -d;                                             // distance in from the edge
  vec3 pane = uFrost * (1.06 - .12 * (rel * .5 + .5));
  vec3 tint = uTint * (.78 + .3 * depth) + .14 * up * (1. - depth);
  vec3 col = mix(pane, tint, fill);
  vec2 q = p - uGlow.xy;
  float glow = uGlow.w * exp(-dot(q, q) / (uGlow.z * uGlow.z));
  col += uGlowCol * glow;
  col += (uTint * .6 + .5) * uLine * uMix * exp(-abs(p.x - uEdge) / 1.6);

  float rimLine = exp(-abs(inner - .9) / .55);                  // a hairline of light on the edge
  float topBand = pow(max(up, 0.), 2.) * smoothstep(10., 2., inner) * smoothstep(.2, 1.6, inner);
  vec2 g = (p - vec2(s0.x - s0.z * .45, s0.y - s0.w * .42)) / vec2(max(s0.z, 1.) * .32, max(s0.w, 1.) * .2);
  float glint = exp(-dot(g, g)) * (1. - fill * .5);             // the bright fleck near the top-left
  float bounce = max(-up, 0.) * smoothstep(8., 1., inner);      // sky light caught inside the bottom
  vec3 sky = vec3(.55, .78, 1.);
  col = mix(col, vec3(1.), clamp(rimLine * (.55 + .45 * max(up, 0.)) + topBand * .55 + glint * .7, 0., 1.));
  col = mix(col, sky, bounce * .35);
  float edgeShade = uShade * exp(-abs(inner - 2.6) / 1.3) * (1. - fill);
  col = mix(col, vec3(.12, .2, .34), edgeShade);
  float body = clamp(mix(uFrostA, .94, fill) + rimLine * .7 + topBand * .45 + glint * .6 + bounce * .18 + glow * .6 + edgeShade * .9, 0., 1.);

  float shadow = .26 * smoothstep(18., -6., map(p - vec2(0., 8.)));
  float a = mix(shadow, body, inside);
  // Premultiplied: the soft shadow outside is dark, the pane inside is its own colour.
  gl_FragColor = vec4(col * body * inside, a);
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
  share: svg('<path d="M12 15V4M8 7.5l4-4 4 4M5 12v7h14v-7"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  mail: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="2.5"/><path d="M4 7.5l8 6 8-6"/>'),
  send: svg('<path d="M20.5 3.5l-17 7 6.5 3 3 6.5 7.5-16.5zM10 13.5l4-4"/>'),
  chat: svg('<path d="M4.5 5.5h15v10h-9l-4 3.5v-3.5h-2z"/>'),
};

export type Shape = { x: number; y: number; w: number; h: number; r: number; k: number };

/**
 * A liquid-glass surface: Three.js draws the liquid shape from up to eight fusing pills, GSAP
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
      uFrost: { value: new THREE.Vector3(1, 1, 1) }, uFrostA: { value: 0.5 }, uShade: { value: 0 },
    };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, blending: THREE.NoBlending, depthTest: false }));
    this.mesh.frustumCulled = false;
    this.layer.className = "lg-layer";
    el.append(this.renderer.domElement, this.layer);
    this.applyTheme();
    this.theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    gsap.ticker.add(this.render);
  }

  /** The pane takes the theme's frost colour and strength, and its edge shade (--lg-frost, --lg-frost-alpha, --lg-edge-shade). */
  private applyTheme = () => {
    const styles = getComputedStyle(this.el);
    const [r, g, b] = gsap.utils.splitColor(styles.getPropertyValue("--lg-frost").trim() || "#ffffff");
    this.uniforms.uFrost.value.set(r / 255, g / 255, b / 255);
    this.uniforms.uFrostA.value = parseFloat(styles.getPropertyValue("--lg-frost-alpha")) || 0.4;
    this.uniforms.uShade.value = parseFloat(styles.getPropertyValue("--lg-edge-shade")) || 0;
  };
  private readonly theme = new MutationObserver(this.applyTheme);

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
    this.theme.disconnect();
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
