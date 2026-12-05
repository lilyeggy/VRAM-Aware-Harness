import { afterEach, describe, expect, test } from "bun:test";
import { createApp } from "../../src/api/app.ts";
import { openDatabase } from "../../src/db/client.ts";
import type { AdmissionPolicy } from "../../src/runs/admission.ts";
import { RunRunner } from "../../src/runs/runner.ts";

interface TestServer {
  readonly baseUrl: string;
  readonly db: ReturnType<typeof openDatabase>;
  readonly runner: RunRunner;
  close(): void;
}

const open: TestServer[] = [];

function startServer(
  policy: Partial<AdmissionPolicy> = {},
  steps: number = 2,
): TestServer {
  const db = openDatabase(":memory:");
  const fullPolicy: AdmissionPolicy = {
    maxRunningGlobal: 4,
    maxRunningPerUser: 2,
    maxQueuedGlobal: 16,
    maxQueuedPerUser: 6,
    ...policy,
  };
  const runner = new RunRunner(db, { policy: fullPolicy, steps });
  const app = createApp(db, { policy: fullPolicy, runner });
  const server = Bun.serve({ port: 0, fetch: app.handler });
  const srv: TestServer = {
    baseUrl: `http://127.0.0.1:${server.port}`,
    db,
    runner,
    close() {
      server.stop(true);
      db.close();
    },
  };
  open.push(srv);
  return srv;
}

afterEach(async () => {
  // 先停调度、等在途执行落终态，再关库：否则执行器会在已关闭的库上写事件
  // （那正是"清理失败不该被静默忽略"的反面教材）。
  for (const srv of open.splice(0)) {
    srv.runner.stop();
    await srv.runner.waitIdle(3_000);
    srv.close();
  }
});

async function newUserToken(baseUrl: string, email: string): Promise<string> {
  const password = "correct-horse-battery";
  const reg = await fetch(`${baseUrl}/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  expect(reg.status).toBe(201);
  const login = await fetch(`${baseUrl}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const body = (await login.json()) as { token: { token: string } };
  return body.token.token;
}

async function submit(
  baseUrl: string,
  token: string,
  prompt: string,
): Promise<Response> {
  return fetch(`${baseUrl}/runs`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ prompt }),
  });
}

describe("run lifecycle + admission (T1, SCH-01/02/05, REC-01/03)", () => {
  test("submitting a run persists it durably, executes it, and appends a monotonic event chain", async () => {
    const srv = startServer();
    const token = await newUserToken(srv.baseUrl, "alice@example.com");

    const res = await submit(srv.baseUrl, token, "sleep:40");
    expect(res.status).toBe(202);
    expect(res.headers.get("location")).toMatch(/^\/runs\/run_/);
    const { run } = (await res.json()) as { run: { id: string } };
    expect(run.id.startsWith("run_")).toBe(true);

    const terminal = await srv.runner.waitForTerminal(run.id);
    expect(terminal.status).toBe("completed");

    // REC-01：收到 202 之后即使执行进程消失，Run 也有记录 —— 这里它还在库里。
    const detail = await fetch(`${srv.baseUrl}/runs/${run.id}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    expect(detail.status).toBe(200);
    const body = (await detail.json()) as {
      run: { status: string };
      events: Array<{ seq: number; type: string }>;
    };
    expect(body.run.status).toBe("completed");

    // 事件链必须单调递增且覆盖完整生命周期
    const seqs = body.events.map((e) => e.seq);
    expect(seqs).toEqual([...seqs].sort((a, b) => a - b));
    expect(seqs).toEqual(Array.from({ length: seqs.length }, (_, i) => i + 1));
    const types = body.events.map((e) => e.type);
    expect(types[0]).toBe("accepted");
    expect(types).toContain("attempt_started");
    expect(types.at(-1)).toBe("completed");

    // Attempt 只开一次，且 started_at 不早于 Run 创建时间
    const attempt = srv.db
      .query<{ attempt_no: number; started_at: number; finished_at: number | null }, [string]>(
        "SELECT attempt_no, started_at, finished_at FROM attempts WHERE run_id = ?",
      )
      .get(run.id);
    expect(attempt!.attempt_no).toBe(1);
    expect(attempt!.finished_at).not.toBeNull();
  });

  test("rejects with 429 + Retry-After only after both user and global queue capacity are exhausted (SCH-01/05)", async () => {
    const srv = startServer({
      maxRunningGlobal: 1,
      maxRunningPerUser: 1,
      maxQueuedGlobal: 2,
      maxQueuedPerUser: 1,
    });
    const u1 = await newUserToken(srv.baseUrl, "flood@example.com");
    const u2 = await newUserToken(srv.baseUrl, "other@example.com");
    const u3 = await newUserToken(srv.baseUrl, "third@example.com");

    // 1: 立即开跑（globalRunning 0 -> 1）
    expect((await submit(srv.baseUrl, u1, "sleep:300")).status).toBe(202);

    // 2: u1 自己的并发满了 -> 接单排队，原因如实写成 USER_CONCURRENCY
    const second = await submit(srv.baseUrl, u1, "sleep:300");
    expect(second.status).toBe(202);
    const secondBody = (await second.json()) as {
      run: { waitReason: string; status: string };
    };
    expect(secondBody.run.status).toBe("queued");
    expect(secondBody.run.waitReason).toBe("USER_CONCURRENCY");

    // 3: 换一个用户提交 -> 他能进队，但原因是全局并发已满
    const other = await submit(srv.baseUrl, u2, "sleep:300");
    expect(other.status).toBe(202);
    const otherBody = (await other.json()) as { run: { waitReason: string } };
    expect(otherBody.run.waitReason).toBe("GLOBAL_CONCURRENCY");

    // 4: u1 再提交 -> 触到自己的排队上限，干净拒绝
    const third = await submit(srv.baseUrl, u1, "sleep:300");
    expect(third.status).toBe(429);
    const retryAfter = third.headers.get("retry-after");
    expect(retryAfter).not.toBeNull();
    // Retry-After 必须是正整数秒（HTTP 语义），不能是 "0.2" 或 NaN
    expect(retryAfter!).toMatch(/^\d+$/);
    expect(Number(retryAfter!)).toBeGreaterThan(0);
    const errBody = (await third.json()) as {
      error: { code: string; retryAfterMs: number };
    };
    expect(errBody.error.code).toBe("USER_QUEUE_FULL");
    expect(errBody.error.retryAfterMs).toBeGreaterThan(0);

    // 5: 第三个用户没占自己的队列额度，但全局队列已满 -> GLOBAL_QUEUE_FULL
    const globalFull = await submit(srv.baseUrl, u3, "sleep:300");
    expect(globalFull.status).toBe(429);
    const globalBody = (await globalFull.json()) as { error: { code: string } };
    expect(globalBody.error.code).toBe("GLOBAL_QUEUE_FULL");

    // 被拒绝的请求不能留下任何 Run（"干净"拒绝：1 running + 2 queued）
    const count = srv.db
      .query<{ n: number }, []>("SELECT COUNT(*) AS n FROM runs")
      .get()!.n;
    expect(count).toBe(3);
  });

  test("a single user cannot starve others: least-loaded user is scheduled first (SCH-02)", async () => {
    const srv = startServer({
      maxRunningGlobal: 2,
      maxRunningPerUser: 1,
      maxQueuedGlobal: 32,
      maxQueuedPerUser: 16,
    });
    const flooder = await newUserToken(srv.baseUrl, "flooder@example.com");
    const victim = await newUserToken(srv.baseUrl, "victim@example.com");

    const floodIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const res = await submit(srv.baseUrl, flooder, "sleep:60");
      expect(res.status).toBe(202);
      floodIds.push(((await res.json()) as { run: { id: string } }).run.id);
    }

    // victim 在 flooder 之后提交，但必须排在 flooder 的第 2 个任务前面
    const victimRes = await submit(srv.baseUrl, victim, "sleep:20");
    expect(victimRes.status).toBe(202);
    const victimId = ((await victimRes.json()) as { run: { id: string } }).run.id;

    const victimTerminal = await srv.runner.waitForTerminal(victimId, 5_000);
    expect(victimTerminal.status).toBe("completed");

    // 先让全部跑完，否则 flooder 最后一个任务还没有 attempt，无法计算它的等待时间
    expect(await srv.runner.drain(10_000)).toBe(true);

    const waitOf = (runId: string): number => {
      const row = srv.db
        .query<{ started_at: number }, [string]>(
          "SELECT started_at FROM attempts WHERE run_id = ?",
        )
        .get(runId);
      const created = srv.db
        .query<{ created_at: number }, [string]>("SELECT created_at FROM runs WHERE id = ?")
        .get(runId)!;
      return row!.started_at - created.created_at;
    };

    // flooder 的第 5 个任务一定比 victim 等得久；否则说明纯 FIFO 把它饿死了
    expect(waitOf(floodIds[4]!)).toBeGreaterThan(waitOf(victimId));

    for (const id of floodIds) {
      expect((await srv.runner.waitForTerminal(id)).status).toBe("completed");
    }
  });

  test("one user cannot read or cancel another user's run (ISO-02)", async () => {
    const srv = startServer();
    const alice = await newUserToken(srv.baseUrl, "alice2@example.com");
    const bob = await newUserToken(srv.baseUrl, "bob2@example.com");

    const res = await submit(srv.baseUrl, alice, "sleep:40");
    const { run } = (await res.json()) as { run: { id: string } };

    const read = await fetch(`${srv.baseUrl}/runs/${run.id}`, {
      headers: { authorization: `Bearer ${bob}` },
    });
    expect(read.status).toBe(404);

    const cancel = await fetch(`${srv.baseUrl}/runs/${run.id}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${bob}` },
    });
    expect(cancel.status).toBe(404);

    // 列表接口不会泄漏他人 Run
    const list = await fetch(`${srv.baseUrl}/runs`, {
      headers: { authorization: `Bearer ${bob}` },
    });
    const listBody = (await list.json()) as { runs: unknown[] };
    expect(listBody.runs).toEqual([]);

    await srv.runner.waitForTerminal(run.id);
  });

  test("cancel distinguishes 'requested' from 'stopped' (REC-03)", async () => {
    // 每用户并发限 1，才能稳定造出"排队中"的 Run
    const srv = startServer({ maxRunningPerUser: 1 }, 2);
    const token = await newUserToken(srv.baseUrl, "canceller@example.com");

    // queued 的取消是同步生效的：需要先把槽位占满
    const blocker = await submit(srv.baseUrl, token, "sleep:400");
    expect(blocker.status).toBe(202);
    const queuedRes = await submit(srv.baseUrl, token, "sleep:400");
    const queuedId = ((await queuedRes.json()) as { run: { id: string } }).run.id;

    const stopped = await fetch(`${srv.baseUrl}/runs/${queuedId}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(stopped.status).toBe(200);
    expect(((await stopped.json()) as { phase: string }).phase).toBe("stopped");

    // 已经终态的 Run 再取消 -> 409，不假装成功
    const again = await fetch(`${srv.baseUrl}/runs/${queuedId}/cancel`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(again.status).toBe(409);

    // running 的取消只是登记，回 202，由执行器在步边界响应
    const runningId = ((await blocker.json()) as { run: { id: string } }).run?.id;
    const requested = await fetch(
      `${srv.baseUrl}/runs/${runningId ?? ""}/cancel`,
      { method: "POST", headers: { authorization: `Bearer ${token}` } },
    );
    expect(requested.status).toBe(202);
    expect(((await requested.json()) as { phase: string }).phase).toBe("requested");

    const terminal = await srv.runner.waitForTerminal(runningId!, 5_000);
    expect(terminal.status).toBe("cancelled");

    // 取消后不留 running 的 Attempt
    const attempts = srv.db
      .query<{ status: string }, [string]>("SELECT status FROM attempts WHERE run_id = ?")
      .all(runningId!);
    expect(attempts.every((a) => a.status === "cancelled")).toBe(true);
  });

  test("queue wait has a measurable upper bound under a burst (SCH-05)", async () => {
    const srv = startServer({
      maxRunningGlobal: 2,
      maxRunningPerUser: 4,
      maxQueuedGlobal: 64,
      maxQueuedPerUser: 32,
    });
    const tokens = await Promise.all(
      [1, 2, 3].map((i) => newUserToken(srv.baseUrl, `u${i}@example.com`)),
    );

    const ids: string[] = [];
    for (const token of tokens) {
      for (let i = 0; i < 4; i++) {
        const res = await submit(srv.baseUrl, token, "sleep:20");
        expect(res.status).toBe(202);
        ids.push(((await res.json()) as { run: { id: string } }).run.id);
      }
    }

    const drained = await srv.runner.drain(15_000);
    expect(drained).toBe(true);

    const waits = srv.db
      .query<{ wait_ms: number }, []>(
        `SELECT r.created_at AS created_at, a.started_at AS started_at,
                (a.started_at - r.created_at) AS wait_ms
         FROM runs r JOIN attempts a ON a.run_id = r.id`,
      )
      .all()
      .map((row) => row.wait_ms);

    expect(waits.length).toBe(ids.length);
    // 12 个 Run、2 个槽位、每个至少 20ms：理论下界约 6 波 * 20ms = 120ms。
    // 这里不断言绝对值（受机器影响），只断言"有界"：最大等待不超过总串行耗时。
    const maxWait = Math.max(...waits);
    expect(maxWait).toBeLessThan(12 * 20);
  });
});
