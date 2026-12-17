// Compile only dependency-free paths for offline regression tests. This is NOT a typecheck.
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
function visit(dir, src, dest) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) visit(file, src, dest);
    else if (file.endsWith(".json")) {
      const out = path.join(dest, path.relative(src, file));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.copyFileSync(file, out);
    } else if (file.endsWith(".ts")) {
      const out = path.join(dest, path.relative(src, file).replace(/\.ts$/, ".js"));
      const result = ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
        reportDiagnostics: true,
        fileName: file,
      });
      const errors = (result.diagnostics || []).filter(
        (d) => d.category === ts.DiagnosticCategory.Error,
      );
      if (errors.length)
        throw new Error(
          ts.formatDiagnosticsWithColorAndContext(errors, {
            getCanonicalFileName: (x) => x,
            getCurrentDirectory: () => root,
            getNewLine: () => "\n",
          }),
        );
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, result.outputText);
    }
  }
}
for (const [pkg, folder] of [
  ["core", "offline-core"],
  ["sdk-ts", "offline-sdk"],
]) {
  const src = path.join(root, "packages", pkg, "src");
  const dest = path.join(root, ".ucuzubul", folder);
  fs.rmSync(dest, { recursive: true, force: true });
  visit(src, src, dest);
}
