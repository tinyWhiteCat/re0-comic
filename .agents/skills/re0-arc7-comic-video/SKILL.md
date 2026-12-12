---
name: re0-arc7-comic-video
description: 为B站制作或修订 Re:0 第七章帝国篇漫画解说视频，涵盖原著校对、分镜、配音、字幕、声画合成、封面、发布文案与交付。
---

# Re:0 第七章漫画解说视频

本技能只为B站制作视频和发布素材。按本轮任务范围执行，遵守仓库 [AGENTS.md](../../../AGENTS.md)。自然语言按 [humanizer-zh](../humanizer-zh/SKILL.md) 润色，已读规则直接复用。

## 最短执行入口

1. **确定范围。** 制作或修订某节时，先查 `current-storyboard`、`current-video` 和 `production-state.json` 摘要。旧节按 `manifest.json` 的 `currentVideo`、`adoptedStoryboard`、`pronunciationPatch` 等字段定位采用版，核对批准范围。只改文案、整理规则或做局部返修时，不启动整集流程，不重寄历史素材。
2. **按阶段读取。** 从仓库根目录运行 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/read-stage.ts <阶段>`。返修或中断恢复加 `--repair`，按风险选用 `--risk space`、`--risk props`、`--risk body` 或 `--risk fall`。用 `--stats` 查看字节数。已读且未变的内容不重复加载。
3. **记录结果。** 正式制作由一人维护本节状态。新节按[阶段工具](references/state-tool.md)初始化，先 `check`，按需 `run`，验收后再 `freeze`。已有证据只记路径，[任务摘要](templates/episode-brief.md)仅补充决策、变化和阻塞项。

## 通用制作原则

- 依[原著与设定](references/source-fidelity.md)区分事实、人物判断和演出选择。生成前看适用参考图。按事件延续伤势、持有物和认知，先保证结构、因果和可读性，再处理风格。
- 按[执行规则](references/execution.md)试做新增或变化的高风险部分，返修检查改动、保留项和邻镜接点。技术检查、实看、试听与用户批准分别记录。实质问题未解决不得冻结，脚本通过不能代替内容判断。
- 媒体、缓存和私有回执保存在忽略目录 `data/productions/chapter070/`，不提交素材或凭据。新增逻辑和测试用 TypeScript，前端用 React 和 Ant Design。涉及镜头动效时按仓库约定读取 [video-shotcraft](../video-shotcraft/SKILL.md)。

## 各阶段必查项

`read-stage.ts` 按阶段加载[默认规格](references/production-defaults.md)、[验收清单](references/quality-checklist.md)和所需参考。只执行本次任务涉及的部分。

| 阶段 | 任务与先决条件 |
| --- | --- |
| `plan` | 通读 `source/novel/chapter070/` 目标节和必要前文，分支按目录顺序。建立原著锚点和共享设定。此阶段只做策划，无需冻结。 |
| `storyboard` | 逐镜核对图文、动作连续性、字幕和计划运镜。完整分镜稿须获用户明确确认，才能正式配音。已有同范围批准直接沿用。 |
| `voice` → `alignment` | 按[片头读法](references/intro-contract.json)和读音表核对实际录音。配音冻结后按实音对齐双语字幕。 |
| `visuals`、`sound` | 对齐后可并行制作画面和混音。检查运镜、遮挡、动效、选声及同步。请用户选声前先提供可听的短样。 |
| `render` → `review` | 合成后核对最终编码、完整字幕、声画接点和用户反馈项。需要独立复核时集中一次。 |
| `covers` | 封面和[B站发布文案](references/production-defaults.md#视频标题示例)均读此阶段。封面主标题确认后排版。单改发布文案不改封面和片内节名。 |
| `package` → `delivery` | 成片终检和封面验收通过后打包，按[交付操作](references/delivery-and-publishing.md)分别核验视频和素材。局部交付只记录授权范围内的结果。 |

## 资料归属

- **视觉参考**按出场状态查看 `data/source-webp/chapter07/settings/characters/sheets/`、[帝国旗正面与场景图](../../../docs/settings/chapter070/imperial-flag.md)、[剑狼短刀多视图](../../../data/source-webp/chapter07/settings/props/01-sword-wolf-dagger.md)或[左手软绷带](references/subaru-left-hand-bandage.md)。具体表现查[风格参考](references/style-reference.md)，复杂姿态、空间与道具查[对应案例](references/confirmed-cases.md)。
- **排错与复现**按需查[制作经验](references/production-lessons.md)、[旧脚本接口](references/production-pipeline.md)、[交付记录](references/delivery-history.md)或单节复盘。历史镜号、参数、交付渠道和批准范围只适用于相应版本。

[第1节](references/section01-baseline.md) · [第2节](references/section02-lessons.md) · [第3节](references/section03-storyboard-lessons.md) · [第4节](references/section04-revision-lessons.md) · [第5节](references/section05-revision-lessons.md) · [第9节](references/section09-storyboard-lessons.md) · [第10节](../../../docs/productions/chapter070/section10/retrospective.md) · [第11节](../../../docs/productions/chapter070/section11/retrospective.md)
