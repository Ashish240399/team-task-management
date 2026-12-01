import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve("scripts/keep-scheduler-active.sh");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

function repository(t, daysOld) {
  const root = mkdtempSync(join(tmpdir(), "teamtrack-keepalive-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const remote = join(root, "remote.git"), work = join(root, "work");
  git(root, "init", "--bare", "--initial-branch=main", remote);
  git(root, "clone", remote, work);
  writeFileSync(join(work, "app.txt"), "Application code\n");
  git(work, "add", "app.txt");
  const date = new Date(Date.now() - daysOld * 86_400_000).toISOString();
  execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "Initial application"], { cwd: work, env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }, stdio: "pipe" });
  git(work, "push", "origin", "main");
  return { root, remote, work, head: git(work, "rev-parse", "HEAD") };
}

const run = (cwd, extra = {}) => spawnSync("bash", [script], { cwd, env: { ...process.env, KEEPALIVE_BRANCH: "main", ...extra }, encoding: "utf8" });

test("leaves a recently updated branch untouched", t => {
  const r = repository(t, 29);
  const result = run(r.work);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git(r.remote, "rev-parse", "main"), r.head);
});

test("keeps an inactive repository active with an empty commit and no changed code", t => {
  const r = repository(t, 31);
  const tree = git(r.remote, "rev-parse", "main^{tree}");
  const result = run(r.work);
  assert.equal(result.status, 0, result.stderr);
  assert.notEqual(git(r.remote, "rev-parse", "main"), r.head);
  assert.equal(git(r.remote, "rev-parse", "main^"), r.head);
  assert.equal(git(r.remote, "rev-parse", "main^{tree}"), tree);
  assert.ok(Number(git(r.remote, "log", "-1", "--format=%ct")) > Date.now() / 1000 - 30);
  assert.equal(run(r.work).status, 0);
  assert.equal(git(r.remote, "rev-list", "--count", "main"), "2");
});

test("manual verification can create an empty commit on a recently updated branch", t => {
  const r = repository(t, 0);
  const result = run(r.work, { KEEPALIVE_FORCE: "true" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git(r.remote, "rev-list", "--count", "main"), "2");
  assert.equal(git(r.remote, "diff", "main^", "main"), "");
});

test("does not push application changes that are accidentally staged", t => {
  const r = repository(t, 31);
  writeFileSync(join(r.work, "app.txt"), "Unreleased application change\n");
  git(r.work, "add", "app.txt");
  const result = run(r.work);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /clean checkout/);
  assert.equal(git(r.remote, "rev-parse", "main"), r.head);
});

test("does not overwrite a newer remote branch when the checkout is stale", t => {
  const r = repository(t, 31);
  const other = join(r.root, "other");
  git(r.root, "clone", r.remote, other);
  git(other, "-c", "user.name=Developer", "-c", "user.email=developer@example.invalid", "commit", "--allow-empty", "-m", "A newer release");
  git(other, "push", "origin", "main");
  const newer = git(r.remote, "rev-parse", "main");
  const result = run(r.work);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git(r.remote, "rev-parse", "main"), newer);
});

test("preserves a release pushed between the age check and the keepalive push", t => {
  const r = repository(t, 31);
  const other = join(r.root, "other"), bin = join(r.root, "bin");
  git(r.root, "clone", r.remote, other);
  mkdirSync(bin);
  const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
  writeFileSync(join(bin, "git"), `#!/usr/bin/env bash
if [[ "$1" == "push" ]]; then
  "$TEST_REAL_GIT" -C "$TEST_OTHER_REPO" -c user.name=Developer -c user.email=developer@example.invalid commit --allow-empty -m 'Concurrent release' >/dev/null
  "$TEST_REAL_GIT" -C "$TEST_OTHER_REPO" push origin main >/dev/null 2>&1
fi
exec "$TEST_REAL_GIT" "$@"
`, { mode: 0o755 });
  const result = run(r.work, { PATH: `${bin}:${process.env.PATH}`, TEST_REAL_GIT: realGit, TEST_OTHER_REPO: other });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(git(r.remote, "rev-parse", "main"), git(other, "rev-parse", "HEAD"));
  assert.equal(git(r.remote, "log", "-1", "--format=%s"), "Concurrent release");
});
