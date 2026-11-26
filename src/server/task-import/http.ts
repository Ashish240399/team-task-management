import "server-only";
import { z } from "zod";
import { ImportValidationError } from "@/lib/task-import";
import { sessionUnauthorized } from "@/lib/session-response";
import { UserError } from "@/server/auth";
import { AssistantError } from "@/server/assistant/policy";
import { ImportError } from "./service";
export const importHeaders = { "cache-control": "no-store", pragma: "no-cache", "x-content-type-options": "nosniff" };
export const importJson = (body: unknown, status = 200) => Response.json(body, { status, headers: importHeaders });
export async function importResponse(work: () => Promise<Response>) {
  try { return await work(); }
  catch (error) {
    if (error instanceof ImportValidationError) return importJson({ error: "Fix the workbook errors and upload it again. No tasks were imported.", issues: error.issues }, 422);
    if (error instanceof AssistantError) return error.status === 401 ? sessionUnauthorized(error.message) : importJson({ error: error.message }, error.status);
    if (error instanceof ImportError) return importJson({ error: error.message }, error.status);
    if (error instanceof UserError) return importJson({ error: error.message }, 403);
    if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof TypeError) return importJson({ error: "Check the import request and try again." }, 400);
    return importJson({ error: "The import request could not be completed. Check the current result before retrying confirmation." }, 502);
  }
}
export function assertImportOrigin(request: Request) {
  const url = new URL(request.url);
  // Next can construct an internal localhost URL; Host retains the browser-facing authority.
  const expected = new URL(`${url.protocol}//${request.headers.get("host") ?? url.host}`).origin;
  if (request.headers.get("origin") !== expected || request.headers.get("sec-fetch-site") === "cross-site") throw new ImportError("Only same-origin import requests are allowed.", 403);
}
export async function readImportBody(request: Request, maxBytes: number) {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) throw new ImportError("This upload is too large. Use an XLSX file of at most 2 MiB.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new ImportError("The import request body is empty.");
  const chunks: Uint8Array[] = []; let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) { await reader.cancel(); throw new ImportError("This upload is too large. Use an XLSX file of at most 2 MiB.", 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks);
}
