"use client";
import { useId } from "react";
import { fromZonedTime, formatInTimeZone } from "date-fns-tz";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ORIGINS, ORIGIN_LABEL, type Origin } from "@/lib/domain/origin";

const TZ = "Asia/Kolkata";
export const istLocalToIso = (local: string) => fromZonedTime(`${local}:00`, TZ).toISOString();
export const isoToIstLocal = (iso: string) => formatInTimeZone(new Date(iso), TZ, "yyyy-MM-dd'T'HH:mm");

export type RequestValue = { origin: Origin; requestedBy: string; requestedAt: string };

const HINT: Record<Origin, string> = {
  original: "Part of the PRD you planned from",
  late_stakeholder: "Asked for after the plan was made",
  late_missed: "You found it later — tagged to you",
};

/** Who asked for the work, when, and whether it's original scope or late. */
export function RequestFields({
  value,
  onChange,
  suggestions,
  adminName,
  showOrigin = true,
}: {
  value: RequestValue;
  onChange: (v: RequestValue) => void;
  suggestions: string[];
  adminName: string;
  showOrigin?: boolean;
}) {
  const id = useId();
  const nowLocal = isoToIstLocal(new Date().toISOString());
  return (
    <fieldset className="space-y-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">Requested</legend>
      {showOrigin && (
        <RadioGroup
          value={value.origin}
          onValueChange={(o) => onChange({ ...value, origin: o as Origin, requestedBy: o === "late_missed" ? adminName : value.requestedBy })}
          className="grid gap-2 sm:grid-cols-3"
        >
          {ORIGINS.map((o) => (
            <Label key={o} htmlFor={`${id}-${o}`} className="flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent">
              <RadioGroupItem id={`${id}-${o}`} value={o} aria-label={ORIGIN_LABEL[o]} className="mt-0.5" />
              <span>
                <span className="block text-sm font-medium">{ORIGIN_LABEL[o]}</span>
                <span className="block text-xs text-muted-foreground">{HINT[o]}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-by`}>Requested by</Label>
          <Input
            id={`${id}-by`}
            className="h-10"
            list={`${id}-names`}
            autoComplete="off"
            value={value.requestedBy}
            placeholder="Name of the person who asked"
            onChange={(e) => onChange({ ...value, requestedBy: e.target.value })}
          />
          <datalist id={`${id}-names`}>{suggestions.map((n) => <option key={n} value={n} />)}</datalist>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-at`}>Requested on</Label>
          <Input
            id={`${id}-at`}
            type="datetime-local"
            className="h-10"
            max={nowLocal}
            value={isoToIstLocal(value.requestedAt)}
            onChange={(e) => e.target.value && onChange({ ...value, requestedAt: istLocalToIso(e.target.value) })}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Times are in IST. Backdate it to when they actually asked.</p>
    </fieldset>
  );
}
