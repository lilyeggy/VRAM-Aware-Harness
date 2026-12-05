/**
 * 准入控制压测 —— 产出"属于这个仓库"的数字，用来替换 README 里引用的第三方 benchmark。
 *
 * 用法：
 *   bun run scripts/bench-admission.ts            # 打印 + 落盘证据
 *   bun run scripts/bench-admission.ts --json     # 只输出 JSON
 *
 * 纪律（AGENTS.md §7）：固定非研究因素、报告原始样本、不挑最好的一次、不事后改阈值。
 * 这里的执行器是确定性 sleep，不争用 CPU —— 所以"并发减速比"必然≈1。
 * 这组数字只能主张调度与准入机制的行为，不能主张真实 Harness/VM 负载下的性能（SPEC §7.8）。
 */
import { createApp } from "../src/api/app.ts";
import { openDatabase } from "../src/db/client.ts";
import type { AdmissionPolicy } from "../src/runs/admission.ts";
import { RunRunner } from "../src/runs/runner.ts";

const POLICY: AdmissionPolicy = {
  maxRunningGlobal: 4,
  maxRunningPerUser: 2,
  maxQueuedGlobal: 16,
  maxQueuedPerUser: 6,
};

const EXP_A_RUN_MS = 200;
const EXP_B_RUN_MS = 300;
const ARGS = new Set(process.argv.slice(2));
const JSON_ONLY = ARGS.has("--json");

function pct(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx]!;
}

interface Submission {
  readonly userId: number;
  readonly status: number;
  readonly code: string | null;
  readonly retryAfterSec: number | null;
  readonly latencyMs: number;
  readonly runId: string | null;
}

async function main(): Promise<void> {
  const db = openDatabase(":memory:");
  const runner = new RunRunner(db, { policy: POLICY, steps: 2 });
  const app = createApp(db, { policy: POLICY, runner });
  const server = Bun.serve({ port: 0, fetch: app.handler });
  const base = `http://127.0.0.1:${server.port}`;

  const password = "bench-password-1";
  const makeUser = async (i: number): Promise<{ token: string; userId: string }> => {
    const email = `bench${i}@example.com`;
    const reg = await fetch(`${base}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (reg.status !== 201) throw new Error(`register failed: ${reg.status}`);
    const { user } = (await reg.json()) as { user: { id: string } };
    const login = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = (await login.json()) as { token: { token: string } };
    return { token: body.token.token, userId: user.id };
  };

  const submit = async (
    token: string,
    userId: number,
    durationMs: number,
  ): Promise<Submission> => {
    const t0 = performance.now();
    const res = await fetch(`${base}/runs`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ prompt: `sleep:${durationMs}` }),
    });
    const latencyMs = performance.now() - t0;
    const body = (await res.json()) as {
      run?: { id: string };
      error?: { code: string };
    };
    return {
      userId,
      status: res.status,
      code: body.error?.code ?? null,
      retryAfterSec: res.headers.get("retry-after")
        ? Number(res.headers.get("retry-after"))
        : null,
      latencyMs,
      runId: body.run?.id ?? null,
    };
  };

  const USERS = 8;
  const PER_USER = 4;
  const users = await Promise.all(
    Array.from({ length: USERS }, (_, i) => makeUser(i + 1)),
  );

  // ---- 实验 A：突发提交，观察准入决策分布 ----
  if (!JSON_ONLY) console.log(`\n## A. 突发准入（${USERS} 用户 × ${PER_USER} 任务 = ${USERS * PER_USER} 次提交）`);
  if (!JSON_ONLY) {
    console.log(
      `策略：running 全局=${POLICY.maxRunningGlobal} 每用户=${POLICY.maxRunningPerUser}；` +
        `队列 全局=${POLICY.maxQueuedGlobal} 每用户=${POLICY.maxQueuedPerUser}`,
    );
  }

  const burst: Submission[] = [];
  for (let round = 0; round < PER_USER; round++) {
    const batch = await Promise.all(
      users.map((u, i) => submit(u.token, i, EXP_A_RUN_MS)),
    );
    burst.push(...batch);
  }

  const admitted = burst.filter((s) => s.status === 202);
  const rejected = burst.filter((s) => s.status === 429);

  const drained = await runner.drain(60_000);
  if (!drained) throw new Error("drain timed out");

  const waitRows = db
    .query<{ wait_ms: number }, []>(
      `SELECT (a.started_at - r.created_at) AS wait_ms
       FROM runs r JOIN attempts a ON a.run_id = r.id`,
    )
    .all();
  const waits = waitRows.map((r) => r.wait_ms);

  const submitLatency = burst.map((s) => s.latencyMs);

  // ---- 实验 B：公平性（一个用户压满后，另一个用户的首个任务等待） ----
  if (!JSON_ONLY) console.log(`\n## B. 公平性（1 个用户最多压 12 个任务后，另一个用户提交 1 个）`);
  const flooder = users[0]!;
  const victim = users[1]!;
  const floodIds: string[] = [];
  let floodRejected = 0;
  for (let i = 0; i < 12; i++) {
    const s = await submit(flooder.token, 0, EXP_B_RUN_MS);
    if (s.runId) floodIds.push(s.runId);
    else floodRejected += 1;
  }
  // 第 3 个被接单的任务必然在排队（每用户并发上限 2），拿它和 victim 比
  const firstQueuedId = floodIds[2] ?? floodIds[1] ?? null;
  const victimSubmit = await submit(victim.token, 1, EXP_B_RUN_MS);
  await runner.waitForTerminal(victimSubmit.runId!, 30_000);
  await runner.drain(60_000);

  const waitOf = (runId: string): number => {
    const row = db
      .query<{ wait_ms: number }, [string]>(
        `SELECT (a.started_at - r.created_at) AS wait_ms
         FROM runs r JOIN attempts a ON a.run_id = r.id WHERE r.id = ?`,
      )
      .get(runId);
    return row?.wait_ms ?? -1;
  };

  const victimWait = waitOf(victimSubmit.runId!);
  const flooderLaterWait = firstQueuedId ? waitOf(firstQueuedId) : -1;
  const flooderMaxWait = Math.max(...floodIds.map(waitOf).filter((n) => n >= 0));

  const summary = {
    generatedAt: new Date().toISOString(),
    policy: POLICY,
    experimentARunMs: EXP_A_RUN_MS,
    experimentBRunMs: EXP_B_RUN_MS,
    experimentA: {
      totalSubmissions: burst.length,
      admitted: admitted.length,
      rejected429: rejected.length,
      rejectCodes: rejected.reduce<Record<string, number>>((acc, s) => {
        const k = s.code ?? "UNKNOWN";
        acc[k] = (acc[k] ?? 0) + 1;
        return acc;
      }, {}),
      retryAfterValuesSec: [...new Set(rejected.map((s) => s.retryAfterSec))],
      queueWaitMs: {
        n: waits.length,
        p50: pct(waits, 50),
        p90: pct(waits, 90),
        p99: pct(waits, 99),
        max: waits.length ? Math.max(...waits) : 0,
        samples: waits,
      },
      submitLatencyMs: {
        n: submitLatency.length,
        p50: pct(submitLatency, 50),
        p90: pct(submitLatency, 90),
        p99: pct(submitLatency, 99),
        max: Math.max(...submitLatency),
      },
    },
    experimentB: {
      flooderAdmitted: floodIds.length,
      flooderRejected429: floodRejected,
      victimWaitMs: victimWait,
      flooderFirstQueuedWaitMs: flooderLaterWait,
      flooderMaxWaitMs: flooderMaxWait,
    },
  };

  if (JSON_ONLY) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(
      `  接单 ${admitted.length} / 拒绝 ${rejected.length}（${JSON.stringify(summary.experimentA.rejectCodes)}）`,
    );
    console.log(`  Retry-After 取值（秒）：${JSON.stringify(summary.experimentA.retryAfterValuesSec)}`);
    console.log(
      `  排队等待 ms：p50=${summary.experimentA.queueWaitMs.p50} p90=${summary.experimentA.queueWaitMs.p90} ` +
        `p99=${summary.experimentA.queueWaitMs.p99} max=${summary.experimentA.queueWaitMs.max}`,
    );
    console.log(
      `  提交延迟 ms：p50=${summary.experimentA.submitLatencyMs.p50.toFixed(2)} ` +
        `p90=${summary.experimentA.submitLatencyMs.p90.toFixed(2)} p99=${summary.experimentA.submitLatencyMs.p99.toFixed(2)}`,
    );
    console.log(
      `  victim 等待 ${victimWait}ms / flooder 首个排队任务等待 ${flooderLaterWait}ms / flooder 最大等待 ${flooderMaxWait}ms`,
    );
    const outPath = `docs/implementation/evidence/${new Date().toISOString().slice(0, 10)}/bench-admission.json`;
    await Bun.write(outPath, JSON.stringify(summary, null, 2));
    console.log(`\n证据已写入 ${outPath}`);
  }

  runner.stop();
  server.stop(true);
  db.close();
}

await main();
