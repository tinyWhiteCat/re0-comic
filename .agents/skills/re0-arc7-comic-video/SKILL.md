---
name: re0-arc7-comic-video
description: 为 B 站制作、审阅或返修 Re:0 第七章帝国篇漫画解说，涵盖分镜、配音、字幕、视频、封面和发布交付。
---

# Re:0 帝国篇漫画解说

按用户本轮要求和 [AGENTS.md](../../../AGENTS.md) 执行，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。新节用[默认规格](references/production-defaults.md)，返修以本期获批版本为准。历史案例只供参考，不能代替本期确认。

用户指定 OpenAI 模型时，按[项目调用规则](../../../AGENTS.md#openai-模型调用)核对脚本请求地址和密钥变量，用 `OPENAI_API_KEY` 直连官方 API。失败时只排查原接口，未经用户指定不得切换到 OpenRouter。

## 从哪一步开始

- **新节** 从 `plan` 开始。核 `source/novel/chapter070/` 的节号，读本节及必要前文。首次运行或换环境时用 [check-env.ts](scripts/check-env.ts) 查工具和字体。
- **续做** 读[本节摘要](templates/episode-brief.md#本轮接手位置)，按[采用指针与状态文件](references/state-tool.md#一份状态与明确依赖)核当前版本和[阶段依赖](references/execution.md#阶段依赖)，从首个待办环节接手。
- **返修** 按反馈版本和镜号或时码定位，改动另存新版，按[变更影响](references/execution.md#变更影响)复验。仅重传走 `delivery`。

## 读当前需要的说明

在仓库根目录运行 `read-stage.ts`。主 Agent 选阶段，子 Agent 用 `--role 岗位名`。下表中的 `--risk`、`--repair` 和 `--after` 都是阅读参数，制作脚本按各自用法传参。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" plan
```

返修加 `--repair`。同一会话用 `--after plan` 跳过已读的策划说明，读过返修版用 `--after plan+repair`。专项和渠道见[阅读指南](references/reading-guide.md)。

## 按阶段推进

**正式配音、混音和渲染前，须有用户对当前完整分镜的确认和本期声线选择。** 同版同范围沿用已有确认。[阶段依赖和可并行工作](references/execution.md#阶段依赖)

| 阶段 | 完成条件 |
| --- | --- |
| `plan` | 核前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)，在本节摘要标出场景、走位、高光、接点与[分工](references/agent-work.md)。 |
| `storyboard` | 按[分镜清单](references/quality-checklist.md#分镜)核原文、彩图和镜内动作。经 Wormhole 送审完整稿，实质改动重审受影响部分。 |
| `voice` → `alignment` | 按获批稿和[片头合同](references/intro-contract.json)录制。冻结采用音后，对齐双语字幕并建立[共用动作表](references/production-pipeline.md#动作首帧与长镜头)。 |
| `visuals` 与 `sound` | 画面岗试渲并交实测动作帧，声音岗按同一时间线核拟音、交分轨和混音。连续动作读 `--risk action`，碰撞、烟火或碎屑读 `--risk effects`。 |
| `render` → `review` | [核渲染输入](references/quality-checklist.md#渲染前核对)，在正式 MP4 上[终检](references/quality-checklist.md#成片终检)。先原速连看前后镜，快速换姿或抠图移动再查原尺寸连续局部（`review --risk frames`）。 |
| `covers` | 分镜获批后可与视频并行。先定题，用户已指定或确认标题后制作双比例封面和发布文案。 |
| `package` → `delivery` | 成片和封面验收后打完整包，按授权核附件和回执。送审、单发或重传按[交付范围](references/delivery-and-publishing.md#交付范围与取件)取件。 |

主 Agent 用[状态工具](references/state-tool.md)核依赖、冻结证据，记录确认范围和待核项。每项结论只存一处，摘要引用路径。收尾更新[设定集](references/source-fidelity.md#新设定入库)、本节复盘和[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。原音、成片和私有回执存入本节忽略目录。
