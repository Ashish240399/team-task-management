// Builds an isolated production app. The local provider accepts only the synthetic documents below.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { cp, mkdtemp, readFile, symlink } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, expect, type Browser, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import ExcelJS from "exceljs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { AuditLog, Dependency, Notification, Project, Sprint, TimeLog, User, WorkItem } from "../../src/server/models";
import { TEST_MONGODB_VERSION } from "../../src/server/test-utils/mongodb-version";

type Upload = { name: string; mimeType: string; buffer: Buffer };
type Finding = { title: string; status: string | null; evidence: string };
type DocumentCase = { upload: Upload; findings: Finding[]; summary?: string };
const pass = (name: string) => console.log("PASS", name);
const password = randomBytes(18).toString("base64url");
const markdown: Upload = { name: "weekly.md", mimeType: "text/markdown", buffer: Buffer.from(
  "# Status report\n- Checkout: frontend finished, backend pending.\n- Search: complete.\n- Missing feature: done.\n- Duplicate: done.\n- Checkout components: complete.\n") };
const finding = (title: string, status: string, evidence = "Complete.") => ({ title, status, evidence });

function providerFixture(cases: DocumentCase[], seen: string[]) {
  return createServer(async (req, res) => {
    try {
      assert.equal(req.method, "POST"); assert.equal(req.url, "/v1/responses");
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(body.model, "gpt-6.2-astra"); assert.equal(body.store, false);
      assert.equal(body.text.format.name, "document_review");
      const message = body.input.find((m: { role: string }) => m.role === "user");
      const entry = cases.find(({ upload }) => message.content.some((part: { type: string; text?: string; filename?: string; file_data?: string }) =>
        upload.name.endsWith(".md") ? part.type === "input_text" && part.text === upload.buffer.toString() :
          part.type === "input_file" && part.filename === upload.name && part.file_data === `data:${upload.mimeType};base64,${upload.buffer.toString("base64")}`));
      assert(entry, "Provider received original file bytes or exact Markdown text");
      seen.push(entry.upload.name);
      const text = JSON.stringify({ summary: entry.summary ?? "", findings: entry.findings, overflow: false });
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ id: "resp_" + randomUUID(), object: "response", created_at: 1, model: body.model, status: "completed",
        output: [{ type: "message", id: "msg_document", role: "assistant", status: "completed", content: [{ type: "output_text", annotations: [], text }] }] }));
    } catch (error) { console.error("Provider fixture:", error); res.writeHead(400).end(); }
  });
}

async function listen(server: ReturnType<typeof createServer>) {
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const address = server.address(); assert(address && typeof address !== "string"); return address.port;
}

async function login(page: Page, base: string, name: string) {
  await page.goto(base + "/login");
  await page.getByLabel("Username", { exact: true }).fill(name);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: name === "admin" ? "Dashboard" : /^Hi Browser/ })).toBeVisible({ timeout: 15000 });
}

async function seed() {
  const hash = await bcrypt.hash(password, 4);
  const [dev, colleague] = await User.create(["dev", "colleague", "admin"].map(username => ({
    name: "Browser " + username, username, roles: [username === "admin" ? "admin" : "member"], passwordHash: hash, passwordEnc: "fixture",
  })));
  const createProject = (name: string, code: string) => Project.create({ name, code, startDate: new Date("2020-01-01"), deadline: new Date("2040-12-31"), status: "active", memberIds: [dev._id, colleague._id] });
  const project = await createProject("Browser QA", "BQA"), other = await createProject("Other project", "OTH");
  const createSprint = (projectId: string) => Sprint.create({ projectId, name: "Sprint 1", startDate: "2020-01-01", workingDates: ["2020-01-01"], durationDays: 1, developmentDays: 1, qaDays: 0, deploymentDays: 0 });
  const sprint = await createSprint(project.id), otherSprint = await createSprint(other.id);
  const task = (title: string, parentId?: string) => WorkItem.create({ projectId: project.id, sprintId: sprint.id, title, assigneeId: dev.id, branch: "feature/browser", qaRequired: false, type: parentId ? "subtask" : "task", parentId });
  const dependency = await task("Deployment access"), parent = await task("Checkout components");
  const frontend = await task("Checkout frontend", parent.id), backend = await task("Checkout backend", parent.id);
  const checkout = await task("Checkout"), search = await task("Search"), sheet = await task("Spreadsheet task"), legacy = await task("Legacy spreadsheet task");
  await task("Duplicate"); await task("Duplicate");
  const foreign = await WorkItem.create({ projectId: other.id, sprintId: otherSprint.id, title: "Checkout" });
  return { project, dev, colleague, dependency, parent, frontend, backend, checkout, search, sheet, legacy, foreign };
}
type Seed = Awaited<ReturnType<typeof seed>>;
const status = async (id: string) => (await WorkItem.findById(id).lean())?.status;
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function developerFlows(page: Page, base: string, data: Seed, evidence: string) {
  const item = (id: string) => page.goto(base + "/items/" + id);
  await item(data.dependency.id);
  await button(page, "Start").click();
  await expect.poll(() => status(data.dependency.id)).toBe("in_progress");
  await button(page, "Need something").click();
  const dialog = page.getByRole("dialog");
  const provider = dialog.getByRole("combobox", { name: "Who do you need it from?" });
  await provider.click(); await page.getByRole("option", { name: "Someone outside the project" }).click();
  await dialog.getByLabel("What do you need?").fill("Staging access");
  await expect(button(page, "Raise dependency")).toBeDisabled();
  await dialog.getByLabel("Person or team name").fill("Priya from DevOps");
  await dialog.getByLabel("Needed by (optional)").fill("2030-01-08");
  await button(page, "Raise dependency").click();
  await expect.poll(() => status(data.dependency.id)).toBe("blocked");
  assert.equal(await TimeLog.countDocuments({ workItemId: data.dependency.id, endedAt: null }), 0);
  await page.getByRole("tab", { name: /^Needs/ }).click();
  const row = page.getByRole("listitem").filter({ hasText: "Staging access" });
  await expect(row).toContainText("Priya from DevOps"); await expect(row).toContainText("(external)");
  await row.getByRole("button", { name: "Acknowledge" }).click();
  await expect(row).toContainText("Acknowledged");
  await page.screenshot({ path: join(evidence, "external-dependency.png") });
  await row.getByRole("button", { name: "Mark delivered" }).click();
  await row.getByPlaceholder("What did you deliver?").fill("Staging role granted");
  await row.getByRole("button", { name: "Send", exact: true }).click();
  await expect(row).toContainText("Delivered"); await row.getByRole("button", { name: /resolve/i }).click();
  await expect(row).toContainText("Resolved");
  assert.equal(await status(data.dependency.id), "paused");
  pass("Developer records external contact, need and due date; timer stops; acknowledgement, delivery and resolution unblock the item");
  await button(page, "Need something").click(); await provider.click(); await page.getByRole("option", { name: "Browser colleague" }).click();
  await dialog.getByLabel("What do you need?").fill("Internal review");
  await dialog.getByRole("checkbox").check(); await button(page, "Raise dependency").click();
  await expect.poll(() => Notification.countDocuments({ userId: data.colleague.id, type: "dependency_raised" })).toBe(1);
  assert.equal(await status(data.dependency.id), "paused");
  const internal = await Dependency.findOne({ description: "Internal review" }); assert.equal(String(internal?.providerId), data.colleague.id);
  pass("Existing teammate selection, notification and keep-working option");
  await item(data.frontend.id); await button(page, "Start").click(); await button(page, "Mark partial").click();
  await expect.poll(() => status(data.frontend.id)).toBe("partial"); assert.equal(await status(data.parent.id), "partial");
  assert.equal(await TimeLog.countDocuments({ workItemId: data.frontend.id, endedAt: null }), 0);
  await page.reload(); await expect(page.getByText("Partial", { exact: true }).first()).toBeVisible();
  await page.goto(base + "/my-work"); await expect(page.getByText("Checkout frontend", { exact: true }).first()).toBeVisible();
  await page.goto(base + "/projects/" + data.project.id); await page.getByRole("tab", { name: "Board", exact: true }).click();
  const card = page.getByRole("button", { name: /Checkout frontend/ });
  await expect(card).toContainText("Partial"); await page.screenshot({ path: join(evidence, "partial-board.png") });
  await item(data.frontend.id); await button(page, "Resume").click(); await expect.poll(() => status(data.frontend.id)).toBe("in_progress");
  await button(page, "Mark partial").click(); await button(page, "Mark complete").click(); await button(page, "Submit #1").click();
  await expect.poll(() => status(data.frontend.id)).toBe("done"); assert.equal(await status(data.parent.id), "partial");
  await item(data.parent.id); await expect(page.getByText("Partial", { exact: true }).first()).toBeVisible();
  await item(data.backend.id); await button(page, "Start").click(); await button(page, "Mark complete").click(); await button(page, "Submit #1").click();
  await expect.poll(() => status(data.parent.id)).toBe("done");
  pass("Partial task persists, appears in My Work and on the board, stops time, resumes, submits and rolls up from Partial to Done");
  await page.goto(base + "/assistant"); await expect(page).not.toHaveURL(/\/assistant$/);
  pass("Developer cannot open the admin Assistant");
}

async function attach(page: Page, file: Upload) {
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: /^(Attach|Replace) file$/ }).click();
  await (await chooser).setFiles(file);
}
async function send(page: Page) {
  const sent = page.waitForResponse(res => new URL(res.url()).pathname === "/api/admin-assistant" && res.request().method() === "POST");
  await button(page, "Send message").click(); return sent;
}

async function assistantFlows(page: Page, base: string, data: Seed, cases: DocumentCase[], seen: string[], evidence: string) {
  const book = new ExcelJS.Workbook(); book.addWorksheet("Tasks").addRows([["Task", "Status"], ["Spreadsheet task", "Done"]]);
  const xlsx = { name: "status.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(await book.xlsx.writeBuffer()) };
  const xls = { name: "status.xls", mimeType: "application/vnd.ms-excel", buffer: await readFile("tests/e2e/fixtures/teamtrack-status-report.xls") };
  const pdfPage = await page.context().newPage();
  await pdfPage.setContent("<h1>Release report</h1><p>The staging gate is open.</p>");
  const pdf = { name: "report.pdf", mimeType: "application/pdf", buffer: await pdfPage.pdf() }; await pdfPage.close();
  cases.push({ upload: markdown, findings: [finding("checkout", "partial", "Frontend finished, backend pending."), finding("Search", "done"), finding("Missing feature", "done"), finding("Duplicate", "done"), finding("Checkout components", "done")] },
    { upload: pdf, findings: [], summary: "The staging gate is open." }, { upload: xlsx, findings: [finding("Spreadsheet task", "done")] }, { upload: xls, findings: [finding("Legacy spreadsheet task", "done")] });
  await page.goto(base + "/assistant");
  await attach(page, markdown); await expect(button(page, "Send message")).toBeDisabled();
  await page.getByLabel("Project", { exact: true }).selectOption(data.project.id);
  await button(page, "Remove file").click(); await expect(button(page, "Send message")).toBeDisabled();
  await attach(page, markdown);
  const response = await send(page); assert.equal(response.status(), 200, await response.text());
  await expect(page.getByRole("log")).toContainText("multiple tasks have this name");
  await expect(page.getByRole("log")).toContainText("no matching task"); await expect(page.getByRole("log")).toContainText("update its subtasks");
  await expect(page.getByText(/Checkout: To Do → Partial/)).toBeVisible();
  assert.equal(await status(data.checkout.id), "todo"); assert.equal(await status(data.search.id), "todo");
  await page.reload(); await expect(button(page, "Confirm action")).toBeVisible();
  await page.screenshot({ path: join(evidence, "markdown-review.png") });
  await button(page, "Confirm action").click(); await expect(page.getByRole("log")).toContainText("Update task statuses completed.");
  assert.equal(await status(data.checkout.id), "partial"); assert.equal(await status(data.search.id), "done"); assert.equal(await status(data.foreign.id), "todo");
  assert.equal(await AuditLog.countDocuments({ entityId: data.checkout.id, action: "status_override" }), 1);
  pass("MD file picker, project selection, persisted preview and confirmed two-task update; unknown, duplicate and parent names skipped; other project untouched");

  await page.setViewportSize({ width: 390, height: 844 });
  await attach(page, pdf); await page.getByLabel("Use this file to").selectOption("summary");
  await page.getByLabel("Message the assistant").fill("What does the report say about staging?");
  assert.equal((await send(page)).status(), 200); await expect(page.getByRole("log")).toContainText("The staging gate is open.");
  await expect(button(page, "Confirm action")).toHaveCount(0);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "Composer fits mobile viewport");
  pass("Mobile PDF question through real upload route; answer renders without a mutation preview");

  await page.setViewportSize({ width: 1360, height: 960 });
  await attach(page, xlsx); await page.getByLabel("Use this file to").selectOption("statuses"); await page.getByLabel("Project", { exact: true }).selectOption(data.project.id);
  assert.equal((await send(page)).status(), 200); await expect(page.getByText(/Spreadsheet task: To Do → Done/)).toBeVisible();
  await button(page, "Cancel").click(); await expect(button(page, "Confirm action")).toHaveCount(0);
  assert.equal(await status(data.sheet.id), "todo");
  pass("XLSX preview and cancellation preserve the original status");
  await attach(page, xlsx); await attach(page, xls);
  assert.equal((await send(page)).status(), 200); await expect(page.getByText(/Legacy spreadsheet task: To Do → Done/)).toBeVisible();
  await button(page, "Confirm action").click(); await expect.poll(() => status(data.legacy.id)).toBe("done");
  pass("Replace attachment with binary XLS, review and confirm");

  await attach(page, xlsx); assert.equal((await send(page)).status(), 200);
  await WorkItem.updateOne({ _id: data.sheet.id }, { status: "paused" }); // Concurrent user edit after preview.
  await button(page, "Confirm action").click();
  await expect(page.getByText(/affected records changed/i).first()).toBeVisible(); assert.equal(await status(data.sheet.id), "paused");
  pass("Stale confirmation preserves a concurrent edit");
  await attach(page, { ...pdf, buffer: Buffer.from("not a PDF") }); assert.equal((await send(page)).status(), 422);
  await expect(page.getByRole("alert").filter({ hasText: "contents do not match" })).toBeVisible();
  await attach(page, { ...markdown, buffer: Buffer.alloc(2 * 1024 * 1024 + 1) });
  await expect(page.getByRole("alert").filter({ hasText: "2 MiB" })).toBeVisible();
  assert.deepEqual(seen, [markdown.name, pdf.name, xlsx.name, xls.name, xlsx.name]);
  pass("Invalid and oversized documents show actionable errors without reaching the provider");
}

async function main() {
  const evidence = await mkdtemp(join(tmpdir(), "teamtrack-assistant-browser-"));
  console.log("Evidence:", evidence);
  const serverLog = createWriteStream(join(evidence, "server.log"));
  const cases: DocumentCase[] = [], seen: string[] = [], errors: string[] = [];
  const provider = providerFixture(cases, seen);
  let app: ChildProcess | undefined, browser: Browser | undefined, mongo: MongoMemoryReplSet | undefined;
  let current: Page | undefined;
  try {
    mongo = await MongoMemoryReplSet.create({ binary: { version: TEST_MONGODB_VERSION }, replSet: { count: 1, storageEngine: "wiredTiger" } });
    const uri = mongo.getUri("assistant_browser_test"); await mongoose.connect(uri);
    const data = await seed(), providerPort = await listen(provider);
    const probe = createServer(), port = await listen(probe); await new Promise<void>(resolve => probe.close(() => resolve()));
    const base = "http://localhost:" + port;
    const env = { ...process.env, TZ: "Asia/Kolkata", VERCEL_DEPLOYMENT_ID: "",  MONGODB_URI: uri, CREDENTIAL_ENC_KEY: randomBytes(32).toString("base64"), ADMIN_ASSISTANT_ENABLED: "true", OPENAI_API_KEY: "local-test-only",
      OPENAI_MODEL: "", OPENAI_API_BASE: `http://127.0.0.1:${providerPort}/v1`, OPENAI_BASE_URL: `http://127.0.0.1:${providerPort}/v1`, LANGCHAIN_TRACING: "", LANGCHAIN_TRACING_V2: "false", LANGSMITH_TRACING: "false", VAPID_PRIVATE_KEY: "", NEXT_PUBLIC_VAPID_PUBLIC_KEY: "" };
    const buildDir = process.env.ASSISTANT_E2E_BUILD_DIR || await mkdtemp(join(tmpdir(), "teamtrack-browser-build-"));
    if (!process.env.ASSISTANT_E2E_BUILD_DIR) {
      console.log("Building isolated app in", buildDir);
      for (const entry of ["src", "public", "package.json", "tsconfig.json", "next.config.ts", "next-env.d.ts", "postcss.config.mjs", "eslint.config.mjs", "vitest.setup.ts"]) {
        await cp(entry, join(buildDir, entry), { recursive: true });
      }
      await symlink(resolve("node_modules"), join(buildDir, "node_modules"), "dir");
      const build = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build"], { cwd: buildDir, env, stdio: ["ignore", "pipe", "pipe"] });
      build.stdout!.pipe(serverLog, { end: false }); build.stderr!.pipe(serverLog, { end: false });
      assert.equal((await once(build, "exit"))[0], 0, "Isolated production build; see server.log");
    }
    app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { cwd: buildDir, env, stdio: ["ignore", "pipe", "pipe"] });
    app.stdout!.pipe(serverLog, { end: false }); app.stderr!.pipe(serverLog, { end: false });
    await expect.poll(async () => { try { return (await fetch(base + "/login")).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
    browser = await chromium.launch();
    for (const role of ["dev", "admin"]) {
      const context = await browser.newContext({ viewport: { width: 1360, height: 960 } });
      current = await context.newPage(); current.on("pageerror", error => errors.push(error.message));
      current.setDefaultTimeout(12000); await login(current, base, role);
      if (role === "dev") await developerFlows(current, base, data, evidence);
      else await assistantFlows(current, base, data, cases, seen, evidence);
      await context.close(); current = undefined;
    }
    assert.deepEqual(errors, []); pass("No uncaught browser errors");
  } catch (error) {
    console.error(error);
    if (current && !current.isClosed()) { await current.screenshot({ path: join(evidence, "failure.png") }); console.log(await current.locator("body").innerText()); }
    throw error;
  } finally {
    await browser?.close();
    if (app && app.exitCode === null && !app.signalCode) {
      const stopped = once(app, "exit");
      const forceStop = setTimeout(() => app?.kill("SIGKILL"), 5000);
      app.kill(); await stopped; clearTimeout(forceStop);
    }
    await mongoose.disconnect(); await mongo?.stop(); provider.close(); serverLog.end();
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
