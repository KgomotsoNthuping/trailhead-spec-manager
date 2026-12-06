const fs = require("node:fs");
const path = require("node:path");
const taskProcess = require("node:process");
const { spawnSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const reportPath = path.join(root, "docs/checks/06-local-checks.json");
const report = {
  checkedAt: new Date().toISOString(),
  node: taskProcess.version,
  checks: [],
  passed: false,
  shopifyReview: "Pending; local checks do not establish embedded app behaviour.",
};

for (const script of ["typecheck", "lint", "test", "build"]) {
  console.log(`\nRunning npm run ${script}\n`);
  const started = Date.now();
  const result = spawnSync(
    taskProcess.platform === "win32" ? "npm.cmd" : "npm",
    ["run", script],
    {
      cwd: root,
      stdio: "inherit",
      shell: taskProcess.platform === "win32",
    },
  );
  const check = {
    command: `npm run ${script}`,
    exitCode: result.status,
    signal: result.signal,
    seconds: Number(((Date.now() - started) / 1000).toFixed(2)),
    passed: !result.error && result.status === 0,
  };
  report.checks.push(check);
  fs.mkdirSync(path.dirname(reportPath), { recursive: true });
  if (!check.passed) {
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.error(result.error?.message ?? `${check.command} failed.`);
    taskProcess.exitCode = 1;
    break;
  }
}

if (report.checks.length === 4 && report.checks.every((check) => check.passed)) {
  report.passed = true;
  fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log("\nAll four local checks passed. Shopify review is still required.");
}
