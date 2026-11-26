import "server-only";
import { randomUUID } from "node:crypto";
import { commandPreviewSchema, type CommandPreview } from "@/lib/assistant/command-contracts";
import { redactSecrets } from "@/lib/assistant/contracts";
import { DB_UNREACHABLE_MESSAGE } from "@/lib/errors";
import type { AssistantIdentity } from "./store";
import type { OperationDefinition } from "./operation-definition";
import { AssistantError } from "./policy";
import { withAssistantAudit } from "./audit-context";
import { normalizeOperationInput, operationInputSchema, OperationInputError, referenceField } from "./operation-input";

export type StoredCommand = CommandPreview & { suppliedFields?: Record<string, unknown>; ownerId: string; sessionHash: string; conversationId: string; fingerprint: string; createdAt: string; retainedUntil: string };
export type CommandRepository = {
  current(identity: AssistantIdentity, conversationId: string): Promise<StoredCommand | null>;
  get(identity: AssistantIdentity, conversationId: string, id: string): Promise<StoredCommand | null>;
  save(identity: AssistantIdentity, command: StoredCommand, previousRevision?: number): Promise<void>;
  claim(identity: AssistantIdentity, conversationId: string, id: string, revision: number): Promise<StoredCommand | null>;
  finish(identity: AssistantIdentity, command: StoredCommand): Promise<void>;
};
export type CommandContext = {
  hydrate(operation: string, fields: Record<string, unknown>): Promise<Record<string, unknown>>;
  inspect(operation: string, fields: Record<string, unknown>): Promise<{ fingerprint: string; labels: Record<string, string>; details?: { label: string; value: string }[]; displayValues?: Record<string, string> }>;
  requirements?(operation: string, fields: Record<string, unknown>): Promise<{ field: string; message: string }[]>;
};
export type CommandOutcome = { command: CommandPreview; sensitiveResult?: string; browser?: "push" | "export" | "csv" | "xlsx"; signedOut?: boolean };
type Dependencies = { identity: AssistantIdentity; authorize: () => Promise<unknown>; operations: readonly OperationDefinition[]; repository: CommandRepository; context: CommandContext; transaction?: <T>(operation: () => Promise<T>) => Promise<T>; cancelBrowser?: (command: StoredCommand) => Promise<void> };
class DeclinedAction extends Error {}
const labelFor = (key: string) => ({ name: "name", code: "project code", startDate: "start date (YYYY-MM-DD)", deadline: "end date (YYYY-MM-DD)", priority: "priority (low, medium, high or critical)", memberIds: "project members", assigneeId: "assignee", estimateHours: "estimated hours", qaRequired: "QA required", currentPassword: "Current password", newPassword: "New password", password: "Password" }[key] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/Id(s)?$/, " ID$1"));

const displayLabelFor = (key: string) => ({ name: "Name", username: "Username", roles: "Roles", capacityHoursPerDay: "Capacity hours per day", priority: "Priority", projectId: "Project", sprintId: "Sprint", memberIds: "Project members", addMemberIds: "Members to add", removeMemberIds: "Members to remove", assigneeId: "Assignee", estimateHours: "Estimated hours", startDate: "Start date", deadline: "End date", commitIndex: "Existing commit link to correct" }[key] ?? (referenceField(key)?.label ?? labelFor(key)).replace(/^./, letter => letter.toUpperCase()));

function cleanFields(input: Record<string, unknown>, depth = 0): Record<string, unknown> {
  if (depth > 8 || Object.keys(input).length > 100) throw new AssistantError("This action is too large. Please split it into smaller steps.");
  const clean = (value: unknown): unknown => typeof value === "string" ? redactSecrets(value) : Array.isArray(value) ? value.map(v => clean(v)) : value && typeof value === "object" ? cleanFields(value as Record<string, unknown>, depth + 1) : value;
  return Object.fromEntries(Object.entries(input).map(([key, value]) => {
    if (["__proto__", "constructor", "prototype"].includes(key)) throw new AssistantError("Invalid action field.");
    if (/password|secret|api[_-]?key|token|cookie|cipher/i.test(key)) throw new AssistantError("Enter credentials only through the secure chat controls.");
    return [key, clean(value)];
  }));
}
function mergeFields(before: Record<string, unknown>, patch: Record<string, unknown>): Record<string, unknown> {
  const result = { ...before };
  for (const [key, value] of Object.entries(patch)) result[key] = value && typeof value === "object" && !Array.isArray(value) && result[key] && typeof result[key] === "object" && !Array.isArray(result[key]) ? mergeFields(result[key] as Record<string, unknown>, value as Record<string, unknown>) : value;
  return result;
}
function publicPreview(command: StoredCommand): CommandPreview {
  // Earlier documents omitted empty fields because Mongoose minimized nested objects.
  const { id, operation, title, revision, status, fields = {}, missing, display, secretFields, secureInputs, browser, expiresAt, result } = command;
  return commandPreviewSchema.parse({ id, operation, title, revision, status, fields, missing, display, secretFields, secureInputs, ...(browser ? { browser } : {}), expiresAt, ...(result ? { result } : {}) });
}
function validation(operation: OperationDefinition, fields: Record<string, unknown>) {
  const placeholders = Object.fromEntries(operation.secretFields.map(key => [key, "secure-input-placeholder-123456"]));
  const parsed = operation.schema.safeParse({ ...fields, ...placeholders });
  const issues = parsed.success ? [] : parsed.error.issues.filter(issue => !operation.secretFields.includes(String(issue.path[0])));
  const invalidRoles = ["createUserAction", "updateUserAction"].includes(operation.id) && issues.some(issue => issue.path[0] === "roles");
  const missing = issues.filter(issue => !invalidRoles || issue.path[0] !== "roles").map(issue => {
    const value = issue.path.reduce<unknown>((value, key) => value && typeof value === "object" ? (value as Record<PropertyKey, unknown>)[key] : undefined, fields);
    const key = String(issue.path.at(-1) ?? "input");
    const label = referenceField(key)?.label ?? (key === "commitIndex" ? "existing commit link to correct" : labelFor(key));
    return { field: issue.path.join(".") || "input", message: issue.code === "custom" ? issue.message : value === undefined && issue.path.length ? `What is the ${label}${issue.path.length > 1 ? ` (${issue.path.slice(0, -1).join(".")})` : ""}?` : `${label}: ${issue.message}` };
  });
  if (invalidRoles) missing.push({ field: "roles", message: "Choose Developer, QA tester, or both." });
  const normalized = Object.fromEntries(Object.entries(parsed.success ? parsed.data : fields).filter(([key]) => key in operation.schema.shape && !operation.secretFields.includes(key)));
  return { missing, fields: normalized };
}

export function createCommandService(deps: Dependencies) {
  const findOperation = (id: string) => {
    const op = deps.operations.find(o => o.id === id);
    if (!op) throw new AssistantError("This Admin operation is not supported.");
    return op;
  };
  const current = async (conversationId: string) => { await deps.authorize(); const command = await deps.repository.current(deps.identity, conversationId); return command ? publicPreview(command) : null; };

  async function invalidate(conversationId: string, reason: string): Promise<CommandPreview | null> {
    await deps.authorize();
    const previous = await deps.repository.current(deps.identity, conversationId);
    if (!previous) return null;
    if (previous.status !== "ready") return publicPreview(previous);
    const command: StoredCommand = { ...previous, status: "stale", revision: previous.revision + 1,
      result: { text: redactSecrets(reason) } };
    await deps.repository.save(deps.identity, command, previous.revision);
    return publicPreview(command);
  }

  async function prepare(conversationId: string, operationId: string, patch: Record<string, unknown>, replaceDraft = false) {
    await deps.authorize();
    const operation = findOperation(operationId);
    if (operation.secretFields.some(key => key in patch)) throw new AssistantError("Enter passwords only in the secure inputs on the chat confirmation card.");
    if (JSON.stringify(patch).length > 24000) throw new AssistantError("This action is too large.");
    const previous = await deps.repository.current(deps.identity, conversationId);
    if (previous) previous.fields ??= {}; // Legacy empty-input drafts can be repeated or replaced.
    if (previous?.status === "running") throw new AssistantError("An action is still running. Check its outcome before starting another.", 409);
    if (previous?.status === "unknown") throw new AssistantError("The last action has an uncertain outcome. Check the affected records before starting another action.", 409);
    const continuing = previous?.operation === operationId && ["needs_input", "ready", "stale"].includes(previous.status);
    const correcting = previous?.operation === operationId && previous.status === "failed";
    try {
      const incoming = normalizeOperationInput(operation, cleanFields(patch));
      const editTarget = ({ updateProjectAction: "projectId", updateItemAction: "itemId", updateUserAction: "userId", saveSprintAction: "sprintId", approveProposalAction: "itemId", adminEditLogAction: "logId", requestCorrectionAction: "logId", convertDependencyAction: "dependencyId", fixCommitLinkAction: "submissionId" } as Record<string, string>)[operationId];
      const targetChanged = editTarget && previous && editTarget in incoming && incoming[editTarget] !== previous.fields[editTarget];
      let merged: Record<string, unknown>;
      try {
        merged = normalizeOperationInput(operation, mergeFields((continuing || correcting) && !targetChanged && !replaceDraft ? previous!.suppliedFields ?? previous!.fields : {}, incoming));
      } catch (error) {
        if (error instanceof OperationInputError) error.replaceDraftRequired = true;
        throw error;
      }
      // Keep the last server-derived proposal key only as acceptance provenance, never as an
      // Admin-supplied field. The context resets consent if the actual impact has changed.
      const previousDecision = !targetChanged && previous?.fields.decision && typeof previous.fields.decision === "object" ? previous.fields.decision as Record<string, unknown> : undefined;
      const decision = merged.decision && typeof merged.decision === "object" ? merged.decision as Record<string, unknown> : undefined;
      const hydrationInput = operationId === "approveProposalAction" && previousDecision?.impactKey && decision ? { ...merged, decision: { ...decision, impactKey: previousDecision.impactKey } } : merged;
      const fields = normalizeOperationInput(operation, await deps.context.hydrate(operationId, hydrationInput));
      if (decision?.scopeConfirmed === true && fields.decision && typeof fields.decision === "object" && (fields.decision as Record<string, unknown>).scopeConfirmed === false) decision.scopeConfirmed = false;
      const validated = validation(operation, fields);
      validated.missing.push(...await deps.context.requirements?.(operationId, fields) ?? []);
      // Invalid/unresolved IDs are clarification issues; inspect only fields that already have valid identifier shape.
      const context = await deps.context.inspect(operationId, validated.fields);
      const now = new Date();
      const command: StoredCommand = {
        id: continuing ? previous!.id : randomUUID(), operation: operationId, title: operation.title,
        revision: continuing ? previous!.revision + 1 : 1, status: validated.missing.length ? "needs_input" : "ready",
        fields: validated.fields, missing: validated.missing,
        suppliedFields: Object.fromEntries(Object.entries(merged).filter(([key]) => key in operation.schema.shape && !operation.secretFields.includes(key))),
        display: [...Object.entries(validated.fields).map(([key, value]) => ({ label: displayLabelFor(key), value: editTarget && Object.hasOwn(merged, key) && typeof value === "string" && !value.trim() ? "Cleared" : context.displayValues?.[key] ?? (typeof value === "string" && context.labels[value] ? context.labels[value] : Array.isArray(value) ? value.map(v => context.labels[String(v)] ?? (typeof v === "object" ? JSON.stringify(v) : String(v))).join(", ") || "None" : typeof value === "object" ? JSON.stringify(value) : String(value)) })), ...context.details ?? []],
        secretFields: [...operation.secretFields], secureInputs: operation.secretFields.map(name => ({ name, label: labelFor(name), required: !operation.schema.shape[name]?.safeParse(undefined).success })),
        ...(operation.browser ? { browser: operation.browser } : {}), expiresAt: new Date(now.getTime() + 10 * 60000).toISOString(),
        ownerId: deps.identity.userId, sessionHash: deps.identity.sessionHash, conversationId, fingerprint: context.fingerprint,
        createdAt: continuing ? previous!.createdAt : new Date(Math.max(now.getTime(), previous ? Date.parse(previous.createdAt) + 1 : 0)).toISOString(), retainedUntil: new Date(now.getTime() + 7 * 86400000).toISOString(),
      };
      if (!continuing && previous && ["needs_input", "ready", "stale"].includes(previous.status)) {
        await deps.repository.save(deps.identity, { ...previous, revision: previous.revision + 1, status: "cancelled", result: { text: "Superseded by a different action. No operation was executed." } }, previous.revision);
      }
      await deps.repository.save(deps.identity, command, continuing ? previous!.revision : undefined);
      return publicPreview(command);
    } catch (error) {
      if (error instanceof OperationInputError) await invalidate(conversationId, "The requested correction needs clarification. Review a fresh preview before confirming.");
      throw error;
    }
  }

  async function confirm(conversationId: string, id: string, revision: number, secretValues: Record<string, string> = {}): Promise<CommandOutcome> {
    await deps.authorize();
    const existing = await deps.repository.get(deps.identity, conversationId, id);
    if (!existing) throw new AssistantError("This command is unavailable.", 404);
    if (["succeeded", "unknown", "failed", "awaiting_browser"].includes(existing.status)) return { command: publicPreview(existing) };
    if (existing.status !== "ready" || existing.revision !== revision || Date.parse(existing.expiresAt) <= Date.now()) throw new AssistantError("This preview is incomplete, changed or expired. Ask the assistant to prepare it again.", 409);
    const operation = findOperation(existing.operation);
    if (Object.keys(secretValues).some(key => !operation.secretFields.includes(key))) throw new AssistantError("Unexpected secure input.");
    const parsed = operation.schema.safeParse({ ...existing.fields, ...secretValues });
    if (!parsed.success) throw new AssistantError(parsed.error.issues.map(issue => `${String(issue.path[0] ?? "input")}: ${issue.message}`).join("; "));
    const command = await deps.repository.claim(deps.identity, conversationId, id, revision);
    if (!command) throw new AssistantError("This command is already running or its preview changed. Refresh the conversation.", 409);
    command.fields ??= {}; // Restore empty inputs omitted by legacy persisted commands.
    const perform = async (): Promise<CommandOutcome> => {
      await deps.authorize();
      const context = await deps.context.inspect(operation.id, command.fields);
      if (context.fingerprint !== command.fingerprint) {
        command.status = "stale"; command.revision++;
        command.result = { text: "The affected records changed. Ask for a fresh preview before confirming." };
        await deps.repository.finish(deps.identity, command);
        throw new AssistantError(command.result.text, 409);
      }
      const requirements = await deps.context.requirements?.(operation.id, command.fields) ?? [];
      if (requirements.length) {
        command.status = "needs_input"; command.revision++; command.missing = requirements;
        await deps.repository.finish(deps.identity, command);
        return { command: publicPreview(command) };
      }
      if (operation.mode === "browser") {
        command.status = "awaiting_browser";
        command.result = { text: `${operation.title}: use the browser control in this chat to finish. No file contents or browser secrets are sent to the model.` };
        await deps.repository.finish(deps.identity, command);
        return { command: publicPreview(command), browser: operation.browser };
      }
      if (!operation.execute) throw new Error("No executable adapter");
      const result = await operation.execute(parsed.data);
      // Original actions return friendly errors. Re-throw inside the outer transaction so a
      // failure after an intermediate write cannot commit a partially completed command.
      if (!result.ok && deps.transaction) throw new DeclinedAction(result.error);
      if (result.ok && result.data && typeof result.data === "object" && ("needsConfirm" in result.data || "needsBranch" in result.data)) {
        const data = result.data as { needsConfirm?: boolean; needsBranch?: boolean; runningItemTitle?: string };
        if (data.needsConfirm || data.needsBranch) {
          command.status = "needs_input"; command.revision++;
          command.missing = [{ field: data.needsBranch ? "branch" : "confirmSwitch", message: data.needsBranch ? "Which branch will you use for this task?" : `A timer${data.runningItemTitle ? ` for ${data.runningItemTitle}` : ""} is already running. Do you want to pause it and switch?` }];
          await deps.repository.finish(deps.identity, command);
          return { command: publicPreview(command) };
        }
      }
      command.status = result.ok ? "succeeded" : result.error === DB_UNREACHABLE_MESSAGE || result.error === "Something went wrong. Please try again." ? "unknown" : "failed";
      const href = result.ok ? operation.resultHref?.(parsed.data, result.data) : undefined;
      command.result = { text: result.ok ? `${operation.title} completed.` : `${operation.title} could not be completed: ${redactSecrets(result.error)}${command.status === "unknown" ? " Check the affected records before trying again." : " Reply with a correction to prepare a new preview."}`, ...(href ? { href } : {}) };
      await deps.repository.finish(deps.identity, command);
      return { command: publicPreview(command), ...(result.ok && operation.mode === "secure" && typeof result.data === "string" ? { sensitiveResult: result.data } : {}), ...(result.ok && (operation.id === "logoutAction" || ["forceLogoutAction", "resetPasswordAction"].includes(operation.id) && parsed.data.userId === deps.identity.userId) ? { signedOut: true } : {}) };
    };
    try { return await withAssistantAudit(command.id, () => deps.transaction ? deps.transaction(perform) : perform()); }
    catch (error) {
      if (command.status === "stale") {
        // The transaction rolled back its metadata along with the business writes.
        if (deps.transaction) await deps.repository.finish(deps.identity, command);
        throw error;
      }
      if (error instanceof DeclinedAction) {
        command.status = error.message === DB_UNREACHABLE_MESSAGE || error.message === "Something went wrong. Please try again." ? "unknown" : "failed";
        command.result = { text: `${operation.title} could not be completed: ${redactSecrets(error.message)}${command.status === "unknown" ? " Check the affected records before trying again." : " Reply with a correction to prepare a new preview."}` };
        await deps.repository.finish(deps.identity, command);
        return { command: publicPreview(command) };
      }
      command.status = "unknown";
      command.result = { text: "The action outcome could not be confirmed. Check the affected records before trying again. This command will not execute again." };
      await deps.repository.finish(deps.identity, command).catch(() => {});
      return { command: publicPreview(command) };
    }
  }

  async function cancel(conversationId: string, id: string, revision: number) {
    await deps.authorize();
    const perform = async () => {
      const command = await deps.repository.get(deps.identity, conversationId, id);
      if (!command) throw new AssistantError("This command is unavailable.", 404);
      if (command.revision !== revision || !(["needs_input", "ready", "stale"].includes(command.status) || command.status === "awaiting_browser" && command.operation === "importTasksFromXlsx")) throw new AssistantError("This command cannot be cancelled now.", 409);
      const previous = command.revision;
      if (command.operation === "importTasksFromXlsx") await deps.cancelBrowser?.(command);
      command.status = "cancelled"; command.revision++; command.result = { text: `${command.title} cancelled. No action was executed.` };
      await deps.repository.save(deps.identity, command, previous);
      return publicPreview(command);
    };
    return deps.transaction ? deps.transaction(perform) : perform();
  }
  function describe(operationId: string) {
    const operation = findOperation(operationId);
    const schema = operationInputSchema(operation);
    for (const name of operation.secretFields) if (schema.properties) delete schema.properties[name];
    if (schema.required) schema.required = schema.required.filter(key => !operation.secretFields.includes(key));
    const guidance: Record<string, string> = {
      importTasksFromXlsx: " Resolve the project and prepare this operation to show the XLSX template and file upload inside chat. The admin uploads the workbook using browser controls, reviews all task rows and explicitly confirms the import. Never ask them to paste workbook bytes, base64 or task arrays in chat. Only the import result is added to the conversation.",
      updateProjectAction: " For membership requests use addMemberIds to add people and removeMemberIds to remove people; unrelated members are preserved. Use memberIds only when the Admin explicitly requests replacing the entire membership list.",
      addLeaveAction: " Company-wide holidays omit userId or use userId:null; personal leave selects a teammate. Do not ask which person a company holiday belongs to.",
      updateSettingsAction: " These are global application settings. autoPauseHours controls the automatic timer pause threshold; defaultHoursPerDay sets team capacity defaults.",
      saveSprintAction: " Sprint end and phases are calculated from ten shared working days. Ask only for the start date, never an end date.",
    };
    return { operation: operation.id, title: operation.title, readOnly: !!operation.readOnly, schema, instruction: "Use only these UI inputs. Resolve record selectors from names/titles. Omit defaulted and optional fields unless supplied. For edits, prepare only the target and changed fields; the server preserves existing values. Always prepare known fields before asking for more; validation also checks conditional requirements that JSON Schema cannot express." + (guidance[operationId] ?? ""), secureInputs: operation.secretFields.length ? "Secrets are collected only by the secure confirmation card, never ask for them in a message." : undefined };
  }
  async function query(operationId: string, input: Record<string, unknown>) {
    await deps.authorize();
    const operation = findOperation(operationId);
    if (!operation.readOnly || !operation.execute || operation.mode !== "action") throw new AssistantError("This operation requires a reviewed command; it cannot run as a query.");
    const parsed = operation.schema.safeParse(normalizeOperationInput(operation, cleanFields(input)));
    if (!parsed.success) return { status: "needs_input", missing: parsed.error.issues.map(issue => ({ field: issue.path.join("."), message: issue.message })) };
    const result = await operation.execute(parsed.data);
    if (!result.ok) return { status: "error", error: redactSecrets(result.error) };
    const bound = (value: unknown, depth = 0): unknown => depth > 6 ? "[Details omitted]" : typeof value === "string" ? redactSecrets(value).slice(0, 1000) : Array.isArray(value) ? value.slice(0, 20).map(v => bound(v, depth + 1)) : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter(([key]) => !/password|secret|sessionHash|token|cipher/i.test(key)).slice(0, 50).map(([key, v]) => [key, bound(v, depth + 1)])) : value;
    const data = bound(result.data);
    if (JSON.stringify(data ?? null).length > 24000) return { status: "too_large", message: "Narrow the report to a smaller date range or one person/project." };
    return { status: "read_result", data, note: "Arrays are capped at 20 records. Narrow the query for more detail." };
  }
  return { prepare, confirm, cancel, current, describe, query, invalidate };
}
export type CommandService = ReturnType<typeof createCommandService>;
