// Start caid on a workspace folder until the operational CLI's `cai serve` exists (FEAT-005).
// Usage: npm run caid -- <workspace folder>
import { CaidStartError, startCaid } from "./service.ts";

const dir = process.argv[2];
if (!dir) {
  console.error("Usage: npm run caid -- <workspace folder>");
  process.exit(2);
}

try {
  const caid = await startCaid(dir);
  console.log(`caid serves ${dir} on http://127.0.0.1:${caid.port}; the session token is in ${caid.sessionFile}.`);
  const stop = () => {
    void caid.stop().then(() => process.exit(0));
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
} catch (e) {
  console.error(e instanceof CaidStartError ? `caid did not start (${e.step}): ${e.message}` : `caid did not start: ${(e as Error).message}`);
  process.exit(1);
}
