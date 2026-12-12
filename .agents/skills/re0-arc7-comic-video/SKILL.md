---
name: re0-arc7-comic-video
description: 制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面和发布交付。
---

# Re:0 帝国篇漫画解说

以用户本轮要求为准，遵守 [AGENTS.md](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。

## 从哪一步开始

- **新节** 从 `plan` 开始。在 `source/novel/chapter070/` 核节号、读本节及必要前文。首次运行或换环境时用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做** 查[本节摘要](templates/episode-brief.md#本轮接手位置)和 `current-storyboard.json`、`current-video.json`、`current-materials.json`。缺指针时据批准记录、清单和回执确认采用版，按[阶段依赖](references/execution.md#阶段依赖)续做。
- **返修或重传** 先核用户看到的版本和反馈位置。返修另存新版，按[变更影响](references/execution.md#变更影响)复验接点，分镜实质改动须重审受影响部分。重传核哈希与回执。

## 读当前需要的说明

在仓库根目录运行，将 `plan` 换成下表的阶段名。打斗、落地或递接用 `--lesson action` 合读[人物动作](references/production-lessons.md#人物动作与特效)和[逐帧特效](references/production-lessons.md#高速运动与碰撞)。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/read-stage.ts plan
```

同一会话用 `--after` 跳过已读内容，返修加 `--repair`。[阅读指南](references/reading-guide.md)列出专项、岗位和错题入口。[状态工具](references/state-tool.md)检查依赖、执行命令并冻结证据。

## 按阶段推进

**正式配音、混音和渲染前，须由用户批准当前完整分镜并选定本期声线。** 审分镜时可提供试听。

| 阶段 | 交付或核对 |
| --- | --- |
| `plan` 策划 | 核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，定场景、角色高光、接点和[分工](references/agent-work.md)。 |
| `storyboard` 分镜 | 盖图读稿，遮字看动作，再核图文。完整稿含编号彩图、逐镜解说、动作或运镜、转场和估时。通过 [Wormhole](references/quality-checklist.md#分镜) 发给用户确认。 |
| `voice` 配音 | 按获批稿和[片头合同](references/intro-contract.json)录制，核读音与接句，冻结采用音。 |
| `alignment` 对齐 | 依实音排双语字幕，标镜界、动作词和拟音起点。 |
| `visuals` / `sound` 画面与声音 | 共用时间线并行制作。画面核[动作首帧与长镜头](references/production-pipeline.md#动作首帧与长镜头)，声音交分轨与混音。 |
| `render` / `review` 渲染与终检 | 核输入和[规格](references/production-defaults.md)，在正式 MP4 上查动作、接点、字幕、音轨和解码。 |
| `covers` 封面 | 分镜获批后可与视频并行。用户确认主标题后制作双比例封面和发布文案。 |
| `package` / `delivery` 打包与交付 | 对照成片验 PDF 和 ZIP。按[授权范围交付](references/delivery-and-publishing.md)，核回执后更新指针。 |

收尾记录采用版、确认范围、验收证据及待核项，更新[设定集](references/source-fidelity.md#新设定入库)和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。原音、成片与私有回执留在本地制作目录。
