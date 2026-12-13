---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面和发布交付。
---

# Re:0 帝国篇漫画解说

以用户本轮要求为准，遵守 [AGENTS.md](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。

用户指定 OpenAI 模型时，按[项目调用规则](../../../AGENTS.md#openai-模型调用)用 `OPENAI_API_KEY` 直连 OpenAI，不得经 OpenRouter 转接或在失败时切换到该渠道。复用旧脚本或编写临时脚本时，先核对请求地址和密钥变量名。

## 从哪一步开始

- **新节** 从 `plan` 开始。核 `source/novel/chapter070/` 的节号，读本节及必要前文。首次运行或换环境时用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做** 读[本节摘要](templates/episode-brief.md#本轮接手位置)，按[采用指针与状态文件](references/state-tool.md#一份状态与明确依赖)核当前版本和[阶段依赖](references/execution.md#阶段依赖)，从首个待办环节接手。
- **返修** 定位反馈版本和镜号或时码，另存新版，按[变更影响](references/execution.md#变更影响)复验。只需重传时，走 `delivery` 核文件哈希与回执。

## 读当前需要的说明

在仓库根目录运行，将 `plan` 换成下表阶段名。子 Agent 单独用 `--role 岗位名`。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

返修加 `--repair`，专项按[阅读指南](references/reading-guide.md)选 `--risk`。同一会话用 `--after plan` 跳过已读策划说明，读过返修版则用 `--after plan+repair`。

## 按阶段推进

**用户明确批准当前完整分镜并选定本期声线后，才能正式配音、混音和渲染。** 同版同范围沿用已有确认。

| 阶段 | 完成条件 |
| --- | --- |
| `plan` | 核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，在本节摘要标出场景、走位、高光、接点与[分工](references/agent-work.md)。 |
| `storyboard` | 盖图读稿，按动作段并排看无字原画，按地标核各次出场，再叠字幕合看图文。经 [Wormhole 送审](references/quality-checklist.md#分镜)，初审交完整稿，实质改动重审受影响部分。 |
| `voice` → `alignment` | 按获批稿和[片头合同](references/intro-contract.json)录制。核读音和接句，冻结采用音后排双语字幕，分别标出触发词、切镜和拟音时点。 |
| `visuals` 与 `sound` | 按实音时间线并行制作。试渲核[裁切](references/production-lessons.md#画面模糊与压缩块)、[动作与长镜头](references/production-pipeline.md#动作首帧与长镜头)，片头题字与片尾字标风格一致，贴合《Re:0》原著。声音交分轨与混音。 |
| `render` → `review` | 核输入、题字图层及[规格](references/production-defaults.md)，在正式 MP4 上查动作、接点、字幕、音轨和解码，记录哈希、实看与听审范围。 |
| `covers` | 分镜获批且用户已指定或确认主标题后制作双比例封面和发布文案，可与视频并行。 |
| `package` → `delivery` | 成片和封面通过验收后再打完整发布包。单项交付按[本轮授权范围](references/delivery-and-publishing.md#交付范围与取件)办理。核文件与回执，更新采用指针。 |

主 Agent 用[状态工具](references/state-tool.md)核依赖、冻结证据，记录确认范围和待核项。每项结论只存一处，摘要引用路径。收尾更新[设定集](references/source-fidelity.md#新设定入库)、本节复盘和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。原音、成片和私有回执留本地。
