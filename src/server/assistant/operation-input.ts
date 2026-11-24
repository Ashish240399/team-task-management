import "server-only";
import { z } from "zod";
import { isCalendarDate } from "@/lib/domain/sprints";
import type { OperationDefinition } from "./operation-definition";

type SchemaNode = {
  type?: string | string[]; format?: string; const?: unknown; enum?: unknown[];
  properties?: Record<string, SchemaNode>; items?: SchemaNode;
  anyOf?: SchemaNode[]; oneOf?: SchemaNode[]; additionalProperties?: boolean;
};
type ContractIssue = { field: string; message: string };

/** Tool-contract mistakes belong to the model, not the Admin's missing-value questions. */
export class OperationInputError extends Error {
  replaceDraftRequired = false;
  constructor(readonly operation: string, readonly issues: ContractIssue[]) {
    super("The assistant's action input does not match the operation contract.");
  }
}

const aliases: Record<string, Record<string, string>> = {
  createProjectAction: { title: "name", endDate: "deadline" },
  updateProjectAction: { title: "name" },
  saveSprintAction: { reschedulingAllowed: "rescheduleWork" },
};
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

function matchesBranch(schema: SchemaNode, value: unknown): boolean {
  if ("const" in schema && schema.const !== value || schema.enum && !schema.enum.includes(value)) return false;
  if (schema.type) {
    const type = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
    if (!(Array.isArray(schema.type) ? schema.type : [schema.type]).includes(type)) return false;
  }
  return !object(value) || !schema.properties || Object.entries(schema.properties).every(([key, node]) =>
    !(key in value) || !("const" in node) || matchesBranch(node, value[key]));
}

/** Only calendar contracts accept serialized UTC midnight dates; instants never change. */
export function normalizeOperationInput(operation: OperationDefinition, input: Record<string, unknown>): Record<string, unknown> {
  const schema = z.toJSONSchema(operation.schema, { unrepresentable: "any" }) as SchemaNode;
  const issues: ContractIssue[] = [];
  function normalize(node: SchemaNode, value: unknown, path: string[]): unknown {
    const variants = node.anyOf ?? node.oneOf;
    if (variants) {
      const matching = variants.filter(branch => matchesBranch(branch, value));
      // Never choose between ambiguous alternatives with different meanings.
      if (matching.length === 1) return normalize(matching[0], value, path);
      const literal = matching.filter(branch => "const" in branch && branch.const === value);
      if (literal.length === 1) return normalize(literal[0], value, path);
      issues.push({ field: path.join(".") || "input", message: "The input does not select one valid contract variant. Use the exact selector and structure from describe_admin_action; ask the Admin only if their intended operation is unclear." });
      return value;
    }
    if (node.format === "date" && typeof value === "string") {
      const serialized = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.0{1,3})?(?:Z|\+00:00)$/.exec(value);
      if (serialized && isCalendarDate(serialized[1])) return serialized[1];
    }
    if (Array.isArray(value) && node.items) return value.map((entry, index) => normalize(node.items!, entry, [...path, String(index)]));
    if (object(value) && node.properties) {
      return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined).map(([key, entry]) => {
        const child = Object.hasOwn(node.properties!, key) ? node.properties![key] : undefined;
        if (!child && node.additionalProperties === false) issues.push({ field: [...path, key].join("."), message: "Unknown field. Use only the exact fields returned by describe_admin_action; preserve the Admin's intent when repairing it." });
        return [key, child ? normalize(child, entry, [...path, key]) : entry];
      }));
    }
    return value;
  }
  const fields = { ...input };
  for (const [alias, canonical] of Object.entries(aliases[operation.id] ?? {})) {
    if (!Object.hasOwn(fields, alias) || fields[alias] === undefined || !Object.hasOwn(operation.schema.shape, canonical)) continue;
    const node = schema.properties?.[canonical];
    const original = node ? normalize(node, fields[canonical], [canonical]) : fields[canonical];
    const replacement = node ? normalize(node, fields[alias], [canonical]) : fields[alias];
    if (original !== undefined && JSON.stringify(original) !== JSON.stringify(replacement)) {
      issues.push({ field: canonical, message: `Conflicting fields: ${alias} and ${canonical}. Do not guess which value was intended; resolve the conflict from the Admin's instructions or ask them.` });
    } else fields[canonical] = replacement;
    delete fields[alias];
  }
  const normalized = normalize(schema, fields, []) as Record<string, unknown>;
  if (issues.length) throw new OperationInputError(operation.id, issues);
  return normalized;
}
