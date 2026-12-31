---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面、宣传海报、高清插画和发布交付。
---

# Re:0 帝国篇漫画解说

遵守[项目约定](../../../AGENTS.md)，用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色中文。按用户本轮要求确定范围，未指定项按[默认规格](references/production-defaults.md)。历史特例仅限原确认范围。

指定 OpenAI 模型时按[项目调用规则](../../../AGENTS.md#openai-模型调用)用 `OPENAI_API_KEY` 直连官方 API。OpenRouter 仅用于用户明确授权的范围。失败先[排查原接口](references/execution.md#外部模型与成片来源)，不自行换渠道。

## 从哪一步开始

- **新节** 从 `plan` 开始，读 `source/novel/chapter070/` 的本节及相关前文，必加 `--risk highlight` 设计三拍角色高光。[初始化状态并留存开工音色表](references/state-tool.md#一份状态与明确依赖)。首次运行或换环境先用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **写解说或改台词** 读 `--role dialogue`，出图前和送审前[遮图连读](references/reading-guide.md#只读台词)并跑 `read-narration.ts --lint` 清掉翻译腔、电报短句串和看图报站位。接话不顺加 `--risk seams`。
- **续做** 对照[摘要](templates/episode-brief.md#本轮接手位置)和[采用指针](references/state-tool.md#一份状态与明确依赖)，接着做首个待办阶段。
- **返修** 先写清[只改什么、保留什么](references/execution.md#画面返修)，分别注明依据。有时码先用 `--risk frames` 定位反馈版。受影响阶段加 `--repair`，换版复查同镜历次问题。
- **独立海报或高清插画** 初绘和改稿读 `--risk illustration`。选图后制作封面走 `covers`。
- **送审、单发或重传** 文件已备好就直接读 `delivery --channel wormhole` 或 `delivery --channel gmail`。

## 读当前需要的说明

在仓库根目录运行。主 Agent 选阶段，子 Agent 按[分工](references/agent-work.md)选 `--role`，按需加 [`--risk`](references/reading-guide.md#按问题打开专项)。同一会话用 [`--after`](references/reading-guide.md#读取命令) 略过已读阶段，换版仍须验收。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

## 按阶段推进

**把最容易返工的部分放在最前面试。** 策划时圈出最难的动作段、接话、取景和复用音效，在[本节摘要](templates/episode-brief.md#创作决策)写明试哪段、通过条件和复用镜号。用本节素材试到收尾，合格的直接沿用。有疑点先改共用素材或演法，通过后再做同组剩余镜头。其他组照常推进。试样由制作组自查，正式录音和封面制作仍按下表执行。

**所有配音用 Fish Audio，自动分角，全程不问音色。** 完整分镜获批并进入视频制作后才正式录音。实质改动只重审受影响部分。[阶段依赖与待审范围](references/execution.md#阶段依赖)

| 阶段 | 交接要点 |
| --- | --- |
| `plan` | 对照原著、[设定集](../../../data/source-webp/chapter07/settings/README.md)和[采用图](references/source-fidelity.md#共享素材与逐镜状态)，定[场景](references/execution.md#场景设计)、造型和 `visualDesign.highlights` 三拍高光（蓄势→极点破局→余波留白）。标出跨镜动作保持到哪句，分开记握法和道具形制。 |
| `storyboard` | 核[出图参考](references/source-fidelity.md#核对出图参考)，[单幅试裁](references/production-lessons.md#单幅试裁)看最大推近，跨镜持物先看[整组动作草图](references/production-lessons.md#手势与持物画法)，通过后再批量绘制。出图后用 `check-hand-poses.ts` 核二维手性与 1:1 局部裁切，跑 `check-storyboard-sources.ts --strict-craft` 与[分镜清单](references/quality-checklist.md#分镜)验收，修订时[比对上版](references/source-fidelity.md#结构检查工具)。初审交完整稿。 |
| `voice` → `alignment` | 按出场年龄查[角色音色表](references/production-pipeline.md#fish-分角色配音)并分组，核[片头合同](references/intro-contract.json)。录前核上次采用音色，逐人[实听长句、短答和接话](references/quality-checklist.md#配音)，[核实录音](references/production-pipeline.md#核对开工音色表与实录)并冻结后[对齐字幕和动作](references/quality-checklist.md#对齐)。 |
| `visuals` 与 `sound` | 对齐冻结后并行制作。按 S/A/B 三级配额排 `motion-budget.json` 并过 `check-motion-budget.ts`，杜绝全片单图慢推、长镜蜡像静止和碰前淡出。[配乐和音效](references/execution.md#声音时间线)用内置 Sound 生成，先试混高光段。连击用 `--risk action`，脸和发束用 `--risk face`，换帧跳动加 `--risk locked`。[固定机位试播](references/quality-checklist.md#固定机位检查动作)后，带字幕和实音[试渲](references/quality-checklist.md#对照时间线试渲)、[分轨听审](references/quality-checklist.md#分轨与成片听审)。 |
| `render` → `review` | [核渲染输入，试编码估体积](references/quality-checklist.md#渲染前核对)，补画后复查[全节出场图](references/production-lessons.md#按角色核出场图)。对导出 MP4 做[终检](references/quality-checklist.md#成片终检)和[连看](references/quality-checklist.md#交片前连看)。 |
| `covers` | 已定封面主标题就沿用，未定先[提文字标题](references/quality-checklist.md#封面与简介)。定题且分镜获批后按[本轮范围](references/production-defaults.md#当前默认规格)制作。 |
| `package` → `delivery` | 仅新建或更新整包时，在成片和封面验收后[打包并核验](references/delivery-and-publishing.md#打包)。 |

外发前核[文件、渠道和收件范围](references/delivery-and-publishing.md#交付范围与取件)，沿用仍有效的授权。默认渠道不代表已授权。[状态工具](references/state-tool.md#执行与证据)的 `delivery` 仅用于整包。

主 Agent 核证据、更新状态和摘要。收尾更新本节复盘与[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)，按需补[设定集](references/source-fidelity.md#新设定入库)。私有素材和回执留在本节忽略目录。
