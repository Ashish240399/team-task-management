import { afterEach, expect, it, vi } from "vitest";
import { startTaps } from "./press";

const pointer = (type: string, init: { pointerType: string; x: number; y: number; id?: number }) => {
  const event = new MouseEvent(type, { bubbles: true, button: 0, clientX: init.x, clientY: init.y });
  Object.assign(event, { pointerType: init.pointerType, pointerId: init.id ?? 1, isPrimary: true });
  document.body.dispatchEvent(event);
};

let stop: () => void;
afterEach(() => stop());

it("counts a mouse press as soon as the button goes down", () => {
  const onTap = vi.fn();
  stop = startTaps(onTap);
  pointer("pointerdown", { pointerType: "mouse", x: 40, y: 50 });
  expect(onTap).toHaveBeenCalledWith(40, 50, document.body);
});

it("counts a finger only when it lifts without moving", () => {
  const onTap = vi.fn();
  stop = startTaps(onTap);
  pointer("pointerdown", { pointerType: "touch", x: 40, y: 50 });
  expect(onTap).not.toHaveBeenCalled();
  pointer("pointerup", { pointerType: "touch", x: 43, y: 52 });
  expect(onTap).toHaveBeenCalledExactlyOnceWith(40, 50, document.body);
});

it("ignores a touch that turns into a scroll", () => {
  const onTap = vi.fn();
  stop = startTaps(onTap);
  // The browser takes the gesture over and cancels the pointer.
  pointer("pointerdown", { pointerType: "touch", x: 40, y: 300 });
  pointer("pointercancel", { pointerType: "touch", x: 40, y: 280 });
  pointer("pointerup", { pointerType: "touch", x: 40, y: 100 });
  // A drag that ends far from where it began, with no cancel, is not a tap either.
  pointer("pointerdown", { pointerType: "touch", x: 40, y: 300, id: 2 });
  pointer("pointerup", { pointerType: "touch", x: 40, y: 240, id: 2 });
  expect(onTap).not.toHaveBeenCalled();
});
