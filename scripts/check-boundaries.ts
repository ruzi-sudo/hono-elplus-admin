import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript-parser";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ignored = new Set(["node_modules", "dist", ".turbo", "tests"]);

/** Discover direct application/package manifests instead of assuming package names match folders. */
export function workspacePackages(base = root): Map<string, string> {
  const packages = new Map<string, string>();
  for (const category of ["apps", "packages"]) {
    const directory = path.join(base, category);
    if (!fs.existsSync(directory)) continue;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifest = path.join(directory, entry.name, "package.json");
      if (!fs.existsSync(manifest)) continue;
      const { name } = JSON.parse(fs.readFileSync(manifest, "utf8"));
      if (name) packages.set(name, `${category}/${entry.name}`);
    }
  }
  return packages;
}

const workspace = workspacePackages();

function owner(file: string): string | undefined {
  return file.replaceAll("\\", "/").match(/^(?:apps|packages)\/[^/]+/)?.[0];
}

/** Resolve workspace imports and enforce trust boundaries, including relative path escapes. */
export function boundaryViolation(file: string, specifier: string): string | undefined {
  file = file.replaceAll("\\", "/");
  const source = owner(file);
  if (!source) return;
  const normalized = specifier.replaceAll("\\", "/");
  if (normalized.split("/").includes("..") && normalized.startsWith("@hono-elplus-admin/")) {
    return "Workspace package imports must not traverse parent paths";
  }
  if (path.posix.isAbsolute(normalized) || /^[A-Za-z]:\//.test(normalized)) {
    return "Source imports must not use machine-specific absolute paths";
  }
  const named = normalized.match(/^@hono-elplus-admin\/([^/]+)(?:\/(.*))?$/);
  const alias =
    source === "apps/web" && (normalized.startsWith("@/") || normalized.startsWith("@build/"))
      ? path.posix.normalize(
          path.posix.join(
            "apps/web",
            normalized.startsWith("@build/") ? "build" : "src",
            normalized.slice(normalized.indexOf("/") + 1)
          )
        )
      : undefined;
  if (named && !workspace.has(`@hono-elplus-admin/${named[1]}`)) return "Unknown workspace package";
  const destination = named
    ? workspace.get(`@hono-elplus-admin/${named[1]}`)
    : alias
      ? owner(alias)
      : normalized.startsWith(".")
        ? owner(path.posix.normalize(path.posix.join(path.posix.dirname(file), normalized)))
        : owner(normalized);
  if (
    source === "apps/web" &&
    (destination === "packages/db" || (destination?.startsWith("apps/") && destination !== source))
  ) {
    return "Web must not depend on DB or server applications";
  }
  if (
    source === "packages/shared" &&
    (destination === "packages/db" || destination?.startsWith("apps/"))
  ) {
    return "shared must not depend on DB or applications";
  }
  if (destination && source !== destination && !named)
    return "Cross-package imports must use declared package exports";
  if (named && destination !== source) {
    const manifest = path.join(root, destination!, "package.json");
    if (!fs.existsSync(manifest)) return "Unknown workspace package";
    const pkg = JSON.parse(fs.readFileSync(manifest, "utf8"));
    const key = named[2] ? `./${named[2]}` : ".";
    const declared =
      pkg.exports &&
      Object.keys(pkg.exports).some(exported => {
        if (!exported.includes("*")) return exported === key;
        const [prefix, suffix] = exported.split("*");
        return key.startsWith(prefix) && key.endsWith(suffix) && !key.split("/").includes("..");
      });
    if (pkg.exports && !declared) return "Import targets an undeclared private package path";
    if (!pkg.exports && named[2]) return "Import targets a private package path";
  }
}

/** Extract import/export, dynamic import and require specifiers using the TypeScript parser. */
export function importedSpecifiers(text: string, file = "source.ts"): string[] {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const values: string[] = [];
  function visit(node: ts.Node): void {
    if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    )
      values.push(node.argument.literal.text);
    if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference) &&
      node.moduleReference.expression &&
      ts.isStringLiteral(node.moduleReference.expression)
    )
      values.push(node.moduleReference.expression.text);
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      values.push(node.moduleSpecifier.text);
    }
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      const argument = node.arguments[0];
      if (argument && ts.isStringLiteralLike(argument)) values.push(argument.text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return values;
}

function walk(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    if (ignored.has(entry.name)) return [];
    const target = path.join(directory, entry.name);
    return entry.isDirectory()
      ? walk(target)
      : /\.(?:[cm]?[jt]sx?|vue)$/.test(entry.name)
        ? [target]
        : [];
  });
}

/** Check maintained workspace source files; Vue scripts are parsed independently of templates. */
export function checkBoundaries(): string[] {
  const failures: string[] = [];
  for (const directory of ["apps/web", "packages/shared"]) {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, directory, "package.json"), "utf8"));
    for (const specifier of Object.keys({
      ...pkg.dependencies,
      ...pkg.devDependencies,
      ...pkg.peerDependencies
    })) {
      const error = boundaryViolation(`${directory}/package.json`, specifier);
      if (error) failures.push(`${directory}/package.json: ${specifier}: ${error}`);
    }
  }
  for (const file of ["apps", "packages"].flatMap(directory => walk(path.join(root, directory)))) {
    if (file.endsWith(".d.ts")) continue;
    const relative = path.relative(root, file).replaceAll("\\", "/");
    const text = fs.readFileSync(file, "utf8");
    const scripts = file.endsWith(".vue")
      ? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1])
      : [text];
    for (const specifier of scripts.flatMap(script => importedSpecifiers(script, file))) {
      const error = boundaryViolation(relative, specifier);
      if (error) failures.push(`${relative}: ${specifier}: ${error}`);
    }
  }
  return failures;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const failures = checkBoundaries();
  if (failures.length) {
    console.error(failures.join("\n"));
    process.exitCode = 1;
  } else console.log("Workspace dependency boundaries verified");
}
