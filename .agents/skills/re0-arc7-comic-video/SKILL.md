---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面、宣传海报、高清插画和发布交付。
---

# Re:0 帝国篇漫画解说

遵守[项目约定](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。用户本轮要求优先，未指定项按[默认规格](references/production-defaults.md)。历史特例只适用于原确认范围。

指定 OpenAI 时按[项目调用规则](../../../AGENTS.md#openai-模型调用)用 `OPENAI_API_KEY` 直连官方 API，失败只[排查原接口](references/execution.md#外部模型与成片来源)。OpenRouter 仅用于用户明确指定的任务。其他服务按所选档案走原线路。

## 从哪一步开始

- **新节** 核 `source/novel/chapter070/` 的节号、本节和必要前文，从 `plan` 开始。首次运行或换环境先用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做** 对照[摘要](templates/episode-brief.md#本轮接手位置)和[采用指针](references/state-tool.md#一份状态与明确依赖)，从首个待办阶段接手。仅重传走 `delivery`。
- **返修** 收到成片时码先用 `--risk frames` 定位反馈版，回看前一镜和动作起点。确定改动范围后，给受影响阶段加 `--repair`。
- **独立海报或高清插画** 初绘和改稿只读 `--risk illustration`。用选定的插画做封面走 `covers`。

## 读当前需要的说明

在仓库根目录运行。主 Agent 选阶段，子 Agent 按[分工](references/agent-work.md)选 `--role 岗位名`。遇到具体问题再加 `--risk` [专项](references/reading-guide.md#按问题打开专项)。同一会话只用 [`--after`](references/reading-guide.md#读取命令) 跳过实际读过的阶段，换版仍要验收。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

## 按阶段推进

**分镜阶段不问音色。完整分镜获批后，开始制作视频时再请用户选定旁白音色。** 本期已选就沿用，选定后再正式配音、混音和渲染。同版同范围沿用原确认，实质改动只重审受影响部分。[待审期间可做的工作](references/execution.md#阶段依赖)

| 阶段 | 交接要点 |
| --- | --- |
| `plan` | 核同一故事线的前节采用图与[设定集](../../../data/source-webp/chapter07/settings/README.md)，定[场景](references/execution.md#场景设计)与角色高光，按场次和轮次核[逐镜状态](references/source-fidelity.md#共享素材与逐镜状态)。批量绘制前[试裁单幅样图](references/production-lessons.md#单幅试裁)。 |
| `storyboard` | [遮图读台词、逐句核画面和反应](references/quality-checklist.md#分镜)，核[全节造型](references/production-lessons.md#按角色核出场图)。改词或换图后[比对沿用内容](references/source-fidelity.md#结构检查工具)。[全稿原图验收](references/production-lessons.md#分镜原图验收)通过后经 Wormhole 送审，初审交完整稿。 |
| `voice` → `alignment` | 核[片头合同](references/intro-contract.json)，冻结采用音后对齐双语字幕，按[动作表](references/production-pipeline.md#动作首帧与长镜头)核答话切入和停留。等长补录核时码用 `--risk retakes`。 |
| `visuals` 与 `sound` | 共用时间线并行制作。难镜先[试渲](references/quality-checklist.md#对照时间线试渲)，按实际发声动作对拟音，分轨听对白停顿和切镜余响。 |
| `render` → `review` | [核渲染输入](references/quality-checklist.md#渲染前核对)，对导出 MP4 做[终检](references/quality-checklist.md#成片终检)和[连看](references/quality-checklist.md#交片前连看)，记录实看、听审和复验范围。 |
| `covers` | 按[素材范围](references/production-defaults.md#当前默认规格)定交付项。先发文字版封面主标题，等用户确认，已指定就沿用。定题且分镜获批后再做[封面和文案](references/quality-checklist.md#封面与简介)。[特殊题字](references/reading-guide.md#按问题打开专项)加 `--risk cover`。 |
| `package` → `delivery` | 制作或更新整包时，成片和封面验收后再[打包](references/delivery-and-publishing.md#打包)。 |
| `delivery` 单独交付 | 已备妥的送审稿、单件或指定版重传，按[交付范围](references/delivery-and-publishing.md#交付范围与取件)核版本和回执，跳过整包流程。 |

外发前核文件、渠道和收件范围。已有授权仍适用就沿用，默认渠道本身不构成授权。[状态工具](references/state-tool.md#执行与证据)的 `delivery` 阶段只用于整包。

主 Agent 核证据、更新阶段状态和[摘要](templates/episode-brief.md#本轮接手位置)。收尾更新本节复盘及[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)，按需补[设定集](references/source-fidelity.md#新设定入库)。私有素材和回执留在本节忽略目录。
