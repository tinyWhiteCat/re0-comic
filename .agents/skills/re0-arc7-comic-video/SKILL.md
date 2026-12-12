---
name: re0-arc7-comic-video
description: 制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面和发布交付。
---

# Re:0 帝国篇漫画解说

以用户本轮要求为准，遵守 [AGENTS.md](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。

## 从哪一步开始

- **新节** 从 `plan` 开始。核 `source/novel/chapter070/` 的节号，读本节及必要前文。首次运行或换环境时用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做** 核[本节摘要](templates/episode-brief.md#本轮接手位置)、`current-storyboard.json`、`current-video.json`、`current-materials.json` 和[阶段依赖](references/execution.md#阶段依赖)。缺指针时凭清单、批准和回执找回采用版。
- **返修** 定位用户所看版本与反馈位置，另存新版。分镜实质改动重审受影响部分。只重传时核文件哈希和回执。

## 读当前需要的说明

在仓库根目录运行，将 `plan` 换成下表阶段名。子 Agent 单独用 `--role 岗位名`。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

同一会话用 `--after plan,storyboard` 跳过已读基础说明。返修加 `--repair`。多人换位、场景损毁或复原加 `--risk scene --risk continuity`。打斗、落地或抬袖持物加 `--risk action`，涉及逐帧特效再加 `--risk effects`。更多用法见[阅读指南](references/reading-guide.md)。

## 按阶段推进

**用户明确批准当前完整分镜并选定本期声线后，才能正式配音、混音和渲染。** 审稿时可提供试听，同版同范围沿用已有确认。

| 阶段 | 完成条件 |
| --- | --- |
| `plan` | 核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，定场景、走位、高光与[分工](references/agent-work.md)。 |
| `storyboard` | 盖图读稿、遮字看动作、合看图文。完整稿含编号彩图、逐镜解说、动作或运镜、转场和估时。经 [Wormhole 送审](references/quality-checklist.md#分镜)。 |
| `voice` → `alignment` | 按获批稿和[片头合同](references/intro-contract.json)录制。核读音和接句，冻结采用音后排双语字幕、动作和拟音。 |
| `visuals` 与 `sound` | 共用实音时间线并行制作。画面核[动作首帧和长镜头](references/production-pipeline.md#动作首帧与长镜头)，声音交分轨与混音。 |
| `render` → `review` | 核输入及[规格](references/production-defaults.md)，在正式 MP4 上查动作、接点、字幕、音轨和解码。 |
| `covers` | 分镜获批且主标题已定后制作双比例封面和发布文案，可与视频并行。 |
| `package` → `delivery` | 完整包等成片和封面验收通过后再打包。按[授权范围](references/delivery-and-publishing.md)核文件与回执，更新采用指针。 |

用[状态工具](references/state-tool.md)核依赖、冻结证据，记录确认范围和待核项。收尾更新[设定集](references/source-fidelity.md#新设定入库)与[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。原音、成片和私有回执留本地。
