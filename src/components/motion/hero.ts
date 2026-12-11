import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { gsap } from "./gsap";

type RGB = [number, number, number];
const VISOR = { calm: 0x67e8f9, happy: 0xfde047, upset: 0xf87171 };
const SUIT = 0x1d2033;

type Limb = { upper: THREE.Group; lower: THREE.Group };
/** How the hero is carried: on its feet, sitting on a surface, or riding a vehicle. */
export type HeroMode = "stand" | "seat" | "bike" | "plane";
export type Vehicle = "bike" | "plane";

/**
 * TeamTrack's masked hero: an original character built from Three.js shapes, so it needs no
 * model file and wears the theme colour. A glossy dark suit with theme-coloured gloves, boots,
 * belt and shoulders, glowing seams, a wrap-around visor and swept-back fins.
 *
 * Units: about 1.75 tall with the origin between the feet; the companion scales it to pixels.
 * Joints are groups (hips, knees, shoulders, elbows, neck), so every move is a rotation.
 */
export class Hero {
  readonly root = new THREE.Group();
  /** Turns the whole figure to face where it moves. */
  readonly heading = new THREE.Group();
  /** Lifts the figure for bobs, jumps and arcs. */
  readonly hop = new THREE.Group();
  /** Pivot at the figure's middle, for flips and leaning into a zip. */
  readonly spin = new THREE.Group();
  /** The figure itself; lowered to crouch. */
  readonly figure = new THREE.Group();
  readonly body = new THREE.Group();
  readonly head = new THREE.Group();
  readonly armL: Limb;
  readonly armR: Limb;
  readonly legL: Limb;
  readonly legR: Limb;
  walking = false;
  /** Travelling on a vehicle: wheels and propeller turn. */
  moving = false;
  /** A gesture owns the joints; the idle and run cycles leave them alone. */
  posing = false;
  /** Standing, sitting on a surface (hips on the root, legs over the edge), or riding. */
  mode: HeroMode = "stand";
  look = 0;
  readonly bike = new THREE.Group();
  readonly plane = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly propeller = new THREE.Group();
  private readonly shadow: THREE.Mesh;

  private readonly suit: THREE.MeshPhysicalMaterial;
  private readonly accent: THREE.MeshPhysicalMaterial;
  private readonly glow = new THREE.MeshBasicMaterial({ color: VISOR.calm });
  private readonly visor: THREE.MeshBasicMaterial;
  private readonly disposables: { dispose: () => void }[] = [];
  private phase = 0;

  constructor() {
    const suit = this.suit = this.own(new THREE.MeshPhysicalMaterial({ color: SUIT, roughness: 0.42, metalness: 0.15, clearcoat: 0.9, clearcoatRoughness: 0.25 }));
    const accent = this.accent = this.own(new THREE.MeshPhysicalMaterial({ color: 0x5aa9e6, roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 }));
    const glass = this.own(new THREE.MeshPhysicalMaterial({ color: 0x07080f, roughness: 0.05, metalness: 0.6, clearcoat: 1 }));
    this.own(this.glow);
    const visor = this.visor = this.own(new THREE.MeshBasicMaterial({ color: VISOR.calm, side: THREE.DoubleSide }));
    const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(this.own(geometry), material);
      m.position.set(x, y, z);
      return m;
    };
    /** A thin glowing line along the outside of a limb segment. */
    const seam = (length: number, side: number, y: number, radius: number) => mesh(new THREE.BoxGeometry(0.012, length, 0.012), this.glow, side * radius, y, 0);

    // Seen a little from above, like a figure standing on the page.
    this.root.rotation.x = 0.36;
    this.root.add(this.heading);
    const shadow = this.shadow = mesh(new THREE.CircleGeometry(0.3, 32), this.own(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.2, depthWrite: false })), 0, 0.004, 0);
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(1, 0.75, 1);
    this.heading.add(shadow, this.hop);
    this.spin.position.y = 0.85;
    this.figure.position.y = -0.85;
    this.hop.add(this.spin);
    this.spin.add(this.figure);

    // Torso: a turned V-taper from waist to chest, flattened front to back.
    this.body.position.y = 0.78;
    this.figure.add(this.body);
    const profile = [[0.105, 0], [0.12, 0.07], [0.16, 0.19], [0.185, 0.29], [0.17, 0.355], [0.1, 0.395], [0.05, 0.405]].map(([r, y]) => new THREE.Vector2(r, y));
    const torso = mesh(new THREE.LatheGeometry(profile, 28), suit);
    torso.scale.z = 0.72;
    this.body.add(torso);
    const emblemShape = new THREE.Shape();
    emblemShape.moveTo(0, 0.055); emblemShape.lineTo(0.05, 0); emblemShape.lineTo(0, -0.05); emblemShape.lineTo(-0.05, 0); emblemShape.closePath();
    this.body.add(mesh(new THREE.ShapeGeometry(emblemShape), this.glow, 0, 0.255, 0.137));
    const belt = mesh(new THREE.TorusGeometry(0.112, 0.02, 10, 28), accent, 0, 0.03, 0);
    belt.rotation.x = Math.PI / 2;
    belt.scale.y = 0.75;
    this.body.add(belt);
    this.body.add(mesh(new THREE.SphereGeometry(0.13, 20, 14), suit, 0, -0.01, 0));
    this.body.children.at(-1)!.scale.set(1.05, 0.7, 0.8);
    for (const side of [-1, 1]) this.body.add(mesh(new THREE.SphereGeometry(0.07, 18, 14), accent, side * 0.19, 0.32, 0));
    this.body.add(mesh(new THREE.CylinderGeometry(0.042, 0.05, 0.07, 16), suit, 0, 0.42, 0));

    // Head: a smooth mask, wrap-around visor band and swept-back fins.
    this.head.position.y = 0.44;
    this.body.add(this.head);
    const skull = mesh(new THREE.SphereGeometry(0.13, 28, 22), accent, 0, 0.14, 0);
    skull.scale.set(0.95, 1.12, 1);
    this.head.add(skull);
    this.head.add(mesh(new THREE.CylinderGeometry(0.1345, 0.13, 0.07, 32, 1, true, -1.05, 2.1), glass, 0, 0.145, 0));
    this.head.add(mesh(new THREE.CylinderGeometry(0.137, 0.137, 0.02, 32, 1, true, -0.95, 1.9), visor, 0, 0.15, 0));
    for (const side of [-1, 1]) {
      const fin = mesh(new THREE.ConeGeometry(0.022, 0.13, 10), suit, side * 0.105, 0.25, -0.03);
      fin.rotation.set(-0.7, 0, side * -0.45);
      this.head.add(fin);
    }

    // Arms: shoulder, then elbow; gloves and gauntlets in the accent colour.
    const arm = (side: number): Limb => {
      const upper = new THREE.Group();
      upper.position.set(side * 0.2, 0.32, 0);
      upper.add(mesh(new THREE.CapsuleGeometry(0.048, 0.17, 4, 14), suit, 0, -0.13, 0), seam(0.15, side, -0.13, 0.048));
      const lower = new THREE.Group();
      lower.position.y = -0.27;
      lower.add(mesh(new THREE.CapsuleGeometry(0.043, 0.15, 4, 14), suit, 0, -0.11, 0));
      lower.add(mesh(new THREE.CylinderGeometry(0.05, 0.047, 0.07, 16), accent, 0, -0.17, 0));
      lower.add(mesh(new THREE.SphereGeometry(0.056, 16, 12), accent, 0, -0.26, 0));
      upper.add(lower);
      this.body.add(upper);
      return { upper, lower };
    };
    // The hero's right arm is on its own right (-x when facing us).
    this.armR = arm(-1);
    this.armL = arm(1);

    // Legs: hip, then knee; boots in the accent colour.
    const leg = (side: number): Limb => {
      const upper = new THREE.Group();
      upper.position.set(side * 0.085, 0.78, 0);
      upper.add(mesh(new THREE.CapsuleGeometry(0.064, 0.22, 4, 14), suit, 0, -0.17, 0), seam(0.2, side, -0.17, 0.064));
      const lower = new THREE.Group();
      lower.position.y = -0.36;
      lower.add(mesh(new THREE.CapsuleGeometry(0.054, 0.2, 4, 14), suit, 0, -0.15, 0), seam(0.12, side, -0.13, 0.054));
      lower.add(mesh(new THREE.CylinderGeometry(0.064, 0.06, 0.12, 16), accent, 0, -0.27, 0));
      lower.add(mesh(new RoundedBoxGeometry(0.12, 0.075, 0.21, 2, 0.03), accent, 0, -0.38, 0.035));
      upper.add(lower);
      this.figure.add(upper);
      return { upper, lower };
    };
    this.legR = leg(-1);
    this.legL = leg(1);

    const white = this.own(new THREE.MeshPhysicalMaterial({ color: 0xf1f3fb, roughness: 0.35, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.2 }));

    // Bike: frame, seat and bars in the accent colour, spoked wheels that turn, a glowing headlight.
    for (const z of [-0.4, 0.4]) {
      const wheel = new THREE.Group();
      wheel.position.set(0, 0.21, z);
      const tyre = mesh(new THREE.TorusGeometry(0.19, 0.055, 12, 32), glass);
      tyre.rotation.y = Math.PI / 2;
      wheel.add(tyre);
      for (const angle of [0, Math.PI / 3, (Math.PI * 2) / 3]) {
        const spoke = mesh(new THREE.BoxGeometry(0.02, 0.34, 0.02), white);
        spoke.rotation.x = angle;
        wheel.add(spoke);
      }
      wheel.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 12), accent));
      wheel.children.at(-1)!.rotation.z = Math.PI / 2;
      this.wheels.push(wheel);
      this.bike.add(wheel);
    }
    this.bike.add(mesh(new RoundedBoxGeometry(0.2, 0.2, 0.62, 3, 0.07), accent, 0, 0.42, 0));
    this.bike.add(mesh(new RoundedBoxGeometry(0.17, 0.06, 0.3, 2, 0.03), glass, 0, 0.55, -0.08));
    const fork = mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.46, 8), white, 0, 0.42, 0.36);
    fork.rotation.x = -0.35;
    this.bike.add(fork);
    const bars = mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.42, 8), glass, 0, 0.64, 0.3);
    bars.rotation.z = Math.PI / 2;
    this.bike.add(bars, mesh(new THREE.SphereGeometry(0.05, 12, 10), this.glow, 0, 0.5, 0.47));
    this.bike.add(mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.22, 10), white, 0.11, 0.3, -0.25));
    this.bike.children.at(-1)!.rotation.x = Math.PI / 2;

    // Plane: white fuselage with an accent nose, wings and tail, a spinning propeller and an open cockpit.
    const fuselage = mesh(new THREE.CapsuleGeometry(0.2, 0.9, 6, 18), white, 0, 0.5, 0);
    fuselage.rotation.x = Math.PI / 2;
    this.plane.add(fuselage);
    const nose = mesh(new THREE.SphereGeometry(0.17, 18, 14), accent, 0, 0.5, 0.58);
    nose.scale.set(1, 1, 0.7);
    this.plane.add(nose, mesh(new RoundedBoxGeometry(1.6, 0.05, 0.34, 2, 0.02), accent, 0, 0.45, 0.08));
    this.plane.add(mesh(new RoundedBoxGeometry(0.62, 0.04, 0.17, 2, 0.015), accent, 0, 0.56, -0.55));
    this.plane.add(mesh(new RoundedBoxGeometry(0.04, 0.3, 0.2, 2, 0.015), accent, 0, 0.72, -0.56));
    this.plane.add(mesh(new THREE.TorusGeometry(0.17, 0.025, 8, 24), glass, 0, 0.7, -0.02));
    this.plane.children.at(-1)!.rotation.x = Math.PI / 2;
    this.propeller.position.set(0, 0.5, 0.71);
    this.propeller.add(mesh(new THREE.SphereGeometry(0.04, 10, 8), glass));
    for (const angle of [0, Math.PI / 2]) {
      const blade = mesh(new RoundedBoxGeometry(0.06, 0.52, 0.02, 1, 0.01), glass);
      blade.rotation.z = angle;
      this.propeller.add(blade);
    }
    this.plane.add(this.propeller);

    for (const vehicle of [this.bike, this.plane]) {
      vehicle.visible = false;
      vehicle.scale.setScalar(0.01);
      this.hop.add(vehicle);
    }
  }

  setColor(rgb: RGB) {
    this.accent.color.setRGB(...rgb, THREE.SRGBColorSpace);
  }

  /** Run, ride and idle cycles, every frame while the hero is awake. */
  update(dt: number, time: number) {
    const k = 1 - Math.exp(-dt * 12);
    const to = (obj: THREE.Euler | THREE.Vector3, key: "x" | "y" | "z", value: number) => { obj[key] += (value - obj[key]) * k; };
    const { armL, armR, legL, legR } = this;
    if (this.walking) {
      this.phase += dt * 15;
      const s = Math.sin(this.phase);
      to(this.spin.rotation, "x", 0.18);
      legL.upper.rotation.x = s * 0.75;
      legR.upper.rotation.x = -s * 0.75;
      legL.lower.rotation.x = 0.15 + Math.max(0, -Math.cos(this.phase)) * 1.2;
      legR.lower.rotation.x = 0.15 + Math.max(0, Math.cos(this.phase)) * 1.2;
      armL.upper.rotation.x = -s * 0.7;
      armR.upper.rotation.x = s * 0.7;
      to(armL.lower.rotation, "x", -0.9); to(armR.lower.rotation, "x", -0.9);
      this.hop.position.y = Math.abs(Math.sin(this.phase)) * 0.06;
      this.body.rotation.y = s * 0.12;
    } else if (!this.posing) {
      const rest = this.rest();
      to(this.spin.rotation, "x", rest.spinX);
      to(this.figure.position, "y", rest.figureY);
      for (const leg of [legL, legR]) {
        to(leg.upper.rotation, "x", rest.hipX); to(leg.lower.rotation, "x", rest.kneeX);
      }
      for (const arm of [armL, armR]) {
        to(arm.upper.rotation, "x", rest.shoulderX); to(arm.lower.rotation, "x", rest.elbowX);
      }
      if (!this.moving) to(this.hop.position, "y", 0);
      to(this.body.rotation, "y", 0);
      armL.upper.rotation.z = rest.shoulderZ + Math.sin(time * 2) * 0.025;
      armR.upper.rotation.z = -armL.upper.rotation.z;
    }
    if (!this.posing) {
      this.body.scale.y = 1 + Math.sin(time * 2.2) * 0.012;
      to(this.head.rotation, "y", this.look);
    }
    if (this.mode === "bike") for (const wheel of this.wheels) wheel.rotation.x += dt * (this.moving ? 22 : 0);
    if (this.mode === "plane") this.propeller.rotation.z += dt * (this.moving ? 50 : 8);
    // The shadow stays on the ground and shrinks as the hero climbs.
    const lift = Math.max(0, this.hop.position.y);
    this.shadow.scale.set(1 / (1 + lift * 0.5), 0.75 / (1 + lift * 0.5), 1);
    (this.shadow.material as THREE.MeshBasicMaterial).opacity = 0.2 / (1 + lift);
  }

  /** Turn to face a heading in radians (0 faces the viewer), the short way round. */
  face(angle: number, duration = 0.22) {
    const current = this.heading.rotation.y;
    const delta = ((angle - current + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return gsap.to(this.heading.rotation, { y: current + delta, duration, ease: "power2.out", overwrite: "auto" });
  }

  private pose(build: (tl: gsap.core.Timeline) => void) {
    const tl = gsap.timeline({
      onStart: () => { this.posing = true; },
      onComplete: () => { this.posing = false; this.visor.color.setHex(VISOR.calm); },
      onInterrupt: () => { this.posing = false; this.visor.color.setHex(VISOR.calm); },
    });
    build(tl);
    return tl;
  }

  private limbs() {
    const { armL, armR, legL, legR } = this;
    return [armL.upper.rotation, armL.lower.rotation, armR.upper.rotation, armR.lower.rotation, legL.upper.rotation, legL.lower.rotation, legR.upper.rotation, legR.lower.rotation];
  }

  /** The resting posture for each mode: hips on the seat or cockpit, hands on the bars or controls. */
  private rest() {
    return {
      stand: { figureY: -0.85, hipX: 0, kneeX: 0, shoulderX: 0, shoulderZ: 0.12, elbowX: -0.15, spinX: 0 },
      seat: { figureY: -1.57, hipX: -1.45, kneeX: 1.45, shoulderX: -0.25, shoulderZ: 0.4, elbowX: -0.45, spinX: 0 },
      bike: { figureY: -1.05, hipX: -1.25, kneeX: 1.35, shoulderX: -1.1, shoulderZ: 0.25, elbowX: -0.35, spinX: 0.28 },
      plane: { figureY: -1.1, hipX: -1.5, kneeX: 1.5, shoulderX: -0.9, shoulderZ: 0.3, elbowX: -0.6, spinX: 0 },
    }[this.mode];
  }

  /** Back to the resting posture (standing or seated), from any pose. */
  private stand(tl: gsap.core.Timeline, at = ">") {
    const r = this.rest();
    const { armL, armR, legL, legR } = this;
    const d = { duration: 0.35, ease: "power2.inOut" };
    tl.to([legL.upper.rotation, legR.upper.rotation], { x: r.hipX, z: 0, ...d }, at)
      .to([legL.lower.rotation, legR.lower.rotation], { x: r.kneeX, z: 0, ...d }, "<")
      .to([armL.upper.rotation, armR.upper.rotation], { x: r.shoulderX, z: (i: number) => (i === 0 ? r.shoulderZ : -r.shoulderZ), ...d }, "<")
      .to([armL.lower.rotation, armR.lower.rotation], { x: r.elbowX, z: 0, ...d }, "<")
      .to([this.spin.rotation, this.head.rotation, this.body.rotation], { x: (i: number) => (i === 0 ? r.spinX : 0), y: 0, z: 0, ...d }, "<")
      .to([this.figure.position, this.hop.position], { y: (i: number) => (i === 0 ? r.figureY : 0), ...d }, "<");
  }

  /** A vehicle pops into existence under the hero and it hops on. */
  mount(vehicle: Vehicle) {
    this.mode = vehicle;
    const ride = vehicle === "bike" ? this.bike : this.plane;
    ride.visible = true;
    return this.pose((tl) => {
      tl.fromTo(ride.scale, { x: 0.01, y: 0.01, z: 0.01 }, { x: 1, y: 1, z: 1, duration: 0.28, ease: "back.out(2.2)" });
      this.stand(tl, "<0.05");
    });
  }

  /** Hops off and the vehicle shrinks away. */
  dismount() {
    const ride = this.mode === "bike" ? this.bike : this.mode === "plane" ? this.plane : null;
    this.mode = "stand";
    return this.pose((tl) => {
      this.stand(tl, "0");
      if (ride) tl.to(ride.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.22, ease: "back.in(2)", onComplete: () => { ride.visible = false; } }, "<");
    });
  }

  /** Lower onto the surface under the root: it arrives standing on top, then sits on the edge. */
  sit() {
    this.mode = "seat";
    this.heading.rotation.y = 0;
    return this.pose((tl) => this.stand(tl, "0"));
  }

  /** Get up from sitting before moving off. */
  getUp() {
    this.mode = "stand";
    return this.pose((tl) => this.stand(tl, "0"));
  }

  // Seated antics, played now and then while a timer runs so the hero catches the eye.

  /** Swings its legs over the edge. */
  kick() {
    const knees = [this.legL.lower.rotation, this.legR.lower.rotation];
    return this.pose((tl) => {
      tl.to(knees, { x: (i: number) => (i === 0 ? 0.7 : 2), duration: 0.22, ease: "sine.inOut" })
        .to(knees, { x: (i: number) => (i === 0 ? 2 : 0.7), duration: 0.3, ease: "sine.inOut", yoyo: true, repeat: 5 });
      this.stand(tl);
    });
  }

  /** Peers left and right, as if checking who is watching, then looks straight out. */
  lookAround() {
    return this.pose((tl) => {
      tl.to(this.head.rotation, { y: 0.8, x: -0.1, duration: 0.45, ease: "power2.inOut" })
        .to(this.spin.rotation, { y: 0.15, duration: 0.45 }, "<")
        .to(this.head.rotation, { y: -0.8, duration: 0.8, ease: "power2.inOut" }, "+=0.35")
        .to(this.spin.rotation, { y: -0.15, duration: 0.8 }, "<")
        .add(() => this.visor.color.setHex(VISOR.happy), "+=0.3")
        .to(this.head.rotation, { y: 0, x: 0.1, duration: 0.3 })
        .to(this.spin.rotation, { y: 0, duration: 0.3 }, "<");
      this.stand(tl, ">0.4");
    });
  }

  /** A big stretch with both arms overhead and a lean back. */
  stretch() {
    return this.pose((tl) => {
      tl.to(this.armR.upper.rotation, { z: -2.9, x: 0, duration: 0.5, ease: "power2.out" })
        .to(this.armL.upper.rotation, { z: 2.9, x: 0, duration: 0.5, ease: "power2.out" }, "<")
        .to([this.armR.lower.rotation, this.armL.lower.rotation], { x: 0, duration: 0.5 }, "<")
        .to(this.spin.rotation, { x: -0.18, duration: 0.5 }, "<")
        .to(this.head.rotation, { x: -0.3, duration: 0.5 }, "<")
        .to(this.body.scale, { y: 1.06, duration: 0.5, yoyo: true, repeat: 1 }, "<");
      this.stand(tl, ">0.3");
    });
  }

  /** Drums on the button it is sitting on. */
  drum() {
    const shoulders = [this.armR.upper.rotation, this.armL.upper.rotation];
    return this.pose((tl) => {
      tl.to(shoulders, { x: -0.75, z: (i: number) => (i === 0 ? -0.15 : 0.15), duration: 0.2 })
        .to([this.armR.lower.rotation, this.armL.lower.rotation], { x: -0.9, duration: 0.2 }, "<")
        .to(this.spin.rotation, { x: 0.2, duration: 0.2 }, "<");
      for (let i = 0; i < 8; i++) tl.to(shoulders[i % 2], { x: -1.15, duration: 0.09, yoyo: true, repeat: 1, ease: "power1.inOut" });
      this.stand(tl);
    });
  }

  /** Bounces on the seat with fists up. */
  bounce() {
    return this.pose((tl) => {
      tl.add(() => this.visor.color.setHex(VISOR.happy))
        .to(this.armR.upper.rotation, { z: -2.4, duration: 0.2, ease: "back.out(2)" })
        .to(this.armL.upper.rotation, { z: 2.4, duration: 0.2, ease: "back.out(2)" }, "<")
        .to(this.hop.position, { y: 0.22, duration: 0.18, ease: "power2.out", yoyo: true, repeat: 3 });
      this.stand(tl, ">0.1");
    });
  }

  /** Reaches out and presses, as if pushing the button the person just pressed. */
  tap() {
    return this.pose((tl) => {
      tl.to(this.armR.upper.rotation, { x: -1.45, duration: 0.16, ease: "power2.out" })
        .to(this.armR.lower.rotation, { x: -0.1, duration: 0.16 }, "<")
        .to(this.spin.rotation, { x: 0.12, duration: 0.16 }, "<")
        .to(this.armR.upper.rotation, { x: -1.2, duration: 0.08, yoyo: true, repeat: 1 });
      this.stand(tl);
    });
  }

  /** A fist pump and a nod. */
  nod() {
    return this.pose((tl) => {
      tl.add(() => this.visor.color.setHex(VISOR.happy))
        .to(this.armR.upper.rotation, { z: -2.2, duration: 0.2, ease: "back.out(2)" })
        .to(this.armR.lower.rotation, { z: -1.2, duration: 0.2 }, "<")
        .to(this.armR.upper.rotation, { z: -2.55, duration: 0.12, yoyo: true, repeat: 3, ease: "sine.inOut" })
        .to(this.head.rotation, { x: 0.28, duration: 0.12, yoyo: true, repeat: 3, ease: "sine.inOut" }, "<");
      this.stand(tl, ">0.1");
    });
  }

  wave() {
    return this.pose((tl) => {
      tl.to(this.armR.upper.rotation, { z: -2.5, duration: 0.25, ease: "back.out(2)" })
        .to(this.head.rotation, { z: 0.12, duration: 0.25 }, "<")
        .to(this.armR.lower.rotation, { z: 0.5, duration: 0.15, yoyo: true, repeat: 5, ease: "sine.inOut" });
      this.stand(tl);
    });
  }

  /** Crouch, spring up into a backflip with arms high, stick the landing. */
  celebrate() {
    return this.pose((tl) => {
      const legsUp = [this.legL.upper.rotation, this.legR.upper.rotation];
      const knees = [this.legL.lower.rotation, this.legR.lower.rotation];
      tl.add(() => this.visor.color.setHex(VISOR.happy))
        .to(this.figure.position, { y: -0.98, duration: 0.14, ease: "power2.in" })
        .to(legsUp, { x: -0.8, duration: 0.14 }, "<")
        .to(knees, { x: 1.4, duration: 0.14 }, "<")
        .to(this.hop.position, { y: 0.75, duration: 0.34, ease: "power2.out" })
        .to(this.figure.position, { y: -0.85, duration: 0.12 }, "<")
        .to(this.armR.upper.rotation, { z: -2.8, duration: 0.2 }, "<")
        .to(this.armL.upper.rotation, { z: 2.8, duration: 0.2 }, "<")
        .to(legsUp, { x: -1.3, duration: 0.2 }, "<0.08")
        .to(knees, { x: 2, duration: 0.2 }, "<")
        .to(this.spin.rotation, { x: -Math.PI * 2, duration: 0.62, ease: "power1.inOut" }, "<-0.08")
        .to(this.hop.position, { y: 0, duration: 0.3, ease: "power2.in" }, ">-0.3")
        .to(legsUp, { x: -0.6, duration: 0.12 }, "<0.1")
        .to(knees, { x: 1.1, duration: 0.12 }, "<")
        .set(this.spin.rotation, { x: 0 })
        .to(this.figure.position, { y: -0.95, duration: 0.08 })
        .to([this.armR.upper.rotation, this.armL.upper.rotation], { z: (i: number) => (i === 0 ? -2.4 : 2.4), duration: 0.2 }, "<");
      this.stand(tl, ">0.25");
    });
  }

  /** Visor goes red, shoulders drop, head shakes. */
  shake() {
    return this.pose((tl) => {
      tl.add(() => this.visor.color.setHex(VISOR.upset))
        .to(this.spin.rotation, { x: 0.12, duration: 0.2 })
        .to(this.armR.upper.rotation, { z: 0.35, duration: 0.2 }, "<")
        .to(this.armL.upper.rotation, { z: -0.35, duration: 0.2 }, "<")
        .to(this.head.rotation, { x: 0.2, y: 0.45, duration: 0.1 }, "<")
        .to(this.head.rotation, { y: -0.45, duration: 0.15, yoyo: true, repeat: 3, ease: "sine.inOut" })
        .to(this.head.rotation, { y: 0, duration: 0.12 });
      this.stand(tl, ">0.25");
    });
  }

  /** Waiting pose: a low hero crouch, one hand on the ground, visor dimmed. */
  perch() {
    this.look = 0;
    return this.pose((tl) => tl
      .to(this.figure.position, { y: -1.15, duration: 0.5, ease: "power2.inOut" })
      .to(this.spin.rotation, { x: 0.45, duration: 0.5 }, "<")
      .to(this.legR.upper.rotation, { x: -1.6, duration: 0.5 }, "<")
      .to(this.legR.lower.rotation, { x: 2.3, duration: 0.5 }, "<")
      .to(this.legL.upper.rotation, { x: -0.2, duration: 0.5 }, "<")
      .to(this.legL.lower.rotation, { x: 2.4, duration: 0.5 }, "<")
      .to(this.armR.upper.rotation, { x: -0.9, duration: 0.5 }, "<")
      .to(this.armL.upper.rotation, { x: -0.3, z: 0.4, duration: 0.5 }, "<")
      .to(this.head.rotation, { x: -0.35, y: 0, duration: 0.5 }, "<")
      .add(() => { this.visor.color.setHex(0x1e6f80); }));
  }

  /** Out of the perch, back on its feet. */
  rise() {
    const tl = this.pose((t) => this.stand(t, "0"));
    tl.add(() => { this.visor.color.setHex(VISOR.calm); }, 0);
    return tl;
  }

  dispose() {
    gsap.killTweensOf([this.heading.rotation, this.hop.position, this.figure.position, this.spin.rotation, this.body.scale, this.body.rotation, this.head.rotation, this.bike.scale, this.plane.scale, ...this.limbs()]);
    this.root.removeFromParent();
    this.disposables.forEach((d) => d.dispose());
  }

  private own<T extends { dispose: () => void }>(thing: T) {
    this.disposables.push(thing);
    return thing;
  }
}
