# ADR-001: 采用 AgentENV 架构作为沙箱方案

**日期**：2026-12-01  
**状态**：已确认  
**决策者**：用户 + AI 助手（深度调研）

---

## 背景

多用户 Agent 任务平台需要沙箱方案，核心需求：
1. 多用户隔离（硬件级）
2. Run 生命周期管理（多 Step，部分需要沙箱）
3. 状态管理（依赖跨 Step 保留）
4. 单机部署（32GB 内存）

---

## 调研过程

经过两轮深度调研（详见 `../AGENT_SANDBOX_ECOSYSTEM.md`）：
1. 第一轮：Firecracker vs gVisor vs Docker vs Kata Containers
2. 第二轮：Agent 生态全景（10+ 生产级方案）

---

## 决策

**采用 AgentENV 架构**（https://github.com/kvcache-ai/AgentENV）

**核心理由**：

| 维度 | AgentENV | 竞品最佳 | 结论 |
|------|---------|---------|------|
| **冷启动** | **< 50ms** | 90ms (Daytona) | ✅ 最快 |
| **单机友好** | ✅ systemd/Docker | ❌ 大多数托管 | ✅ 唯一 |
| **状态管理** | Snapshot + fork + S3 | Suspend/resume | ✅ 最完整 |
| **生产验证** | Kimi K3 (150万镜像) | - | ✅ 大规模 |
| **开源** | MIT | 大多数闭源 | ✅ 完全开源 |
| **内存密度** | **9.6x** 过载比 | - | ✅ 业界领先 |

---

## 技术栈

- **底层技术**：Firecracker microVM（KVM 虚拟化，硬件级隔离）
- **镜像管理**：overlaybd（150万镜像，本地 LRU 缓存）
- **状态管理**：增量 snapshot（< 100ms）+ fork（并行分支）
- **实现语言**：Rust（AgentENV 本身）+ TypeScript（我们的平台）
- **API 兼容**：E2B 兼容 API（Python/TypeScript SDK）

---

## 生命周期模型

```
创建 = 从快照恢复（< 50ms）
运行 → 闲置检测 → Pause（增量快照，< 100ms）
新请求 → Resume（< 50ms）
最终销毁
```

**关键优势**：
- Agent Run 的多个 Step 中，LLM 推理期间自动 Pause 释放资源
- 依赖安装自动保存到快照，下次 Run 直接复用
- 单节点 32GB 内存可支持 20-30 并发 sandbox

---

## 备选方案

### 备选 1：AWS Lambda MicroVMs
- ✅ 零运维，数据在用户 AWS 账户
- ❌ 8 小时硬限制 + ARM64 only
- **结论**：适合短任务场景，不适合我们的长运行 Agent

### 备选 2：spore.host spawn（规划中）
- ✅ GPU 支持 + 数据主权
- ❌ 尚未发布（设计阶段）
- **结论**：观望，如需 GPU 再评估

### 备选 3：Modal / Maritime（托管服务）
- ✅ 完全托管，零运维
- ❌ 数据不在用户账户，成本较高
- **结论**：不适合单机自部署场景

---

## 实施路径

### Phase 1：本地 Docker 开发档（T0-T2）
```typescript
// 使用 Docker 容器模拟 Firecracker 行为
class DockerSandboxProvider implements SandboxProvider {
  async create() { /* ... */ }
  async pause() { throw new Error('Docker does not support pause') }
}
```

### Phase 2：AgentENV 集成（T3）
```bash
# 在 Linux 服务器（server-desktop）上部署 AgentENV
curl -fsSL https://raw.githubusercontent.com/kvcache-ai/AgentENV/main/scripts/install.sh | sudo bash

# 配置
aenv auth
aenv pull ubuntu:22.04 --name base
```

### Phase 3：生产优化
- 预热常用模板（`ubuntu:22.04 + python3.11 + numpy`）
- 快照池化（维护 10 个热沙箱）
- 本地快照缓存（优化 S3 延迟）

---

## 风险与缓解

### 风险 1：AgentENV 社区活跃度
- **风险**：项目停止维护
- **缓解**：MIT 开源，可 fork 自维护；核心是 Firecracker（AWS 官方维护）

### 风险 2：macOS 开发环境
- **风险**：macOS 无 KVM，无法运行 Firecracker
- **缓解**：本地用 Docker 开发档（T0-T2），T3 测试在 Linux 服务器

### 风险 3：GPU 支持
- **风险**：AgentENV 不支持 GPU
- **缓解**：当前场景无 GPU 需求；如需 GPU，切换到 Modal（托管）或 spore.host（未来）

---

## 验证标准

### T0-T2（本地 Docker）
- [ ] Run 创建 API 通过
- [ ] 多 Step 状态管理通过
- [ ] 多用户隔离测试通过

### T3（Linux + AgentENV）
- [ ] Firecracker VM 创建 < 50ms
- [ ] 快照恢复 < 50ms
- [ ] 32GB 内存支持 20+ 并发 sandbox
- [ ] 依赖跨 Step 保留验证

---

## 参考文档

1. [AGENT_SANDBOX_ECOSYSTEM.md](../AGENT_SANDBOX_ECOSYSTEM.md) - 完整调研报告
2. [AGENT_EXECUTION_MODEL_RESEARCH.md](../AGENT_EXECUTION_MODEL_RESEARCH.md) - 执行模型分析
3. [AgentENV GitHub](https://github.com/kvcache-ai/AgentENV) - 官方仓库
4. [Firecracker 官方文档](https://github.com/firecracker-microvm/firecracker/tree/main/docs)

---

## 后续决策

- **D2**：后端语言 → 建议 TypeScript + Bun
- **D3**：数据库 → 建议 SQLite
- **D5**：Pi SDK 版本 → Phase 2 冒烟对比后锁定
