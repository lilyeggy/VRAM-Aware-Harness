# ADR-004: 分离“计算、状态、存储”，以 Workspace Commit + Checkpoint 绑定沙箱

**日期**：2026-12-02
**状态**：提案，MVP 已实现（T1）
**决策者**：用户 + AI 助手

---

## 背景

对 unkernel（Linux 编译为 WASM，在浏览器/边缘运行）与 LayerFS（内容寻址的 Workspace、Branch、Commit）的核对表明，这套组合的顶层思想是**把计算、状态、存储分开**：

- **计算**：可随时创建、暂停、恢复、丢弃的执行实例（unkernel 的 WASM 内核，或 AgentENV 的 Firecracker 沙箱）。
- **状态**：工作区在某一时刻的不可变快照，带分支与提交历史（LayerFS 的 Commit 图）。
- **存储**：按内容寻址、全局去重的对象（LayerFS 的 canonical objects）。

我们的 SPEC §4 已经原则性地分开了 Execution Environment 与 Workspace，但 Phase 1 的 `workspaces` 表只有一行路径，没有任何版本或提交语义。本 ADR 把这一原则落成可运行的 MVP。

---

## 决策

1. **计算与状态通过 Checkpoint 显式绑定**：一个 checkpoint 同时记录沙箱快照引用（`sandbox_snapshot_ref`）与工作区提交（`workspace_commit_id`）。两者都成立才算 committed；提交结果不明时记为 unknown，只能查询、不得盲目重做。
2. **状态层采用内容寻址的对象 + 不可变提交 + 带 CAS 的分支头**：
   - 相同字节只存一份（`workspace_objects.hash` 主键，`INSERT OR IGNORE`）；
   - Commit 是不可变的树（路径 → 对象哈希）；
   - 发布时用 `expectedHead` 做 compare-and-swap，过期基线直接失败；
   - 带 `idempotencyKey` 的重复提交返回已有 Commit，不重复写。
3. **MVP 只做“fork + 显式提交”，不做自动合并**。LayerFS 的 `branch.merge` 采用 newer-write-wins 并列出被覆盖路径；我们的 SPEC ISO-06 要求冲突可见、不得静默覆盖，因此不照搬该语义。

---

## 被否掉的替代方案

| 备选 | 否掉的原因 |
| --- | --- |
| 照搬 LayerFS 的 `branch.merge`（newer-write-wins + 返回 `overwritten` 列表） | SPEC **ISO-06** 要求冲突可见、不得静默覆盖。newer-write-wins 会把"另一方的修改被覆盖"降级成一条日志，冲突不可解释。MVP 只做 fork + 显式提交，把冲突留给上层显式解决。 |
| 用 `workspaces.root_path` 指向真实目录、靠文件系统本身做版本 | 无法表达分支与并发；崩溃后无法判断"当前目录属于哪个提交"；也无法做内容去重。ADR 的整个动机就是把状态从"目录当前长什么样"变成"不可变提交 + 分支头"。 |
| 提交时直接覆盖分支头（无 `expectedHead` CAS） | 并发提交会静默丢失一方。CAS 的代价是一次失败重试，收益是冲突必然可见。 |
| checkpoint 结果不明时自动重试提交 | 违反 **REC-06**：无法确认是否发生的副作用不得默认重做。因此 `unknown` 状态只能查询，不能重放。 |

## 已核实的事实（2026-12-02）

| 事项 | 结论 | 来源 |
|---|---|---|
| AgentENV 许可证 | MIT | 仓库 `LICENSE` |
| LayerFS 许可证 | MIT | 仓库 `LICENSE` |
| LayerFS 发布语义 | `branch.publish` 接受 `expected`，拒绝过期基线 | `api/crates/layerfs-api/src/families/branch/publish.rs` |
| LayerFS 合并语义 | newer-write-wins，输出 `overwritten` 路径列表 | `api/crates/layerfs-api/src/families/branch/merge.rs` |
| LayerFS 结果不明 | 文档建议用 `commit.list` 查询提交是否发生 | `.agents/skills/layerfs-js-sdk/references/methods/commit.md` |
| AgentENV fork | 挂载卷随 fork 复制：exclusive 卷 COW，ro 卷共享 | `docs/src/concepts/volumes/sandbox-forks-and-snapshots.md` |
| AgentENV 的 VMGenID | **未找到任何 VMGenID/熵池处理代码或文档** | 源码树检索无 `vmgen`/`entropy` 相关路径 |

**风险**：Firecracker 官方文档明确说明，同一快照被恢复多次时，客户机的随机数、熵池和一次性 token 可能重复，除非 VMM 通过 VMGenID 重新播种。AgentENV 的 fork 属于这种用法，且未发现相关处理。这必须在 T3（Linux + KVM）上实测，不能假定安全。

---

## MVP 范围（已实现，T1）

- 迁移 `003_workspace_store_and_checkpoints`：`workspace_objects`、`workspace_branches`、`workspace_commits`、`checkpoints`。
- `src/workspace/store.ts`：`createBranch`、`forkBranch`、`commitWorkspace`（对象去重、树提交、CAS、幂等键）、`readFile`、`createCheckpoint`、`resolveCheckpoint`。
- `tests/integration/workspace.test.ts`：5 条 T1 测试（去重、fork 隔离、CAS 拒绝过期头、幂等提交、unknown 结果只查询不重做）。

**明确不主张**：
- 没有真实文件系统（未接 FUSE/9p），文件通过 API 以“路径 → 字节”传入；
- 没有内容分块（chunking）与 rope 扩展，整文件哈希，文件很大时去重粒度粗；
- 没有 AgentENV 适配器、没有沙箱快照实现；
- 没有合并与冲突展示。

---

## 后续

1. T3 上写 fork 熵/VMGenID 探针（随机数、熵池、token 不重复），作为隔离证据。
2. 设计 AgentENV 的 `SandboxProvider` 适配器，把 `checkpoint` 接进 Run/Attempt。
3. 冲突展示：分支合并只报告冲突路径，不自动覆盖（对应 ISO-06）。
4. 大文件改为内容分块（参考 LayerFS 的 content-defined chunking），用实测比较存储与耗时。

## 附：AgentENV 的 VMGenID / fork 随机数实测（2026-12-02）

**结论：未确认是否处理。代码层面未找到处理，实测未完成。**

源码证据（`github.com/kvcache-ai/AgentENV` 浅克隆，只读）：
- 搜索 `vmgen` / `reseed` / `entropy`：无任何 VMGenID 读取或随机数重新播种代码。命中的 `entropy` 全部是 Firecracker 的 virtio-rng 设备配置（`thirdparty/firecracker-client`）。
- fork 路径（`src/sandbox/firecracker/sandbox.rs` 的 `fork`）：快照 → 按子沙箱替换磁盘 → 用子沙箱 ID 启动。路径中没有重新播种的调用。
- 访问 token（`src/sandbox/access.rs`）：`HMAC-SHA256(seed, sandbox_id)`。按子沙箱 ID 区分，所以不靠随机数；只有 ID 复用或 seed 泄露时才会重复或可伪造。
- `start-resume` 钩子（`src/sandbox/custom_extension/client.rs`）：是给用户扩展的 HTTP 回调，不是核心的随机数处理。

实测（server-desktop 172.17.43.193，Linux 6.8，`/dev/kvm` 可读写，Firecracker v1.17.0，内核为旧项目的 `vmlinux`）：
- 两次实验（`/home/cxr/fc-randprobe-1796189011`、`/home/cxr/fc-randprobe-r2-1796189092`）均失败。
- 失败原因：guest 内核随机数池从未初始化（`crng_init=0`，无 `crng init done`），读到的字节来自时间抖动，不能代表克隆状态。即使加了 virtio-rng 熵设备，仍未初始化。
- 旧内核的 vmlinux 中未发现 vmgenid 字符串。

**未完成项**：
- 需要带 `CONFIG_HW_RANDOM_VIRTIO` 与 VMGenID 支持的 guest 内核。AgentENV 使用的是 `kvcache-ai/linux` 的 `6.12.33-pvm` 内核（见其 `config/deps_manifest.toml`），需下载核实，尚未做。
- 探针必须在恢复后尽可能早地读取，不能先 sleep，否则中断抖动会掩盖重复。
- **更正**：server-desktop 上已有一个在运行的 AgentENV 服务（Docker 容器 `aenv-server`，镜像 `kvcache-ai/aenv-server:latest`，创建于 2026-11-25，`privileged=true`，主机端口映射 18000→8000，`/health` 返回 200，并占用 ublk 设备 ublkb0–4）。之前说“未安装”是错的：我只检查了 `aenv` CLI，没有检查 Docker。
- 安装脚本 `install.sh` 的默认配置（API 监听 127.0.0.1:8000、`--setup-host` 会配置网络与 ublk 模块）与这个现有服务冲突，未经你确认不执行。

## 附二：AgentENV fork 随机数实测（2026-12-02，T3）

**环境**：server-desktop，Linux 6.8，Firecracker；AgentENV 容器 `aenv-iso`，镜像 `ghcr.io/kvcache-ai/aenv-server:latest`（构建于 2026-11-29T11:36Z，digest `sha256:2582ee161c88f6d50eb11a5b43ef9626dceab95ba049784911fbbc370fb14849`），端口 127.0.0.1:18100。

**步骤与原始观察**：
1. 从镜像加速器 `docker.m.daocloud.io/library/ubuntu:24.04` 冷启动父沙箱（guest 内核 `6.18.0-agentenv-nestedvirt`）。
2. `POST /sandboxes/{id}/fork`，`{"count":2,"timeout":600}`，两个子沙箱来自同一份内存快照。
3. 父与两个子的 `/proc/uptime`：179.65 / 179.58 / 179.59 秒 —— 说明是**内存 fork**，不是冷启动。
4. 三者 `boot_id` 完全相同：`b3a4581b-9094-4d2e-9fae-39a62fb4f2aa`；网卡 MAC 也相同：`86:29:ac:8f:b9:06`。
5. 三者 `od -An -N16 -tx1 /dev/urandom` 输出不同，但这是在恢复后数秒读取，计数器/中断抖动已经推进，不能证明 CRNG 已重新播种。
6. guest 的 `/sys/firmware` 只有 `memmap`，没有 ACPI；`/sys/bus/acpi/devices` 为空；`/proc/config.gz` 显示 `CONFIG_VMGENID=y`、`CONFIG_HW_RANDOM_VIRTIO=y`，但没有 ACPI 固件。
7. guest dmesg 中没有 `crng reseeded due to virtual machine fork`。Linux 的 `add_vmfork_randomness()`（`drivers/char/random.c`）在 VMGenID 触发时会打印该消息并调用 `crng_reseed()`；没有这条消息，说明 VMGenID 没有被触发。

**结论**：
- AgentENV 的 fork 是真正的内存 fork，但**没有重新播种客户机 CRNG**。
- 克隆出的沙箱共享 fork 时刻的随机数状态，并共享 `boot_id`、MAC 等唯一标识。恢复后数秒内生成的随机数虽然因计数器推进而看起来不同，但 CRNG 密钥是同一份。
- 根因是 guest 没有 ACPI/VMGenID 设备。Firecracker 本身支持 VMGenID（恢复时更新 16 字节代际 ID 并注入中断，见官方 `snapshot-support.md`），AgentENV 的内核虽然编译了 `CONFIG_VMGENID=y`，但没有 ACPI 固件，驱动无法发现设备。

**影响与修复方向**：
- 对 fork 后生成密钥、token、会话 ID 的场景，这是真实的隔离缺口。
- 修复方向：让 guest 带 ACPI 并让 Firecracker 暴露 VMGenID（Firecracker 已支持）；或在 fork 恢复后由 guest 主动重新播种；或对安全敏感任务禁用 fork，改用 pause/resume 单实例。
- 复现命令与证据位置：本 ADR 记录；服务器上 `aenv-iso` 仍保留，探针沙箱与快照已删除。
