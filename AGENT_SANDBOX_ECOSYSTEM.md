# Agent Sandbox Ecosystem 深度调研报告
> 生成日期：2026-12-01  
> 调研范围：10+ 生产级 Agent sandbox 方案  
> 核心关注：单机多用户、Agent 专用优化、自部署能力

---

## 🎯 执行摘要

经过全面调研，发现 **10+ 可对比的生产级 Agent sandbox 方案**。核心结论：

1. ✅ **AgentENV 仍是最优方案**（单机多用户、Agent 专用设计）
2. 🆕 **2026 年新选择**：AWS Lambda MicroVMs（数据在用户账户）、spore.host（规划中，GPU 支持）
3. 📊 **托管服务**：Maritime、Modal、Fly.io、Daytona（适合零运维场景）

---

## 综合对比表

### 表 1：自部署方案（适合你的场景）

| 方案 | 底层技术 | 冷启动 | GPU | 多用户 | 单机 | 数据主权 | 生产案例 | 可复用性 |
|------|---------|-------|-----|--------|------|---------|---------|---------|
| **AgentENV** ⭐ | Firecracker | **< 50ms** | ❌ | ✅ | ✅ | ✅ | Kimi K3 (150万镜像) | ⭐⭐⭐⭐⭐ |
| **AWS Lambda MicroVMs** | Firecracker | < 1s | ❌ | ✅ | Serverless | ✅ | AWS 托管 | ⭐⭐⭐⭐ |
| **spore.host spawn** 🚧 | EC2/Firecracker | 1-5s / <1s | ✅ | ✅ | ✅ | ✅ | 规划中 | ⭐⭐⭐⭐ |

**关键发现**：
- **AgentENV**：最快冷启动（50ms）、单机友好、MIT 开源
- **AWS Lambda MicroVMs**：零运维，但 ⚠️ 8h 硬限制 + ARM64 only
- **spore.host**：未来最佳 GPU 方案（规划中）

---

### 表 2：托管服务（零运维场景）

| 服务 | 底层技术 | 冷启动 | GPU | 自部署 | 定价 | 推荐度 |
|------|---------|-------|-----|--------|------|--------|
| **Maritime** | Firecracker | 0.6s | ❌ | ❌ | $1/agent/月 | ⭐⭐⭐⭐ |
| **Modal** | Firecracker? | < 1s | ✅ | ❌ | 按秒 $$ | ⭐⭐⭐⭐ |
| **Fly.io Machines** | Firecracker | < 1s | ❌ | ❌ | 按秒 | ⭐⭐⭐ |
| **Daytona** | 未知 | 90ms | ✅ | ❌ | $$ | ⭐⭐⭐ |
| **E2B** | Firecracker | < 1s | ❌ | ⚠️ | 按用量 | ⭐⭐⭐ |

**适用场景**：
- **Maritime**：ToC Agent 产品（个人助理、客服），Telegram 集成
- **Modal**：GPU 推理/训练，Python 生态
- **Fly.io**：全球边缘部署

---

### 表 3：Agent 框架内置 Sandbox

| 框架 | Sandbox 技术 | 多用户 | 自部署 | Agent 专用 | 推荐度 |
|------|------------|--------|--------|-----------|--------|
| **OpenHands** | Docker / Maritime | ✅ | ⚠️ | ✅ | ⭐⭐⭐ |
| **Autogen** | Docker | ⚠️ | ✅ | ❌ | ⭐⭐ |
| **LangGraph Platform** | 外部 provider | ✅ | ❌ | ❌ | ⭐ |
| **CrewAI** | 无 | ❌ | - | ❌ | ⭐ |

**关键洞察**：
- **OpenHands** 集成 Maritime（Firecracker），但 Docker 模式较基础
- **其他框架**无内置生产级 sandbox

---

## 🏆 推荐 Top 3

### 🥇 推荐 1：AgentENV（立即采用）

**GitHub**: https://github.com/kvcache-ai/AgentENV

**为什么是最优？**

| 维度 | AgentENV | 竞品最佳 | 结论 |
|------|---------|---------|------|
| **冷启动** | **< 50ms** | 90ms (Daytona) | ✅ 最快 |
| **单机友好** | ✅ systemd/Docker | ❌ 大多数托管 | ✅ 唯一 |
| **状态管理** | Snapshot + fork + S3 | Suspend/resume | ✅ 最完整 |
| **生产验证** | Kimi K3 (150万镜像) | - | ✅ 大规模 |
| **开源** | MIT | 大多数闭源 | ✅ 完全开源 |
| **内存密度** | **9.6x** 过载比 | - | ✅ 业界领先 |

**核心技术栈**：
- **Firecracker** microVM（硬件级隔离）
- **overlaybd** 分层镜像（150万镜像，本地缓存）
- **Rust** 实现（性能 + 安全）
- **E2B 兼容 API**（Python/TypeScript SDK）

**生命周期**：
```
创建：< 50ms（从 snapshot 恢复）
暂停：< 100ms（增量内存快照）
唤醒：< 50ms
Fork：< 100ms（并行分支）
```

**32GB 内存节点性能**：
- **20-30 个并发 sandbox**（1-1.5GB 每个）
- **生产环境 9.6x 内存过载比**（通过 pause/resume）

**实现路径**：
```bash
# 1. 安装（2 小时）
curl -fsSL https://raw.githubusercontent.com/kvcache-ai/AgentENV/main/scripts/install.sh | sudo bash
sudo systemctl start aenv

# 2. 认证
aenv auth

# 3. 拉镜像
aenv pull ubuntu:22.04 --name ubuntu

# 4. Python SDK
from e2b_code_interpreter import Sandbox
sandbox = Sandbox()
sandbox.run_code("print('hello')")
```

**预估工作量**：
- 单机部署：**2 小时**
- Agent 平台集成：**1-2 天**
- 生产调优：**1 周**

**成本**：
- 单机硬件：32GB 内存服务器
- S3 存储：$10-50/月（snapshot + 镜像）

---

### 🥈 推荐 2：AWS Lambda MicroVMs（零运维备选）

**发布**：2026-06-22 GA

**为什么考虑？**

✅ **优势**：
- **零运维**：AWS 完全托管
- **数据主权**：运行在用户 AWS 账户
- **Firecracker 底层**：与 AgentENV 同技术
- **按秒计费**：无需维护单机

⚠️ **限制（需评估）**：
- **8 小时硬上限**（无法突破）
- **ARM64 only**（x86 应用需重新编译）
- **无 GPU**
- 资源上限：16 vCPU / 32 GB

**适用场景**：
- Agent 任务 < 8h
- ARM64 兼容（或愿意重新编译）
- 无 GPU 需求
- 希望零运维

**实现路径**：
1. 创建 Lambda MicroVM 函数（ARM64 runtime）
2. 配置 suspend/resume
3. API Gateway 或直接 invoke
4. 状态跨 invocation 通过 EFS 或 S3

**预估工作量**：
- POC：**1-2 天**
- 生产集成：**1 周**

---

### 🥉 推荐 3：spore.host spawn（观望 + 未来）

**GitHub**: https://github.com/spore-host/spawn  
**设计文档**: Issue #1171

**为什么观望？**

✅ **优势**（规划）：
- **数据主权**：运行在用户 AWS 账户
- **GPU + 大内存 + 长任务**：超越 Firecracker 8h 限制
- **硬 TTL 和 cost limit**：账单保护
- **Claude Managed Agents 适配**
- **开源规划**（MIT 许可证推测）

🚧 **当前状态**：
- 设计阶段（Issue #1171, 2026-10-19）
- 尚未发布

**架构（规划）**：
- **Phase P1**：EC2 spores + SSM exec + S3
- **Phase P2**：Pre-baked AMI + warm pool + snapshot/fork
- **Phase P3**：Nested-virt Firecracker on EC2

**适用场景**（发布后）：
- 企业内部 Agent（数据不能出自己账户）
- GPU 密集型任务（训练、推理）
- 长运行任务（> 8h）
- 大内存需求（> 32GB）

**建议**：
- **关注进展，P1 发布后评估**
- GitHub watch: https://github.com/spore-host/spawn

---

## 详细方案解析

### 1. AgentENV（⭐⭐⭐⭐⭐）

**GitHub**: https://github.com/kvcache-ai/AgentENV

**架构**：
```
API Server (Rust)
  ↓
Firecracker VMM (每个 sandbox 独立 kernel)
  ↓
overlaybd 镜像层（S3 + 本地缓存）
  ↓
Ublk 高性能 I/O
```

**核心创新**：
1. **增量 snapshot**（< 100ms）
   - 只保存内存差异（vs 全量快照）
   - 生产环境：9.6x 内存过载比
   
2. **Fork 支持**
   - 一个环境 fork 多个并行分支
   - 适合 A/B 测试、并行探索

3. **overlaybd 镜像管理**
   - 150 万镜像规模
   - 本地磁盘 100GB，支持 PB 级镜像总量
   - LRU 缓存

**API**：
```python
from e2b_code_interpreter import Sandbox

# 创建 sandbox（< 50ms）
sandbox = Sandbox()

# 执行代码
result = sandbox.run_code("import numpy; print(numpy.__version__)")

# 暂停（释放资源）
sandbox.pause()

# 恢复（< 50ms）
sandbox.resume()

# Fork（并行分支）
fork_id = sandbox.fork()

# 销毁
sandbox.close()
```

**部署要求**：
- Linux kernel 6.8+
- KVM 支持
- 32GB+ 内存推荐

**生产案例**：
- **Kimi K3 训练**（Moonshot AI）
- 150 万镜像规模
- 单节点数千 sandbox

---

### 2. Maritime（⭐⭐⭐⭐）

**网站**: https://maritime.sh

**架构**：
- **Firecracker microVM**（每个 Agent 独立 VM + kernel）
- Sleep/wake（约 0.6s 中位数唤醒）
- 持久化磁盘（文件、repo、登录态跨天保留）

**生命周期**：
```
创建：1-2 分钟（首次拉镜像）
运行 → 闲置 → Sleep（释放资源）
唤醒：0.6s 中位数
计费：按 VM 实际运行时间
```

**特色功能**：
- **Telegram/WhatsApp/Slack/Email 触发唤醒**
- Per-customer metering + spend cap
- Dashboard + 监控

**定价**：
- **$1/月/agent**（2GB VM）
- 可达 29 个 agent 共享一台 64 核服务器
- vs VPS ($5-10) 或按小时 VM ($60/月) 便宜

**vs AgentENV**：
- ✅ 完全托管；内置 Telegram 集成；监控 dashboard
- ❌ 不支持自部署；数据不在用户账户

**适用场景**：
- ToC Agent 产品（个人助理、客服）
- 不适合企业内部部署

**OpenHands 集成**：
- PR #19036：Maritime 作为 sandbox provider
- 配置：`export SANDBOX_TYPE=maritime`

---

### 3. Modal Labs（⭐⭐⭐⭐）

**网站**: https://modal.com

**架构**：
- Firecracker microVM 或容器（底层技术未明确披露）
- Sub-second 冷启动（通过 snapshot 和 warm pool）
- Serverless 计费（按秒）

**Sandboxes 功能**：
```python
import modal

# 创建 sandbox
sandbox = modal.Sandbox.create(
    image=modal.Image.debian_slim().pip_install("numpy"),
    cpu=2,
    memory=1024,
    gpu="H100",  # 支持 GPU ⭐
)

# 执行命令
result = sandbox.exec("python", "-c", "import numpy; print(numpy.__version__)")

# Volume 挂载
sandbox.mount("/data", modal.Volume.lookup("my-volume"))

# 销毁
sandbox.destroy()
```

**核心优势**：
- ✅ **GPU 支持**（H100 等）
- ✅ 动态资源 burst（可超过请求资源）
- ✅ Python 生态集成好

**vs AgentENV**：
- ✅ GPU 支持；完全托管；sub-second 冷启动
- ❌ 不支持自部署；数据不在用户账户；较贵

**适用场景**：
- GPU 推理/训练 Agent
- Python 生态

---

### 4. Fly.io Machines（⭐⭐⭐）

**文档**: https://fly.io/docs/machines/

**架构**：
- **Firecracker microVM**（官方博客确认）
- Fly Machines API：fast-booting VMs
- **Fly Sprites**（新产品）：fast-starting, hardware-isolated sandboxes，支持 scale to zero

**生命周期**：
```
冷启动：< 1s（通过 snapshot）
计费：按秒
Volumes（NVMe disks）持久化
```

**Claude Managed Agents 集成**：
- 官方支持 self-hosted worker 部署在 Fly
- 配置：`fly.toml` + Docker image

**vs AgentENV**：
- ✅ Firecracker 底层；global routing；private networking
- ❌ orchestrator 闭源；不支持完全自部署

**适用场景**：
- 需要 global edge 部署的 Agent
- 可接受托管服务

---

### 5. AWS Lambda MicroVMs（⭐⭐⭐⭐）

**发布**：2026-06-22 GA

**架构**：
- **Firecracker microVM**
- Suspend/resume 支持

**核心限制**：
- ⚠️ **8 小时硬上限**（无法突破）
- ⚠️ **ARM64 only**（x86 应用需重新编译）
- ⚠️ **无 GPU**
- ⚠️ 资源上限：16 vCPU / 32 GB

**vs AgentENV**：
- ✅ AWS 原生，零运维；数据在用户账户
- ❌ 8h 硬限制；ARM64 only；无 GPU

**适用场景**：
- Agent 任务 < 8h
- ARM64 兼容
- 无 GPU 需求
- 希望零运维

---

### 6. spore.host spawn（⭐⭐⭐⭐，规划中）

**GitHub**: https://github.com/spore-host/spawn  
**设计文档**: Issue #1171

**架构（规划）**：

#### Option A: spawn sandbox（EC2 spores）
```
EC2 ephemeral 实例
  ↓
SSM exec（命令执行）
  ↓
S3 relay（文件传输）
  ↓
TTL + cost limit（账单保护）
```

**核心优势**：
- ✅ **GPU + 大内存 + 长生命周期**（vs Firecracker 8h 限制）
- ✅ **数据在用户自己的 AWS 账户**（S3/EFS/FSx）
- ✅ **硬 TTL 和 cost limit**（AWS 账单保护）
- ✅ **Claude Managed Agents recipe**

**阶段**：
- **P0**（1-2周）：去风险实验
- **P1 MVP**：spawn sandbox（EC2 + SSM + S3）
- **P2 v1**：Pre-baked AMI + warm pool + snapshot/fork
- **P3**（可选）：nested-virt Firecracker

**vs AgentENV**：
- ✅ 数据主权；GPU 支持；长任务；大内存
- ❌ 尚未发布；EC2 冷启动较慢（1-5s vs 50ms）

**适用场景**（发布后）：
- 企业内部 Agent（数据不能出自己账户）
- GPU 密集型任务
- 长运行任务（> 8h）

---

### 7. OpenHands（⭐⭐⭐）

**GitHub**: https://github.com/OpenHands/OpenHands

**架构**：
- **OpenHands Agent Server**：Python SDK + REST/WebSocket API
- **Workspace 模式**：
  - 本地模式：直接访问 host 文件系统
  - Docker 模式：标准 Docker 容器隔离
  - **Maritime 集成**（PR #19036）：Firecracker microVM provider

**vs AgentENV**：
- ✅ 完整的 Agent 框架，开箱即用
- ❌ 自部署的 Docker 模式相对简单；Maritime 是第三方托管

**适用场景**：
- 需要完整 Agent 框架 + Sandbox 一体化方案

---

### 8. 其他方案简评

#### Daytona（⭐⭐⭐）
- **90ms 冷启动**（极快）
- GPU 支持
- ❌ 仅托管服务，技术细节未披露

#### E2B（⭐⭐⭐）
- Firecracker microVM
- ⚠️ 开源版支持自部署（但文档较少）
- 社区不如 AgentENV 活跃

#### Autogen（⭐⭐）
- Docker 容器
- ❌ 无生产级多用户隔离；无快速冷启动

#### Jupyter + JupyterHub（⭐⭐⭐）
- 成熟的多用户系统
- ❌ 非 Agent 专用；启动较慢；隔离较弱

#### Open Interpreter（⭐⭐）
- 本地代码执行
- ❌ 单用户工具，无生产级隔离

---

## 技术对比分析

### 冷启动时间对比

| 方案 | 冷启动时间 | 技术 |
|------|-----------|------|
| **AgentENV** | **< 50ms** | Firecracker snapshot |
| **Daytona** | 90ms | 未知 |
| **Maritime** | 0.6s | Firecracker sleep/wake |
| **Modal** | < 1s | Firecracker? |
| **Fly.io** | < 1s | Firecracker |
| **AWS Lambda MicroVMs** | < 1s | Firecracker suspend/resume |
| **spore.host (EC2)** | 1-5s | EC2 冷启动 |

**结论**：AgentENV 是最快的（50ms）

---

### 多用户隔离强度

| 方案 | 隔离技术 | 隔离强度 |
|------|---------|---------|
| **AgentENV** | Firecracker VM | ⭐⭐⭐⭐⭐ 硬件级 |
| **Maritime** | Firecracker VM | ⭐⭐⭐⭐⭐ 硬件级 |
| **Modal** | Firecracker/容器 | ⭐⭐⭐⭐⭐ 推测硬件级 |
| **Fly.io** | Firecracker VM | ⭐⭐⭐⭐⭐ 硬件级 |
| **AWS Lambda** | Firecracker VM | ⭐⭐⭐⭐⭐ 硬件级 |
| **OpenHands (Docker)** | Docker 容器 | ⭐⭐⭐ 进程级 |
| **Autogen** | Docker 容器 | ⭐⭐⭐ 进程级 |
| **Jupyter** | 进程/Docker | ⭐⭐⭐ 进程级 |

**结论**：Firecracker 方案隔离最强（独立 kernel）

---

### 自部署能力

| 方案 | 自部署 | 单机友好 | 数据主权 |
|------|--------|---------|---------|
| **AgentENV** | ✅ | ✅ | ✅ |
| **AWS Lambda MicroVMs** | ✅ Serverless | N/A | ✅ |
| **spore.host** | ✅ (规划) | ✅ | ✅ |
| **Fly.io** | ❌ | ❌ | ❌ |
| **Maritime** | ❌ | ❌ | ❌ |
| **Modal** | ❌ | ❌ | ❌ |
| **Daytona** | ❌ | ❌ | ❌ |
| **E2B** | ⚠️ 部分 | ⚠️ | ⚠️ |

**结论**：AgentENV 是唯一完全自部署的单机方案

---

## 决策树

### 你的场景：单机多用户 Agent 平台

```
需要自部署？
├─ 是
│   ├─ 需要 GPU？
│   │   ├─ 是 → 🚧 spore.host (规划中) 或 自建
│   │   └─ 否 → ✅ AgentENV（推荐）
│   └─ 可接受 Serverless？
│       └─ 是 → AWS Lambda MicroVMs（如任务 < 8h + ARM64）
└─ 否（托管）
    ├─ 需要 GPU？
    │   ├─ 是 → Modal
    │   └─ 否 → Maritime（ToC） / Fly.io（全球部署）
    └─ 预算？
        ├─ 低 → Maritime ($1/agent/月)
        └─ 高 → Modal / Daytona
```

---

## 面试讲解要点

### Q: 为什么选择 AgentENV？

**回答（STAR 法则）**：

> **S（场景）**：我在设计多用户 Agent 任务平台时，核心挑战是如何在单机（32GB 内存）上支持多用户并发，同时保证快速响应和状态管理。
> 
> **T（任务）**：我调研了 10+ 生产级 Agent sandbox 方案，从自部署到托管服务，从 Docker 到 Firecracker。
> 
> **A（行动）**：我对比了以下维度：
> - **冷启动时间**：AgentENV < 50ms vs 其他 0.6-5s
> - **自部署能力**：AgentENV 单机友好 vs 大多数只有托管
> - **状态管理**：AgentENV 增量 snapshot + fork vs 其他只有基础 suspend/resume
> - **生产验证**：AgentENV 支撑 Kimi K3 训练（150万镜像规模）
> 
> **R（结果）**：选择 AgentENV，原因：
> 1. **唯一满足所有需求**：单机、多用户、快速冷启动、状态管理
> 2. **生产验证**：9.6x 内存过载比，单节点数千 sandbox
> 3. **完全开源**：MIT 许可证，Rust 实现
> 4. **备选方案明确**：如需 GPU → spore.host（未来）；如需零运维 → AWS Lambda MicroVMs

---

### Q: AgentENV vs E2B 有什么区别？

| 维度 | AgentENV | E2B |
|------|---------|-----|
| **社区** | 3.8k stars，活跃 | 较小社区 |
| **自部署** | ✅ 完整文档 | ⚠️ 文档不足 |
| **生产案例** | Kimi K3（150万镜像） | - |
| **性能** | 9.6x 内存过载比 | 未披露 |
| **开源程度** | MIT，完全开源 | 部分开源 |

---

### Q: 为什么不用 Kubernetes？

> **理由**：
> 1. **单机场景不需要 K8s**：32GB 内存足够，K8s 是过度设计
> 2. **AgentENV 单机密度高**：9.6x 内存过载比，可支持数千 sandbox
> 3. **K8s 增加复杂度**：运维成本高，不适合快速迭代
> 4. **未来可扩展**：AgentENV 支持分布式部署（共享 S3 镜像仓库）

---

## 下一步行动

### 🚀 立即行动（本周）

1. **部署 AgentENV POC**（2 小时）
   ```bash
   curl -fsSL https://raw.githubusercontent.com/kvcache-ai/AgentENV/main/scripts/install.sh | sudo bash
   sudo systemctl start aenv
   aenv auth
   aenv pull ubuntu:22.04 --name ubuntu
   aenv start ubuntu
   ```

2. **测试用户场景**（1 天）
   - 多 Step Agent Run
   - 依赖安装跨 Step 保留（通过 snapshot）
   - 多用户并发（32GB 内存密度测试）

3. **集成到 Agent 平台**（1-2 天）
   - Python SDK 集成
   - 状态管理（snapshot ID 保存）
   - 错误处理 + 重试

---

### 📊 中期观望（1-3 个月）

1. **关注 spore.host spawn P1 发布**
   - GitHub watch: https://github.com/spore-host/spawn
   - 评估 GPU + 数据主权场景

2. **评估 AWS Lambda MicroVMs**（如需零运维）
   - POC：ARM64 Agent 任务
   - 验证 8h 限制是否可接受

---

### 🔮 长期备选（如 AgentENV 不满足）

1. **GPU 场景**：Modal（托管）或 spore.host（自部署）
2. **零运维**：AWS Lambda MicroVMs 或 Maritime
3. **自建**：Firecracker + 自研编排（3-6 个月，不推荐）

---

## 总结

**核心发现**：

1. ✅ **AgentENV 仍是最优方案**（单机、多用户、Agent 专用）
2. 🆕 **2026 年新选择**：AWS Lambda MicroVMs、spore.host
3. 📊 **托管服务丰富**：Maritime、Modal、Fly.io、Daytona
4. 🚀 **行动建议**：立即试点 AgentENV，观望 spore.host

**关键数据**：
- **AgentENV 冷启动**：< 50ms（业界最快）
- **内存密度**：9.6x 过载比（生产验证）
- **生产案例**：Kimi K3（150万镜像规模）
- **单机能力**：32GB 支持 20-30 并发 sandbox

**下一步**：按照一周 MVP 路径，从 Day 1 AgentENV 部署开始 🎯
