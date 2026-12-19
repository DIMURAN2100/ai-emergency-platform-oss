# AI（机器人）安全应急响应平台

多维度 AI 安全信息采集及治理平台：**AI 安全态势感知** + **12 类事件专属流程引擎**。

## 运转机制

平台由「**云端采编** → **GitHub 总库** → **本机入库/宣贯**」三段构成，采集研判与业务平台解耦，各自独立运行。

```mermaid
flowchart LR
  subgraph CLOUD["☁️ 云端 · 采编智能体（Cursor Automation）"]
    A1["白名单 RSS / 检索补盲<br/>npm run collect:raw"]
    A2["LLM 双轴研判<br/>按 AGENT_INSTRUCTIONS 规则"]
    A1 --> A2
  end

  subgraph GH["📦 GitHub 仓库"]
    D1["data/intel-analyzed/*.json|md<br/>+ LATEST 指针<br/>（git push main）"]
  end

  subgraph LOCAL["💻 本机 · 业务平台（Next.js + Prisma）"]
    B1["npm run sync:intel<br/>只读 main 的 LATEST"]
    B2["POST /api/intel/ingest<br/>Bearer INGEST_TOKEN"]
    DB[("情报库 Intel<br/>去重积累")]
    UI["态势大屏 / 情报库 / 工单<br/>12 类事件专属流程引擎"]
    B1 --> B2 --> DB --> UI
  end

  subgraph AGENT["🤖 本机 · 宣贯智能体（OpenClaw，可选）"]
    G1["09:30 触发同步"]
    G2["10:00 主题吸收 → 日报定稿"]
    G3["POST /api/briefings/ingest"]
    G1 --> G2 --> G3
  end

  A2 -->|"push 分析包"| D1
  D1 -->|"拉取最新包"| B1
  G1 -.->|"触发"| B1
  G3 -.->|"推送日报"| UI
```

```text
[云端] 白名单 RSS → collect:raw → Agent 双轴研判
                                    │
                                    ▼  git push main
[GitHub]  data/intel-analyzed/*.json|md + LATEST
                                    │
                                    ▼  只读 LATEST
[本机]   npm run sync:intel → POST /api/intel/ingest（Bearer INGEST_TOKEN）
                                    │
                                    ▼
         情报库 Intel → 态势大屏 / 情报库检索 / 一键转工单（12 类流程）

[本机·可选] 宣贯智能体（OpenClaw）
         09:30 触发同步 · 10:00 主题吸收 + 日报定稿 → POST /api/briefings/ingest
```

### 三个角色

| 角色 | 在哪 | 做什么 | 是否必须 |
| --- | --- | --- | --- |
| 采编智能体 | 云端 Cursor Automation | 拉 RSS、按规则研判、写分析包并 push GitHub | 可选（也可本机 `npm run collect:github` 代跑） |
| 业务平台 | 本机/服务器 | 情报入库、态势大屏、情报库、12 类工单流程 | **必须** |
| 宣贯智能体 | 本机 OpenClaw | 同步编排、主题吸收、每日日报定稿与推送 | 可选 |

> 单智能体也能跑：不接云端 Automation，直接在本机定时执行 `npm run collect:github`（需配置 `LLM_API_KEY`）→ 再 `sync:intel` 入库即可。

## 技术栈

- Next.js 15 (App Router) + TypeScript + Tailwind CSS 4
- Prisma ORM（开发 SQLite，生产 Postgres）
- ECharts 态势可视化
- JWT 会话 + 角色权限（RBAC）

## 快速开始

```powershell
git clone https://github.com/DIMURAN2100/ai-emergency-platform-oss.git
cd ai-emergency-platform-oss
copy .env.example .env
npm install
npx prisma db push
npm run db:seed
npm run dev
```

浏览器打开 http://localhost:3000 ，演示账号（密码均为 `demo1234`）：

| 账号 | 角色 |
|------|------|
| leader | 领导指挥席 |
| analyst | 态势分析员 |
| duty | 值班员 |
| expert | 研判专家 |
| handler | 处置人员 |
| admin | 系统管理员 |
| auditor | 审计人员 |

## 功能模块

| 路径 | 说明 |
|------|------|
| `/` | 工作台：待办、超时、预警 |
| `/situation` | 态势大屏：全球/全国/全市三视图 |
| `/intel` | 情报库：检索、改标、一键转工单 |
| `/tickets` | 工单列表与 12 类专属处置流程（**不预置演示工单**，接报后产生） |
| `/admin/flows` | 十二类应急流程节点与字段明细（已建立可核验） |
| `/board` | 协调处置态势大屏 |
| `/reports` | 统计报表与 CSV 月报导出 |
| `/admin/*` | 事件类型、采集源、用户、审计 |

## 情报采集链路

### A. 采集 → 平台（关键词粗标）

```
npm run collect
  → 白名单 RSS + 关键词粗打标
  → POST /api/intel/ingest
  → 入库 Intel
  └─ 失败兜底 → intel-inbox/*.json → npm run import:inbox
```

### B. 采集 → 大模型分析 → GitHub（推荐用于自动化）

```
npm run collect:github [--push]
  → 白名单 RSS（AI 主题粗过滤）
  → 调用 LLM（OpenAI 兼容：DeepSeek 等）双轴分析
  → 写入 data/intel-analyzed/YYYY-MM-DD_*.json + .md
  → （可选 --push）git commit && git push
```

环境变量（`.env` / Automation secrets）：

| 变量 | 说明 |
|------|------|
| `LLM_API_KEY` | 必填 |
| `LLM_BASE_URL` | 默认 `https://api.deepseek.com/v1` |
| `LLM_MODEL` | 默认 `deepseek-chat` |

```powershell
# 本地试跑（先配置 LLM_API_KEY）
npm run collect:github -- --limit 3 --max 5
# 写完并推 GitHub（仓库需已关联 remote）
npm run collect:github -- --limit 5 --max 15 --push
```

Automation 说明见 `.cursor/automation/daily-intel-llm-to-github.yaml`。

### C. 推荐：Automation → GitHub → 本机导入平台

```
【云端 Automation】
  npm run collect:raw → Agent 分析
  → 追加写入 main:data/intel-analyzed/*.json|.md
  → 更新同目录 LATEST 指针
  → git push origin HEAD:main（总库持续积累）

【本机】
  npm run sync:intel
  → 只读 main 总库 LATEST
  → 本地没有该包才下载
  → ingest 这一份最新包 → 平台情报库（历史靠库内去重积累）
```

- Agent 提示词：`.cursor/automation/AGENT_INSTRUCTIONS.md`（须重新粘贴到 Automations，才会推到 main 总库）
- 本机需：`npm run dev` 已启动；`.env` 中 `INGEST_TOKEN` 与平台一致；`INGEST_ENDPOINT=http://localhost:3000/api/intel/ingest`

### 平台 ingest（其它链路）环境变量

- `INGEST_TOKEN`：采集端与平台共用
- `INGEST_ENDPOINT`：默认 `http://localhost:3000/api/intel/ingest`

## 12 类流程引擎

流程与字段包以种子 JSON 驱动：`prisma/seed/flows/T01.json … T12.json`

推进接口：`POST /api/tickets/:id/advance`

- 校验当前节点必填字段
- 校验硬卡点（如 T05 `emergency_stop_done`、T07 `isolation_done`）
- 条件节点自动跳过（如一级强制上报、四级跳过回访）
- T12 挂靠决策后切换目标类型模板

## 评审演示脚本

```powershell
.\scripts\demo.ps1
```

推荐演示路径：

1. 管理端「应急流程」确认 T01–T12 节点已加载
2. 态势 / 情报 → 转工单，或 `/tickets/new` 手工接报（T05 选小类）
3. 研判填「确认处置」→ 急停/隔离卡点 → 继续推进
4. 协调处置大屏查看 SLA 指标

## Docker 部署（Postgres）

```powershell
# 生产前将 prisma/schema.prisma 的 provider 改为 postgresql
docker compose up -d --build
docker compose exec app npx prisma db push
docker compose exec app npm run db:seed
```

## Cursor Automation

配置见 `.cursor/automation/daily-intel-collect.yaml`：

-  cron: `0 9 * * *`（Asia/Shanghai）
-  Secrets: `INGEST_TOKEN`, `INGEST_ENDPOINT`
-  推送失败时自动提交 `intel-inbox/*.json`

## 项目结构

```
prisma/seed/flows/     # 12 类流程 + 字段包 JSON
scripts/collect.ts     # 白名单采集
scripts/import-inbox.ts
scripts/demo.ps1       # 评审演示
src/app/(app)/         # 业务页面
src/lib/flow.ts        # 流程引擎纯函数
intel-inbox/           # 采集兜底目录
```
