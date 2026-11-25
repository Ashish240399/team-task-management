import { z } from "zod";
import { UserError } from "@/server/auth";
import { sessionUnauthorized } from "@/lib/session-response";
import { connectDb } from "@/server/db";
import { AssistantConversation } from "@/server/assistant/models";
import { assistantIdentity, verifyAssistantIdentity } from "@/server/assistant/identity";
import { commandRepository } from "@/server/assistant/command-repository";
import { findAdminOperation } from "@/server/assistant/operations";
import { buildReportDownload } from "@/server/assistant/report-download";
import { AssistantError } from "@/server/assistant/policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const querySchema = z.object({ conversationId: z.string().regex(/^[a-f\d]{24}$/i), commandId: z.string().uuid() }).strict();
const headers = { "cache-control": "no-store", pragma: "no-cache", "x-content-type-options": "nosniff" };
const errorResponse = (message: string, status: number) => Response.json({ error: message }, { status, headers });

/** The browser chooses an owned approved command, never a report payload, filename or destination. */
export async function GET(request: Request) {
  try {
    const identity = await assistantIdentity();
    const input = querySchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const user = await verifyAssistantIdentity(identity);
    await connectDb();
    const conversation = await AssistantConversation.exists({ _id: input.conversationId, ownerId: identity.userId, sessionHash: identity.sessionHash, expiresAt: { $gt: new Date() } });
    if (!conversation) throw new AssistantError("This conversation is unavailable.", 404);
    const command = await commandRepository.get(identity, input.conversationId, input.commandId);
    if (!command || command.id !== input.commandId || command.conversationId !== input.conversationId || command.ownerId !== identity.userId || command.sessionHash !== identity.sessionHash) throw new AssistantError("This report command is unavailable.", 404);
    if (command.status !== "awaiting_browser" || Date.parse(command.expiresAt) <= Date.now() || !Number.isFinite(Date.parse(command.expiresAt))) throw new AssistantError("Review and confirm a current report command before downloading.", 409);
    const operation = findAdminOperation(command.operation);
    if (!operation || operation.id !== command.operation || operation.mode !== "browser" || operation.browser !== "csv" || command.browser !== "csv") throw new AssistantError("This command is not a supported CSV download.", 400);
    const fields = operation.schema.parse(command.fields);
    const download = await buildReportDownload(user, operation.id, fields);
    await verifyAssistantIdentity(identity);
    const asciiFilename = download.filename.replace(/[^\x20-\x7E]|["\\]/g, "_");
    const encodedFilename = encodeURIComponent(download.filename).replace(/'/g, "%27");
    return new Response(download.content, { headers: { ...headers, "content-type": "text/csv;charset=utf-8", "content-disposition": `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodedFilename}` } });
  } catch (error) {
    if (error instanceof AssistantError) return error.status === 401 ? sessionUnauthorized(error.message) : errorResponse(error.message, error.status);
    if (error instanceof UserError) return errorResponse(error.message, 403);
    if (error instanceof z.ZodError) return errorResponse("This report request is invalid. Prepare and confirm the report again.", 400);
    return errorResponse("The report download could not be completed. Please try again.", 502);
  }
}
