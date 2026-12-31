import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Unlike app type checking, cover the test and fixture sources themselves.
// No browser, QA credentials or live endpoint are needed.
// The pinned tsx compiler also catches invalid bindings (e.g. duplicate const)
// that TypeScript's parse-only diagnostics do not report.
const ts = createRequire(new URL("../../packages/contracts/package.json", import.meta.url))("typescript");
const require = createRequire(import.meta.url);
const { transformSync } = createRequire(require.resolve("tsx/package.json"))("esbuild");
const files = execFileSync("git", ["ls-files", "-z", "--", "qa"], { encoding: "utf8" })
  .split("\0").filter(file => /\.(?:ts|tsx|mts|cts)$/.test(file));
if (!files.length) throw Error("No QA TypeScript sources discovered");
let errors = 0;
for (const file of files) {
  const input = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, input, ts.ScriptTarget.Latest, true);
  for (const diagnostic of source.parseDiagnostics) {
    const { line, character } = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    console.error(file + ":" + (line + 1) + ":" + (character + 1) + " TS" + diagnostic.code);
    errors++;
  }
  if (!source.parseDiagnostics.length) {
    try {
      transformSync(input, { loader: file.endsWith(".tsx") ? "tsx" : "ts", sourcefile: file, target: "esnext", logLevel: "silent" });
    } catch (error) {
      if (!Array.isArray(error.errors) || !error.errors.length) throw error;
      for (const diagnostic of error.errors) {
        console.error(file + ":" + (diagnostic.location?.line ?? "?") + ":" + ((diagnostic.location?.column ?? 0) + 1) + " " + diagnostic.text);
        errors++;
      }
    }
  }
}
console.log("Parsed " + files.length + " QA TypeScript sources; " + errors + " syntax errors");
if (errors) process.exitCode = 1;
