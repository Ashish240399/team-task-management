import "server-only";
import type { z } from "zod";
import type { ActionResult } from "@/server/action";

export type OperationDefinition = {
  id: string; title: string; schema: z.ZodObject;
  mode: "action" | "secure" | "browser";
  secretFields: readonly string[]; readOnly?: boolean; browser?: "push" | "export" | "csv" | "xlsx";
  execute?: (input: Record<string, unknown>) => Promise<ActionResult<unknown>>;
  resultHref?: (input: Record<string, unknown>, data: unknown) => string | undefined;
};

export function defineOperation<S extends z.ZodObject>(options: {
  id: string; title: string; schema: S;
  mode?: OperationDefinition["mode"]; secretFields?: readonly string[];
  readOnly?: boolean; browser?: OperationDefinition["browser"];
  execute?: (input: z.output<S>) => Promise<ActionResult<unknown>>;
  resultHref?: (input: z.output<S>, data: unknown) => string | undefined;
}): OperationDefinition {
  return {
    ...options, mode: options.mode ?? "action", secretFields: options.secretFields ?? [],
    execute: options.execute ? async input => options.execute!(options.schema.parse(input)) : undefined,
    resultHref: options.resultHref ? (input, data) => options.resultHref!(options.schema.parse(input), data) : undefined,
  };
}
