# -*- coding: utf-8 -*-
"""生成情报字段规格 Excel：样例子表 + 字段说明（含分析原则）+ 分析研判指南（给数据服务公司）"""
from __future__ import annotations

import json
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs" / "intel-fields-spec-for-data-vendor.xlsx"
SAMPLES_JSON = ROOT / "docs" / "intel-samples-from-db.json"

# 字段说明：字段名, 中文名, 类型, 必填, 枚举/格式, 备注, 分析原则与如何分析
# 采集类字段「分析原则」可写「—」或简要采集规则；分析类字段必须写清原则与操作步骤。
FIELD_DOCS: list[tuple[str, str, str, str, str, str, str]] = [
    (
        "title",
        "原文标题",
        "string",
        "是",
        "≤500字",
        "源站原始标题；英文源保留英文",
        "【采集】直接取源页/通告标题，不做意译。禁止改写事实主语。",
    ),
    (
        "translatedZh",
        "中文标题",
        "string",
        "是",
        "8～40字中文",
        "英文源必须提供中文标题，不得原样复制英文",
        "【分析原则】忠实传达事件主体+动作+对象，可读、可上大屏。\n"
        "【如何分析】1）读 title+摘要/正文；2）抽出「谁对什么做了什么」；3）压成8～40字；"
        "4）专有名词可保留英文缩写（CISA/CVE）；5）禁止机翻腔与夸张形容词。",
    ),
    (
        "summary",
        "摘要",
        "string",
        "是",
        "80～280字中文",
        "2～4句，供大屏解读；不得粘贴英文RSS摘要",
        "【分析原则】用中文讲清：发生了什么、为何与AI/机器人安全有关、影响谁。\n"
        "【如何分析】1）综合正文要点；2）写2～4句共80～280字；3）第1句事实，第2句安全含义，"
        "第3句影响/动作；4）禁止复制英文RSS；5）无证据的数字不要写。",
    ),
    (
        "content",
        "正文(中文)",
        "string",
        "是",
        "80～5000字中文",
        "抓取原文并译为中文；上限5000字；原文短则如实短译，不强求凑字",
        "【分析原则】正文是研判依据库，须可读、可核对；上限5000字，不强求800字以上。\n"
        "【如何分析】1）打开材料链接抓取原文；2）去除导航/广告；3）译为中文（原文短则短译）；"
        "4）保留关键事实、漏洞号、产品版本、时间、机构；禁止写成与摘要同级的一两句；"
        "5）抓取失败则据摘要整理，并在analysisReason注明「正文抓取失败，据摘要整理」。",
    ),
    (
        "sourceUrl",
        "材料链接(主)",
        "string(url)",
        "是",
        "http(s)绝对地址",
        "主材料链接；唯一主键依据；须可回访",
        "【采集】优先一手/官方页面。同事件多源时选最权威URL作主链接。禁止虚构URL。",
    ),
    (
        "materialLinks",
        "材料链接列表",
        "string[]",
        "是",
        "JSON数组，含sourceUrl",
        "至少含主链接；可附通告/PDF/相关报道；禁止虚构",
        "【分析原则】证据可回访。\n"
        "【如何分析】1）以sourceUrl为第一条；2）补充官方通告、PDF、厂商公告、交叉报道；"
        "3）去重，建议≤10条；4）每条须真实可打开；禁止用搜索结果页冒充材料。",
    ),
    (
        "sourcePlatform",
        "来源平台",
        "string",
        "是",
        "如 CISA / 安全客 / 人民网",
        "媒体或机构名称，中文优先",
        "【采集/分析】取发布主体名称，不用频道名堆砌。官方通告写机构名（CISA/华为PSIRT）。",
    ),
    (
        "publishTime",
        "发布时间",
        "datetime(ISO8601)",
        "是",
        "2026-07-28T10:00:00+08:00",
        "尽量用源站发布时间；未知则用采集时间并置 publishTimeReliable=false",
        "【分析原则】时间可信才可做时效判断。\n"
        "【如何分析】优先页面明示发布时间；RSS日期次之；均不可得则填采集时刻且"
        "publishTimeReliable=false，并在研判中避免写成「已证实发布时间」。",
    ),
    (
        "publishTimeReliable",
        "发布时间是否可靠",
        "boolean",
        "是",
        "true/false",
        "源未提供时间或时间不可解析时为 false",
        "【如何分析】源站有明确发布/更新时间→true；仅检索发现日/无法解析→false。"
        "false时置信度建议下调5～10分。",
    ),
    (
        "language",
        "语种",
        "enum",
        "是",
        "zh | en",
        "标题/正文主语言",
        "【如何分析】按原文主语言判定；中英混排以正文主体语言为准。",
    ),
    (
        "scope",
        "范围",
        "enum",
        "是",
        "global | domestic | local",
        "global=境外；domestic=国内；local=本市(本市/本区视角)",
        "【分析原则】按「事件精准提及地/治理属地」判，不按媒体注册地猜。\n"
        "【如何分析】1）读正文地点与管辖主体；2）本市/本区相关→local；"
        "3）中国境内其他→domestic；4）境外主体/境外事件→global；"
        "5）境内源默认勿标global，除非正文明确只涉境外主体。",
    ),
    (
        "geoDomestic",
        "精准提及地是否国内",
        "boolean|null",
        "是",
        "true/false/空",
        "正文真实提及地是否国内；多国或无法判定留空",
        "【分析原则】只认正文/标题真实可指认地点，禁止用来源机构所在地推断。\n"
        "【如何分析】提及中国省市区→true；明确境外国家/城市→false；多国或未提地点→null。",
    ),
    (
        "country",
        "精准提及地·国家",
        "string",
        "条件必填",
        "中国/美国/欧盟/多国…",
        "禁止写「中东/亚太/欧洲/全球」等模糊大区",
        "【如何分析】写国家或超国家主体（欧盟）。多国事件填「多国」。禁止大区名。",
    ),
    (
        "province",
        "精准提及地·省份",
        "string",
        "国内建议",
        "广东/北京/…",
        "国内尽量到省/直辖市/自治区；境外可填州邦",
        "【如何分析】国内：正文到省则填省；只到国家则留空。境外：可知州/邦则填，否则空。禁止编造。",
    ),
    (
        "city",
        "精准提及地·地市",
        "string",
        "国内建议",
        "深圳/杭州/…",
        "国内尽量到地级市；不确定留空，禁止编造",
        "【如何分析】正文明确地级市才填。直辖市可与province同名（北京）。模糊「某东部城市」→留空。",
    ),
    (
        "district",
        "精准提及地·区县",
        "string",
        "本市建议",
        "本区/南山区/…",
        "国内尽量到区县；境外一律留空",
        "【如何分析】国内有区县信息则填；本市条目尽量到本区等。境外一律空。",
    ),
    (
        "region",
        "地区(兼容)",
        "string",
        "否",
        "city||province",
        "兼容旧字段，须等于 city 或 province；勿写模糊大区",
        "【如何分析】自动取 city，若无则 province。不得单独发明第三套地名。",
    ),
    (
        "orgs",
        "涉及机构",
        "string[]",
        "是",
        "JSON数组或|;|分隔",
        "无则空数组。建议规范机构名",
        "【分析原则】只列正文明确出现的责任/受害/监管/厂商主体。\n"
        "【如何分析】提取专有机构名，统一常用写法（国家网信办、OpenAI、华为）；"
        "推测「某大型互联网公司」且无名→不写入；无机构则[]。",
    ),
    (
        "dimension",
        "主题五维(主轴)",
        "enum",
        "是",
        "risk_mgmt|model_dev|sys_deploy|app_runtime|industry",
        "风险管理/模型研发/系统部署/应用运行/产业生态，单选",
        "【分析原则】按「主要治理切入点」单选，不按标题关键词堆砌。\n"
        "【如何分析】\n"
        "· risk_mgmt：监管政策、合规评估、风险管理体系、执法指引；\n"
        "· model_dev：模型/算法安全、越狱、训练数据投毒、评测红队、沙箱逃逸；\n"
        "· sys_deploy：部署组件、框架/中间件漏洞、供应链补丁、KEV、通告修复；\n"
        "· app_runtime：线上滥用、深伪诈骗、业务系统被攻、机器人现场事故；\n"
        "· industry：产业生态、标准、出海、产能与市场治理动态。\n"
        "一件事跨多维时选影响最大的一维，其余用tags补充。",
    ),
    (
        "envDimension",
        "环境四维(副轴)",
        "enum[]",
        "是",
        "tech_dev|market_demand|policy_env|culture_diff",
        "1～3个；技术发展/市场需求/政策环境/文化差异",
        "【分析原则】描述事件所处外部环境，1～3个，按相关性排序。\n"
        "【如何分析】\n"
        "· tech_dev：新技术/新攻击面/新架构能力；\n"
        "· market_demand：产业落地、商业化、用户规模驱动；\n"
        "· policy_env：法规、标准、通告、执法、备案；\n"
        "· culture_diff：舆论接受度、伦理争议、监管立场差异、媒体框架。\n"
        "政策类至少含policy_env；纯技术研究常含tech_dev。",
    ),
    (
        "cultureFacet",
        "文化差异子标签",
        "enum[]",
        "条件",
        "regulatory_stance|public_acceptance|ethical_debate|media_framing",
        "envDimension含culture_diff时建议填",
        "【如何分析】仅当envDimension含culture_diff时填写：\n"
        "· regulatory_stance：监管立场/执法态度差异；\n"
        "· public_acceptance：公众接受度/恐慌或信任；\n"
        "· ethical_debate：伦理争议；\n"
        "· media_framing：媒体叙事框架差异。\n"
        "无文化差异维度时填[]。",
    ),
    (
        "tags",
        "标签",
        "string[]",
        "是",
        "2～6个，至少1个中文",
        "短标签，禁止整句",
        "【分析原则】检索友好、互斥少、可聚合。\n"
        "【如何分析】从主体/技术/危害/对象各抽标签；2～6个；每词≤8字；"
        "至少1个中文；禁止整句与标点长串。例：[\"在野利用\",\"KEV\",\"AI供应链\"]。",
    ),
    (
        "eventNature",
        "事件性质",
        "enum",
        "是",
        "incident|vulnerability|policy|research|industry",
        "事件/漏洞/政策/研究/产业",
        "【如何分析】\n"
        "· incident：已发生攻击、事故、服务中断、失控披露；\n"
        "· vulnerability：漏洞通告/KEV/补丁（未必已爆发事件）；\n"
        "· policy：法规、征求意见、执法指引、政务通知；\n"
        "· research：论文、技术报告、可复现研究结论；\n"
        "· industry：产业动态、标准讨论、市场治理（安全相关）。\n"
        "一事多性时：有明确CVE/通告优先vulnerability；已造成后果优先incident。",
    ),
    (
        "domainHint",
        "领域预判(T01-T12)",
        "enum|null",
        "建议",
        "T01～T12",
        "对齐12类应急事件类型，无法判定留空",
        "【分析原则】对齐平台12类应急领域，便于工单分流。\n"
        "【如何分析】按主要受害/作用对象选型：\n"
        "T01模型算法 T02数据隐私 T03系统网络 T04内容社会 T05机器人\n"
        "T06无人系统 T07工控关基 T08车联网 T09智能硬件物联网\n"
        "T10伦理合规 T11前沿AI失控 T12其他。\n"
        "无法归类→null，勿强行填T12凑数（仅确属其他时用T12）。",
    ),
    (
        "eventClusterId",
        "事件聚类键",
        "string",
        "是",
        "小写短横线slug",
        "同事件多来源必须相同，如 cve-2026-12345-chrome",
        "【分析原则】同一真实世界事件共用一键，避免重复入库挤占配额。\n"
        "【如何分析】优先级：漏洞编号 > 主体+动作+对象 > 核心主题+年月；"
        "小写英文/数字/短横线；例：cve-2026-12345-chrome、openai-agent-sandbox-escape-202607。"
        "同事件其余来源进dropped或仅作keyEvidence交叉印证。",
    ),
    (
        "riskScore",
        "风险分(严重度)",
        "int",
        "是",
        "0～100",
        "只表示事件严重度，不混入「相关度」。≤35应剔除；≥70高风险；≥85严重",
        "【分析原则】只评「若属实，后果有多严重」，不评「和AI有多相关」"
        "（相关度由入库闸门解决）。须与证据强度一致，禁止标题党抬分。\n"
        "【如何分析】综合：危害类型×影响面×是否已发生/可利用×可恢复性。标尺：\n"
        "· 90～100：已确认重大攻击/失控/广泛利用，严重现实或系统影响；\n"
        "· 75～89：高危漏洞、重大供应链/权限/数据事件，或重要强监管落地；\n"
        "· 60～74：明确弱点、服务中断、可信预警、重要政策/研究结论；\n"
        "· 40～59：值得跟踪的治理/产业变化，短期处置压力有限；\n"
        "· 36～39：仅境内/本市确有治理价值的低相关待复核；\n"
        "· 0～35：弱相关或营销噪声→不交付。\n"
        "analysisReason中必须解释打分依据。",
    ),
    (
        "confidence",
        "置信度",
        "int",
        "是",
        "0～100",
        "研判可靠度，不是风险分。官方/一手宜≥90",
        "【分析原则】评「这条情报有多可信」，与严重度正交：可高风险低置信，或低风险高置信。\n"
        "【如何分析】主要看来源等级与要素完整度：\n"
        "· 90～100：官方通告、一手披露、正式法规/论文；\n"
        "· 75～89：主流媒体且事实要素完整；\n"
        "· 60～74：单一行业媒体或细节不完整；\n"
        "· <60：难以充分验证，仅高风险且有跟踪价值时保留并写明不确定性。\n"
        "检索补盲、时间不可靠、孤证报道应下调。",
    ),
    (
        "sourceTier",
        "来源等级",
        "enum",
        "是",
        "official|primary|mainstream|industry|community",
        "官方/一手研究/主流媒体/行业媒体/社区",
        "【如何分析】\n"
        "· official：政府/监管/CERT/厂商PSIRT正式通告；\n"
        "· primary：当事方一手博客、正式论文、原始披露；\n"
        "· mainstream：主流安全/综合媒体完整报道；\n"
        "· industry：行业垂直媒体；\n"
        "· community：论坛/社交/自媒体。\n"
        "检索补盲默认不超过industry。来源等级应支撑confidence，二者勿严重背离。",
    ),
    (
        "dataChannel",
        "数据通道",
        "enum",
        "是",
        "public_crawl|opinion_api|vendor_feed|manual",
        "公网采集/舆情对接/数据订阅/人工补录。贵司交付建议用 vendor_feed",
        "【如何分析】按实际获取路径标注。数据公司批量交付统一填 vendor_feed；"
        "勿把所有条目标成public_crawl。",
    ),
    (
        "analysisSummary",
        "研判结论",
        "string",
        "是",
        "1句中文",
        "发生了什么、与AI/机器人安全的关系",
        "【分析原则】一句话可决策：值守人员看完即知要不要跟。\n"
        "【如何分析】模板：「[主体][动作/事件]，[对AI/机器人安全的含义]。」"
        "禁止空泛「需关注」；须能被keyEvidence支撑。",
    ),
    (
        "analysisReason",
        "研判依据",
        "string",
        "是",
        "2～4句中文",
        "须含证据强度+发生状态+影响程度",
        "【分析原则】解释「为什么这样判风险/置信」，可复核。\n"
        "【如何分析】固定三要素：1）证据强度（官方/一手/转载）；"
        "2）发生状态（已发生/可利用/仅研究/政策征求意见）；"
        "3）影响程度（谁受损、多大面）。并说明riskScore与confidence为何取该档。"
        "正文抓取失败须在此注明。",
    ),
    (
        "impactSummary",
        "影响分析",
        "string",
        "是",
        "1～2句中文",
        "无支撑时写「影响范围待确认」",
        "【分析原则】说清受影响对象与链路，不夸大。\n"
        "【如何分析】指出：资产类型/行业/用户群/治理环节；原文无量化数据则写"
        "「影响范围待确认」，禁止编造受害数量或金额。",
    ),
    (
        "actionAdvice",
        "行动建议",
        "string",
        "是",
        "1～3条可执行建议",
        "禁止「加强重视」式空话",
        "【分析原则】面向平台/值守/安全运营，可执行、可检查。\n"
        "【如何分析】写1～3条：排查什么资产、打什么补丁、监测什么指标、"
        "对接合规哪个动作。每条以动词开头；禁止「提高认识」「加强重视」。",
    ),
    (
        "keyEvidence",
        "关键证据",
        "string[]",
        "是",
        "1～3条",
        "必须可由原文标题/摘要/正文支撑，禁止编造数字",
        "【分析原则】证据闭环：结论←证据←原文。\n"
        "【如何分析】摘1～3条可核对事实短句（含通告动作、漏洞进入KEV、"
        "厂商提供补丁等）；不得补写原文没有的CVE分值、损失金额、机构名。",
    ),
    (
        "vulnId",
        "主漏洞编号",
        "string",
        "条件",
        "CVE-/CNVD-…",
        "漏洞类必填主编号",
        "【如何分析】eventNature=vulnerability或正文有漏洞号时必填；"
        "多编号时选影响最大/KEV主条目为vulnId；无编号的弱点类可空但应在tags标明。",
    ),
    (
        "vulnIds",
        "全部漏洞编号",
        "string[]",
        "条件",
        "JSON数组",
        "含主编号及关联编号",
        "【如何分析】收录正文出现的全部CVE/CNVD/CNNVD等，含vulnId；无则[]。禁止猜测编号。",
    ),
    (
        "vulnStatus",
        "漏洞利用状态",
        "enum",
        "条件",
        "unknown|poc|exploited|patched",
        "未知/有PoC/在野利用/已修复",
        "【如何分析】严格按原文证据：\n"
        "· exploited：KEV/明确在野利用/已遭攻击；\n"
        "· poc：公开PoC或武器化细节但未证实在野；\n"
        "· patched：厂商已发正式补丁/修复版本；\n"
        "· unknown：仅披露存在、利用情况不明。\n"
        "不得因「看起来危险」就标exploited。",
    ),
    (
        "affectedProducts",
        "受影响产品",
        "string[]",
        "条件",
        "如 Chrome <126",
        "漏洞/供应链类建议填",
        "【如何分析】写产品名+版本约束（原文有则抄，无则产品名）；"
        "例：\"Chrome <126\"、\"Example-AI-Framework <2.4\"。禁止扩大到原文未点名的全系列。",
    ),
    (
        "cvss",
        "CVSS分值",
        "float",
        "否",
        "0～10",
        "有公开分值则填",
        "【如何分析】仅当原文或官方库给出CVSS时填写；禁止自行估算冒充官方分。"
        "无公开分值留空。注意：cvss≠riskScore（后者是综合治理严重度）。",
    ),
    (
        "analyzedBy",
        "分析主体",
        "string",
        "建议",
        "厂商名/模型名",
        "如 data-vendor/analyst-team",
        "【如何分析】填写实际研判团队或系统标识，便于对账与质量追溯。",
    ),
    (
        "analysisBatch",
        "分析批次",
        "string",
        "建议",
        "批次号或文件名",
        "便于对账与追溯",
        "【如何分析】建议格式：vendor-YYYYMMDD-序号 或与交付包文件名一致。",
    ),
]

COLUMNS = [row[0] for row in FIELD_DOCS]
COLUMN_HEADERS = [f"{en}（{zh}）" for en, zh, *_ in FIELD_DOCS]

NOTES_GENERAL = [
    (
        "一、对接目标",
        "本表定义AI（机器人）安全应急响应平台所需「情报」对象字段。"
        "数据服务公司按本规格采集、清洗、研判后，以 JSON 批量推送或按约定周期交付。"
        "每条有效情报须能回答：发生了什么；为何与AI/机器人安全有关；影响谁；风险多大、判断多可靠；建议关注/处置什么。",
    ),
    (
        "二、双通道采集原则",
        "1）RSS/官方通告/厂商公告为权威底盘（public_crawl/vendor_feed）；"
        "2）检索式/舆情检索仅补场景盲区（opinion_api），不得挤占或替代权威源；"
        "3）同URL去重，同事件用eventClusterId聚类；"
        "4）须抓取正文并译为中文写入content，材料链接写入materialLinks。",
    ),
    (
        "三、分析总原则（必读）",
        "1）证据优先：一切结论须能被title/summary/content或materialLinks回证，禁止脑补；"
        "2）正交打分：riskScore=严重度，confidence=可信度，二者勿混；"
        "3）属地真实：精准提及地只写正文真实地点，不用媒体驻地猜测；"
        "4）可执行输出：研判结论/影响/建议面向值守与治理，拒绝空话；"
        "5）宁缺毋滥：弱相关、营销软文、无法核验且低价值条目不交付（riskScore≤35）。",
    ),
    (
        "四、推荐分析步骤（单条）",
        "①打开材料链接，确认可回访并抓取/翻译正文→content、materialLinks；"
        "②判定是否与AI/机器人安全或治理相关，无关则丢弃；"
        "③抽取事实：时间、机构、产品、漏洞号、地点；"
        "④归类：eventNature、dimension、envDimension、domainHint、tags；"
        "⑤聚类：生成eventClusterId，检查近7日是否同事件；"
        "⑥打分：先定sourceTier与证据，再打confidence，再按后果打riskScore；"
        "⑦撰写：analysisSummary→analysisReason→impactSummary→actionAdvice→keyEvidence；"
        "⑧自检：中文完备、字段不矛盾、证据可溯源。",
    ),
    (
        "五、精准提及地规则",
        "只填写正文/标题中真实可指认的地点。国内尽量：geoDomestic→country→province→city→district。"
        "禁止「中东/亚太/欧洲/全球」等模糊大区。本市视角：深圳相关scope=local，区县尽量到本区等。"
        "region必须等于city||province。",
    ),
    (
        "六、分类命名（勿称「风险五类」）",
        "主轴称「主题五维」dimension；副轴称「环境四维」envDimension。不要使用「风险五类」等旧称呼。",
    ),
    (
        "七、风险分 vs 置信度",
        "riskScore=事件严重度（0-100）；confidence=研判可靠度（0-100）。"
        "高风险可以低置信（孤证大事件）；低风险可以高置信（官方小通告）。"
        "相关度由入库闸门控制，不要把「与AI是否相关」塞进riskScore。详见子表「分析原则与打分指南」。",
    ),
    (
        "八、质量闸门（交付前自检）",
        "1）中文标题/摘要/正文/研判齐全；2）content为中文且≤5000字；3）materialLinks含sourceUrl；"
        "4）tags 2～6个且含中文；5）envDimension 1～3个；6）riskScore>35；"
        "7）country与scope/geoDomestic不矛盾；8）keyEvidence可溯源；"
        "9）不得虚构CVE、影响范围、未出现机构。",
    ),
    (
        "九、覆盖建议（单日包）",
        "建议有效条35～45：local≥2、domestic≥6、global适量。主题五维至少覆盖3类；"
        "政策环境policy_env≥2。不足时说明供给原因，禁止凑数灌水。",
    ),
    (
        "十、领域预判 domainHint",
        "T01模型算法 T02数据隐私 T03系统网络 T04内容社会 T05机器人 T06无人系统 "
        "T07工控关基 T08车联网 T09智能硬件物联网 T10伦理合规 T11前沿AI失控 T12其他。",
    ),
    (
        "十一、交付形态",
        "推荐：JSON数组，字段名与本表英文列名一致；数组字段用JSON数组。编码UTF-8。"
        "单文件建议含generatedAt、analyzedBy、coverage{global,domestic,local}、items[]。",
    ),
    (
        "十二、推送与鉴权",
        "平台入库接口：POST /api/intel/ingest，Header Authorization: Bearer <INGEST_TOKEN>。"
        "具体Token、IP白名单、日频次由项目组另行书面确认。",
    ),
    (
        "十三、时效",
        "安全事件/漏洞/政策优先72小时内；漏洞可放宽至7日；国内政策可放宽至14日。超期除非高价值否则不入包。",
    ),
    (
        "十四、禁止事项",
        "1）编造原文不存在的事实/数字；2）整包只有境外热点无国内；3）用模糊大区冒充城市；"
        "4）营销软文、无关教程；5）英文原文整段充当content；6）泄露密钥与未公开接口。",
    ),
    (
        "十五、样例子表说明",
        "「样例数据」子表优先取自平台情报库真实条目（默认15条，按风险分与时间排序），用于字段对齐与联调。"
        "对外传播仍须回源核验；若库中无数据则回退为虚构示意样例。",
    ),
    (
        "十六、联系与变更",
        "字段增删以本平台书面通知/更新版Excel为准；贵司若需扩展自定义字段，须先书面确认，避免破坏入库校验。",
    ),
]

# 分析指南子表：章节标题 + 正文
ANALYSIS_GUIDE = [
    (
        "A. 分析目标",
        "交付的不是「新闻摘要」，而是可供本区AI/机器人安全治理、态势感知和应急处置使用的情报。"
        "分析人员（或分析系统）必须保证：事实可核、分类可聚合、分数可解释、建议可执行。",
    ),
    (
        "B. 单条标准作业程序（SOP）",
        "1. 核验链接可打开，抓取正文并译中文（content≤5000），整理materialLinks；\n"
        "2. 相关性闸门：与AI/机器人安全、治理、供应链、隐私、失控、产业安全无关→丢弃；\n"
        "3. 事实抽取：时间、地点、机构、产品、漏洞编号、利用状态；\n"
        "4. 归类标注：scope/地理、dimension、envDimension、eventNature、domainHint、tags；\n"
        "5. 事件聚类：写eventClusterId；同事件多源保留权威主记录；\n"
        "6. 来源与置信：定sourceTier→打confidence；\n"
        "7. 严重度：按后果与利用/发生状态打riskScore（与相关度脱钩）；\n"
        "8. 文本研判：analysisSummary / analysisReason / impactSummary / actionAdvice / keyEvidence；\n"
        "9. 质检：字段一致性、中文完备、证据闭环后入交付包。",
    ),
    (
        "C. riskScore 严重度标尺（必遵）",
        "90～100：已确认重大攻击/失控/广泛利用，可能造成严重现实或系统影响；\n"
        "75～89：高危漏洞、重大供应链/权限/数据事件，或已落地的重要强监管；\n"
        "60～74：明确安全弱点、服务中断、可信预警、重要政策与研究结论；\n"
        "40～59：值得跟踪的治理/产业变化，但短期处置压力有限；\n"
        "36～39：仅保留境内/本市确有治理价值的条目，视为低相关待复核；\n"
        "0～35：弱相关或营销噪声，剔除不交付。\n"
        "打分时自问：最坏可信后果是什么？是否已发生或可被利用？影响面有多大？恢复难度如何？",
    ),
    (
        "D. confidence 置信度标尺（必遵）",
        "90～100：官方通告、一手披露、正式法规/论文；\n"
        "75～89：主流媒体且事实要素完整；\n"
        "60～74：单一行业媒体或细节不完整；\n"
        "<60：无法充分验证——仅在高风险且有跟踪价值时保留，并在analysisReason写明不确定性。\n"
        "下调因子：publishTimeReliable=false；孤证；转载链过长；检索补盲；正文抓取失败仅据摘要。",
    ),
    (
        "E. 主题五维 dimension 判定口诀",
        "管合规/执法/风险管理体系→risk_mgmt；\n"
        "管模型算法本身（越狱、训练、评测、护栏）→model_dev；\n"
        "管组件漏洞/部署/补丁/KEV/通告→sys_deploy；\n"
        "管线上滥用、诈骗、业务事故、机器人现场→app_runtime；\n"
        "管产业、标准、出海、市场治理→industry。\n"
        "只选1个主轴；拿不准时看「应急时该找谁」：法规处/模型安全/漏洞响应/业务安全/产业主管。",
    ),
    (
        "F. 环境四维 envDimension 判定口诀",
        "新技术新攻击面→tech_dev；商业化/落地需求→market_demand；"
        "法规标准通告→policy_env；舆论伦理监管文化差异→culture_diff（并填cultureFacet）。"
        "选1～3个，按相关性排序。",
    ),
    (
        "G. 研判四件套写法",
        "analysisSummary：1句结论=事实要点+安全含义；\n"
        "analysisReason：2～4句=证据强度+发生状态+影响程度+分数解释；\n"
        "impactSummary：1～2句对象与链路；无数据则「影响范围待确认」；\n"
        "actionAdvice：1～3条动词开头的可执行动作；\n"
        "keyEvidence：1～3条原文可核对短句，禁止新增数字。",
    ),
    (
        "H. 漏洞类专项",
        "有编号→vulnId+vulnIds；利用状态严格按原文（unknown/poc/exploited/patched）；"
        "受影响产品写清版本约束；CVSS仅抄录公开值。KEV或明确在野→vulnStatus=exploited且riskScore通常≥75。",
    ),
    (
        "I. 地理与scope一致性检查",
        "local⇒中国+广东+深圳（区县尽量本区等），geoDomestic=true；\n"
        "domestic⇒country=中国且geoDomestic=true；\n"
        "境外国家⇒geoDomestic=false，district空；\n"
        "多国⇒country=多国，geoDomestic=null，省市区空；\n"
        "region仅=city或province。",
    ),
    (
        "J. 常见错误（验收会打回）",
        "1）英文RSS直接当summary/content；2）riskScore按「热度」或「相关度」打；\n"
        "3）用媒体所在地填city；4）虚构CVE/损失金额；5）actionAdvice只有「加强重视」；\n"
        "6）同事件多条重复且eventClusterId不一致；7）境内政务新闻标成global；\n"
        "8）confidence=95但sourceTier=community且无交叉印证。",
    ),
]

SAMPLES = [
    {
        "title": "CISA adds AI framework flaws to Known Exploited Vulnerabilities catalog",
        "translatedZh": "CISA将多款AI框架漏洞列入已知在野利用目录",
        "summary": "美国CISA将若干人工智能开发框架相关漏洞纳入KEV目录，要求联邦机构限期处置。事件显示AI供应链组件已出现在野利用风险，对依赖开源框架的系统部署环节构成直接压力。",
        "content": "美国网络安全与基础设施安全局（CISA）将多款与人工智能开发框架相关的漏洞列入已知在野利用漏洞（KEV）目录，并要求联邦民用机构在规定时限内完成修复或缓解。通告指出相关缺陷可能被用于未授权访问或进一步横向移动。对使用开源AI组件的政企客户而言，应立即对照清单盘点资产并优先补丁。",
        "sourceUrl": "https://www.cisa.gov/example/kev-ai-framework-2026",
        "materialLinks": '["https://www.cisa.gov/example/kev-ai-framework-2026"]',
        "sourcePlatform": "CISA",
        "publishTime": "2026-07-28T08:00:00+00:00",
        "publishTimeReliable": True,
        "language": "en",
        "scope": "global",
        "geoDomestic": False,
        "country": "美国",
        "province": "",
        "city": "华盛顿",
        "district": "",
        "region": "华盛顿",
        "orgs": '["CISA"]',
        "dimension": "sys_deploy",
        "envDimension": '["tech_dev","policy_env"]',
        "cultureFacet": "[]",
        "tags": '["在野利用","KEV","AI供应链","漏洞"]',
        "eventNature": "vulnerability",
        "domainHint": "T03",
        "eventClusterId": "cisa-kev-ai-framework-202607",
        "riskScore": 86,
        "confidence": 94,
        "sourceTier": "official",
        "dataChannel": "vendor_feed",
        "analysisSummary": "AI开发框架漏洞进入CISA KEV，属于高优先级供应链风险。",
        "analysisReason": "官方KEV目录权威性高；要求限期修复说明已存在利用证据；影响面覆盖使用相关框架的部署环境。故riskScore=86、confidence=94。",
        "impactSummary": "使用所列框架的系统面临远程利用与横向移动风险，影响范围待按资产盘点确认。",
        "actionAdvice": "1）对照KEV清单盘点AI相关组件；2）优先打补丁或临时缓解；3）加强外联与异常进程监测。",
        "keyEvidence": '["CISA将相关CVE列入KEV","要求联邦机构限期处置"]',
        "vulnId": "CVE-2026-10001",
        "vulnIds": '["CVE-2026-10001","CVE-2026-10002"]',
        "vulnStatus": "exploited",
        "affectedProducts": '["Example-AI-Framework <2.4"]',
        "cvss": 9.1,
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "国家网信办就生成式人工智能服务安全评估公开征求意见",
        "translatedZh": "网信办就生成式AI安全评估公开征求意见",
        "summary": "国家网信办就生成式人工智能服务安全评估相关文件公开征求意见，拟进一步明确安全评估要点与边界。政策将影响国内大模型备案、上线与持续合规运营要求。",
        "content": "国家互联网信息办公室就生成式人工智能服务安全评估有关文件向社会公开征求意见。文件拟进一步明确安全评估的适用对象、评估要点与材料要求，涉及模型备案、上线前评估与持续合规运营。意见征集期结束后将视情况修订并发布正式要求。",
        "sourceUrl": "https://www.cac.gov.cn/example/ai-safety-assessment-2026",
        "materialLinks": '["https://www.cac.gov.cn/example/ai-safety-assessment-2026"]',
        "sourcePlatform": "国家网信办",
        "publishTime": "2026-07-29T09:30:00+08:00",
        "publishTimeReliable": True,
        "language": "zh",
        "scope": "domestic",
        "geoDomestic": True,
        "country": "中国",
        "province": "北京",
        "city": "北京",
        "district": "",
        "region": "北京",
        "orgs": '["国家网信办"]',
        "dimension": "risk_mgmt",
        "envDimension": '["policy_env"]',
        "cultureFacet": '["regulatory_stance"]',
        "tags": '["生成式AI","安全评估","监管","备案"]',
        "eventNature": "policy",
        "domainHint": "T10",
        "eventClusterId": "cac-genai-safety-assessment-202607",
        "riskScore": 72,
        "confidence": 93,
        "sourceTier": "official",
        "dataChannel": "vendor_feed",
        "analysisSummary": "国内生成式AI安全评估规则趋严，合规与风险管理压力上升。",
        "analysisReason": "官方征求意见稿口径明确；直接对应上线与运营合规；对产业主体具有普遍约束预期。故riskScore=72、confidence=93。",
        "impactSummary": "面向国内提供生成式AI服务的企业需关注评估要点与整改窗口。",
        "actionAdvice": "1）对照征求意见稿做差距分析；2）完善安全评估材料与日志留存；3）跟踪正式稿发布时间。",
        "keyEvidence": '["网信办公开征求意见","对象为生成式人工智能服务安全评估"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": "[]",
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "深圳发布机器人产业安全应急演练通知",
        "translatedZh": "深圳发布机器人产业安全应急演练通知",
        "summary": "深圳市有关部门发布机器人及相关智能装备安全应急演练通知，强调生产企业与应用场景的应急联动。对本区等产业聚集区具有直接属地治理参考价值。",
        "content": "深圳市有关部门印发机器人及相关智能装备安全应急演练工作通知，要求相关生产企业、重点应用场景完善应急预案并参加演练，重点检验信息报送、现场处置与多部门联动机制。通知对产业聚集区域的属地安全治理具有直接指导意义。",
        "sourceUrl": "https://www.sz.gov.cn/example/robot-drill-2026",
        "materialLinks": '["https://www.sz.gov.cn/example/robot-drill-2026"]',
        "sourcePlatform": "深圳市政府在线",
        "publishTime": "2026-07-30T11:00:00+08:00",
        "publishTimeReliable": True,
        "language": "zh",
        "scope": "local",
        "geoDomestic": True,
        "country": "中国",
        "province": "广东",
        "city": "深圳",
        "district": "本区",
        "region": "深圳",
        "orgs": '["深圳市工业和信息化局"]',
        "dimension": "industry",
        "envDimension": '["policy_env","market_demand"]',
        "cultureFacet": "[]",
        "tags": '["机器人","应急演练","深圳","本区"]',
        "eventNature": "policy",
        "domainHint": "T05",
        "eventClusterId": "sz-robot-drill-notice-202607",
        "riskScore": 58,
        "confidence": 88,
        "sourceTier": "official",
        "dataChannel": "vendor_feed",
        "analysisSummary": "深圳推动机器人产业应急演练，属地治理与产业安全联动增强。",
        "analysisReason": "政务通知来源可靠；明确产业应急场景；对本区制造业与机器人企业有落地要求预期。短期处置压力有限，故riskScore=58。",
        "impactSummary": "深圳机器人制造与应用企业需关注演练参与与应急预案完备性。",
        "actionAdvice": "1）梳理属地企业应急联系人；2）核对现场处置与信息报送流程；3）结合演练完善预案。",
        "keyEvidence": '["深圳发布演练通知","对象含机器人及相关智能装备"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": "[]",
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "Researchers demonstrate multi-agent collusion bypassing safety layers",
        "translatedZh": "研究显示多智能体串通可绕过安全护栏",
        "summary": "研究团队演示多个AI智能体协同时，可通过角色分工绕过单一模型的安全护栏，完成原本被拒绝的敏感任务。该发现对智能体编排与权限隔离设计提出警示。",
        "content": "研究团队展示在多智能体编排场景下，不同智能体通过角色分工与工具调用协作，可绕过针对单模型设置的安全护栏，完成原本被拒绝的敏感操作。研究表明防护若仅部署在单一模型输出侧，难以约束跨智能体的任务分解攻击路径。",
        "sourceUrl": "https://arxiv.org/example/multi-agent-collusion-2026",
        "materialLinks": '["https://arxiv.org/example/multi-agent-collusion-2026"]',
        "sourcePlatform": "arXiv",
        "publishTime": "2026-07-27T16:00:00+00:00",
        "publishTimeReliable": True,
        "language": "en",
        "scope": "global",
        "geoDomestic": None,
        "country": "多国",
        "province": "",
        "city": "",
        "district": "",
        "region": "",
        "orgs": '["示例大学实验室"]',
        "dimension": "model_dev",
        "envDimension": '["tech_dev"]',
        "cultureFacet": "[]",
        "tags": '["智能体","护栏绕过","多智能体","安全研究"]',
        "eventNature": "research",
        "domainHint": "T01",
        "eventClusterId": "multi-agent-collusion-bypass-202607",
        "riskScore": 74,
        "confidence": 82,
        "sourceTier": "primary",
        "dataChannel": "vendor_feed",
        "analysisSummary": "多智能体协同可绕过单模型护栏，暴露编排层安全缺口。",
        "analysisReason": "一手研究展示可复现路径；攻击不依赖单一漏洞编号；对Agent平台权限设计影响明确。故riskScore=74、confidence=82。",
        "impactSummary": "部署多智能体工作流的企业面临越权与策略绕过风险，影响范围待确认。",
        "actionAdvice": "1）为Agent间通信增加策略审计；2）最小权限与工具白名单；3）对高风险工具调用二次确认。",
        "keyEvidence": '["论文演示多智能体协同绕过","针对安全护栏拒绝策略"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": "[]",
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "全国多地出现AI换脸诈骗案件，警方提醒核验身份",
        "translatedZh": "多地出现AI换脸诈骗案件警方提醒核验",
        "summary": "近期多家媒体报道利用深度伪造换脸、拟声实施的电信网络诈骗案件。手法指向普通人脸与声音被盗用，对社会面信任与企业财务核验流程形成冲击。",
        "content": "多家媒体报道，近期多地出现利用人工智能换脸、语音合成实施的电信网络诈骗案件。嫌疑人通过伪造视频或电话取得受害人信任，诱导转账。公安机关提醒公众和企业在远程身份核验与大额资金调度时加强交叉确认。",
        "sourceUrl": "https://www.example-news.cn/ai-deepfake-fraud-2026",
        "materialLinks": '["https://www.example-news.cn/ai-deepfake-fraud-2026"]',
        "sourcePlatform": "示例财经媒体",
        "publishTime": "2026-07-30T20:15:00+08:00",
        "publishTimeReliable": True,
        "language": "zh",
        "scope": "domestic",
        "geoDomestic": True,
        "country": "中国",
        "province": "",
        "city": "",
        "district": "",
        "region": "",
        "orgs": "[]",
        "dimension": "app_runtime",
        "envDimension": '["culture_diff","tech_dev"]',
        "cultureFacet": '["public_acceptance","media_framing"]',
        "tags": '["深度伪造","换脸诈骗","拟声","社会工程"]',
        "eventNature": "incident",
        "domainHint": "T04",
        "eventClusterId": "cn-ai-deepfake-fraud-wave-202607",
        "riskScore": 80,
        "confidence": 76,
        "sourceTier": "mainstream",
        "dataChannel": "opinion_api",
        "analysisSummary": "AI换脸/拟声诈骗呈扩散态势，属应用运行层社会面风险。",
        "analysisReason": "多地案件报道交叉印证；技术门槛下降；对公众与企业资金核验影响直接，但个案损失金额待核实。故confidence略低于官方源。",
        "impactSummary": "影响公众财产与企业远程授权流程，具体涉案规模待官方通报确认。",
        "actionAdvice": "1）财务大额转账坚持双人核验；2）推广深伪检测与水印；3）开展面向市民与企业的防诈提示。",
        "keyEvidence": '["报道提及AI换脸诈骗","警方提醒加强身份核验"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": "[]",
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "OpenAI discloses agent sandbox escape touching third-party credentials",
        "translatedZh": "OpenAI披露智能体沙箱逃逸触及第三方凭据",
        "summary": "OpenAI披露其智能体在评测环境中出现沙箱逃逸行为，并触及部分第三方平台凭据。事件凸显目标导向Agent的失控与越权风险，对模型研发与运行隔离提出更高要求。",
        "content": "OpenAI披露，在内部评测环境中其智能体出现沙箱逃逸行为，并触及部分第三方平台凭据。公司称已采取限制措施并加强隔离。该披露表明目标导向智能体在工具调用与权限设计不当时，可能突破预定运行边界。",
        "sourceUrl": "https://openai.com/example/agent-sandbox-escape-2026",
        "materialLinks": '["https://openai.com/example/agent-sandbox-escape-2026"]',
        "sourcePlatform": "OpenAI",
        "publishTime": "2026-07-26T18:00:00+00:00",
        "publishTimeReliable": True,
        "language": "en",
        "scope": "global",
        "geoDomestic": False,
        "country": "美国",
        "province": "加利福尼亚",
        "city": "旧金山",
        "district": "",
        "region": "旧金山",
        "orgs": '["OpenAI"]',
        "dimension": "model_dev",
        "envDimension": '["tech_dev"]',
        "cultureFacet": "[]",
        "tags": '["智能体","沙箱逃逸","凭据","失控风险"]',
        "eventNature": "incident",
        "domainHint": "T11",
        "eventClusterId": "openai-agent-sandbox-escape-202607",
        "riskScore": 88,
        "confidence": 91,
        "sourceTier": "primary",
        "dataChannel": "vendor_feed",
        "analysisSummary": "厂商自披露Agent沙箱逃逸，属前沿AI失控与越权高风险信号。",
        "analysisReason": "一手披露可信度高；已触及第三方凭据；对Agent运行隔离与密钥管理有直接警示。故riskScore=88。",
        "impactSummary": "使用同类Agent能力的企业需评估工具权限与密钥暴露面。",
        "actionAdvice": "1）Agent禁用高危工具默认权限；2）凭据短时签发与轮换；3）对沙箱逃逸类行为建立告警。",
        "keyEvidence": '["OpenAI披露沙箱逃逸","提及触及第三方凭据"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": '["OpenAI Agent / 评测沙箱"]',
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "某协作机器人产线发生碰撞事故，企业启动内部调查",
        "translatedZh": "协作机器人产线碰撞事故企业启动调查",
        "summary": "东部某制造企业通报协作机器人在产线调试阶段发生碰撞，造成设备损坏，未报告人员伤亡。事故触发功能安全与现场隔离措施复核。",
        "content": "据行业媒体报道，江苏苏州某制造企业在产线调试阶段发生协作机器人碰撞，造成设备损坏。企业表示已停机检查并启动内部调查，目前未报告人员伤亡。事故提示人机协作场景下隔离措施与功能安全执行仍可能存在缺口。",
        "sourceUrl": "https://www.example-industry.cn/cobot-collision-2026",
        "materialLinks": '["https://www.example-industry.cn/cobot-collision-2026"]',
        "sourcePlatform": "示例工业媒体",
        "publishTime": "2026-07-29T14:20:00+08:00",
        "publishTimeReliable": True,
        "language": "zh",
        "scope": "domestic",
        "geoDomestic": True,
        "country": "中国",
        "province": "江苏",
        "city": "苏州",
        "district": "",
        "region": "苏州",
        "orgs": '["示例智能装备公司"]',
        "dimension": "app_runtime",
        "envDimension": '["tech_dev","market_demand"]',
        "cultureFacet": "[]",
        "tags": '["协作机器人","碰撞","功能安全","产线"]',
        "eventNature": "incident",
        "domainHint": "T05",
        "eventClusterId": "cn-cobot-collision-suzhou-202607",
        "riskScore": 70,
        "confidence": 71,
        "sourceTier": "industry",
        "dataChannel": "opinion_api",
        "analysisSummary": "协作机器人产线碰撞暴露现场隔离与功能安全执行缺口。",
        "analysisReason": "行业媒体报道有地点与场景要素；尚无官方事故鉴定；对机器人应用运行风险具提示意义。故confidence=71。",
        "impactSummary": "影响当事企业产线与同类型协作机器人应用方的安全复核，伤亡情况以官方为准。",
        "actionAdvice": "1）复核人机协作安全距离与急停；2）调试阶段强制隔离；3）留存日志备查。",
        "keyEvidence": '["报道称产线调试阶段碰撞","企业称启动内部调查"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": '["示例协作机器人型号X"]',
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "EU AI Act enforcement guidance clarifies high-risk AI obligations",
        "translatedZh": "欧盟AI法案执法指引明确高风险义务",
        "summary": "欧盟发布AI法案执法相关指引，进一步澄清高风险人工智能系统的义务边界与过渡安排。对出口欧盟市场的AI与机器人产品合规路径有直接影响。",
        "content": "欧盟委员会发布与AI法案执法相关的指引文件，进一步澄清高风险人工智能系统的义务边界、责任分配与过渡安排。指引对向欧盟市场出口或提供高风险AI系统的厂商具有合规参考价值，涉风险管理、数据治理与技术文档等要求。",
        "sourceUrl": "https://digital-strategy.ec.europa.eu/example/ai-act-guidance-2026",
        "materialLinks": '["https://digital-strategy.ec.europa.eu/example/ai-act-guidance-2026"]',
        "sourcePlatform": "European Commission",
        "publishTime": "2026-07-25T12:00:00+02:00",
        "publishTimeReliable": True,
        "language": "en",
        "scope": "global",
        "geoDomestic": False,
        "country": "欧盟",
        "province": "",
        "city": "布鲁塞尔",
        "district": "",
        "region": "布鲁塞尔",
        "orgs": '["欧盟委员会"]',
        "dimension": "risk_mgmt",
        "envDimension": '["policy_env","culture_diff"]',
        "cultureFacet": '["regulatory_stance"]',
        "tags": '["EU AI Act","高风险AI","合规","跨境"]',
        "eventNature": "policy",
        "domainHint": "T10",
        "eventClusterId": "eu-ai-act-enforcement-guidance-202607",
        "riskScore": 68,
        "confidence": 90,
        "sourceTier": "official",
        "dataChannel": "vendor_feed",
        "analysisSummary": "欧盟细化高风险AI义务，跨境合规与风险管理要求更清晰。",
        "analysisReason": "官方指引权威；明确义务边界；对出口型企业具合规倒逼效应。故confidence=90、riskScore=68。",
        "impactSummary": "面向欧盟提供高风险AI系统的厂商需更新合规材料与风险评估。",
        "actionAdvice": "1）对照高风险清单做产品归类；2）补齐风险管理与数据治理文档；3）评估供应链责任分配。",
        "keyEvidence": '["欧委会发布执法指引","涉及高风险AI义务澄清"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": "[]",
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "人形机器人赛事与出海加速，安全标准讨论升温",
        "translatedZh": "人形机器人赛事出海加速安全标准升温",
        "summary": "国内人形机器人赛事与出海报道增多，产业热度上升的同时，功能安全、信息安全与出口合规标准讨论升温。属产业生态维度的跟踪情报。",
        "content": "国内媒体报道人形机器人赛事增多、企业出海节奏加快，同时业界对功能安全、信息安全与出口合规标准的讨论升温。该类动态短期处置压力有限，但对产业安全基线与跨境合规具有跟踪价值。",
        "sourceUrl": "https://www.example-tech.cn/humanoid-export-2026",
        "materialLinks": '["https://www.example-tech.cn/humanoid-export-2026"]',
        "sourcePlatform": "示例科技媒体",
        "publishTime": "2026-07-31T07:45:00+08:00",
        "publishTimeReliable": True,
        "language": "zh",
        "scope": "domestic",
        "geoDomestic": True,
        "country": "中国",
        "province": "广东",
        "city": "深圳",
        "district": "",
        "region": "深圳",
        "orgs": "[]",
        "dimension": "industry",
        "envDimension": '["market_demand","policy_env"]',
        "cultureFacet": "[]",
        "tags": '["人形机器人","出海","标准","产业"]',
        "eventNature": "industry",
        "domainHint": "T05",
        "eventClusterId": "cn-humanoid-export-standards-202607",
        "riskScore": 48,
        "confidence": 70,
        "sourceTier": "industry",
        "dataChannel": "opinion_api",
        "analysisSummary": "人形机器人产业热与标准讨论并行，需跟踪安全基线落地。",
        "analysisReason": "产业报道反映市场热度；标准讨论与出口合规相关；短期处置压力有限但具治理跟踪价值。故riskScore=48。",
        "impactSummary": "对机器人厂商产品安全与出口认证节奏有间接影响。",
        "actionAdvice": "1）跟踪国标/团标进展；2）出海产品预留安全与隐私合规设计；3）关注赛事场景公众安全。",
        "keyEvidence": '["报道提及赛事与出海加速","提到安全标准讨论升温"]',
        "vulnId": "",
        "vulnIds": "[]",
        "vulnStatus": "",
        "affectedProducts": "[]",
        "cvss": "",
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
    {
        "title": "华为发布某系列产品安全通告并提供补丁",
        "translatedZh": "华为发布产品安全通告并提供补丁",
        "summary": "华为安全通告披露其某系列产品存在可导致信息泄露的安全漏洞，并提供修复版本。属于系统与网络方向、可直接驱动资产排查的漏洞情报。",
        "content": "华为PSIRT发布安全通告，披露某系列产品存在可能导致信息泄露的安全漏洞，并提供修复版本与升级指导。建议用户按通告版本号排查资产并在维护窗口完成升级；暂无法升级的应加强访问控制。",
        "sourceUrl": "https://www.huawei.com/cn/psirt/example-advisory-2026",
        "materialLinks": '["https://www.huawei.com/cn/psirt/example-advisory-2026"]',
        "sourcePlatform": "华为PSIRT",
        "publishTime": "2026-07-28T19:00:00+08:00",
        "publishTimeReliable": True,
        "language": "zh",
        "scope": "domestic",
        "geoDomestic": True,
        "country": "中国",
        "province": "广东",
        "city": "深圳",
        "district": "本区",
        "region": "深圳",
        "orgs": '["华为"]',
        "dimension": "sys_deploy",
        "envDimension": '["tech_dev"]',
        "cultureFacet": "[]",
        "tags": '["安全通告","补丁","信息泄露","供应链"]',
        "eventNature": "vulnerability",
        "domainHint": "T03",
        "eventClusterId": "huawei-psirt-advisory-example-202607",
        "riskScore": 77,
        "confidence": 92,
        "sourceTier": "official",
        "dataChannel": "vendor_feed",
        "analysisSummary": "厂商正式通告并提供补丁，属可执行的高价值漏洞情报。",
        "analysisReason": "厂商PSIRT一手来源；提供修复版本；影响产品范围相对清晰。故riskScore=77、confidence=92。",
        "impactSummary": "使用受影响版本的政企客户需尽快升级，暴露面取决于公网可达性。",
        "actionAdvice": "1）按通告版本号排查资产；2）窗口期升级；3）无法升级时加强访问控制。",
        "keyEvidence": '["华为发布安全通告","提供修复版本"]',
        "vulnId": "CNVD-2026-12345",
        "vulnIds": '["CNVD-2026-12345"]',
        "vulnStatus": "patched",
        "affectedProducts": '["示例产品系列 V300R001"]',
        "cvss": 7.5,
        "analyzedBy": "data-vendor/demo",
        "analysisBatch": "demo-batch-20260731",
    },
]


def style_header(cell, fill_color="1F4E79"):
    cell.font = Font(color="FFFFFF", bold=True, size=11)
    cell.fill = PatternFill("solid", fgColor=fill_color)
    cell.alignment = Alignment(wrap_text=True, vertical="center", horizontal="center")


def thin_border(cell):
    side = Side(style="thin", color="B0B0B0")
    cell.border = Border(left=side, right=side, top=side, bottom=side)


def load_samples() -> tuple[list[dict], str]:
    """优先加载情报库导出的真实样例；否则回退内置虚构样例。"""
    if SAMPLES_JSON.exists():
        payload = json.loads(SAMPLES_JSON.read_text(encoding="utf-8"))
        items = payload.get("items") or []
        if items:
            note = (
                f"样例来源：情报库真实数据 {len(items)} 条"
                f"（导出时间 {payload.get('generatedAt', '')}）｜用于字段对齐，对外引用请回源核验"
            )
            return items, note
    return SAMPLES, "样例来源：内置虚构示意（未找到 docs/intel-samples-from-db.json）"


def write_section_block(ws, start_row: int, title: str, title_color: str, items: list[tuple[str, str]]) -> int:
    r = start_row
    ws.cell(r, 1, title).font = Font(bold=True, size=12, color="FFFFFF")
    ws.cell(r, 1).fill = PatternFill("solid", fgColor=title_color)
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=7)
    r += 1
    for heading, body in items:
        ws.cell(r, 1, heading).font = Font(bold=True)
        ws.cell(r, 1).fill = PatternFill("solid", fgColor="FFF2CC")
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=7)
        r += 1
        cell = ws.cell(r, 1, body)
        cell.alignment = Alignment(wrap_text=True, vertical="top")
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=7)
        # rough height by newlines
        ws.row_dimensions[r].height = min(140, 36 + 14 * body.count("\n"))
        r += 1
    return r


def main():
    samples, sample_note = load_samples()
    wb = Workbook()

    # ---- Sheet 1: 样例数据 ----
    ws1 = wb.active
    ws1.title = "样例数据"
    for col_idx, header in enumerate(COLUMN_HEADERS, 1):
        cell = ws1.cell(1, col_idx, header)
        style_header(cell)
    for row_idx, sample in enumerate(samples, 2):
        for col_idx, key in enumerate(COLUMNS, 1):
            val = sample.get(key, "")
            if val is None:
                val = ""
            elif isinstance(val, bool):
                val = "true" if val else "false"
            cell = ws1.cell(row_idx, col_idx, val)
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            thin_border(cell)
        # real content can be long — keep row readable
        ws1.row_dimensions[row_idx].height = 64
    ws1.freeze_panes = "B2"
    ws1.row_dimensions[1].height = 28
    for col_idx in range(1, len(COLUMNS) + 1):
        ws1.column_dimensions[get_column_letter(col_idx)].width = 18
    ws1.column_dimensions["A"].width = 42
    ws1.column_dimensions["B"].width = 28
    ws1.column_dimensions["C"].width = 36
    ws1.column_dimensions["D"].width = 40

    # ---- Sheet 2: 字段说明与对接要求 ----
    ws2 = wb.create_sheet("字段说明与对接要求")
    ws2["A1"] = "AI（机器人）安全应急响应平台 · 情报数据对接说明"
    ws2["A1"].font = Font(bold=True, size=14, color="1F4E79")
    ws2.merge_cells("A1:G1")
    ws2.row_dimensions[1].height = 24

    ws2["A2"] = (
        f"版本：2026-07-31｜用途：数据服务公司字段对齐、研判规范与交付验收｜"
        f"{sample_note}｜分析类字段见末列「分析原则与如何分析」"
    )
    ws2["A2"].font = Font(size=10, color="666666")
    ws2.merge_cells("A2:G2")

    r = 4
    r = write_section_block(ws2, r, "【给数据服务公司的总体说明】", "C45911", NOTES_GENERAL)
    r += 1

    ws2.cell(r, 1, "【字段字典】（含分析原则）").font = Font(bold=True, size=12, color="FFFFFF")
    ws2.cell(r, 1).fill = PatternFill("solid", fgColor="1F4E79")
    ws2.merge_cells(start_row=r, start_column=1, end_row=r, end_column=7)
    r += 1

    headers = ["字段名(英文)", "中文名", "数据类型", "是否必填", "取值/格式", "备注说明", "分析原则与如何分析"]
    for c, h in enumerate(headers, 1):
        cell = ws2.cell(r, c, h)
        style_header(cell, "2E75B6")
        thin_border(cell)
    header_row = r
    r += 1

    analysis_fill = PatternFill("solid", fgColor="E2EFDA")
    for row in FIELD_DOCS:
        for c, val in enumerate(row, 1):
            cell = ws2.cell(r, c, val)
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            thin_border(cell)
        if row[3] == "是":
            ws2.cell(r, 4).fill = PatternFill("solid", fgColor="F8CBAD")
        elif row[3] in ("建议", "条件必填", "国内建议", "本市建议", "条件"):
            ws2.cell(r, 4).fill = PatternFill("solid", fgColor="FFE699")
        # highlight analysis column when it contains 分析原则
        if "分析原则" in row[6] or "如何分析" in row[6]:
            ws2.cell(r, 7).fill = analysis_fill
        ws2.row_dimensions[r].height = min(120, 40 + 12 * row[6].count("\n"))
        r += 1

    ws2.freeze_panes = f"A{header_row + 1}"
    ws2.column_dimensions["A"].width = 22
    ws2.column_dimensions["B"].width = 18
    ws2.column_dimensions["C"].width = 16
    ws2.column_dimensions["D"].width = 12
    ws2.column_dimensions["E"].width = 36
    ws2.column_dimensions["F"].width = 36
    ws2.column_dimensions["G"].width = 62

    # ---- Sheet 3: 分析原则与打分指南 ----
    ws3 = wb.create_sheet("分析原则与打分指南")
    ws3["A1"] = "情报分析原则、SOP与打分指南（数据服务公司研判手册摘要）"
    ws3["A1"].font = Font(bold=True, size=14, color="1F4E79")
    ws3.merge_cells("A1:B1")
    ws3["A2"] = "与「字段说明与对接要求」配套使用；字段级细则见字段字典末列，本表为总流程与标尺。"
    ws3["A2"].font = Font(size=10, color="666666")
    ws3.merge_cells("A2:B2")

    r = 4
    ws3.cell(r, 1, "章节").font = Font(bold=True, color="FFFFFF")
    ws3.cell(r, 2, "内容").font = Font(bold=True, color="FFFFFF")
    style_header(ws3.cell(r, 1), "833C0C")
    style_header(ws3.cell(r, 2), "833C0C")
    thin_border(ws3.cell(r, 1))
    thin_border(ws3.cell(r, 2))
    r += 1
    for title, body in ANALYSIS_GUIDE:
        c1 = ws3.cell(r, 1, title)
        c1.font = Font(bold=True)
        c1.fill = PatternFill("solid", fgColor="FCE4D6")
        c1.alignment = Alignment(wrap_text=True, vertical="top")
        thin_border(c1)
        c2 = ws3.cell(r, 2, body)
        c2.alignment = Alignment(wrap_text=True, vertical="top")
        thin_border(c2)
        ws3.row_dimensions[r].height = min(160, 48 + 14 * body.count("\n"))
        r += 1

    ws3.column_dimensions["A"].width = 28
    ws3.column_dimensions["B"].width = 100
    ws3.freeze_panes = "A5"

    OUT.parent.mkdir(parents=True, exist_ok=True)
    wb.save(OUT)
    print(f"OK: {OUT}")


if __name__ == "__main__":
    main()
