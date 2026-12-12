---
name: re0-arc7-comic-video
description: 制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面和发布交付。
---

# Re:0 帝国篇漫画解说

以用户本轮要求为准，遵守 [AGENTS.md](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。

## 从哪一步开始

- **新节** 从 `plan` 开始，按 `source/novel/chapter070/` 核节号，通读本节和必要前文。首次运行或换环境时用 [check-env.ts](scripts/check-env.ts) 检查工具和字体。
- **续做** 从[本节摘要](templates/episode-brief.md#本轮接手位置)和 `current-storyboard.json`、`current-video.json`、`current-materials.json` 找到采用版与关联状态。缺指针时查批准记录、清单和回执，从前置条件已齐备的未完成阶段继续。
- **返修或重传** 先定位用户看到的版本和反馈位置。返修另存新版，复验改动及接点。分镜实质变化时重审受影响部分。重传核文件哈希与回执。[变更影响](references/execution.md#变更影响)

## 读当前需要的说明

从仓库根目录运行，按需将 `plan` 换成下表中的阶段名。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/read-stage.ts plan
```

同一会话用 `--after` 跳过已读内容，返修加 `--repair`。[阅读指南](references/reading-guide.md)列出专项、岗位和错题入口。[状态工具](references/state-tool.md)负责检查依赖、执行命令和冻结证据。

## 按阶段推进

**正式制作前，须由用户批准当前完整分镜并选定本期声线。** 可在审分镜时提供试听。

| 阶段 | 交付或核对 |
| --- | --- |
| `plan` 策划 | 核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，定场景、角色高光、接点和[分工](references/agent-work.md)。 |
| `storyboard` 分镜 | 盖图读稿，遮字看动作，再核图文。送审稿含编号彩图、逐镜解说、动作或运镜、转场和估时。 |
| `voice` 配音 | 按获批稿和[片头合同](references/intro-contract.json)录制，核读音与接句，冻结采用音。 |
| `alignment` 对齐 | 依实音排双语字幕，标镜界、动作词和拟音起点。 |
| `visuals` / `sound` 画面与声音 | 共用时序并行制作。画面核[动作首帧与长镜头](references/production-pipeline.md#动作首帧与长镜头)，声音交分轨与混音。 |
| `render` / `review` 渲染与终检 | 核输入和[规格](references/production-defaults.md)，在正式 MP4 上查动作、接点、字幕、音轨和解码。 |
| `covers` 封面 | 分镜获批后可与视频并行。用户确认主标题后制作双比例封面和发布文案。 |
| `package` / `delivery` 打包与交付 | 对照成片验 PDF 和 ZIP。按[授权范围交付](references/delivery-and-publishing.md)，核回执后更新指针。 |

只做单项时按[阶段依赖](references/execution.md#阶段依赖)取所需步骤。收尾记录采用版、确认范围、验收证据及待核项，更新[设定集](references/source-fidelity.md#新设定入库)和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。原音、成片与私有回执留在本地制作目录。
