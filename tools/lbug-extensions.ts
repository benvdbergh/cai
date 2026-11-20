// Build LadybugDB's vector and full-text extensions from the source bundled in the lbug npm
// package, into .lbug-extensions/<os>-<arch>/ (07 · A9). The vendor's extension server does
// not serve the build lbug 0.14.3 asks for (HTTP 404), so the engine loads these local builds.
// Needs CMake and a C++ compiler (on Windows: Visual Studio Build Tools). About 5 minutes.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(root, "node_modules", "lbug", "lbug-source");
const version = (JSON.parse(readFileSync(join(root, "node_modules", "lbug", "package.json"), "utf8")) as { version: string }).version;
const out = join(root, ".lbug-extensions", `${process.platform}-${process.arch}`);
const build = join(root, ".lbug-build");
const NAMES = ["vector", "fts"] as const;

if (NAMES.every((n) => existsSync(join(out, `lib${n}.lbug_extension`))) && !process.argv.includes("--force")) {
  console.log(`Extensions for lbug ${version} already built in ${out}`);
  process.exit(0);
}
if (!existsSync(source)) throw new Error(`No lbug source at ${source}; run npm install first.`);

const run = (args: string[]) => execFileSync("cmake", args, { stdio: "inherit", cwd: source });
run(["-S", ".", "-B", build, "-DCMAKE_BUILD_TYPE=Release", `-DBUILD_EXTENSIONS=${NAMES.join(";")}`, "-DBUILD_SHELL=FALSE", "-DBUILD_TESTS=FALSE"]);
run(["--build", build, "--config", "Release", "--parallel", "--target", ...NAMES.map((n) => `lbug_${n}_extension`)]);

function find(dir: string, file: string): string | undefined {
  if (!existsSync(dir)) return undefined;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isFile() && entry.name === file) return p;
    if (entry.isDirectory()) {
      const hit = find(p, file);
      if (hit) return hit;
    }
  }
  return undefined;
}

mkdirSync(out, { recursive: true });
for (const name of NAMES) {
  const file = `lib${name}.lbug_extension`;
  const built = find(join(source, "extension", name), file) ?? find(build, file);
  if (!built) throw new Error(`The build did not produce ${file}.`);
  copyFileSync(built, join(out, file));
}
console.log(`Built the vector and fts extensions for lbug ${version} into ${out}`);
