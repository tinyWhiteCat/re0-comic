---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面、宣传海报、高清插画和发布交付。
---

# Re:0 帝国篇漫画解说

遵守[项目约定](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。用户本轮要求优先，其余按[默认规格](references/production-defaults.md)。历史案例仅供参考。

先核本轮指定的模型和用途。指定 OpenAI 时，按[项目约定](../../../AGENTS.md#openai-模型调用)用 `OPENAI_API_KEY` 直连官方 API。失败时只[排查原接口](references/execution.md#外部模型与成片来源)。未经用户明确指定，不得改用 OpenRouter。

## 从哪一步开始

- **新节** 核 `source/novel/chapter070/` 的节号、本节和必要前文，从 `plan` 开始。首次运行或换环境先用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做或返修** 对照[摘要](templates/episode-brief.md#本轮接手位置)和[采用指针](references/state-tool.md#一份状态与明确依赖)，从首个待办阶段接手。只有返修才加 `--repair`，成片反馈按[对应版本定位](references/execution.md#声画接点返修)。仅重传走 `delivery`。
- **独立海报或高清插画** 初绘和改稿只读 `--risk illustration`。用选定的插画做封面走 `covers`。

## 读当前需要的说明

在仓库根目录运行 `read-stage.ts`。主 Agent 读阶段，子 Agent 按[分工](references/agent-work.md)读 `--role 岗位名`。遇到具体问题，按[索引](references/reading-guide.md#按问题打开专项)加 `--risk`。同一会话用 [`--after`](references/reading-guide.md#读取命令) 跳过已读说明，验收仍按当前版本核查证据。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

## 按阶段推进

**用户确认本期完整分镜并选定声线后，才能正式配音、混音和渲染。** 同版同范围沿用已有确认。实质改动重审受影响部分。待审期间可做的工作见[阶段依赖](references/execution.md#阶段依赖)。

| 阶段 | 交接要点 |
| --- | --- |
| `plan` | 沿本条故事线核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，定场景、走位、造型、道具和高光镜号。 |
| `storyboard` | 按[分镜清单](references/quality-checklist.md#分镜)遮图串读、遮字连看，核单幅原图。设定换版后[比对沿用图](references/source-fidelity.md#结构检查工具)。经 Wormhole 交完整初稿，记录用户确认范围。 |
| `voice` → `alignment` | 按获批稿和[片头合同](references/intro-contract.json)录制。冻结采用音后，对齐双语字幕和[动作表](references/production-pipeline.md#动作首帧与长镜头)。 |
| `visuals` 与 `sound` | 共用时间线并行制作。难镜先[试渲](references/quality-checklist.md#对照时间线试渲)，按实测接触帧对拟音，分轨听对白停顿和切镜余响。 |
| `render` → `review` | [核渲染输入](references/quality-checklist.md#渲染前核对)，在正式 MP4 上[终检](references/quality-checklist.md#成片终检)。原速连看前后镜，按版本记录和复用实看与听审结果。 |
| `covers` | 分镜获批、用户选定封面主标题后，可与视频并行制作双比例封面和发布文案。指定题字意象时分开验底图与笔画。 |
| `package` → `delivery` | 成片和封面验收后打整包。送审、单发或重传按[授权范围](references/delivery-and-publishing.md#交付范围与取件)取件、核回执。 |

主 Agent 用[状态工具](references/state-tool.md)核依赖和证据，更新阶段状态。按[摘要模板](templates/episode-brief.md)记进度、确认范围和待核项，已有记录只引路径。收尾按需更新[设定集](references/source-fidelity.md#新设定入库)、本节复盘和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。私有素材与回执留在本节忽略目录。
