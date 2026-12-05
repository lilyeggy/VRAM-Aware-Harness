/**
 * 守卫：每个测试文件必须声明测试层级，且层级必须是登记过的 T0–T4。
 *
 * 取代 AGENTS.md §4 的散文："引用测试必须声明层级。"
 * 层级定义本身已经变成 platform/src/testing/tiers.ts 里的类型。
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { TEST_TIER_KEYS } from "../../platform/src/testing/tiers.ts";
import { walk } from "./lib.ts";

/** 允许尚未补标注的历史测试（baseline 只读，不能改）。 */
const LEGACY_EXEMPT = /^tests\//;

describe("guard: test tiers", () => {
  test("every platform test file declares a registered tier", () => {
    const files = walk("platform/tests").filter((f) => f.endsWith(".test.ts"));
    expect(files.length).toBeGreaterThan(0);

    const missing: string[] = [];
    const unknown: string[] = [];

    for (const file of files) {
      const text = readFileSync(file, "utf8");
      const declared = [...text.matchAll(/\((T\d)\b/g)].map((m) => m[1]!);
      if (declared.length === 0) {
        missing.push(file);
        continue;
      }
      for (const tier of declared) {
        if (!(TEST_TIER_KEYS as string[]).includes(tier)) unknown.push(`${file}: ${tier}`);
      }
    }

    expect({ missing, unknown }).toEqual({ missing: [], unknown: [] });
  });

  test("new baseline test files (added after 2026-12-05) also declare a tier", () => {
    // baseline 目录只读，历史测试没有层级标注；但"新增"的文件必须合规。
    // 冻结清单见 readonly-baseline.json，新增文件 = 清单里没有的文件。
    const baseline = JSON.parse(
      readFileSync("tools/guards/readonly-baseline.json", "utf8"),
    ) as Record<string, string>;

    const offenders = walk("tests")
      .filter((f) => f.endsWith(".test.ts"))
      .filter((f) => !(f in baseline))
      .filter((f) => !/\(T[0-4]\b/.test(readFileSync(f, "utf8")));

    expect(offenders).toEqual([]);
  });

  test("legacy exemption only covers files that actually exist under tests/", () => {
    // 防止有人用 LEGACY_EXEMPT 把 platform 的测试也放过：该正则只匹配 tests/ 开头。
    expect(LEGACY_EXEMPT.test("tests/runs/x.test.ts")).toBe(true);
    expect(LEGACY_EXEMPT.test("platform/tests/x.test.ts")).toBe(false);
  });
});
