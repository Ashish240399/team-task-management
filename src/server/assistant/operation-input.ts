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

/** Record selectors are names/titles in the UI; only server tools handle their IDs. */
export const referenceFields = {
  projectId: { kind: "projects", label: "project name or code" },
  sprintId: { kind: "sprints", label: "sprint name" },
  itemId: { kind: "items", label: "task or subtask title" },
  workItemId: { kind: "items", label: "task or subtask title" },
  parentId: { kind: "items", label: "parent task title" },
  providerItemId: { kind: "items", label: "provider task title" },
  assigneeId: { kind: "users", label: "assignee name" },
  memberIds: { kind: "users", label: "project members" },
  addMemberIds: { kind: "users", label: "members to add" },
  removeMemberIds: { kind: "users", label: "members to remove" },
  userId: { kind: "users", label: "teammate name" },
  providerId: { kind: "users", label: "provider name" },
  requesterId: { kind: "users", label: "requester name" },
  authorId: { kind: "users", label: "author name" },
  developerId: { kind: "users", label: "developer name" },
  qaUserId: { kind: "users", label: "QA teammate name" },
  commentId: { kind: "comments", label: "comment text and task" },
  issueId: { kind: "issues", label: "issue number or title" },
  dependencyId: { kind: "dependencies", label: "dependency description" },
  depId: { kind: "dependencies", label: "dependency description" },
  logId: { kind: "timeLogs", label: "time entry (task and date)" },
  timeLogId: { kind: "timeLogs", label: "time entry (task and date)" },
  correctionId: { kind: "timeCorrections", label: "time correction (task and date)" },
  submissionId: { kind: "submissions", label: "submission (task or commit link)" },
  leaveId: { kind: "leaves", label: "leave or holiday (name and dates)" },
  notificationIds: { kind: "notifications", label: "notifications" },
  orderedItemIds: { kind: "items", label: "task titles in the desired order" },
  blockerIds: { kind: "items", label: "blocking task titles" },
  blockedByItemIds: { kind: "items", label: "blocking task titles" },
} as const;
export function referenceField(key: string) {
  return Object.hasOwn(referenceFields, key) ? referenceFields[key as keyof typeof referenceFields] : undefined;
}

/** Keep numeric/enum output hints, but derive required inputs from Zod's input contract.
 * Output schemas mark defaulted fields as required, which makes the bot ask for them.
 */
export function operationInputSchema(operation: OperationDefinition) {
  const schema = z.toJSONSchema(operation.schema, { unrepresentable: "any" });
  const input = z.toJSONSchema(operation.schema, { unrepresentable: "any", io: "input" });
  function visit(node: Record<string, unknown>, source: Record<string, unknown>) {
    if (object(node.properties)) {
      const required = Array.isArray(source.required) ? [...source.required] : [];
      node.required = required;
      const inputProperties = object(source.properties) ? source.properties : {};
      for (const [key, child] of Object.entries(node.properties)) {
        if (!object(child)) continue;
        if (key === "tempId" && ["previewChangeRequestAction", "applyChangeRequestAction"].includes(operation.id)) {
          delete node.properties[key];
          node.required = required.filter(name => name !== key);
          continue;
        }
        const reference = referenceField(key);
        if (reference) child.description = `Select by ${reference.label}. Resolve using resolve_admin_reference kind=${reference.kind}; never ask the Admin for an internal ID. ${child.description ?? ""}`.trim();
        visit(child, object(inputProperties[key]) ? inputProperties[key] : {});
      }
    }
    for (const key of ["items", "anyOf", "oneOf", "allOf"]) {
      const child = node[key], incoming = source[key];
      if (Array.isArray(child)) child.forEach((entry, index) => { if (object(entry)) visit(entry, Array.isArray(incoming) && object(incoming[index]) ? incoming[index] : {}); });
      else if (object(child)) visit(child, object(incoming) ? incoming : {});
    }
  }
  visit(schema, input);
  return schema as { properties?: Record<string, unknown>; required?: string[] };
}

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
    // A single recognized role is the same choice as a one-item roles array.
    // Unknown values remain untouched so validation can ask for clarification.
    if (path.at(-1) === "roles" && node.type === "array" && typeof value === "string" && node.items?.enum?.includes(value)) return [value];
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
  if (["createUserAction", "updateUserAction"].includes(operation.id)) {
    // The UI calls members developers; keep the persisted permission value canonical.
    const role = (value: unknown) => value === "developer" ? "member" : value;
    fields.roles = Array.isArray(fields.roles) ? fields.roles.map(role) : role(fields.roles);
  }
  if (operation.id === "updateProjectAction") {
    if (fields.memberIds !== undefined && (fields.addMemberIds !== undefined || fields.removeMemberIds !== undefined)) {
      issues.push({ field: "memberIds", message: "Choose either an explicit full member-list replacement or additions/removals. Do not combine them or guess which instruction takes priority." });
    }
    if (Array.isArray(fields.addMemberIds) && Array.isArray(fields.removeMemberIds) && fields.addMemberIds.some(id => (fields.removeMemberIds as unknown[]).includes(id))) {
      issues.push({ field: "addMemberIds", message: "The same teammate cannot be added and removed in one action. Ask which membership change the Admin intends." });
    }
  }
  if (operation.id === "approveProposalAction" && fields.approve === false) {
    // Rejection ignores the previous approval estimate/range, just like the UI action.
    delete fields.estimateHours;
    delete fields.range;
    delete fields.decision;
  }
  if (["previewChangeRequestAction", "applyChangeRequestAction"].includes(operation.id) && Array.isArray(fields.changes)) {
    // UI rows generate their own local keys. Keep them stable across preview/draft retries.
    const used = new Set(fields.changes.filter(object).map(row => row.tempId));
    let next = 1;
    fields.changes = fields.changes.map(row => {
      if (!object(row) || row.kind !== "add" || row.tempId !== undefined) return row;
      while (used.has(`assistant-add-${next}`)) next++;
      const tempId = `assistant-add-${next++}`;
      used.add(tempId);
      return { ...row, tempId };
    });
  }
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
