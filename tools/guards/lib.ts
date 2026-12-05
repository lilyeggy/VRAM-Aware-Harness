/**
 * 规则守卫的共享工具。
 *
 * 设计前提：守卫只做"机器能判定的那部分"，判不了的留给 AGENTS.md 的散文。
 * 每条守卫对应 AGENTS.md 里原来的一句散文，散文删除后由这里接管。
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const repoRoot = fileURLToPath(new URL("../../", import.meta.url));

export function abs(relPath: string): string {
  return join(repoRoot, relPath);
}

export function readText(relPath: string): string {
  return readFileSync(abs(relPath), "utf8");
}

export function exists(relPath: string): boolean {
  return existsSync(abs(relPath));
}

/** 递归列出目录下的文件（返回仓库相对路径，已排序）。 */
export function walk(relDir: string, opts: { skip?: RegExp } = {}): string[] {
  const out: string[] = [];
  const root = abs(relDir);
  if (!existsSync(root)) return out;

  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      const rel = relative(repoRoot, full);
      if (opts.skip?.test(rel)) continue;
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) out.push(rel);
    }
  };

  visit(root);
  return out.sort();
}

export function sha256File(relPath: string): string {
  return createHash("sha256").update(readFileSync(abs(relPath))).digest("hex");
}

/** 二进制/压缩文件不参与文本扫描。 */
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico",
  ".pdf", ".zip", ".gz", ".tgz", ".ext4", ".img",
  ".so", ".o", ".a", ".bin", ".snap", ".pyc",
]);

export function isTextFile(relPath: string): boolean {
  if (BINARY_EXT.has(extname(relPath).toLowerCase())) return false;
  try {
    return statSync(abs(relPath)).size <= 4 * 1024 * 1024;
  } catch {
    return false;
  }
}

/** 从文档里抽取形如 `X-01` 的 SPEC 编号。 */
export const SPEC_ID = /\b(ISO|SCH|VM|REC|AGT)-(\d{2})\b/g;

export function matchAll(text: string, re: RegExp): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(re)) found.push(m[0]);
  return found;
}

/** 只读目录：baseline 的实现、测试、脚本、文档与部署资产。 */
export const READONLY_DIRS = ["src", "tests", "scripts", "docs", "deploy", "guest", "web"];

/** 只读目录的内容哈希清单；冻结后任何增删改都会让边界守卫变红。 */
export function computeManifest(): Record<string, string> {
  const manifest: Record<string, string> = {};
  for (const dir of READONLY_DIRS) {
    for (const file of walk(dir, { skip: /(^|\/)node_modules\// })) {
      manifest[file] = sha256File(file);
    }
  }
  return manifest;
}
