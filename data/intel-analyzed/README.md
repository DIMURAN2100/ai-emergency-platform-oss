# 情报分析总库（`data/intel-analyzed/`）

本目录是 **GitHub `main` 上持续积累** 的分析产物库，由云端 Automation / `npm run collect:github` 追加写入。

## 约定

| 内容 | 说明 |
|------|------|
| `YYYY-MM-DD_<unix秒>.json` / `.md` | 单次流水线完整分析包（只增不删） |
| `LATEST` | 指针文件，指向当前最新 basename / json / md |

本机导入：

```bash
npm run sync:intel
```

脚本只从 **`main` 总库** 读取 `LATEST`（或按文件名取最新），**仅下载尚未落盘的最新包**，再 ingest 入库。历史积累在平台数据库中完成，不在本机重复下载全部历史包。

排障（扫临时分支）才使用：`npm run sync:intel -- --legacy-scan`。
