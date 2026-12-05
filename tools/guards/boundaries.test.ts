/**
 * 守卫：只读边界与架构边界。
 *
 * 取代 AGENTS.md §2 的三句散文：
 *   - "旧项目代码…默认只读。未经用户明确批准不得修改、删除、重命名或迁移。"
 *   - "新平台代码统一放在 platform/"
 *   - "旧 docs/ 归旧项目所有,不再向其中新增文件。"
 *
 * 做法：把只读目录的内容哈希冻结成基线清单。任何增/删/改都会让守卫变红，
 * 想要放行就必须显式刷新基线（等于一次"明确批准"），并留下 diff。
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { computeManifest, exists, walk } from "./lib.ts";

const BASELINE_PATH = "tools/guards/readonly-baseline.json";

/** platform 允许存在的顶层子目录，其余一律视为越界新增。 */
const PLATFORM_ALLOWED_TOP = new Set([
  "src", "tests", "scripts", "docs", "node_modules", "package.json",
  "tsconfig.json", "bun.lock",
]);

type Manifest = Record<string, string>;

describe("guard: read-only baseline", () => {
  test("baseline directories are byte-identical to the frozen manifest", () => {
    const baseline = JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as Manifest;
    const current = computeManifest();

    const added = Object.keys(current).filter((f) => !(f in baseline));
    const removed = Object.keys(baseline).filter((f) => !(f in current));
    const modified = Object.keys(current).filter(
      (f) => f in baseline && baseline[f] !== current[f],
    );

    expect({ added, removed, modified }).toEqual({ added: [], removed: [], modified: [] });
  });

  test("platform/ contains no unexpected top-level entries", () => {
    const offenders = [...new Set(walk("platform").map((f) => f.split("/")[1] ?? ""))]
      .filter((top) => top !== "" && !PLATFORM_ALLOWED_TOP.has(top));
    expect(offenders).toEqual([]);
  });

  test("platform code never imports the read-only baseline implementation", () => {
    // 路径必须按"解析后的真实位置"判断，不能按字符串前缀——
    // platform/tests/integration/x.test.ts 里的 ../../src 实际指向 platform/src。
    const files = [...walk("platform/src"), ...walk("platform/tests")].filter((f) =>
      /\.(ts|tsx)$/.test(f),
    );

    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      for (const m of text.matchAll(/from\s+"([^"]+)"/g)) {
        const spec = m[1]!;
        if (!spec.startsWith(".")) continue;
        const resolved = new URL(spec, `file://${process.cwd()}/${file}`).pathname;
        const rel = resolved.replace(`${process.cwd()}/`, "");
        if (!rel.startsWith("platform/")) offenders.push(`${file} -> ${spec} (${rel})`);
      }
    }

    expect(offenders).toEqual([]);
  });

  test("baseline docs and platform docs live in separate trees", () => {
    // docs/ 新增文件由上面第一条守卫覆盖；这里额外断言不存在跨树的同名文档互相覆盖。
    const baselineDocs = new Set(walk("docs").map((f) => f.split("/").pop()));
    const platformDocs = walk("platform/docs").map((f) => f.split("/").pop() ?? "");
    const collisions = platformDocs.filter(
      (name) => baselineDocs.has(name) && /^(ADR|README|platform-boundary)/.test(name) === false,
    );
    expect(collisions).toEqual([]);
    expect(exists("docs")).toBe(true);
  });
});
