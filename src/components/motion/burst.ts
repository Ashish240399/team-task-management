import * as THREE from "three";
import { gsap } from "./gsap";
import type { Stage } from "./stage";

type RGB = [number, number, number];

const vertexShader = /* glsl */ `
attribute float aSize;
attribute vec3 aColor;
uniform float uPixelRatio;
varying vec3 vColor;
void main() {
  vColor = aColor;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uPixelRatio;
}
`;
const fragmentShader = /* glsl */ `
uniform float uOpacity;
uniform float uCore;
varying vec3 vColor;
void main() {
  // uCore is how much of the dot is solid: 0 is a soft glow, higher gives a crisp dot.
  float glow = smoothstep(0.5, uCore, length(gl_PointCoord - 0.5)) * uOpacity;
  gl_FragColor = vec4(vColor * glow, glow);
}
`;

/**
 * Soft pale glows shine on a dark background and vanish on a light one. On the light theme each
 * colour is deepened and saturated, and anything near white becomes the burst's main colour.
 */
function forLightTheme([r, g, b]: RGB, main: RGB): RGB {
  if (Math.min(r, g, b) > 0.85) return forLightTheme(main[0] + main[1] + main[2] > 2.55 ? [0.35, 0.3, 0.9] : main, [0.35, 0.3, 0.9]);
  const grey = (r + g + b) / 3;
  const deepen = (c: number) => Math.min(1, Math.max(0, (grey + (c - grey) * 1.6) * 0.82));
  return [deepen(r), deepen(g), deepen(b)];
}

export type BurstOptions = {
  sparks?: number; spread?: number; ring?: boolean; colors?: RGB[]; duration?: number;
  /** Aim the spray: direction in radians (0 right, PI/2 up) and how wide the cone is. Default: all round. */
  angle?: number; cone?: number;
  /** How far sparks fall by the end, in px. */
  gravity?: number;
  /** Final radius of the ring, in px. */
  ringSize?: number;
};
export type Burst = { fire: (x: number, y: number, rgb: RGB, options?: BurstOptions) => void; dispose: () => void };

/**
 * A press spawns a ring and a spray of soft sparks at the pointer; a celebration sprays confetti.
 * GSAP drives each burst, and the burst keeps the shared stage drawing only while it is alive.
 */
export function createBurst(stage: Stage): Burst {
  const tweens = new Set<gsap.core.Tween>();

  const fire: Burst["fire"] = (x, clientY, rgb, options = {}) => {
    const { sparks: count = 26, spread = 1, ring: withRing = true, colors = [rgb], duration = 0.75, angle: aim, cone = 0.6, ringSize = 48 } = options;
    const y = window.innerHeight - clientY;
    const light = !document.documentElement.classList.contains("dark");
    const palette = light ? colors.map((color) => forLightTheme(color, rgb)) : colors;
    const main = light ? forLightTheme(rgb, rgb) : rgb;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const tints = new Float32Array(count * 3);
    const velocity: [number, number][] = [];
    for (let i = 0; i < count; i++) {
      const angle = aim === undefined ? Math.random() * Math.PI * 2 : aim + (Math.random() - 0.5) * cone;
      const speed = (28 + Math.random() * 64) * spread;
      velocity.push([Math.cos(angle) * speed, Math.sin(angle) * speed + (spread > 1 && aim === undefined ? 40 : 0)]);
      sizes[i] = (3 + Math.random() * 6) * (light ? 1.3 : 1);
      positions.set([x, y, 0], i * 3);
      tints.set(palette[i % palette.length], i * 3);
    }
    const sparkGeometry = new THREE.BufferGeometry();
    sparkGeometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    sparkGeometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    sparkGeometry.setAttribute("aColor", new THREE.BufferAttribute(tints, 3));
    const sparkMaterial = new THREE.ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true,
      uniforms: { uOpacity: { value: 1 }, uCore: { value: light ? 0.3 : 0 }, uPixelRatio: { value: stage.renderer.getPixelRatio() } },
    });
    const sparks = new THREE.Points(sparkGeometry, sparkMaterial);
    sparks.renderOrder = 10;

    const ringGeometry = new THREE.RingGeometry(0.86, 1, 48);
    const ringOpacity = light ? 0.7 : 0.5;
    const ringMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: ringOpacity, depthTest: false, depthWrite: false });
    ringMaterial.color.setRGB(...main, THREE.SRGBColorSpace);
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.position.set(x, y, 0);
    ring.renderOrder = 10;
    ring.visible = withRing;

    stage.scene.add(sparks, ring);
    const release = stage.retain();
    const gravity = options.gravity ?? (spread > 1 ? 120 : 14);
    const state = { t: 0 };
    const tween = gsap.to(state, {
      t: 1, duration, ease: "power3.out",
      onUpdate() {
        const t = state.t;
        for (let i = 0; i < count; i++) {
          positions[i * 3] = x + velocity[i][0] * t;
          positions[i * 3 + 1] = y + velocity[i][1] * t - gravity * t * t;
        }
        sparkGeometry.attributes.position.needsUpdate = true;
        sparkMaterial.uniforms.uOpacity.value = 1 - t * t;
        ring.scale.setScalar(4 + (ringSize - 4) * t);
        ringMaterial.opacity = ringOpacity * (1 - t);
      },
      onComplete: finish,
      onInterrupt: finish,
    });
    function finish() {
      tweens.delete(tween);
      stage.scene.remove(sparks, ring);
      sparkGeometry.dispose();
      sparkMaterial.dispose();
      ringGeometry.dispose();
      ringMaterial.dispose();
      release();
    }
    tweens.add(tween);
  };

  return { fire, dispose: () => tweens.forEach((tween) => tween.kill()) };
}
