import { gsap, themeColor } from "./gsap";
import { Hero, type Vehicle } from "./hero";
import type { Burst } from "./burst";
import type { Stage } from "./stage";
import type { CompanionMood } from "./companion-events";

/** Up to this far it runs; up to BIKE_UP_TO it rides the bike; beyond that it flies. In px. */
const RUN_UP_TO = 240;
const BIKE_UP_TO = 620;
const RUN_SPEED = 560; // px per second
const BACK_HOME_AFTER = 4.5; // seconds after the last thing it did
const PERCH_AFTER = 14;
const SEAT_REST_AFTER = 1.5;
const CONFETTI: [number, number, number][] = [[0.99, 0.88, 0.28], [0.4, 0.91, 0.98], [0.98, 0.45, 0.7], [0.55, 0.95, 0.6], [0.65, 0.55, 1]];
const PUFF: [number, number, number][] = [[0.92, 0.93, 0.98], [0.75, 0.78, 0.9]];
const ANTICS = ["kick", "lookAround", "stretch", "drum", "bounce", "wave"] as const;
const TIMER_BAR = 'section[aria-label="Running timers"]';
/** Pause opens a reasons menu, so its button carries the menu trigger's slot. */
const PAUSE = '[data-slot="dropdown-menu-trigger"], [data-slot="button"]';

export type Companion = {
  /** A press anywhere: the hero travels there; on a control it presses it too. */
  press: (x: number, y: number, onControl: boolean) => void;
  /** A new page opened. */
  pageChanged: () => void;
  /** An action really succeeded or failed. */
  react: (mood: CompanionMood) => void;
  dispose: () => void;
};

/**
 * The masked hero. It lives in the bottom-right corner (in the top bar on a phone) and goes wherever the person presses: it
 * runs to anything close, rides a bike a little further and flies a plane across the screen, then
 * presses the control too. It reacts to every action's real result, greets each new page, and while a timer runs it sits on the timer's
 * Pause button and does something every so often to catch the eye.
 *
 * None of this ever delays the action itself. Between moves it stops drawing, so an idle app
 * (or one with a timer running all day) pays almost nothing for it.
 */
export function createCompanion(stage: Stage, burst: Burst | null): Companion {
  const hero = new Hero();
  stage.scene.add(hero.root);
  const mobile = () => window.innerWidth < 768;
  const size = () => (mobile() ? 34 : 44);
  // Stage coordinates have y pointing up; screen coordinates have y pointing down.
  const home = () => {
    if (!mobile()) return { x: window.innerWidth - 64, y: 26 };
    // A phone has no empty corner: wherever it stood on the page it covered text or a button. It
    // stands in the top bar instead, in the gap between the logo and the bar's buttons.
    const bar = document.querySelector("header");
    const logo = bar?.firstElementChild?.getBoundingClientRect();
    const buttons = bar?.lastElementChild?.getBoundingClientRect();
    if (bar && logo && buttons && bar.childElementCount > 1 && buttons.left - logo.right >= size() + 8) {
      return { x: buttons.left - size() / 2 - 4, y: window.innerHeight - bar.getBoundingClientRect().bottom + 3 };
    }
    return { x: window.innerWidth - 40, y: 96 };
  };
  let atHome = true;
  let atSeat = false;
  const place = () => {
    hero.root.scale.setScalar(size());
    if (atHome) hero.root.position.set(home().x, home().y, 0);
    if (atSeat) reseat();
  };
  hero.setColor(themeColor("--primary"));

  let awake = false;
  let perched = false;
  let release: (() => void) | null = null;
  let travel: gsap.core.Animation | null = null;
  let gesture: gsap.core.Timeline | null = null;
  let queued: CompanionMood | null = null;
  let lastActive = 0;
  let clock = 0;
  let anticTimer = 0;
  let lastAntic = "";
  const timers: number[] = [];
  const later = (seconds: number, fn: () => void) => { timers.push(window.setTimeout(fn, seconds * 1000)); };

  const tick = (time: number, deltaMs: number) => {
    clock = time;
    hero.update(Math.min(deltaMs, 50) / 1000, time);
    if (travel?.isActive() || gesture?.isActive()) lastActive = time;
    else if (atSeat) { if (time - lastActive > SEAT_REST_AFTER) rest(); }
    else if (!atHome && time - lastActive > BACK_HOME_AFTER) goHome();
    else if (atHome && time - lastActive > PERCH_AFTER) perch();
  };
  const wake = () => {
    lastActive = clock;
    if (awake) return;
    awake = true;
    gsap.ticker.add(tick);
    release ??= stage.retain();
    if (perched) {
      perched = false;
      gesture = hero.rise();
    }
  };
  /** Stop drawing; the last frame stays on screen. */
  const rest = () => {
    awake = false;
    gsap.ticker.remove(tick);
    release?.();
    release = null;
  };
  const perch = () => {
    awake = false;
    perched = true;
    gsap.ticker.remove(tick);
    hero.perch().then(() => { if (!awake) { release?.(); release = null; } });
  };

  const fire = (x: number, stageY: number, options: Parameters<Burst["fire"]>[3]) => burst?.fire(x, window.innerHeight - stageY, PUFF[0], options);
  const arrive = (then?: () => void) => {
    hero.walking = false;
    hero.face(0, 0.35);
    then?.();
  };
  const heading = (x: number, y: number) => Math.atan2(x - hero.root.position.x, hero.root.position.y - y); // Down the screen faces the viewer.

  const runTo = (x: number, y: number, distance: number, then?: () => void) => {
    hero.face(heading(x, y));
    hero.walking = true;
    travel = gsap.to(hero.root.position, { x, y, duration: Math.min(1.2, Math.max(0.28, distance / RUN_SPEED)), ease: "power1.inOut", onComplete: () => arrive(then) });
  };

  const rideTo = (vehicle: Vehicle, x: number, y: number, distance: number, then?: () => void) => {
    const pos = hero.root.position;
    const tl = gsap.timeline({
      onComplete: () => {
        hero.moving = false;
        hero.spin.rotation.z = 0;
        hero.root.scale.setScalar(size());
        gesture = hero.dismount();
        fire(pos.x, pos.y + size() * 0.3, { sparks: 14, spread: 0.6, ring: false, colors: PUFF, duration: 0.5 });
        arrive(then);
      },
    });
    tl.add(() => { hero.face(heading(x, y)); });
    if (hero.mode !== vehicle) tl.add(hero.mount(vehicle));
    tl.add(() => { hero.moving = true; });
    if (vehicle === "bike") {
      tl.to(pos, { x, y, duration: Math.min(1.1, Math.max(0.5, distance / 820)), ease: "power2.inOut" });
    } else {
      // Take off, climb towards the viewer (a little larger), bank, and land.
      const flight = Math.min(1.8, Math.max(1, distance / 950));
      const air = { t: 0 };
      tl.to(pos, { x, y, duration: flight, ease: "power1.inOut" })
        .to(air, {
          t: 1, duration: flight, ease: "none",
          onUpdate: () => {
            const lift = Math.sin(air.t * Math.PI);
            hero.hop.position.y = lift * 2.6;
            hero.root.scale.setScalar(size() * (1 + 0.28 * lift));
            hero.spin.rotation.z = Math.sin(air.t * Math.PI * 2) * 0.22;
          },
        }, "<");
    }
    travel = tl;
  };

  /** Leave a seat or a vehicle at once, so a new trip starts cleanly. */
  const unmount = (keep?: Vehicle) => {
    if (hero.mode === "seat") hero.getUp().progress(1);
    else if (hero.mode !== "stand" && hero.mode !== keep) hero.dismount().progress(1);
    hero.moving = false;
    hero.spin.rotation.z = 0;
    hero.root.scale.setScalar(size());
  };

  const travelTo = (x: number, y: number, then?: () => void) => {
    travel?.kill();
    gesture?.progress(1);
    hero.walking = false;
    atHome = atSeat = false;
    window.clearTimeout(anticTimer);
    const distance = Math.hypot(x - hero.root.position.x, y - hero.root.position.y);
    const vehicle: Vehicle | null = distance <= RUN_UP_TO ? null : distance <= BIKE_UP_TO ? "bike" : "plane";
    unmount(vehicle ?? undefined);
    if (distance < 20) then?.();
    else if (!vehicle) runTo(x, y, distance, then);
    else rideTo(vehicle, x, y, distance, then);
  };

  // ── The running timer: sit on its Pause button and catch the eye now and then ──
  /** On the timer bar's top edge, just left of Pause: the legs hang in the gap beside the clock. */
  const seatPoint = () => {
    const bar = document.querySelector<HTMLElement>(TIMER_BAR);
    const pause = bar?.querySelector<HTMLElement>(PAUSE)?.getBoundingClientRect();
    const edge = bar?.getBoundingClientRect();
    return pause?.width && edge ? { x: pause.left - 8, y: window.innerHeight - edge.top - 1 } : null;
  };
  let timerOn = !!seatPoint();
  const reseat = () => {
    const seat = seatPoint();
    if (seat) hero.root.position.set(seat.x, seat.y, 0);
  };
  const scheduleAntic = () => {
    window.clearTimeout(anticTimer);
    anticTimer = window.setTimeout(() => {
      if (!atSeat) return;
      wake();
      reseat();
      playAntic();
      scheduleAntic();
    }, (12 + Math.random() * 13) * 1000);
  };
  const playAntic = () => {
    const choices = ANTICS.filter((name) => name !== lastAntic);
    const name = choices[Math.floor(Math.random() * choices.length)];
    lastAntic = name;
    gesture?.progress(1);
    gesture = hero[name]();
    // A small sparkle over its head, so the eye goes to it.
    const { x, y } = hero.root.position;
    fire(x, y + size() * 1.2, { sparks: 10, spread: 0.5, ring: true, colors: [themeColor("--primary"), CONFETTI[0]], duration: 0.6 });
  };
  const goSeat = () => {
    const seat = seatPoint();
    if (!seat) { timerOn = false; goHome(); return; }
    travelTo(seat.x, seat.y, () => {
      gesture = hero.sit();
      atSeat = true;
      lastActive = clock;
      scheduleAntic();
    });
  };
  const goHome = () => {
    if (timerOn) { goSeat(); return; }
    const { x, y } = home();
    travelTo(x, y, () => { atHome = true; lastActive = clock; });
  };
  let checking = false;
  const watchTimer = new MutationObserver(() => {
    if (checking) return;
    checking = true;
    requestAnimationFrame(() => {
      checking = false;
      const on = !!seatPoint();
      if (on === timerOn) return;
      timerOn = on;
      wake();
      if (on) later(0.9, () => { if (timerOn && !atSeat) goSeat(); });
      else if (atSeat) {
        atSeat = false;
        window.clearTimeout(anticTimer);
        gesture = hero.getUp();
        later(0.4, goHome);
      }
    });
  });
  watchTimer.observe(document.body, { childList: true, subtree: true });

  // ── Reactions ──
  const play = (mood: CompanionMood) => {
    gesture?.progress(1);
    gesture = { celebrate: hero.celebrate, nod: hero.nod, wave: hero.wave, shake: hero.shake, bounce: hero.bounce }[mood].call(hero);
    if (mood === "celebrate") {
      const { x, y } = hero.root.position;
      gsap.delayedCall(0.45, () => burst?.fire(x, window.innerHeight - y - size() * 2, CONFETTI[0], { sparks: 52, spread: 1.9, ring: false, colors: CONFETTI, duration: 1.3 }));
    }
  };
  const react = (mood: CompanionMood) => {
    wake();
    if (travel?.isActive()) queued = mood;
    else play(mood);
  };

  const press: Companion["press"] = (x, screenY, onControl) => {
    wake();
    // On a control it stands just below and to the left, so the control stays visible; anywhere
    // else it goes to the very spot.
    const standX = Math.min(window.innerWidth - 24, Math.max(24, onControl ? x - size() * 0.9 : x));
    const standY = Math.max(16, window.innerHeight - Math.min(window.innerHeight - 16, screenY + (onControl ? size() * 0.9 : 0)));
    travelTo(standX, standY, () => {
      const mood = queued;
      queued = null;
      if (mood) play(mood);
      else if (onControl) gesture = hero.tap();
    });
  };

  const pageChanged = () => {
    wake();
    if (atSeat) { playAntic(); return; }
    // Wait for the new page's heading (it may still be loading), then go and wave beside it.
    const visit = (tries: number) => later(0.4, () => {
      if (atSeat) return;
      const title = document.querySelector("main h1")?.getBoundingClientRect();
      if (!title?.width) {
        if (tries > 0) visit(tries - 1);
        else gesture = hero.wave();
        return;
      }
      const x = Math.min(window.innerWidth - 30, title.right + size());
      travelTo(x, Math.max(16, window.innerHeight - title.bottom), () => { gesture = hero.wave(); });
    });
    visit(6);
  };

  const look = (event: PointerEvent) => {
    if (!awake || hero.walking || hero.moving) return;
    hero.look = Math.max(-0.7, Math.min(0.7, (event.clientX - hero.root.position.x) / 500));
  };
  window.addEventListener("pointermove", look, { passive: true });
  place();
  const removeResize = stage.onResize(place);
  const theme = new MutationObserver(() => { hero.setColor(themeColor("--primary")); stage.draw(); });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  // Say hello once on arrival, then take a seat if a timer is already running.
  wake();
  gesture = hero.wave();
  if (timerOn) later(1.6, goSeat);

  return {
    press,
    pageChanged,
    react,
    dispose() {
      travel?.kill();
      gesture?.kill();
      window.clearTimeout(anticTimer);
      timers.forEach((id) => window.clearTimeout(id));
      gsap.ticker.remove(tick);
      release?.();
      watchTimer.disconnect();
      window.removeEventListener("pointermove", look);
      removeResize();
      theme.disconnect();
      hero.dispose();
      stage.draw();
    },
  };
}
