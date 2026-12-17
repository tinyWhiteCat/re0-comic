---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面、宣传海报、高清插画和发布交付。
---

# Re:0 帝国篇漫画解说

按[项目约定](../../../AGENTS.md)执行，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。用户本轮要求优先，其余用[默认规格](references/production-defaults.md)。历史案例只供参考。

核本节指定的模型和用途。指定 OpenAI 时，用项目 `OPENAI_API_KEY` 直连官方 API。失败只查原接口，未经明确指定不得改用 OpenRouter。[调用规则](../../../AGENTS.md#openai-模型调用) · [验证与排错](references/execution.md#外部模型与成片来源)

## 从哪一步开始

- **新节** 从 `plan` 开始，核 `source/novel/chapter070/` 的节号、本节和必要前文。首次运行或换环境先用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做或返修** 查[本节摘要](templates/episode-brief.md#本轮接手位置)和[采用指针](references/state-tool.md#一份状态与明确依赖)。从首个待办阶段接手。返修按反馈版本、镜号或时码定位，相关阶段或岗位加 `--repair`。仅重传走 `delivery`。
- **独立海报或高清插画** 初绘和改稿只读 `--risk illustration`。现成插画转封面走 `covers`。

## 读当前需要的说明

在仓库根目录运行 `read-stage.ts`。主 Agent 读阶段，子 Agent 读 `--role 岗位名`。按[问题索引](references/reading-guide.md#按问题打开专项)加 `--risk`。同一会话用 `--after` 跳过[已读说明](references/reading-guide.md#读取命令)，验收仍以实际证据为准。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

## 按阶段推进

**用户确认本期完整分镜并选定声线后，才能正式配音、混音和渲染。** 同版同范围沿用已有确认。试听和预排见[阶段依赖](references/execution.md#阶段依赖)。实质改动重审受影响部分。

| 阶段 | 交接要点 |
| --- | --- |
| `plan` | 核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，定场景、走位、道具、高光和[分工](references/agent-work.md)。 |
| `storyboard` | 遮图串读对话，连看无字稿查动作。按[分镜清单](references/quality-checklist.md#分镜)核对。手势查 `--risk hands`，完整动作查 `--risk action`。设定换版后[比对沿用图](references/source-fidelity.md#结构检查工具)。经 Wormhole 交完整初稿。 |
| `voice` → `alignment` | 按获批稿和[片头合同](references/intro-contract.json)录制。冻结采用音后，对齐双语字幕和[动作表](references/production-pipeline.md#动作首帧与长镜头)。 |
| `visuals` 与 `sound` | 按同一时间线并行。难镜先试原速短样，不拉伸图片制造动作。分轨听对白停顿，按实测接触帧对拟音。 |
| `render` → `review` | [核渲染输入](references/quality-checklist.md#渲染前核对)，在正式 MP4 上[终检](references/quality-checklist.md#成片终检)。原速连看前后镜，快速换姿或局部跳变加 `--risk frames`。记录实看与听审范围。 |
| `covers` | 分镜获批、用户选定封面主标题后，可与视频并行制作双比例封面和发布文案。 |
| `package` → `delivery` | 成片和封面验收后打整包。送审、单发或重传按[授权范围](references/delivery-and-publishing.md#交付范围与取件)取件、核回执。 |

主 Agent 用[状态工具](references/state-tool.md)核依赖和证据。摘要只记确认范围、待核项及记录路径。收尾按需更新[设定集](references/source-fidelity.md#新设定入库)、本节复盘和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。私有素材与回执留在本节忽略目录。
