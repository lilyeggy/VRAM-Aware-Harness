/**
 * 刷新只读基线清单。
 *
 * 这是"明确批准"的唯一入口：只有当用户同意改动 baseline 目录时才运行它。
 * 运行后务必 review `git diff tools/guards/readonly-baseline.json`——
 * 那份 diff 就是本次被批准的改动清单。
 *
 *   bun run tools/guards/refresh-readonly-baseline.ts
 */
import { writeFileSync } from "node:fs";
import { computeManifest, repoRoot } from "./lib.ts";

const manifest = computeManifest();
const out = `${repoRoot}tools/guards/readonly-baseline.json`;
writeFileSync(out, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`wrote ${Object.keys(manifest).length} entries to tools/guards/readonly-baseline.json`);
