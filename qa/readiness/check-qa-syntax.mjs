import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

// Unlike app type checking, cover the test and fixture sources themselves.
// No browser, QA credentials or live endpoint are needed.
const ts = createRequire(new URL("../../packages/contracts/package.json", import.meta.url))("typescript");
const files = execFileSync("git", ["ls-files", "-z", "--", "qa"], { encoding: "utf8" })
  .split("\0").filter(file => /\.(?:ts|tsx|mts|cts)$/.test(file));
if (!files.length) throw Error("No QA TypeScript sources discovered");
let errors = 0;
for (const file of files) {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  for (const diagnostic of source.parseDiagnostics) {
    const { line, character } = source.getLineAndCharacterOfPosition(diagnostic.start ?? 0);
    console.error(file + ":" + (line + 1) + ":" + (character + 1) + " TS" + diagnostic.code);
    errors++;
  }
}
console.log("Parsed " + files.length + " QA TypeScript sources; " + errors + " syntax errors");
if (errors) process.exitCode = 1;
