---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面、宣传海报、高清插画和发布交付。
---

# Re:0 帝国篇漫画解说

遵守[项目约定](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。用户本轮要求优先，其余按[默认规格](references/production-defaults.md)。历史案例仅供参考。

指定 OpenAI 时按[项目约定](../../../AGENTS.md#openai-模型调用)用 `OPENAI_API_KEY` 直连官方 API，失败只[排查原接口](references/execution.md#外部模型与成片来源)。OpenRouter 仅限用户明确指定的用途。

## 从哪一步开始

- **新节** 核 `source/novel/chapter070/` 的节号、本节和必要前文，从 `plan` 开始。首次运行或换环境先用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做** 对照[摘要](templates/episode-brief.md#本轮接手位置)和[采用指针](references/state-tool.md#一份状态与明确依赖)，从首个待办阶段接手。仅重传走 `delivery`。
- **返修** 给受影响阶段加 `--repair`。收到成片时码先读 `review --repair --risk frames`，按反馈版定位后再决定改哪里。
- **独立海报或高清插画** 初绘和改稿只读 `--risk illustration`。用选定的插画做封面走 `covers`。

## 读当前需要的说明

主 Agent 在仓库根目录按阶段读取。子 Agent 按[分工](references/agent-work.md)用 `--role 岗位名`。按[问题索引](references/reading-guide.md#按问题打开专项)选 `--risk`。同一会话用 [`--after`](references/reading-guide.md#读取命令) 跳过已读阶段的共用说明，仍须核验当前版本。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

## 按阶段推进

**正式配音、混音和渲染前，核完整分镜的用户确认和本期选声。** 同版同范围沿用原确认，实质改动重审受影响部分。[待审期间可做的工作](references/execution.md#阶段依赖)

| 阶段 | 交接要点 |
| --- | --- |
| `plan` | 核同一故事线的前节采用图与[设定集](../../../data/source-webp/chapter07/settings/README.md)，定[场景](references/execution.md#场景设计)、角色高光和试裁样图。按场次与轮次核[逐镜状态](references/source-fidelity.md#共享素材与逐镜状态)。 |
| `storyboard` | 按[分镜清单](references/quality-checklist.md#分镜)核图文和[全节造型](references/production-lessons.md#按角色核出场图)。[单幅原图检查](references/production-lessons.md#画面模糊与压缩块)通过后，经 Wormhole 送审完整初稿。 |
| `voice` → `alignment` | 核[片头合同](references/intro-contract.json)，冻结采用音后对齐双语字幕与[动作表](references/production-pipeline.md#动作首帧与长镜头)。 |
| `visuals` 与 `sound` | 共用时间线并行制作。难镜先[试渲](references/quality-checklist.md#对照时间线试渲)，按实测接触帧对拟音。 |
| `render` → `review` | [核渲染输入](references/quality-checklist.md#渲染前核对)，用正式 MP4 [终检](references/quality-checklist.md#成片终检)和[连看](references/quality-checklist.md#交片前连看)。按版本记录实看、听审和复验范围。 |
| `covers` | 分镜获批、用户定题后，可并行制作[双比例封面和发布文案](references/quality-checklist.md#封面与简介)。 |
| `package` → `delivery` | 成片和封面验收后[打整包](references/delivery-and-publishing.md#打包)。单发、重传按指定版本取件。 |

送审、发件或重传前，按[交付范围](references/delivery-and-publishing.md#交付范围与取件)核授权。默认渠道不代表外发授权，同范围已有授权可沿用。

主 Agent 用[状态工具](references/state-tool.md)核依赖和证据，更新阶段状态。[摘要](templates/episode-brief.md)只追踪进度、确认范围与待核项，已有记录引路径。收尾按需更新[设定集](references/source-fidelity.md#新设定入库)、本节复盘和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。私有素材与回执留在本节忽略目录。
