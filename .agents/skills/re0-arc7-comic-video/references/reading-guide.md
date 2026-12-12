# 按需阅读指南

## 读取命令

从 [SKILL.md](../SKILL.md) 选阶段。在仓库根目录运行，表内参数接在 `npx tsx "$tools/read-stage.ts"` 后。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" storyboard --after plan
```

| 目的 | 参数 |
| --- | --- |
| 查看可用项或预估篇幅 | `--help` 或 `plan --stats`。正式读取时去掉 `--stats`。 |
| 跳过同一会话已读的基础章节 | `--after plan,storyboard`。新会话或规则更新后重读。 |
| 返修、补查专项 | `visuals --repair --risk motion`。可重复 `--risk`，已读阶段可单用 `--risk motion`。 |
| 读取岗位说明或某项做法 | `--role hands-props --risk props` 或 `--lesson pronunciation`。岗位返修可加 `--repair`。 |
| 按渠道交付 | `delivery --channel wormhole` 或 `delivery --channel gmail`。 |

## 按问题打开专项

| 问题 | 入口 |
| --- | --- |
| 地形、高差、走位或跨层视线 | `plan --risk scene`，出图时用 `storyboard --risk scene`。 |
| 多场景分工、连续动作返修 | `storyboard --risk parallel` 或 `visuals --repair --risk parallel`。 |
| 角色高光 | `plan` 或 `storyboard` 加 `--risk highlight`。 |
| 造型、陈设、站位不连贯 | `storyboard --risk continuity`。 |
| 翻身、接触或受力难辨 | `storyboard --risk action`。眨眼、开扇或局部残影用 `visuals --risk action`。 |
| [人物动作](production-lessons.md#人物动作与特效)与[局部特效](production-lessons.md#局部动效短样) | `--lesson action` 合读打斗、落地和瞬间转移。含验收用 `visuals --risk action --risk effects`。落稳后跳动查[局部比对](production-pipeline.md#落稳后的局部比对)。 |
| 家具遮挡、持物、身体受限、扑击、三指绷带 | `storyboard --risk` 后分别选 `space`、`props`、`body`、`fall`、`bandage`。 |
| 相邻转场仍写旧画面 | `storyboard --repair`，用 [--previous 对照分镜](source-fidelity.md#结构检查工具)。 |
| 读音、语气或片头连读 | `voice --repair` 或 `--lesson pronunciation`。 |
| 画面提前、长镜头太静 | `alignment`、`visuals`、`review` 共用[动作首帧与长镜头](production-pipeline.md#动作首帧与长镜头)。 |
| 片头片尾不协调、挡字幕 | `visuals` 的[片头片尾参考](style-reference.md#运镜字幕与片头片尾)。 |
| 运镜停跳、近裁发糊、烟火或碎屑异常 | `visuals --repair --risk` 后分别选 `motion`、`image-quality`、`effects`。 |
| 配乐不合剧情、底噪、拟音遮词 | `sound`。返修加 `--repair`，拟音另查 `--lesson sound`。 |
| 台词、字幕、动作或拟音接不上 | `review --risk seams`。怀疑整轨偏移时查[音轨对时](production-pipeline.md#小范围修复与验证)。 |
| 封面标题、题字或缩图难读 | `covers --risk cover`。 |
| 发布稿跨页、首尾说明过时 | `package`，打开 ZIP 内的 PDF 复查。 |

## 查具体步骤或前例

[状态与冻结](state-tool.md) · [脚本参数](production-pipeline.md) · [原著校对](source-fidelity.md) · [分阶段验收](quality-checklist.md) · [交付经验](delivery-history.md) · [历史偏好](history/preferences.md)

错题可按阶段和现象检索，也可按节号查。默认显示匹配摘要，完整案例加 `--full`。

```bash
npx tsx "$tools/search-errors.ts" --section review --query 画面提前
npx tsx "$tools/search-errors.ts" --query section52 --limit 20
```
