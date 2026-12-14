// Runs against synthetic data in an isolated production app and temporary MongoDB.
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createWriteStream } from "node:fs";
import { cp, mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, webkit, expect, type Browser, type Page } from "@playwright/test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { AuditLog, Notification, Project, Sprint, TimeLog, User, WorkItem } from "../../src/server/models";
import { TEST_MONGODB_VERSION } from "../../src/server/test-utils/mongodb-version";

const password = randomBytes(18).toString("base64url");
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const baseline = process.env.MOBILE_LAYOUT_BASELINE === "1";
const option = (name: string) => process.argv.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
type Finding = { role: string; width: number; page: string; problems: string[] };

async function seed() {
  const passwordHash = await bcrypt.hash(password, 4);
  const people: { id: string; _id: mongoose.Types.ObjectId; username: string }[] = await User.create(["admin", "member", "qa", "product_manager"].map(role => ({
    name: `Mobile ${role}`, username: role, roles: [role], passwordHash, passwordEnc: "fixture",
  })));
  const project = await Project.create({ name: "Mobile layout audit project", code: "MOB", status: "active", startDate: "2020-01-01", deadline: "2040-12-31", memberIds: people.map(p => p._id), requestedBy: "Team Lead", requestedAt: new Date() });
  const sprint = await Sprint.create({ projectId: project._id, name: "Sprint 1", startDate: today, workingDates: [today], durationDays: 1, developmentDays: 1, qaDays: 0, deploymentDays: 0 });
  const tasks = [];
  for (const person of people.filter(p => p.username !== "product_manager")) {
    const task = await WorkItem.create({ projectId: project._id, sprintId: sprint._id, title: "System prompt & guardrails v1", status: person.username === "qa" ? "in_qa" : "in_progress", assigneeId: person.username === "qa" ? people[1]._id : person._id, qaUserId: person.username === "qa" ? person._id : null, branch: "feat/fr-03-opportunity-attention", estimateHours: 2.5, plannedStartDate: today, plannedFinishDate: today, requestedBy: "Team Lead", requestedAt: new Date() });
    await TimeLog.create({ projectId: project._id, workItemId: task._id, userId: person._id, kind: person.username === "qa" ? "qa" : "dev", startedAt: new Date(Date.now() - 3_600_000), workDate: today });
    tasks.push(task);
  }
  await TimeLog.create({ projectId: project._id, workItemId: tasks[1]._id, userId: people[1]._id, source: "manual", approvalStatus: "pending", startedAt: new Date(Date.now() - 7_200_000), endedAt: new Date(Date.now() - 5_400_000), durationMin: 30, workDate: today, reason: "Review mobile layout" });
  for (const person of people) await Notification.create({ userId: person._id, type: "assignment", text: "Review the mobile task controls", href: `/items/${tasks[0].id}` });
  await AuditLog.create({ actorId: people[0]._id, action: "layout_audit", entity: "project", entityId: project._id });
  return { people, project, tasks };
}

async function problems(page: Page) {
  return page.evaluate((viewport) => {
    const found: string[] = [];
    if (document.documentElement.scrollWidth > viewport + 1) found.push(`Page overflows by ${document.documentElement.scrollWidth - viewport}px`);
    for (const el of document.querySelectorAll<HTMLElement>('button, input, textarea, select, [data-slot="button"], [data-slot="select-trigger"]')) {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || getComputedStyle(el).visibility === "hidden" || el.closest('[aria-hidden="true"], .truncate, .line-clamp-4')) continue;
      // Horizontal tab strips/tables intentionally scroll within their own bounds.
      let scrolls = false;
      for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        if (["auto", "scroll"].includes(getComputedStyle(parent).overflowX) && parent.scrollWidth > parent.clientWidth + 1) scrolls = true;
      }
      const label = el.innerText.trim().replace(/\s+/g, " ") || el.getAttribute("aria-label") || el.dataset.slot;
      if (!scrolls && (rect.left < -1 || rect.right > viewport + 1)) found.push(`Off-screen control: ${label}`);
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent?.trim()) continue;
        const parent = node.parentElement!;
        if (parent.closest('.sr-only, .truncate, [data-slot="select-value"]') || getComputedStyle(parent).position === "absolute") continue;
        const range = document.createRange(); range.selectNodeContents(node);
        const text = range.getBoundingClientRect();
        if (text.width && (text.left < rect.left - 1 || text.right > rect.right + 1 || text.top < rect.top - 1 || text.bottom > rect.bottom + 1)) found.push(`Clipped label: ${label}`);
      }
    }
    return [...new Set(found)];
  }, page.viewportSize()!.width);
}

async function main() {
  const evidence = resolve(option("output") || process.env.MOBILE_LAYOUT_OUTPUT || "outputs/mobile-layout");
  await mkdir(evidence, { recursive: true });
  const log = createWriteStream(join(evidence, "server.log"));
  const findings: Finding[] = [], errors: string[] = [];
  let app: ChildProcess | undefined, browser: Browser | undefined, mongo: MongoMemoryReplSet | undefined;
  try {
    mongo = await MongoMemoryReplSet.create({ binary: { version: TEST_MONGODB_VERSION }, replSet: { count: 1 } });
    const uri = mongo.getUri("mobile_layout_test"); await mongoose.connect(uri);
    const data = await seed();
    const probe = createServer(); probe.listen(0, "127.0.0.1"); await once(probe, "listening");
    const address = probe.address(); assert(address && typeof address !== "string");
    const port = address.port; await new Promise<void>(done => probe.close(() => done()));
    const base = `http://localhost:${port}`;
    const env = { ...process.env, TZ: "Asia/Kolkata", VERCEL_DEPLOYMENT_ID: "", MONGODB_URI: uri, CREDENTIAL_ENC_KEY: randomBytes(32).toString("base64"), ADMIN_ASSISTANT_ENABLED: "false", OPENAI_API_KEY: "", NEXT_PUBLIC_VAPID_PUBLIC_KEY: "", VAPID_PRIVATE_KEY: "" };
    const existingBuild = option("build-dir") || process.env.MOBILE_LAYOUT_BUILD_DIR;
    const buildDir = existingBuild || await mkdtemp(join(tmpdir(), "teamtrack-mobile-build-"));
    if (!existingBuild) {
      for (const entry of ["src", "public", "package.json", "tsconfig.json", "next.config.ts", "next-env.d.ts", "postcss.config.mjs", "eslint.config.mjs", "vitest.setup.ts"]) await cp(entry, join(buildDir, entry), { recursive: true });
      await symlink(resolve("node_modules"), join(buildDir, "node_modules"), "dir");
      console.log("Building isolated app:", buildDir);
      const build = spawn(process.execPath, ["node_modules/next/dist/bin/next", "build"], { cwd: buildDir, env, stdio: ["ignore", "pipe", "pipe"] });
      build.stdout!.pipe(log, { end: false }); build.stderr!.pipe(log, { end: false });
      assert.equal((await once(build, "exit"))[0], 0, "Build failed; see server.log");
    }
    app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], { cwd: buildDir, env, stdio: ["ignore", "pipe", "pipe"] });
    app.stdout!.pipe(log, { end: false }); app.stderr!.pipe(log, { end: false });
    await expect.poll(async () => { try { return (await fetch(base + "/login")).status; } catch { return 0; } }, { timeout: 30000 }).toBe(200);
    browser = await ((option("browser") || process.env.MOBILE_LAYOUT_BROWSER) === "webkit" ? webkit : chromium).launch();
    let checks = 0;
    const publicContext = await browser.newContext({ viewport: { width: 320, height: 844 }, reducedMotion: "reduce", isMobile: true, hasTouch: true });
    const publicPage = await publicContext.newPage();
    for (const width of [320, 360, 390, 430, 1440]) {
      await publicPage.setViewportSize({ width, height: 844 });
      for (const path of ["/login", "/missing-layout-audit-page"]) {
        await publicPage.goto(base + path);
        await expect(publicPage.getByRole("heading").first()).toBeVisible();
        const issues = await problems(publicPage); checks++;
        if (issues.length) findings.push({ role: "visitor", width, page: path, problems: issues });
      }
    }
    await publicContext.close();
    for (const [index, person] of data.people.entries()) {
      const role = option("role") || process.env.MOBILE_LAYOUT_ROLE;
      if (role && person.username !== role) continue;
      const context = await browser.newContext({ viewport: { width: 360, height: 800 }, reducedMotion: "reduce", isMobile: true, hasTouch: true });
      if ((option("theme") || process.env.MOBILE_LAYOUT_THEME) === "dark") await context.addInitScript(() => localStorage.setItem("theme", "dark"));
      const page = await context.newPage(); page.on("pageerror", error => errors.push(error.message));
      await page.goto(base + "/login");
      await page.getByLabel("Username", { exact: true }).fill(person.username);
      await page.getByLabel("Password", { exact: true }).fill(password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await expect(page).not.toHaveURL(/\/login/);
      await page.waitForLoadState("networkidle");
      const all = index === 0 || index === 3;
      const routes = ["/my-work", "/projects", `/projects/${data.project.id}`, `/items/${data.tasks[Math.min(index, 2)].id}`, "/reports", "/reports/timesheet", "/me", "/notifications", ...(all ? ["/dashboard", "/users", `/users/${data.people[1].id}`, "/workload", "/reports/scorecard", "/approvals", "/audit", "/settings"] : []), ...(index === 0 ? ["/assistant"] : []), ...(index === 2 || all ? ["/qa"] : [])];
      const check = async (name: string, width: number) => {
        checks++;
        const issues = await problems(page);
        if (issues.length) {
          findings.push({ role: person.username, width, page: name, problems: issues });
          console.log("ISSUE", person.username, width, name, issues);
        }
      };
      const widths = (option("widths") || process.env.MOBILE_LAYOUT_WIDTHS)?.split(",").map(Number) || [320, 360, 390, 430, 1440];
      for (const width of widths) {
        await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 });
        for (const route of routes) {
          const response = await page.goto(base + route);
          assert(response && response.status() < 400, `${person.username} ${route} loads`);
          await expect(page.locator("main h1").first()).toBeVisible();
          // Let Next's background prefetches finish before the next full-page navigation.
          await page.waitForLoadState("networkidle");
          await check(route, width);
          if (width <= 390) {
            const forms = route.startsWith("/items/") ? ["Share", "Change dates", "Request date change", "Edit", "Delete task", "Mark complete", "Need something"]
              : route === `/projects/${data.project.id}` ? ["Share", "Edit", "Create sprint", "Change request", "Import XLSX", "Add task", "Create task", "Delete project"]
              : route === "/users" ? ["Add person", "Change password"] : route === "/projects" ? ["New project"] : [];
            for (const name of forms) {
              const trigger = page.locator("main").getByRole("button", { name, exact: true }).first();
              if (!await trigger.count() || !await trigger.isEnabled()) continue;
              await trigger.click();
              const surface = name === "Share" ? page.getByRole("menu", { name: "Share", exact: true }) : page.getByRole("dialog");
              await expect(surface).toBeVisible();
              await check(`${route}#${name}`, width);
              if (width === 360 && ["Delete task", "Change dates", "Request date change"].includes(name)) await page.screenshot({ path: join(evidence, `${person.username}-${name.replaceAll(" ", "-")}.png`) });
              await page.keyboard.press("Escape");
              await expect(surface).toHaveCount(0);
            }
          }
          if (route === `/projects/${data.project.id}`) {
            for (const name of ["List", "Board", "Timeline", "Issues", "Changes", "Report", "API Failures"]) {
              const tab = page.getByRole("tab", { name, exact: true });
              if (await tab.count()) { await tab.evaluate(el => el.scrollIntoView({ block: "center", inline: "center" })); await tab.click(); await check(`${route}#${name}`, width); }
            }
          }
          if (route.startsWith("/items/")) {
            if (width === 360) await page.screenshot({ path: join(evidence, `${person.username}-task.png`), fullPage: true });
            for (const tab of await page.getByRole("tab").all()) {
              await tab.evaluate(el => el.scrollIntoView({ block: "center", inline: "center" }));
              try { await tab.click({ timeout: 2000 }); }
              catch {
                findings.push({ role: person.username, width, page: route, problems: [`Tab blocked: ${await tab.innerText()}`] });
                await page.screenshot({ path: join(evidence, `${person.username}-${width}-blocked-tab.png`), fullPage: true });
                await tab.focus(); await tab.press("Enter");
              }
              await check(`${route}#${await tab.innerText()}`, width);
            }
          }
          await page.waitForLoadState("networkidle");
        }
        console.log("Checked", person.username, width);
      }
      await context.close();
    }
    await writeFile(join(evidence, "findings.json"), JSON.stringify({ checks, findings, errors }, null, 2));
    console.log(JSON.stringify({ checks, findings: findings.length, errors: errors.length }, null, 2));
    if (!baseline) assert.equal(findings.length, 0, "Layout findings saved to findings.json");
    assert.equal(errors.length, 0, "Uncaught browser errors saved to findings.json");
  } finally {
    await browser?.close();
    if (app && app.exitCode === null) { const stopped = once(app, "exit"); app.kill(); await stopped; }
    await mongoose.disconnect(); await mongo?.stop(); log.end();
  }
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
