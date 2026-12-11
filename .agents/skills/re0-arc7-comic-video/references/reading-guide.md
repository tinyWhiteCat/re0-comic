# 按需阅读指南

从 [SKILL.md](../SKILL.md) 确定阶段。日常只读当前阶段，碰到明确问题时再打开专项规则和相关案例。

## 读取命令

以下命令从仓库根目录运行。

```bash
re0_reader=.agents/skills/re0-arc7-comic-video/scripts/read-stage.ts
npx tsx "$re0_reader" --help
npx tsx "$re0_reader" plan
npx tsx "$re0_reader" storyboard --after plan
```

| 需要什么 | 命令参数 |
| --- | --- |
| 只查会读到哪些章节、各占多少字节 | `<阶段> --stats` |
| 接续同一会话里已读的基础阶段 | `storyboard --after plan`。多个已读阶段可用逗号分开。 |
| 返修并查看相关风险 | `visuals --repair --risk motion`。按需重复 `--risk`。 |
| 阶段已读，中途才发现一个问题 | `--risk motion`，只打开专项说明。 |
| 独立岗位的规格与交接 | `--role hands-props --risk props`，返修任务可加 `--repair`。 |
| 单查一类制作方法 | `--lesson pronunciation` 或 `--lesson sound`。 |
| 只交视频或只邮件发素材 | `delivery --channel wormhole` 或 `delivery --channel gmail`。 |

`--after` 用于同一会话里已读的基础阶段。新会话或规则更新后，直接读当前阶段。想在阅读前确认载入范围时加 `--stats`，正式读取时去掉它。

## 按问题打开专项

| 遇到的问题 | 先读 |
| --- | --- |
| 地形、高差、跨层视线或走位难以说明 | `plan --risk scene`。出图阶段发现缺口用 `storyboard --risk scene`。 |
| 多场景、多机位难以分工，返修影响一段连续动作 | `storyboard --risk parallel` 或 `visuals --repair --risk parallel`。 |
| 需要选定并突出角色高光 | `plan --risk highlight` 或 `storyboard --risk highlight`。 |
| 发式、衣装、陈设或站位跨镜接不上 | `storyboard --risk continuity`。涉及牵手、支撑或表情动作时再加 `--risk action`。 |
| 翻身、折物、接触或落地读不清 | `storyboard --risk action`。姿势跨镜不连贯时加 `--risk continuity`。 |
| 家具遮挡、持物、身体受限、扑击、昴的三指软绷带 | 按问题选 `storyboard --risk space`、`props`、`body`、`fall` 或 `bandage`。 |
| 眨眼、开扇或局部合成残影 | `visuals --risk action`。 |
| 片头题字和片尾风格不合，或挡住正文字幕 | `visuals` 中的[片头片尾参考](style-reference.md#运镜字幕与片头片尾)。 |
| 慢推、横移或回移有停跳 | `visuals --repair --risk motion`。 |
| 起火、散烟或碎屑的源头、遮挡和余迹不清 | `visuals --risk effects`。 |
| 近裁发糊，需要区分图源、取样和编码 | `visuals --repair --risk image-quality`。 |
| 台词、字幕、动作或拟音接不上 | `review --risk seams`。 |
| 易错读音、口播语气或片头连读返修 | `voice --repair` 或 `--lesson pronunciation`。 |
| 底噪、拟音材质不合、重复响声或遮词 | `sound --repair` 或 `--lesson sound`。 |
| 配乐反复，或情绪与对白、剧情转折不合 | `sound`。 |
| 封面标题、题字风格或缩略图难读 | `covers --risk cover`。 |
| 发布稿长字幕跨页，或片头片尾说明沿用旧版 | `package`，从 ZIP 打开实际 PDF 复查。 |

## 查具体步骤或前例

- 想知道某个阶段何时可运行、何时冻结，查[状态工具](state-tool.md)。具体脚本和参数查[制作脚本](production-pipeline.md)。
- 审稿看源文、画面依据和批准范围。终检从实际导出件看效果与接点，详见[分阶段验收](quality-checklist.md)和[原著校对](source-fidelity.md)。
- 查同类问题，用 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/search-errors.ts --section <阶段> --query <关键词>`。找到案例后按引用打开对应单节复盘，或对特定查询加 `--full`。平台故障和用户历史特例按需查[交付经验](delivery-history.md)与[历史偏好](history/preferences.md)。
