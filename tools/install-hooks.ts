// Points Git at the repository's hooks in .githooks/ (pre-push runs the full hygiene lint).
// Runs from `npm install` (the "prepare" script). Does nothing outside a Git checkout.
import { execFileSync } from "node:child_process";

try {
  execFileSync("git", ["rev-parse", "--is-inside-work-tree"], { stdio: "ignore" });
  execFileSync("git", ["config", "core.hooksPath", ".githooks"], { stdio: "ignore" });
} catch {
  // Not a Git checkout (for example an extracted archive): nothing to install.
}
