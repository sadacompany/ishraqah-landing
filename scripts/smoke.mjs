// Smoke test of the built app: start `next start` on a free port and check the real pages respond.
// Run after `npm run build` (CI does this in the build job via `npm run test:smoke`).
// No database in CI: DATABASE_URL points at a closed local port, so only pages that do not query it are checked.
import { spawn } from "node:child_process";
import { createServer } from "node:net";

const port = await new Promise((resolve) => {
  const s = createServer();
  s.listen(0, "127.0.0.1", () => {
    const { port } = s.address();
    s.close(() => resolve(port));
  });
});

const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], {
  stdio: ["ignore", "inherit", "inherit"],
  env: {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://ci:ci@127.0.0.1:1/none",
  },
});

const base = `http://127.0.0.1:${port}`;
const checks = [
  { path: "/about", status: 200, contains: '<html lang="ar" dir="rtl"' },
  { path: "/books", status: 200, contains: "<html" },
  { path: "/consultations", status: 200, contains: "<html" },
  { path: "/cv", status: 200, contains: "<html" },
  { path: "/videos", status: 200, contains: "<html" },
  { path: "/self-test", status: 200, contains: "<html" },
  { path: "/admin/login", status: 200, contains: "<html" },
  { path: "/this-page-does-not-exist", status: 404 },
];

let failed = 0;
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    try {
      await fetch(base + "/about");
      up = true;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  if (!up) throw new Error("server did not start within 30s");
  for (const c of checks) {
    const res = await fetch(base + c.path, {
      method: c.method ?? "GET",
      body: c.body,
      headers: c.body ? { "content-type": "application/json" } : undefined,
      redirect: "manual",
    });
    const body = await res.text();
    const loc = res.headers.get("location") ?? "";
    const ok =
      res.status === c.status &&
      (!c.contains || body.includes(c.contains)) &&
      (!c.location || new URL(loc, base).pathname === c.location);
    console.log(`${ok ? "ok  " : "FAIL"} ${c.method ?? "GET"} ${c.path} -> ${res.status}${loc ? ` (${loc})` : ""}`);
    if (!ok) failed++;
  }
} catch (e) {
  console.error(e);
  failed++;
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
