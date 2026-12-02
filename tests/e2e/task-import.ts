/** Real browser + disposable replica-set coverage. No application .env file or external model is used. */
import { strict as assert } from "node:assert";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { once } from "node:events";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import { User, Project, Sprint, WorkItem, Activity, AuditLog, Notification, Leave } from "../../src/server/models";
import { TEST_MONGODB_VERSION } from "../../src/server/test-utils/mongodb-version";

process.env.MONGOMS_DOWNLOAD_DIR ??= "/private/tmp/teamtrack-test-mongodb-binaries";
const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
const headers = ["Title", "Sprint", "Assignee Username", "Estimate Hours", "Development Start", "Development Finish", "Description", "Priority", "QA Required", "Origin", "Requested By", "Requested At"];
const password = randomBytes(18).toString("base64url");
let mongo: MongoMemoryReplSet | undefined; let app: ChildProcess | undefined; let browser: Browser | undefined;
const appLog = createWriteStream("/private/tmp/teamtrack-task-import-e2e-server.log");
async function freePort() { const server = createServer(); server.listen(0, "127.0.0.1"); await once(server, "listening"); const address = server.address(); assert(address && typeof address !== "string"); const port = address.port; await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); return port; }
async function workbook(titles: string[], username = "import.dev") {
  const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet("Tasks"); sheet.addRow(headers);
  titles.forEach(title => sheet.addRow([title, "Sprint 1", username, 0.25, dates[0], dates[0], "Verify acceptance criteria", "high", "yes", "original"]));
  return Buffer.from(await book.xlsx.writeBuffer());
}
async function login(page: Page, base: string, username: string) {
  await page.goto(`${base}/login`); await page.getByLabel("Username", { exact: true }).fill(username); await page.getByLabel("Password", { exact: true }).fill(password); await page.getByRole("button", { name: "Sign in", exact: true }).click(); await page.waitForURL(url => !url.pathname.startsWith("/login"));
}
async function main() {
try {
  mongo = await MongoMemoryReplSet.create({ binary: { version: TEST_MONGODB_VERSION }, replSet: { count: 1, storageEngine: "wiredTiger" } });
  const uri = mongo.getUri("teamtrack_xlsx_e2e"); await mongoose.connect(uri);
  const hash = await bcrypt.hash(password, 4);
  const [admin, developer, outsider] = await User.create([
    { name: "Import Admin", username: "import.admin", roles: ["admin"], passwordHash: hash, passwordEnc: "test-only", isActive: true },
    { name: "Import Developer", username: "import.dev", roles: ["member"], passwordHash: hash, passwordEnc: "test-only", isActive: true },
    { name: "Other Developer", username: "other.dev", roles: ["member"], passwordHash: hash, passwordEnc: "test-only", isActive: true },
  ]);
  const project = await Project.create({ name: "XLSX Browser Test", code: "XLSX", startDate: new Date("2026-11-26"), deadline: new Date("2027-02-26"), status: "planning", memberIds: [developer._id] });
  await Sprint.create({ projectId: project._id, name: "Sprint 1", startDate: dates[0], workingDates: dates, durationDays: 10, developmentDays: 6, qaDays: 3, deploymentDays: 1 });
  const port = await freePort(); const base = `http://localhost:${port}`;
  const testEnv = { ...process.env, VERCEL_DEPLOYMENT_ID: "task-import-e2e", MONGODB_URI: uri, CREDENTIAL_ENC_KEY: randomBytes(32).toString("base64"), SESSION_SIGNING_SECRET: randomBytes(32).toString("hex"), ADMIN_ASSISTANT_ENABLED: "true", OPENAI_API_KEY: "isolated-test-no-provider-calls", OPENAI_MODEL: "isolated-test", LANGCHAIN_TRACING: "", LANGCHAIN_TRACING_V2: "false", LANGSMITH_TRACING: "false", VAPID_PRIVATE_KEY: "", NEXT_PUBLIC_VAPID_PUBLIC_KEY: "" };
  // Build and start with one deployment marker so the existing update detector sees the same artifact.
  console.log("Building the isolated test app...");
  if (process.env.TASK_IMPORT_SKIP_BUILD !== "true") {
  const build = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build"], { cwd: process.cwd(), env: testEnv, stdio: ["ignore", "pipe", "pipe"] });
  build.stdout!.pipe(appLog, { end: false }); build.stderr!.pipe(appLog, { end: false });
  const [buildCode] = await once(build, "exit"); assert.equal(buildCode, 0, "Production test build succeeded; inspect the e2e server log");
  }
  app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { cwd: process.cwd(), env: testEnv, stdio: ["ignore", "pipe", "pipe"] });
  app.stdout!.pipe(appLog); app.stderr!.pipe(appLog);
  let ready = false;
  for (let n = 0; n < 120; n++) { if (app.exitCode !== null) throw new Error("Test app stopped unexpectedly; inspect /private/tmp/teamtrack-task-import-e2e-server.log"); try { const response = await fetch(`${base}/login`); if (response.ok) { ready = true; break; } } catch { /* Wait for server readiness, never a fixed UI sleep. */ } await new Promise(resolve => setTimeout(resolve, 500)); }
  assert(ready, "Test app became ready");
  browser = await chromium.launch({ headless: true }); const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } }); context.setDefaultTimeout(15000); context.setDefaultNavigationTimeout(30000); const page = await context.newPage();
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  console.log("Testing administrator login..."); await login(page, base, "import.admin"); await page.goto(`${base}/projects/${project.id}`); await page.getByRole("button", { name: "Import XLSX", exact: true }).click();
  const dialog = page.getByRole("dialog"); const downloadEvent = page.waitForEvent("download"); await dialog.getByRole("button", { name: "Download XLSX template" }).click(); const download = await downloadEvent; const template = new ExcelJS.Workbook(); await template.xlsx.load(Buffer.from(await readFile((await download.path())!)) as unknown as ExcelJS.Buffer);
  assert.equal(template.getWorksheet("Tasks")!.getCell("A2").value, null); assert.equal(template.getWorksheet("References")!.getCell("D2").value, "import.dev"); console.log("PASS template download: blank input and project references");
  await dialog.getByLabel("Task workbook (.xlsx)").setInputFiles({ name: "invalid.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: await workbook(["Invalid assignee"], "unknown.dev") }); await dialog.getByRole("button", { name: "Review workbook" }).click(); await expect(dialog.getByRole("alert")).toContainText("Row 2"); assert.equal(await WorkItem.countDocuments({ projectId: project._id }), 0); console.log("PASS invalid upload: row error and no task writes");
  // Edit the actual downloaded template, as an administrator would.
  const input = template.getWorksheet("Tasks")!; input.getRow(2).values = ["Browser Login", "Sprint 1", "import.dev", 0.25, dates[0], dates[0], "Verify login flow", "high", "no", "original"]; input.getRow(3).values = ["Browser Profile", "Sprint 1", "import.dev", 0.5, dates[0], dates[0], "Verify profile flow"];
  await dialog.getByLabel("Task workbook (.xlsx)").setInputFiles({ name: "tasks.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(await template.xlsx.writeBuffer()) });
  await dialog.getByRole("button", { name: "Review workbook" }).click(); await expect(dialog.getByRole("heading", { name: "Browser Login" })).toBeVisible(); assert.equal(await WorkItem.countDocuments({ projectId: project._id }), 0);
  await page.screenshot({ path: "/private/tmp/teamtrack-task-import-preview.png", fullPage: true }); await dialog.getByRole("button", { name: /Confirm import/ }).click(); await expect(dialog.getByRole("status")).toContainText("2 tasks imported");
  const tasks = await WorkItem.find({ projectId: project._id }).lean(); assert.equal(tasks.length, 2); assert.equal(tasks.find(t => t.title === "Browser Login")!.qaRequired, false); assert.equal(await Activity.countDocuments({ workItemId: { $in: tasks.map(t => t._id) } }), 2); assert.equal(await AuditLog.countDocuments({ entity: "workItem", action: "create" }), 2); assert.equal(await Notification.countDocuments({ userId: developer._id, type: "assigned" }), 2);
  const drafts = mongoose.connection.db!.collection("taskimportdrafts"); const receipt = await drafts.findOne({ status: "succeeded" }); assert(receipt); assert.equal(receipt.rows, undefined); assert(!JSON.stringify(receipt).includes("base64"));
  await dialog.getByRole("link", { name: "View imported tasks" }).click(); await expect(page.getByText("Browser Login", { exact: true })).toBeVisible(); console.log("PASS real import: tasks visible, normalized data, QA field, audit, activity and assignments");
  async function uploadApi(titles: string[], assistant?: { conversationId: string; commandId: string }, username = "import.dev") {
    const response = await context.request.post(`${base}/api/task-import`, { headers: { origin: base }, multipart: { projectId: project.id, ...(assistant ?? {}), file: { name: "batch.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: await workbook(titles, username) } } }); const body = await response.json(); assert.equal(response.status(), 200, JSON.stringify(body)); return body.preview.id as string;
  }
  const confirmApi = (draftId: string) => context.request.patch(`${base}/api/task-import`, { headers: { origin: base }, data: { draftId, decision: "confirm" } });
  const raceId = await uploadApi(["Concurrent task"]); const raced = await Promise.all([confirmApi(raceId), confirmApi(raceId)]); const raceBodies = await Promise.all(raced.map(r => r.json())); assert.deepEqual(raceBodies[0], raceBodies[1]); assert.equal(raced[0].status(), 200, JSON.stringify(raceBodies)); assert.equal(raced[1].status(), 200, JSON.stringify(raceBodies)); assert.equal(await WorkItem.countDocuments({ title: "Concurrent task" }), 1); console.log("PASS concurrent confirmation: one task and identical receipts");
  const rollbackId = await uploadApi(["Rollback first", "Fail second"]);
  await mongoose.connection.db!.command({ collMod: WorkItem.collection.name, validator: { title: { $ne: "Fail second" } }, validationLevel: "strict" });
  const failed = await confirmApi(rollbackId); assert.equal(failed.status(), 422, await failed.text()); assert.equal(await WorkItem.countDocuments({ title: { $in: ["Rollback first", "Fail second"] } }), 0); assert.equal(await drafts.findOne({ _id: rollbackId as never }).then(d => d?.status), "pending");
  await mongoose.connection.db!.command({ collMod: WorkItem.collection.name, validator: {}, validationLevel: "off" }); console.log("PASS forced second-row database failure: whole batch rolled back");
  const staleId = await uploadApi(["Stale task"]); await Leave.create({ userId: developer._id, from: dates[1], to: dates[1], note: "Changed after preview" }); const stale = await confirmApi(staleId); assert.equal(stale.status(), 409, await stale.text()); assert.equal(await WorkItem.countDocuments({ title: "Stale task" }), 0); console.log("PASS stale leave/calendar context: confirmation blocked");
  const memberContext = await browser.newContext(); const member = await memberContext.newPage(); await login(member, base, "import.dev"); const forbidden = await memberContext.request.get(`${base}/api/task-import/template?projectId=${project.id}`); assert.equal(forbidden.status(), 403); const foreign = await memberContext.request.patch(`${base}/api/task-import`, { headers: { origin: base }, data: { draftId: receipt._id, decision: "confirm" } }); assert.equal(foreign.status(), 403); await memberContext.close();
  const deniedOrigin = await context.request.patch(`${base}/api/task-import`, { headers: { origin: "https://evil.test" }, data: { draftId: receipt._id, decision: "confirm" } }); assert.equal(deniedOrigin.status(), 403); console.log("PASS authorization and cross-origin boundaries");
  // Simulate the model's reviewed browser-command output; no external provider call is needed.
  const token = (await context.cookies()).find(c => c.name === "tt_session")!.value; const sessionHash = createHash("sha256").update(token).digest("hex"); const conversationId = new mongoose.Types.ObjectId(); const commandId = randomUUID(); const expiry = new Date(Date.now() + 600000);
  const command = { id: commandId, ownerId: admin.id, sessionHash, conversationId: String(conversationId), operation: "importTasksFromXlsx", title: "Import tasks from XLSX", revision: 1, status: "awaiting_browser", fields: { projectId: project.id }, suppliedFields: { projectId: project.id }, missing: [], display: [{ label: "Project", value: project.name }], secretFields: [], secureInputs: [], browser: "xlsx", expiresAt: expiry.toISOString(), fingerprint: "reviewed-browser-command", createdAt: new Date().toISOString(), retainedUntil: expiry.toISOString(), result: { text: "Import tasks from XLSX: use the browser control in this chat to finish." } };
  await mongoose.connection.db!.collection("assistantconversations").insertOne({ _id: conversationId, ownerId: admin.id, sessionHash, messages: [{ role: "user", text: "Import tasks into XLSX Browser Test", handoffs: [] }, { role: "assistant", text: command.result.text, handoffs: [] }], turns: 1, leaseId: "", leaseUntil: new Date(0), expiresAt: expiry, createdAt: new Date(), updatedAt: new Date() });
  await mongoose.connection.db!.collection("assistantcommands").insertOne({ _id: commandId as never, ownerId: admin.id, sessionHash, conversationId: String(conversationId), command, retainedUntil: expiry, createdAt: new Date() });
  await page.goto(`${base}/assistant`);
  const uploadControl = page.getByLabel("Task workbook (.xlsx)"); await expect(uploadControl).toBeVisible();
  await uploadControl.setInputFiles({ name: "assistant.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: await workbook(["Assistant imported task"]) }); await page.getByRole("button", { name: "Review workbook" }).click(); await expect(page.getByRole("heading", { name: "Assistant imported task" })).toBeVisible(); assert.equal(await WorkItem.countDocuments({ title: "Assistant imported task" }), 0);
  await page.getByRole("button", { name: /Confirm import/ }).click(); await expect(page.getByRole("log")).toContainText("1 task imported from XLSX."); assert.equal(await WorkItem.countDocuments({ title: "Assistant imported task" }), 1); const completed = await mongoose.connection.db!.collection("assistantcommands").findOne({ _id: commandId as never }); assert.equal(completed!.command.status, "succeeded");
  const importedTask = await WorkItem.findOne({ title: "Assistant imported task" });
  assert(await AuditLog.exists({ entityId: importedTask!.id, assistantCommandId: commandId }));
  const conversation = await mongoose.connection.db!.collection("assistantconversations").findOne({ _id: conversationId }); assert(!JSON.stringify(conversation!.messages).includes("Assistant imported task")); console.log("PASS Assistant import: browser review, real task transaction and completion receipt; no task rows in model history");
  const cancelCommandId = randomUUID(); const cancelCommand = { ...command, id: cancelCommandId, status: "awaiting_browser", revision: 1, result: { text: "Review another XLSX import." } };
  await mongoose.connection.db!.collection("assistantcommands").insertOne({ _id: cancelCommandId as never, ownerId: admin.id, sessionHash, conversationId: String(conversationId), command: cancelCommand, retainedUntil: expiry, createdAt: new Date() });
  const cancelledDraft = await uploadApi(["Chat cancelled task"], { conversationId: String(conversationId), commandId: cancelCommandId });
  const replacedDraft = await uploadApi(["Replaced preview task"], { conversationId: String(conversationId), commandId: cancelCommandId });
  const cancelResponse = await context.request.post(`${base}/api/admin-assistant`, { headers: { origin: base }, data: { conversationId: String(conversationId), message: "cancel" } });
  assert.equal(cancelResponse.status(), 200, await cancelResponse.text());
  for (const draftId of [cancelledDraft, replacedDraft]) {
    const cancelledRecord = await drafts.findOne({ _id: draftId as never }); assert.equal(cancelledRecord!.status, "cancelled"); assert.equal(cancelledRecord!.rows, undefined); assert.equal((await confirmApi(draftId)).status(), 409);
  }
  assert.equal(await WorkItem.countDocuments({ title: { $in: ["Chat cancelled task", "Replaced preview task"] } }), 0);
  console.log("PASS chat cancellation: all linked draft rows removed immediately and confirmation rejected");
  assert.equal(await WorkItem.countDocuments({ assigneeId: outsider._id }), 0); assert.deepEqual(errors, []); await page.screenshot({ path: "/private/tmp/teamtrack-task-import-assistant.png", fullPage: true });
  console.log("PASS browser runtime: no uncaught page errors");
  const unassignedDraft = await uploadApi(["Available for pickup"], undefined, "");
  assert.equal((await confirmApi(unassignedDraft)).status(), 200);
  const available = await WorkItem.findOne({ title: "Available for pickup" });
  assert(available); assert.equal(available.assigneeId, null);
  await Project.updateOne({ _id: project._id }, { $set: { status: "active", startDate: new Date("2026-01-01") } });
  await Sprint.updateOne({ projectId: project._id }, { $set: { startDate: "2026-01-01" } });
  const developerContext = await browser.newContext();
  const developerPage = await developerContext.newPage();
  await login(developerPage, base, developer.username);
  await developerPage.goto(`${base}/projects/${project.id}`);
  await expect(developerPage.getByText("Available for pickup", { exact: true })).toBeVisible();
  await developerPage.getByText("Available for pickup", { exact: true }).click();
  await developerPage.getByRole("button", { name: "Request date change", exact: true }).click();
  await developerPage.getByRole("combobox", { name: "Development finish", exact: true }).click();
  await developerPage.getByRole("option", { name: "1 Dec 2026", exact: true }).click();
  await developerPage.getByRole("button", { name: "Submit request", exact: true }).click();
  await expect.poll(async () => Boolean((await WorkItem.findById(available._id))?.dateChangeRequest)).toBe(true);
  assert.equal((await WorkItem.findById(available._id))!.plannedFinishDate, dates[0]);
  await page.goto(`${base}/approvals`);
  await expect(page.getByText("Development date changes", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve", exact: true }).click();
  await expect.poll(async () => (await WorkItem.findById(available._id))?.plannedFinishDate).toBe(dates[1]);
  assert.equal((await WorkItem.findById(available._id))!.dateChangeRequest, null);
  await developerPage.goto(`${base}/items/${available.id}`);
  await developerPage.getByRole("button", { name: "Take & start", exact: true }).click();
  await developerPage.getByLabel("Branch name", { exact: true }).fill("feature/available-task");
  await developerPage.getByRole("button", { name: "Start work", exact: true }).click();
  await expect.poll(async () => (await WorkItem.findById(available._id))?.status).toBe("in_progress");
  const claimed = await WorkItem.findById(available._id);
  assert.equal(String(claimed!.assigneeId), developer.id);
  assert.equal(claimed!.branch, "feature/available-task");
  await developerPage.goto(`${base}/items/${available.id}`);
  await developerPage.getByRole("button", { name: "Request date change", exact: true }).click();
  await developerPage.getByRole("combobox", { name: "Development finish", exact: true }).click();
  await developerPage.getByRole("option", { name: "2 Dec 2026", exact: true }).click();
  await developerPage.getByRole("button", { name: "Submit request", exact: true }).click();
  await expect.poll(async () => Boolean((await WorkItem.findById(available._id))?.dateChangeRequest)).toBe(true);
  assert.equal((await WorkItem.findById(available._id))!.plannedFinishDate, dates[1]);
  await page.reload();
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await page.getByLabel(/Reason/).fill("Keep the approved Development dates");
  await page.getByRole("button", { name: "Reject", exact: true }).click();
  await expect.poll(async () => (await WorkItem.findById(available._id))?.dateChangeRequest).toBeNull();
  assert.equal((await WorkItem.findById(available._id))!.plannedFinishDate, dates[1]);
  await developerContext.close();
  console.log("PASS unassigned import and developer pickup: visible project task, branch prompt, assignment and running work");
  console.log("PASS developer date changes: unassigned request approved by admin, assigned request rejected, effective dates retained until approval");
} finally {
  await browser?.close();
  if (app && app.exitCode === null) { const stopped = once(app, "exit"); app.kill("SIGTERM"); await stopped; }
  await mongoose.disconnect(); await mongo?.stop(); appLog.end();
}

}
void main().catch(error => { console.error(error); process.exitCode = 1; });
