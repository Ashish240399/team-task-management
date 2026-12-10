/** How the hero companion should react. */
export type CompanionMood = "celebrate" | "nod" | "wave" | "shake" | "bounce";
/** Which screen effect an action's result plays. */
export type ActionEffect = "start" | "pause" | "complete" | "create" | "delete" | "error" | "success";
export type Reaction = { mood: CompanionMood; effect: ActionEffect };

const MOOD_EVENT = "teamtrack:companion";
const TOGGLE_EVENT = "teamtrack:companion-toggle";
const STORAGE_KEY = "teamtrack:companion";

/** Report how an action really ended, so the hero and the screen effects react. Safe to call anywhere, including on the server. */
export function cheer(mood: CompanionMood, effect: ActionEffect = "success") {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<Reaction>(MOOD_EVENT, { detail: { mood, effect } }));
}

export function onCheer(listener: (reaction: Reaction) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<Reaction>).detail);
  window.addEventListener(MOOD_EVENT, handler);
  return () => window.removeEventListener(MOOD_EVENT, handler);
}

/** The companion is on unless the person switched it off in the Appearance menu. */
export function companionEnabled() {
  try { return localStorage.getItem(STORAGE_KEY) !== "off"; } catch { return true; }
}

export function setCompanionEnabled(on: boolean) {
  try { localStorage.setItem(STORAGE_KEY, on ? "on" : "off"); } catch { /* Private mode: the choice lasts this page. */ }
  window.dispatchEvent(new CustomEvent<boolean>(TOGGLE_EVENT, { detail: on }));
}

export function onCompanionToggle(listener: (on: boolean) => void) {
  const handler = (event: Event) => listener((event as CustomEvent<boolean>).detail);
  window.addEventListener(TOGGLE_EVENT, handler);
  return () => window.removeEventListener(TOGGLE_EVENT, handler);
}

/** Making or finishing something is worth a celebration; removing something gets a wave goodbye. */
export function moodFor(message: string): CompanionMood {
  if (/creat|added|submit|approv|complet|ready for prod|import|done|merged|accepted/i.test(message)) return "celebrate";
  if (/delet|remov|archiv|declin|reject|paused/i.test(message)) return "wave";
  if (/start|resum|assign|sent|saved|updated|confirm/i.test(message)) return "bounce";
  return "nod";
}

/** The screen effect that fits a success message. */
export function effectFor(message: string): ActionEffect {
  if (/paus/i.test(message)) return "pause";
  if (/start|resum/i.test(message)) return "start";
  if (/submit|complet|ready for prod|done|approv|accepted|merged/i.test(message)) return "complete";
  if (/creat|added|import|raised/i.test(message)) return "create";
  if (/delet|remov|archiv/i.test(message)) return "delete";
  return "success";
}

/**
 * Success and error toasts are how every screen reports a result, so watching them lets the hero
 * and the screen effects react to actions across the whole app without each feature calling them.
 */
export function watchToasts(listener: (reaction: Reaction) => void) {
  const seen = new WeakSet<Element>();
  const check = (toast: Element) => {
    if (seen.has(toast)) return;
    const type = toast.getAttribute("data-type");
    const message = toast.textContent ?? "";
    if (type === "success") { seen.add(toast); listener({ mood: moodFor(message), effect: effectFor(message) }); }
    else if (type === "error") { seen.add(toast); listener({ mood: "shake", effect: "error" }); }
  };
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches("[data-sonner-toast]")) check(node);
        node.querySelectorAll("[data-sonner-toast]").forEach(check);
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => observer.disconnect();
}
