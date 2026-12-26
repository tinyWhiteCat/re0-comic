---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面、宣传海报、高清插画和发布交付。
---

# Re:0 帝国篇漫画解说

遵守[项目约定](../../../AGENTS.md)，用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色中文。按用户本轮要求确定范围，未指定项按[默认规格](references/production-defaults.md)。历史特例仅限原确认范围。

指定 OpenAI 时按[项目调用规则](../../../AGENTS.md#openai-模型调用)用 `OPENAI_API_KEY` 直连官方 API。选声与渠道授权分开核对，OpenRouter 仅用于用户明确授权的范围。失败先[排查原接口](references/execution.md#外部模型与成片来源)，不自行换渠道。

## 从哪一步开始

- **新节** 从 `plan` 开始，读 `source/novel/chapter070/` 的本节及相关前文。首次运行或换环境先用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **写解说或改台词** 用 `--role dialogue` 读[口播改写](references/agent-work.md#口播改写)。出图前和送审前先[只读台词](references/reading-guide.md#只读台词)。接话不顺时加 `--risk seams` 看[改稿示例](references/production-lessons.md#镜头接缝与旁白衔接)。
- **续做** 对照[摘要](templates/episode-brief.md#本轮接手位置)和[采用指针](references/state-tool.md#一份状态与明确依赖)，接着做首个待办阶段。
- **返修** 有成片时码先用 `--risk frames` 在反馈版定位，再给受影响阶段加 `--repair`。
- **独立海报或高清插画** 初绘和改稿读 `--risk illustration`。选图后制作封面走 `covers`。
- **仅送审、单发或重传** 直接走 `delivery`，按渠道加 `--channel wormhole` 或 `--channel gmail`。

## 读当前需要的说明

在仓库根目录运行。主 Agent 选阶段，子 Agent 按[分工](references/agent-work.md)选 `--role`。遇到特定问题加 [`--risk` 专项](references/reading-guide.md#按问题打开专项)。同一会话用 [`--after`](references/reading-guide.md#读取命令) 跳过实际读过的阶段，换版仍须验收。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

## 按阶段推进

**分镜阶段不问音色。完整分镜获批后，开始制作视频时再请用户选定旁白音色。** 本期已选就沿用，选定后再正式配音、混音和渲染。同版同范围沿用原确认，实质改动只重审受影响部分。[待审期间可做的工作](references/execution.md#阶段依赖)

| 阶段 | 交接要点 |
| --- | --- |
| `plan` | 查[设定集](../../../data/source-webp/chapter07/settings/README.md)和[前节采用图](references/source-fidelity.md#共享素材与逐镜状态)，定[场景](references/execution.md#场景设计)和角色高光，批量绘制前[试裁单幅样图](references/production-lessons.md#单幅试裁)。 |
| `storyboard` | [逐句核画面和反应](references/quality-checklist.md#分镜)，修订时[比对上版](references/source-fidelity.md#结构检查工具)。[全稿原图验收](references/production-lessons.md#分镜原图验收)通过后经 Wormhole 送审，初审交完整稿。 |
| `voice` → `alignment` | 核[片头合同](references/intro-contract.json)，冻结采用音后对齐双语字幕，按[动作表](references/production-pipeline.md#动作首帧与长镜头)核答话切入和停留。 |
| `visuals` 与 `sound` | 按同一时间线并行制作，带字幕和实音[试渲](references/quality-checklist.md#对照时间线试渲)，[分轨听审](references/quality-checklist.md#分轨与成片听审)。 |
| `render` → `review` | [核渲染输入](references/quality-checklist.md#渲染前核对)，对导出 MP4 做[终检](references/quality-checklist.md#成片终检)和[连看](references/quality-checklist.md#交片前连看)。 |
| `covers` | 先用文字提封面主标题，等用户确认，已指定就沿用。定题且分镜获批后按[素材范围](references/production-defaults.md#当前默认规格)制作封面和文案。 |
| `package` → `delivery` | 制作或更新整包时，成片和封面验收后[打包并核验](references/delivery-and-publishing.md#打包)。 |

外发前核[文件、渠道和收件范围](references/delivery-and-publishing.md#交付范围与取件)。已有授权仍适用就沿用，默认渠道本身不构成授权。[状态工具](references/state-tool.md#执行与证据)的 `delivery` 仅用于整包。

主 Agent 核证据、更新状态和摘要。收尾更新本节复盘与[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)，按需补[设定集](references/source-fidelity.md#新设定入库)。私有素材和回执留在本节忽略目录。
