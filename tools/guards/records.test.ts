/**
 * 守卫：issue / implementation 记录的命名、编号与必备字段。
 *
 * 取代 CLAUDE.md 里两大段散文（Issue 记录约定 5 条 + Implementation 记录约定 7 条）。
 * 剩下真正判不了的（"根因写得够不够深"）才留在 CLAUDE.md。
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { walk } from "./lib.ts";

const DATE_FILE = /^(?:\d{4}-\d{2}-\d{2}|README)\.md$/;

interface Spec {
  dir: string;
  idRe: RegExp;
  requiredHeadings: string[];
}

const SPECS: Spec[] = [
  {
    dir: "platform/docs/issues",
    idRe: /ISSUE-\d{4}-\d{2}-\d{2}-\d{2}/,
    requiredHeadings: ["状态", "现象", "根因"],
  },
  {
    dir: "platform/docs/implementation",
    idRe: /IMPL-\d{4}-\d{2}-\d{2}-\d{2}/,
    requiredHeadings: ["状态", "目标", "验证"],
  },
];

describe("guard: record conventions", () => {
  for (const spec of SPECS) {
    test(`${spec.dir}: filenames are dated and IDs match the pattern`, () => {
      const files = walk(spec.dir).filter((f) => f.endsWith(".md"));
      expect(files.length).toBeGreaterThan(0);

      const badName = files.filter((f) => !DATE_FILE.test(f.split("/").pop() ?? ""));
      expect(badName).toEqual([]);

      const missingId = files
        .filter((f) => !f.endsWith("README.md"))
        .filter((f) => !spec.idRe.test(readFileSync(f, "utf8")));
      expect(missingId).toEqual([]);
    });

    test(`${spec.dir}: every entry carries the required headings`, () => {
      const offenders: string[] = [];
      for (const file of files(spec.dir)) {
        const text = readFileSync(file, "utf8");
        // 只在"标题行"上切块：文件头也可能提到编号（如"本阶段对应 IMPL-..."），
        // 那是引用不是条目。按行首标题切，避免这种假阳性。
        const heading = new RegExp(`^#{2,3} (${spec.idRe.source})`, "gm");
        const starts = [...text.matchAll(heading)].map((m) => m.index ?? 0);
        for (let i = 0; i < starts.length; i++) {
          const block = text.slice(starts[i], starts[i + 1] ?? text.length);
          const id = idOf(block, spec.idRe);
          for (const required of spec.requiredHeadings) {
            if (!block.includes(required)) {
              offenders.push(`${file}: ${id} 缺少「${required}」`);
            }
          }
        }
      }
      expect(offenders).toEqual([]);
    });
  }
});

function idOf(block: string, re: RegExp): string {
  return re.exec(block)?.[0] ?? "(unknown)";
}

function files(dir: string): string[] {
  return walk(dir)
    .filter((f) => f.endsWith(".md") && !f.endsWith("README.md"));
}
