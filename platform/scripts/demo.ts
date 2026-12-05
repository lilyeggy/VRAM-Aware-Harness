/**
 * 端到端演示：一条命令看完"注册 -> 登录 -> 提交任务 -> 准入 -> 调度 -> 执行 -> 事件链 -> 拒绝"。
 *
 *   bun run demo
 *
 * 这是面试里可以直接跑给面试官看的东西，也是你回答"这个项目能演示什么"的答案。
 */
import { createApp } from "../src/api/app.ts";
import { openDatabase } from "../src/db/client.ts";
import { RunRunner } from "../src/runs/runner.ts";
import type { AdmissionPolicy } from "../src/runs/admission.ts";

const POLICY: AdmissionPolicy = {
  maxRunningGlobal: 2,
  maxRunningPerUser: 1,
  maxQueuedGlobal: 3,
  maxQueuedPerUser: 2,
};

const line = (s = ""): void => console.log(s);
const step = (n: string, s: string): void => line(`\n[${n}] ${s}`);

async function main(): Promise<void> {
  const db = openDatabase(":memory:");
  const runner = new RunRunner(db, { policy: POLICY, steps: 2 });
  const app = createApp(db, { policy: POLICY, runner });
  const server = Bun.serve({ port: 0, fetch: app.handler });
  const base = `http://127.0.0.1:${server.port}`;

  line("=".repeat(72));
  line("多用户 Agent 任务平台 — MVP 端到端演示（T1：真实进程 + 真实 SQLite + 真实 HTTP）");
  line("=".repeat(72));
  line(
    `准入策略：running 全局=${POLICY.maxRunningGlobal} / 每用户=${POLICY.maxRunningPerUser}；` +
      `队列 全局=${POLICY.maxQueuedGlobal} / 每用户=${POLICY.maxQueuedPerUser}`,
  );

  const password = "demo-password-1";
  const register = async (email: string): Promise<void> => {
    const res = await fetch(`${base}/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, role: "admin" }),
    });
    const body = (await res.json()) as { user?: { id: string; role: string } };
    step("AUTH", `POST /auth/register ${email} -> ${res.status} role=${body.user?.role}（注：请求里塞了 role=admin，被忽略）`);
  };

  const login = async (email: string): Promise<string> => {
    const res = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const body = (await res.json()) as { token: { token: string; tokenId: string } };
    step("AUTH", `POST /auth/login ${email} -> ${res.status} token=${body.token.token.slice(0, 22)}…`);
    return body.token.token;
  };

  await register("alice@example.com");
  const alice = await login("alice@example.com");

  step("ISO-01", "未认证请求 / 伪造身份头");
  for (const [label, headers] of [
    ["无 Authorization", {}],
    ["伪造 x-user-id", { "x-user-id": "usr_admin" }],
    ["非 Bearer 方案", { authorization: "Basic dXNlcjpwYXNz" }],
  ] as const) {
    const res = await fetch(`${base}/runs`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ prompt: "sleep:10" }),
    });
    line(`      ${label} -> ${res.status}`);
  }

  step("SCH", "提交 5 个任务（2 槽位 / 每用户 1 / 队列 2）");
  const ids: string[] = [];
  for (let i = 1; i <= 5; i++) {
    const res = await fetch(`${base}/runs`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${alice}` },
      body: JSON.stringify({ prompt: `sleep:300` }),
    });
    const body = (await res.json()) as {
      run?: { id: string; status: string; waitReason: string | null };
      error?: { code: string; retryAfterMs: number };
    };
    if (res.status === 429) {
      line(
        `      #${i} -> 429 ${body.error?.code}  Retry-After=${res.headers.get("retry-after")}s` +
          `  (retryAfterMs=${body.error?.retryAfterMs})`,
      );
    } else {
      if (body.run) ids.push(body.run.id);
      line(
        `      #${i} -> ${res.status} ${body.run?.status}` +
          (body.run?.waitReason ? `  waitReason=${body.run.waitReason}` : ""),
      );
    }
  }

  step("STATE", "立即查询状态（此刻应该有 1 个 running、若干 queued）");
  for (const id of ids) {
    const res = await fetch(`${base}/runs/${id}`, {
      headers: { authorization: `Bearer ${alice}` },
    });
    const body = (await res.json()) as { run: { status: string; waitReason: string | null } };
    line(`      ${id.slice(0, 12)}… status=${body.run.status} waitReason=${body.run.waitReason}`);
  }

  step("REC", "跑完，看事件链（append-only，seq 单调）");
  const terminal = await runner.waitForTerminal(ids[0]!, 20_000);
  const detail = await fetch(`${base}/runs/${terminal.id}`, {
    headers: { authorization: `Bearer ${alice}` },
  });
  const body = (await detail.json()) as {
    events: Array<{ seq: number; type: string }>;
  };
  line(`      events: ${body.events.map((e) => `${e.seq}:${e.type}`).join(" → ")}`);

  await runner.drain(20_000);
  const finalRows = db
    .query<{ status: string; n: number }, []>(
      "SELECT status, COUNT(*) AS n FROM runs GROUP BY status",
    )
    .all();
  step("RESULT", `最终状态分布：${JSON.stringify(Object.fromEntries(finalRows.map((r) => [r.status, r.n])))}`);

  const waits = db
    .query<{ w: number }, []>(
      "SELECT (a.started_at - r.created_at) AS w FROM runs r JOIN attempts a ON a.run_id = r.id",
    )
    .all()
    .map((r) => r.w);
  line(`      排队等待（ms）：${waits.join(", ")}`);

  line("\n" + "=".repeat(72));
  line("边界（面试必须主动说）：执行器是确定性 sleep，不接模型、不接 VM。");
  line("它证明调度与准入机制，不主张 Harness/VM 能力。");
  line("=".repeat(72));

  runner.stop();
  server.stop(true);
  db.close();
}

await main();
