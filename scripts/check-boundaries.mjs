import ts from "typescript";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve("src");
const errors = [];
function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? files(path.join(dir, e.name))
        : [path.join(dir, e.name)],
    );
}
for (const f of files(root).filter((f) => /\.tsx?$/.test(f))) {
  const rel = path.relative(root, f).replaceAll(path.sep, "/");
  const m = rel.match(/^modules\/([^/]+)\/(domain|application)\//);
  const route = rel.startsWith("app/");
  const presentation = route || rel.startsWith("components/");
  const ast = ts.createSourceFile(
    f,
    fs.readFileSync(f, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  const client = ast.statements.some(
    (statement) =>
      ts.isExpressionStatement(statement) &&
      ts.isStringLiteral(statement.expression) &&
      statement.expression.text === "use client",
  );
  for (const statement of ast.statements) {
    if (
      !(
        ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)
      ) ||
      !statement.moduleSpecifier ||
      !ts.isStringLiteral(statement.moduleSpecifier)
    )
      continue;
    const spec = statement.moduleSpecifier.text;
    const target = spec.startsWith("@/")
      ? spec.slice(2)
      : spec.startsWith(".")
        ? path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec))
        : null;
    if (m) {
      const [, module, layer] = m;
      const internal =
        target?.startsWith("modules/" + module + "/domain/") ||
        (layer === "application" &&
          target?.startsWith("modules/" + module + "/application/"));
      const otherPublic =
        !!target?.match(/^modules\/[^/]+\/public$/) &&
        (ts.isImportDeclaration(statement)
          ? statement.importClause?.isTypeOnly
          : statement.isTypeOnly);
      if (
        !target ||
        (!internal && !otherPublic && !target.startsWith("shared/domain/"))
      )
        errors.push(rel + " -> " + spec);
    }
    if (
      presentation &&
      target &&
      (target.startsWith("shared/infrastructure/database") ||
        /^modules\/[^/]+\/infrastructure\//.test(target))
    )
      errors.push(rel + " -> " + spec + " (use composition)");
    if (
      client &&
      (spec === "server-only" ||
        target?.startsWith("shared/infrastructure/") ||
        target?.startsWith("composition/"))
    )
      errors.push(rel + " -> " + spec + " (server code in client boundary)");
  }
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exit(1);
}
console.log("Architecture dependency boundaries passed.");
