# 按需阅读指南

## 读取命令

在仓库根目录运行。表中的参数接在 `npx tsx "$tools/read-stage.ts"` 后。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" storyboard --after plan
```

| 任务 | 参数与范围 |
| --- | --- |
| 读取阶段 | 从 [SKILL.md](../SKILL.md) 选阶段。`--help` 列入口，`plan --stats` 只列篇幅和章节。 |
| 同会话续做 | `--after plan,storyboard` 省去已读阶段的重合说明。新会话或规则更新后重读。实际验收仍要做。 |
| 返修 | 阶段或岗位加 `--repair`，读取[通用复验要求](execution.md#变更影响)和本阶段或岗位的返修方法。 |
| 子 Agent 接手 | `--role hands-props --risk action`。只读本岗、交接要求和指定专项，可加 `--repair`。岗位模式不接 `--after`。 |
| 补读专项 | `--risk` 可重复，也可独立用。`--lesson` 单独运行。如已读 `--risk action --risk effects`，无需再读 `--lesson action`。 |
| 只办一个渠道 | `delivery --channel wormhole` 或 `delivery --channel gmail`。切换渠道时重新指定，始终保留该渠道操作和共用收尾。 |

跨阶段返修时，`--after` 只列本会话实际读过的阶段。读过通用返修规则后可把 `repair` 加入列表，换阶段仍保留 `--repair`，让脚本载入新阶段的返修方法。下例依次读取题字返修、重渲和成片复验要求。

```bash
npx tsx "$tools/read-stage.ts" visuals --repair --risk titles
npx tsx "$tools/read-stage.ts" render --repair --after visuals,repair
npx tsx "$tools/read-stage.ts" review --repair --after visuals,render,repair
```

## 按问题打开专项

| 问题 | 入口 |
| --- | --- |
| 地形、换位、视线或损毁 | `plan` 或 `storyboard` 加 `--risk scene`。查画外位置、造型和复原加 `--risk continuity`，可做[逐镜状态检查](source-fidelity.md#逐镜状态检查)。 |
| 角色高光、分段协作 | 高光用 `--risk highlight`，分段、合稿或返修影响连续动作时用 `--risk parallel`。 |
| 家具遮挡、持物、身体受限、扑击、三指绷带 | `storyboard --risk` 后分别选 `space`、`props`、`body`、`fall`、`bandage`。 |
| 翻身、抬袖持物、接触、落地或表情 | 分镜或动效加 `--risk action`。落稳后跳动查[局部比对](production-pipeline.md#落稳后的局部比对)。 |
| 吞没、烟火、碰撞或碎屑 | `visuals --risk effects` 查起点、遮挡、停止位置和远景余迹。 |
| 问答断档、声画接不上 | `storyboard --risk seams` 核台词，`review --risk seams` 查成片接点。 |
| 转场还在写旧画面 | `storyboard --repair`，用 [--previous 对照分镜](source-fidelity.md#结构检查工具)。 |
| 断词、读音或片头连读 | `voice --repair`。只查补录方法用 `--lesson pronunciation`。有字尾时筛查[短语连读](production-pipeline.md#短语连读)。 |
| 画面提前、主体入画太晚或长镜停滞 | `alignment` 定触发字，`visuals` 查[动作首帧、前一帧和长镜头](production-pipeline.md#动作首帧与长镜头)。 |
| 运镜停跳、近裁发糊 | `visuals` 加 `--risk motion` 查运镜，加 `--risk image-quality` 分辨图源、取样和编码问题。 |
| 首尾题字、字幕遮挡或误换字标 | `visuals` 查[布局和原图](style-reference.md#运镜字幕与片头片尾)。核[图层](production-pipeline.md#片头片尾图层核对)时用 `visuals --repair --risk titles` 或 `render --risk titles`。 |
| 配乐重复、底噪、拟音或整轨偏移 | `sound` 查分轨，返修加 `--repair`。拟音细节见 `--lesson sound`，整轨查[音轨对时](production-pipeline.md#小范围修复与验证)。 |
| 封面或发布稿 | `covers --risk cover` 查标题、题字和双比例缩图。`package` 查 ZIP 内 PDF 的跨页、转场与首尾说明，再核发布文案。 |
| 送审、补交或重传 | 先查[交付范围与取件](delivery-and-publishing.md#交付范围与取件)。分镜初审和重审用 `delivery --channel wormhole` 取当前待审稿。 |

## 查具体步骤或前例

[状态与冻结](state-tool.md) · [脚本参数](production-pipeline.md) · [原著校对](source-fidelity.md) · [分阶段验收](quality-checklist.md) · [交付经验](delivery-history.md) · [历史偏好](history/preferences.md)

错题可按阶段和现象检索，也可按节号查。默认显示匹配摘要，完整案例加 `--full`。

```bash
npx tsx "$tools/search-errors.ts" --section review --query 画面提前
npx tsx "$tools/search-errors.ts" --query section52 --limit 20
```
