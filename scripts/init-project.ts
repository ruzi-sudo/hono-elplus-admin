import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const SOURCE_SCOPE = "@hono-elplus-admin";
const IGNORED_DIRS = new Set([".git", "node_modules", "dist", ".turbo", ".local", "coverage"]);
const IGNORED_FILES = new Set(["pnpm-lock.yaml"]);

interface InitOptions {
  name: string;
  scope: string;
}

/**
 * 解析命令行参数：`--name <project-name> --scope <@scope>`
 */
function parseArgs(argv: string[]): InitOptions {
  let name = "";
  let scope = "";
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--name" && argv[i + 1]) {
      name = argv[i + 1];
      i += 1;
    } else if (arg === "--scope" && argv[i + 1]) {
      scope = argv[i + 1];
      i += 1;
    }
  }
  if (!name || !scope) {
    console.error("Usage: pnpm template:init --name <project-name> --scope <@scope>");
    process.exit(1);
  }
  if (!scope.startsWith("@")) {
    scope = `@${scope}`;
  }
  return { name, scope };
}

/**
 * 递归收集需要替换作用域的文本文件
 */
function collectFiles(dir: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!IGNORED_DIRS.has(entry.name)) {
        collectFiles(path.join(dir, entry.name), out);
      }
    } else if (entry.isFile() && !IGNORED_FILES.has(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
}

/**
 * 将模板一键初始化为目标项目名与作用域
 */
function initProject(rootDir: string, options: InitOptions): void {
  const files: string[] = [];
  collectFiles(rootDir, files);

  let updatedCount = 0;
  for (const filePath of files) {
    const buffer = fs.readFileSync(filePath);
    if (buffer.includes(0)) {
      continue;
    }
    const content = buffer.toString("utf8");
    if (content.includes(SOURCE_SCOPE)) {
      fs.writeFileSync(filePath, content.replaceAll(SOURCE_SCOPE, options.scope), "utf8");
      updatedCount += 1;
    }
  }

  const rootPkgPath = path.join(rootDir, "package.json");
  const rootPkg = JSON.parse(fs.readFileSync(rootPkgPath, "utf8")) as Record<string, unknown>;
  rootPkg.name = options.name;
  rootPkg.version = "0.1.0";
  fs.writeFileSync(rootPkgPath, `${JSON.stringify(rootPkg, null, 2)}\n`, "utf8");

  console.log(`[template:init] Updated scope to ${options.scope} in ${updatedCount} files.`);
  console.log(`[template:init] Updated root package.json name to "${options.name}".`);

  execFileSync(process.platform === "win32" ? "pnpm.cmd" : "pnpm", ["format"], {
    cwd: rootDir,
    stdio: "inherit"
  });
}

const options = parseArgs(process.argv.slice(2));
initProject(process.cwd(), options);
