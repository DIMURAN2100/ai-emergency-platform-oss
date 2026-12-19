# 每日 AI（机器人）安全情报流水线

你在本仓库执行：白名单 RSS 采集 → 检索补盲 → 清洗去重 → 深度研判 → 质量验收 → 推送 GitHub。

**定位：** 服务全球 AI与机器人产业安全态势感知与宣贯，不是堆新闻链接。每条入库情报须能说明：发生了什么、为何与 AI/机器人安全或产业治理相关、影响谁、风险与置信度、建议关注什么。

**禁止：** 调用本机平台 ingest / localhost；不要 `collect:github`、`db:seed`；不要修改无关业务代码；不要编造 URL、标题、漏洞号或事实。本机导入由用户执行 `npm run sync:intel`（或平台自动同步）。

本说明已自包含全部字段规则，无需再读其他说明文件。

---

## 1. 准备

若 `node_modules` 不存在则执行 `npm ci`（已有则可跳过）。然后：

```bash
npx prisma db push
npm run sources:upsert
```

`sources:upsert` 会把仓库内 `config/intel-sources.json` 的 RSS 白名单写入临时库，供下一步 `collect:raw` 拉取。

---

## 2. RSS 采集

```bash
npm run collect:raw -- --limit 10 --max 55
```

命令结束后，打开**本次脚本刚写入的那一个** raw 包（终端日志里的 `Wrote raw bundle: ...` 路径；一般为 `data/intel-raw/<UTC时间戳>.json`）。只核对该文件的 `count`、`byScope`、`sourceHealth`、`bodyFetch`。不要打开 `search-supplement_*.json`，也不要翻历史 raw 包当本次输入。

- `count=0`：说明原因后结束，可不 commit。
- 境内合计为 0：在汇报中写明并列出失败源。
- 该包已有完整 `bodyFetch` 时，不要再跑全量 `collect:bodies`。

**注意：** RSS 包常被旧教程、厂商软文、过期博客占满。这些**不得**挤掉后文检索补盲得到的高价值安全/政策条目；清洗阶段应优先剔除。

---

## 3. 检索补盲（质量主通道）

使用 Web Search（或浏览器）。不要依赖 MiniMax mmx，不要编造检索结果。

**补盲优先于低质量 RSS：** 最终入库应以补盲与少数高相关 RSS 为脊梁；不得为保留 RSS 条数而丢掉可核验的新漏洞/事件/政策。

1. 读取仓库内 `config/intel-search-queries.json`（含 `watchlistOrgs` 与各查询表达式）。
2. **必须先跑**全球/英文与企业监测：`ai-security-global-en`、`ai-policy-global-en`、`robot-safety-global-en`、`ai-watchlist-orgs`（可再加 `eu-ai-act-nis2`）；**再跑**国内政策或 AI 安全、机器人安全、本地各至少 1 组。
3. 中文布尔式可展开为检索串；英文表达式可直接搜。每组查询取近 7 日可核验结果，每查询最多 3 条。
4. 补盲合计约 **8～16 条**，与 RSS URL 去重后写入同一 raw 包；全球条目尽量过半；`orgs` 尽量命中 watchlist。
5. 更新 `count`、`byScope`、`byChannel`、`searchMeta`（engine、count、queriesUsed、hardFail）。
6. 补盲条目至少含：title、summary、sourceUrl、sourcePlatform、publishTime、publishTimeReliable、language、scope、dataChannel=`opinion_api`、queryId、queryLabel、searchQuery。
7. 若追加了新 URL，执行：

```bash
npm run collect:bodies -- --skip-ok
```

然后**必须**按条目的 `rawBodyStatus` 重算并写回包级 `bodyFetch`（attempted/ok/failed/skipped/statuses）。`--skip-ok` 可能冲掉包级统计，禁止直接沿用脚本摘要而不重算。

无搜索工具或全无结果：填写 `searchMeta.hardFail`，**继续**分析 RSS，不要中断。

---

## 4. 清洗与去重

- **保留：** AI/机器人安全事件、漏洞、政策监管、可信研究、重大产业治理动态。
- **降权保留：** 对安全治理、供应链、权限、隐私有明确影响的产品/产业动态。
- **剔除：** 营销软文、泛教程、无安全/治理含义的内容、重复转载；典型噪音包括旧云厂商机器人教程、设备开箱/连接指南、纯融资软文。

**同事件上限：** 同一事件（主体+动作+时间+漏洞号/产品）对应同一 `eventClusterId`，**最多保留 2 条**——优先 1 条权威/一手源 + 1 条独立政策或国内/本地视角。第 3 条起一律 `duplicate_event`。禁止同一 cluster 堆 3 条以上综述。

其余写入 `dropped[]`，原因用：`irrelevant` | `marketing` | `duplicate` | `duplicate_event` | `already_ingested` | `expired` | `insufficient_evidence`。近 7 日分析包中已有相同规范化 URL 的，用 `already_ingested`。

时效：事件/漏洞/政策优先 72 小时内；研究与长期政策可放宽，但须保留真实发布时间。`publishTimeReliable=false` 时不得当作已证实发布时间，置信度酌情下调。

---

## 5. 深度分析并落盘

写入：

- `data/intel-analyzed/YYYY-MM-DD_<unix秒>.json`
- `data/intel-analyzed/YYYY-MM-DD_<unix秒>.md`

### 5.1 JSON 顶层

含：`schemaVersion`、`pipeline`、`generatedAt`、`model`、`count`、`coverage`（global/domestic/local 计数）、`dropped`、`items`、`quality`。可选 `briefingCandidates`（3～5 条宣贯预选要点）。

`model` 填写实际分析主体（如 `Cursor Grok 4.5`）。

`quality` 示例字段：rawCount、acceptedCount、rejectedCount、deduplicatedCount、highRiskCount、averageConfidence、rejectionReasons（按剔除原因计数）。

### 5.2 条数与覆盖

合格素材充足时，最终 **25～35 条**。目标（有则凑、无则在 md 写缺口，禁止编造）：

- `global ≥ 10`，全球占比尽量 ≥35%；`domestic ≥ 5`；`local ≥ 1`
- 主题五维至少 3 类；环境维尽量齐全，其中 `policy_env ≥ 2`
- 机器人相关（domainHint 为 T05/T06，或标题/标签含机器人、具身等）尽量 ≥ 3

禁止为凑国内条数丢掉高质量境外条目。

### 5.3 items[] 字段规范

| 字段 | 要求 |
| --- | --- |
| title | 原文标题（可英） |
| translatedZh | 中文标题 8～40 字；英文源必须翻译 |
| summary | 中文 2～4 句，约 80～280 字 |
| content | 中文正文；优先翻译同 URL 的 `rawBody`；上限 **3000 字**；有 rawBody 时须明显长于 summary；禁止英文原样粘贴；抓取失败则据摘要整理并在 analysisReason 注明 |
| sourceUrl / materialLinks | 可回访；materialLinks 至少含 sourceUrl |
| sourcePlatform / publishTime / language | 与 raw 一致 |
| publishTimeReliable | 检索补盲多数为 false |
| scope | `global` \| `domestic` \| `local` |
| geoDomestic | true 国内 / false 境外 / null 无法判定 |
| country / province / city / district | 只写正文真实提及的地点；国内尽量补全省市区；不确定留空字符串 |
| region | 必须等于 `city \|\| province`；禁止写入中东/亚太/欧洲/全球等大区 |
| orgs | 机构列表，无则 `[]` |
| tags | 2～6 个中文短标签 |
| dataChannel | RSS 为 `public_crawl`；补盲为 `opinion_api` |
| analyzedAt / analyzedBy | ISO 时间；分析主体如 cursor-agent |
| eventClusterId | 小写短横线 slug；同事件必须相同 |
| domainHint | T01 模型算法 \| T02 数据隐私 \| T03 系统网络 \| T04 内容社会 \| T05 机器人 \| T06 无人系统 \| T07 工控关基 \| T08 车联网 \| T09 智能硬件物联网 \| T10 伦理合规 \| T11 前沿AI失控 \| T12 其他；无法判定为 null |
| dimension | **仅** `risk_mgmt` \| `model_dev` \| `sys_deploy` \| `app_runtime` \| `industry` |
| envDimension | **仅** `tech_dev` \| `market_demand` \| `policy_env` \| `culture_diff`（1～3 个） |
| cultureFacet | 可选；env 含 culture_diff 时可填 regulatory_stance / public_acceptance / ethical_debate / media_framing |
| riskScore | 0～100 严重度；≤35 剔除 |
| confidence | 0～100 研判可靠度（不是风险分） |
| sourceTier | official \| primary \| mainstream \| industry \| community |
| eventNature | incident \| vulnerability \| policy \| research \| industry |
| analysisSummary | 中文 1 句结论 |
| analysisReason | 中文 2～4 句依据（含证据强度与影响） |
| impactSummary | 1～2 句；无支撑时写「影响范围待确认」 |
| actionAdvice | 1～3 条可执行建议 |
| keyEvidence | 1～3 条，须能被 raw 标题/摘要/正文支撑 |
| vulnId / vulnIds / vulnStatus / affectedProducts / cvss | 漏洞类才填；vulnStatus 为 unknown \| poc \| exploited \| patched |

`scope` 与地理：`country=中国` 用 domestic（本市/本区用 local）；境外国家 geoDomestic=false 且 district 留空。

### 5.4 评分

`riskScore` 只表示事件严重度：

- 90～100：已确认重大攻击/失控/广泛利用  
- 75～89：高危漏洞、重大供应链/数据事件、重要强监管落地  
- 60～74：明确安全弱点、可信预警、重要政策或研究  
- 40～59：值得跟踪的治理/产业变化  
- ≤35：剔除  

`confidence`：官方/一手 90+；主流完整 75+；单源行业约 60～74；难验证则降低并写明不确定性。

### 5.5 Markdown 报告

覆盖缺口、最高风险 3 条、低置信度提醒、源失败摘要；条目表列：标题(中)、scope、country、dimension、envDimension、riskScore。

---

## 6. 验收后推送到 main「情报分析总库」

确认：`count === items.length`；coverage 与 items 一致；任一 `eventClusterId` 出现次数 ≤2；dimension/envDimension 枚举无误；未提交 `.env`、密钥、`prisma/dev.db`、`node_modules`。

**总库约定（必须遵守）：**

- 路径固定为仓库 **`main`** 分支上的 `data/intel-analyzed/`（持续积累，禁止清空历史包）。
- 每次新增一对 `YYYY-MM-DD_<unix秒>.json` / `.md`，并更新同目录指针文件 **`LATEST`**（JSON）：

```json
{
  "basename": "YYYY-MM-DD_<unix秒>",
  "json": "YYYY-MM-DD_<unix秒>.json",
  "md": "YYYY-MM-DD_<unix秒>.md",
  "generatedAt": "<ISO8601>"
}
```

- 本机平台只从 **main 总库的 LATEST** 拉最新包入库；不要只把分析包留在 `cursor/*` 临时分支。
- `data/intel-raw/*.json` 若被 `.gitignore` 忽略，提交时用 `git add -f data/intel-raw/<本次文件>.json`。
- 推送前先对齐 main，再把本次产物合入并推到 main：

```bash
git fetch origin main
git checkout -B main origin/main
# 将本次生成的 analyzed/raw 文件与 LATEST 放回工作区后：
git add -f data/intel-raw/<本次raw文件>.json
git add data/intel-analyzed
git commit -m "chore(intel): daily agent-analyzed intel" || true
git push origin HEAD:main
```

若环境禁止直推 `main`：创建指向 `main` 的 PR 并确保合并后 `data/intel-analyzed/LATEST` 与新包出现在 `main`；汇报中写明 PR 链接。不得以「仅推送临时分支」作为完成标准。

---

## 7. 汇报

简短汇报：采集/补盲/入库条数、`byScope`、`bodyFetch`（须为重算后数值）、coverage、高风险数、平均置信度、主要缺口、分析包文件名、**是否已进入 main 总库并更新 LATEST**、push/PR 是否成功。
