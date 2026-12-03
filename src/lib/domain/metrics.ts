import { isFinished } from "./workflow";

export type MetricItem = {
  estimateHours: number;
  devMin: number;
  reworkMin: number;
  status: string;
  submissions: { number: number; qaResult: string }[];
};
export type MetricDep = {
  requesterId: string;
  providerId: string | null;
  keepWorking: boolean;
  createdAt: number;
  ackAt: number | null;
  deliveredAt: number | null;
  resolvedAt: number | null;
};
export type Sampled = { value: number | null; sample: number };

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const r2 = (n: number) => Math.round(n * 100) / 100;
const HOUR = 3_600_000;

/** §5.11 performance metrics for one person over a period. Every ratio carries its sample size. */
export function computeMetrics(input: {
  userId: string;
  items: MetricItem[];
  deps: MetricDep[];
  workedMin: number;
  capacityHours: number;
  tolerancePct: number;
  now: number;
}) {
  const done = input.items.filter((i) => isFinished(i.status));
  const timed = done.filter((i) => i.devMin > 0);
  const est = timed.reduce((s, i) => s + i.estimateHours, 0);
  const dev = timed.reduce((s, i) => s + i.devMin / 60, 0);

  const within = done.filter((i) => i.devMin / 60 <= i.estimateHours * (1 + input.tolerancePct / 100));
  const qad = done.filter((i) => i.submissions.some((s) => s.qaResult === "pass" || s.qaResult === "fail"));
  const firstPass = qad.filter((i) => i.submissions.find((s) => s.number === 1)?.qaResult === "pass");
  const passNumbers = qad.map((i) => i.submissions.find((s) => s.qaResult === "pass")?.number).filter((n): n is number => !!n);

  const blockedMs = input.deps
    .filter((d) => d.requesterId === input.userId && !d.keepWorking)
    .reduce((s, d) => s + ((d.resolvedAt ?? input.now) - d.createdAt), 0);
  const asProvider = input.deps.filter((d) => d.providerId === input.userId);
  const ack = asProvider.filter((d) => d.ackAt).map((d) => (d.ackAt! - d.createdAt) / HOUR);
  const deliver = asProvider.filter((d) => d.deliveredAt).map((d) => (d.deliveredAt! - d.createdAt) / HOUR);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : null);

  return {
    estimateAccuracy: { value: dev ? r2(est / dev) : null, sample: timed.length } as Sampled,
    withinEstimateRate: { value: pct(within.length, done.length), sample: done.length } as Sampled,
    qaFirstPassRate: { value: pct(firstPass.length, qad.length), sample: qad.length } as Sampled,
    avgSubmissionsToPass: { value: passNumbers.length ? r1(passNumbers.reduce((a, b) => a + b, 0) / passNumbers.length) : null, sample: passNumbers.length } as Sampled,
    reworkHours: r1(input.items.reduce((s, i) => s + i.reworkMin, 0) / 60),
    blockedHours: r1(blockedMs / HOUR),
    responsiveness: { ackHours: median(ack) === null ? null : r1(median(ack)!), deliverHours: median(deliver) === null ? null : r1(median(deliver)!), sample: asProvider.length },
    timesCausedBlock: asProvider.filter((d) => !d.keepWorking).length,
    utilization: input.capacityHours ? Math.round((input.workedMin / 60 / input.capacityHours) * 100) : null,
    throughput: { items: done.length, hours: r2(done.reduce((s, i) => s + i.estimateHours, 0)) },
  };
}
export type Metrics = ReturnType<typeof computeMetrics>;
