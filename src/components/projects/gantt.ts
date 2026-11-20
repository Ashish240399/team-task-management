import { addDays, daysBetween } from "@/lib/domain/capacity";

export function ganttRange(input: { today: string; startDate: string; deadline: string; finishes: (string | null)[] }) {
  const from = [input.today, input.startDate].sort()[0];
  const lastFinish = input.finishes.filter((f): f is string => !!f).sort().at(-1) ?? input.deadline;
  const to = addDays([input.deadline, lastFinish].sort().at(-1)!, 1);
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  return { from, to, days };
}

export function bar(from: string, start: string | null, finish: string | null) {
  if (!start || !finish) return null;
  return { offset: daysBetween(from, start), length: daysBetween(start, finish) + 1 };
}
