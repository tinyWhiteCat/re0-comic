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
| 同会话续做 | `--after plan,storyboard` 只填已完整读过的基础阶段。新会话或规则更新后重读。跳过说明不代表检查通过。 |
| 返修 | 阶段或岗位加 `--repair`，读取共用复验要求及当前任务的改动范围。跨阶段时再读受影响阶段。 |
| 子 Agent 接手 | `--role hands-props --risk action`。只读本岗和指定专项，可加 `--repair`。 |
| 补读专项 | `--risk` 可重复，也可独立用。`--lesson` 单独运行。如已读 `--risk action --risk effects`，无需再读 `--lesson action`。 |
| 只办一个渠道 | `delivery --channel wormhole` 或 `delivery --channel gmail`。切换渠道时重新指定，始终保留该渠道操作和共用收尾。 |

## 按问题打开专项

| 问题 | 入口 |
| --- | --- |
| 地形、走位、视线或损毁 | `plan` 或 `storyboard` 加 `--risk scene`。查跨镜位置、造型和复原加 `--risk continuity`，可做[逐镜状态检查](source-fidelity.md#逐镜状态检查)。 |
| 角色高光、分段协作 | 高光用 `--risk highlight`，分段与合稿用 `--risk parallel`。 |
| 家具遮挡、持物、身体受限、扑击、三指绷带 | `storyboard --risk` 后分别选 `space`、`props`、`body`、`fall`、`bandage`。 |
| 翻身、抬袖、接触、表情 | 分镜或动效加 `--risk action`。烟火、碰撞与碎屑加 `--risk effects`。落稳后跳动查[局部比对](production-pipeline.md#落稳后的局部比对)。 |
| 转场还在写旧画面 | `storyboard --repair`，用 [--previous 对照分镜](source-fidelity.md#结构检查工具)。 |
| 断词、读音或片头连读 | `voice --repair`。只查补录方法用 `--lesson pronunciation`。有字尾时筛查[短语连读](production-pipeline.md#短语连读)。 |
| 画面提前、长镜停滞 | `alignment` 定触发字，`visuals` 查[首帧和长镜头](production-pipeline.md#动作首帧与长镜头)，`review --risk seams` 查成片接点。 |
| 运镜停跳、近裁发糊、片头片尾遮挡 | `visuals` 查布局，停跳加 `--risk motion`，发糊加 `--risk image-quality`。 |
| 配乐、底噪、拟音或整轨偏移 | `sound` 查分轨，拟音细节见 `--lesson sound`，整轨查[音轨对时](production-pipeline.md#小范围修复与验证)。 |
| 封面或发布稿 | `covers --risk cover` 查标题、题字和缩图。`package` 查 ZIP 内的 PDF 与文案。 |

## 查具体步骤或前例

[状态与冻结](state-tool.md) · [脚本参数](production-pipeline.md) · [原著校对](source-fidelity.md) · [分阶段验收](quality-checklist.md) · [交付经验](delivery-history.md) · [历史偏好](history/preferences.md)

错题可按阶段和现象检索，也可按节号查。默认显示匹配摘要，完整案例加 `--full`。

```bash
npx tsx "$tools/search-errors.ts" --section review --query 画面提前
npx tsx "$tools/search-errors.ts" --query section52 --limit 20
```
