---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面、宣传海报、高清插画和发布交付。
---

# Re:0 帝国篇漫画解说

按用户本轮要求和 [AGENTS.md](../../../AGENTS.md) 执行。新节用[默认规格](references/production-defaults.md)。历史案例只供参考。中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。

用户指定 OpenAI 模型时，用 `OPENAI_API_KEY` 直连官方 API。失败时只排查原接口，未经用户明确指定不得改用 OpenRouter。[项目调用规则](../../../AGENTS.md#openai-模型调用) · [验证与排错](references/execution.md#外部模型与成片来源)

## 从哪一步开始

- **独立海报或高清插画** 初绘和改稿都只读 `--risk illustration`，按[插画步骤](references/production-lessons.md#宣传海报与分镜插画)执行。转用现成插画制作视频封面时走 `covers`。
- **新节** 从 `plan` 开始，核 `source/novel/chapter070/` 节号，读本节及必要前文。首次运行或换环境用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做** 从[本节摘要](templates/episode-brief.md#本轮接手位置)和[采用指针](references/state-tool.md#一份状态与明确依赖)定位首个待办阶段。
- **阶段返修** 按用户反馈的版本、镜号或时码定位。已批准部分按原范围沿用，待审稿仍须确认。相关阶段或岗位加 `--repair`。仅重传走 `delivery`。

## 读当前需要的说明

在仓库根目录用 `read-stage.ts` 读说明。主 Agent 选阶段，子 Agent 用 `--role 岗位名`。同一会话用 `--after` 跳过[已读说明](references/reading-guide.md#读取命令)。阅读记录不能代替验收。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

## 按阶段推进

**正式配音、混音和渲染前，用户须明确确认当前完整分镜并选定本期声线。** 同版同范围沿用已有确认。[阶段依赖](references/execution.md#阶段依赖)

| 阶段 | 完成条件 |
| --- | --- |
| `plan` | 核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，在本节摘要标出场景、走位、高光、接点与[分工](references/agent-work.md)。多人联手查 `--risk highlight`，换位或造型变化查 `--risk continuity`。 |
| `storyboard` | 按[分镜清单](references/quality-checklist.md#分镜)核原文、彩图和镜内动作。初审经 Wormhole 交完整稿。实质改动重审受影响部分。 |
| `voice` → `alignment` | 按获批稿和[片头合同](references/intro-contract.json)录制。冻结采用音后，对齐双语字幕并建立[共用动作表](references/production-pipeline.md#动作首帧与长镜头)。 |
| `visuals` 与 `sound` | 画面岗试渲并核切镜、反应和接触帧，声音岗据此核拟音起声和素材复用，交分轨和混音。连续动作读 `--risk action`，碰撞、烟火或碎屑读 `--risk effects`。 |
| `render` → `review` | [核渲染输入](references/quality-checklist.md#渲染前核对)，在正式 MP4 上[终检](references/quality-checklist.md#成片终检)，记录实看和听审范围。先原速连看前后镜，快速换姿或抠图移动再查原尺寸连续局部（`review --risk frames`）。 |
| `covers` | 分镜获批、用户选定封面主标题后，可与视频并行制作双比例封面和发布文案。 |
| `package` → `delivery` | 成片和封面验收后打整包。送审、单发或重传按[交付范围](references/delivery-and-publishing.md#交付范围与取件)取件。核授权和文件，按回执登记交付状态。 |

主 Agent 用[状态工具](references/state-tool.md)核依赖、冻结证据。摘要写明确认范围与待核项，已有记录只引路径。收尾更新[设定集](references/source-fidelity.md#新设定入库)、本节复盘和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。原音、成片和私有回执存入本节忽略目录。
