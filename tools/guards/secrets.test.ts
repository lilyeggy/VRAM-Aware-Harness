/**
 * 守卫：真实密钥与真实 env 文件不入库。
 *
 * 取代 AGENTS.md §6 第 1 条散文："真实密钥与真实 env 文件一律不入库;入库的只有 .example 模板。"
 * 那条例外说明（2026-11-21 的历史核查过程）属于过程记录，应留在 issues 里，不占 AGENTS.md。
 */
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { abs, isTextFile, walk } from "./lib.ts";

/** 常见密钥前缀。宁可误报也不放过：误报改一行，漏报是事故。 */
const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: "openai", re: /\bsk-[A-Za-z0-9]{20,}/ },
  { name: "github-pat", re: /\bgithub_pat_[A-Za-z0-9_]{20,}/ },
  { name: "github-token", re: /\bgh[pousr]_[A-Za-z0-9]{20,}/ },
  { name: "aws-access-key", re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "slack", re: /\bxox[baprs]-[A-Za-z0-9-]{10,}/ },
  { name: "private-key", re: /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/ },
  { name: "google-api", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "anthropic", re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
];

/** 占位符白名单：模板文件里允许出现这些"假密钥"。 */
const PLACEHOLDER = /change-me|placeholder|example|dummy|xxxx|<[^>]+>|your[-_]?key/i;

/** 允许入库的 env 文件形态。 */
const ENV_ALLOWED = /\.env\.(example|sample|template)$|\.env\.example\./;

const SKIP = /(^|\/)(node_modules|\.git|\.pytest_cache|__pycache__|build|dist)\//;

describe("guard: secrets", () => {
  test("no real secret material in tracked text files", () => {
    const files = walk(".", { skip: SKIP }).filter(
      (f) => isTextFile(f) && !f.startsWith("tools/guards/"),
    );

    const hits: string[] = [];
    for (const file of files) {
      let text: string;
      try {
        text = readFileSync(abs(file), "utf8");
      } catch {
        continue;
      }
      const lines = text.split("\n");
      lines.forEach((line, i) => {
        for (const { name, re } of SECRET_PATTERNS) {
          const m = re.exec(line);
          if (m && !PLACEHOLDER.test(line)) {
            hits.push(`${file}:${i + 1} [${name}] ${line.trim().slice(0, 100)}`);
          }
        }
      });
    }

    expect(hits).toEqual([]);
  });

  test("no real .env files are present (only .example/.sample/.template)", () => {
    const offenders = walk(".", { skip: SKIP }).filter((f) => {
      const base = f.split("/").pop() ?? "";
      return /^\.env/.test(base) && !ENV_ALLOWED.test(base);
    });
    expect(offenders).toEqual([]);
  });
});
