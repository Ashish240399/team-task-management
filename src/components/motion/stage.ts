import * as THREE from "three";
import { gsap } from "./gsap";

export type Stage = {
  scene: THREE.Scene;
  renderer: THREE.WebGLRenderer;
  /** Keeps the stage drawing every frame until the returned release is called. */
  retain: () => () => void;
  /** Draw one frame now, e.g. after a change while nothing is retaining. */
  draw: () => void;
  onResize: (listener: () => void) => () => void;
  dispose: () => void;
};

/**
 * One transparent WebGL layer over the whole app, in screen pixels with y pointing up.
 * The click burst and the hero companion both draw into it. It renders on GSAP's ticker only
 * while something retains it, so an idle app costs nothing.
 * Returns null when WebGL is unavailable.
 */
export function createStage(): Stage | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = "tt-burst";
  canvas.setAttribute("aria-hidden", "true");
  document.body.append(canvas);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8088b0, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-0.6, 1, 0.9);
  scene.add(sun);
  // A cool light from behind traces the figure's edges so it reads against glass and aurora.
  const rim = new THREE.DirectionalLight(0x9be7ff, 3.2);
  rim.position.set(0.8, 0.5, -1);
  scene.add(rim);
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -2000, 2000);

  const listeners = new Set<() => void>();
  const resize = () => {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.right = window.innerWidth;
    camera.top = window.innerHeight;
    camera.updateProjectionMatrix();
    listeners.forEach((listener) => listener());
    draw();
  };
  const draw = () => renderer.render(scene, camera);
  resize();
  window.addEventListener("resize", resize);

  let holders = 0;
  return {
    scene,
    renderer,
    draw,
    retain() {
      if (holders++ === 0) gsap.ticker.add(draw);
      let released = false;
      return () => {
        if (released) return;
        released = true;
        if (--holders === 0) {
          gsap.ticker.remove(draw);
          draw();
        }
      };
    },
    onResize(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      gsap.ticker.remove(draw);
      window.removeEventListener("resize", resize);
      renderer.dispose();
      canvas.remove();
    },
  };
}
