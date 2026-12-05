/**
 * 守卫：ADR 结构 + 证据存在性 + SPEC 编号有效性。
 *
 * 取代三处散文：
 *   - AGENTS.md §8："重大决策写入 ADR:背景、备选、取舍、结论"
 *   - CLAUDE.md 规则 7："数字必须有采集命令和原始输出路径。没跑过的数字不写。"
 *   - AGENTS.md §4："完成声明必须给出对应 SPEC 需求编号"
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { exists, matchAll, SPEC_ID, walk } from "./lib.ts";

describe("guard: ADR structure", () => {
  test("every ADR states background, decision, and at least one rejected alternative", () => {
    const adrs = walk("platform/docs/decisions").filter((f) => /ADR-\d+.*\.md$/.test(f));
    expect(adrs.length).toBeGreaterThan(0);

    const offenders: string[] = [];
    for (const file of adrs) {
      const text = readFileSync(file, "utf8");
      if (!/^## 背景/m.test(text)) offenders.push(`${file}: 缺「## 背景」`);
      if (!/^## 决策/m.test(text)) offenders.push(`${file}: 缺「## 决策」`);
      if (!/(备选|替代方案|被否掉)/.test(text)) {
        offenders.push(`${file}: 未记录被否掉的替代方案`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("ADR numbering is unique", () => {
    const ids = walk("platform/docs/decisions")
      .map((f) => /ADR-(\d+)/.exec(f.split("/").pop() ?? "")?.[1])
      .filter((x): x is string => Boolean(x));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("guard: evidence", () => {
  test("every evidence path referenced from platform docs exists on disk", () => {
    const docs = walk("platform/docs").filter((f) => f.endsWith(".md"));
    const offenders: string[] = [];

    for (const doc of docs) {
      const text = readFileSync(doc, "utf8");
      for (const m of text.matchAll(/evidence\/\d{4}-\d{2}-\d{2}\/[A-Za-z0-9._/-]+/g)) {
        const ref = m[0];
        const candidates = [
          `platform/docs/implementation/${ref}`,
          ref,
          `platform/${ref}`,
        ];
        if (!candidates.some((c) => exists(c))) offenders.push(`${doc} -> ${ref}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("every implementation entry shows a reproducible command", () => {
    // "没跑过的数字不写"无法判定，但"有没有一条能跑的命令"可以判定。
    const offenders = walk("platform/docs/implementation")
      .filter((f) => f.endsWith(".md") && !f.endsWith("README.md"))
      .filter((f) => !/```(bash|sh)/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});

describe("guard: SPEC ids", () => {
  test("every SPEC id cited by platform code or docs is defined in SPEC.md", () => {
    const specText = readFileSync("SPEC.md", "utf8");
    const defined = new Set(matchAll(specText, SPEC_ID));

    const cited: Array<{ file: string; id: string }> = [];
    for (const file of [
      ...walk("platform/src"),
      ...walk("platform/tests"),
      ...walk("platform/docs"),
      ...walk("platform/scripts"),
    ].filter((f) => /\.(ts|md)$/.test(f))) {
      for (const id of matchAll(readFileSync(file, "utf8"), SPEC_ID)) {
        cited.push({ file, id });
      }
    }

    const unknown = cited.filter((c) => !defined.has(c.id)).map((c) => `${c.file}: ${c.id}`);
    expect([...new Set(unknown)]).toEqual([]);
    expect(defined.size).toBeGreaterThan(20);
  });
});
