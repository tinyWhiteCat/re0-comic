---
name: re0-arc7-comic-video
description: 制作、审阅或返修 Re:0 第七章帝国篇漫画解说。按原著和项目设定做分镜，经用户确认分镜和本期声线后制作配音、字幕、画面、混音与成片。也用于封面、发布素材及交付。
---

# Re:0 帝国篇漫画解说

以本轮用户要求为准，遵守仓库 [AGENTS.md](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。制作规则按实际阶段读取。 [默认规格](references/production-defaults.md)

## 从哪一步开始

- **新节**从 `plan` 开始。按 `source/novel/chapter070/` 确认原著节号，通读本节和必要前文。首次运行或换环境时，先执行 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-env.ts` 核对工具和字体。
- **续做**先读本节适用的 `current-storyboard.json`、`current-video.json`、`current-materials.json`。优先用采用指针明确关联的状态文件，通常为 `production-state.json`。缺指针时从批准、采用清单和回执追溯。从本轮所需、前置齐备且尚未完成的阶段接手。 [状态工具](references/state-tool.md)
- **返修或重传**先锁定用户所看的版本和反馈位置，从问题所属阶段开始。返修保留旧版，以受影响的接点为范围重验。实质改变已获批的分镜内容时，先复审受影响部分。重传从实际要交付的文件核哈希和回执。 [变更影响](references/execution.md#变更影响)

## 按阶段推进

`plan → storyboard → voice → alignment → visuals / sound → render → review`。分镜获批后，`covers` 可以和视频制作并行。完整发布包汇合已复核成片与封面，走 `package → delivery`。只交成片或只修封面时，按本轮范围交付和登记。 [阶段依赖](references/execution.md#阶段依赖)

| 阶段 | 做什么，交给下一步什么 |
| --- | --- |
| `plan` 策划 | 核原著、前节采用图和[设定集](../../../data/source-webp/chapter07/settings/README.md)。在[本节摘要](templates/episode-brief.md)记录角色高光、各场共用参考、接点和分工。 |
| `storyboard` 分镜 | 交完整编号彩图、逐镜解说、镜内动作或运镜、转场和估时。打开实际送审稿复核。当前完整稿获得用户明确批准后进入正式制作。可在同轮提供候选试听并请用户选定本期声线。 |
| `voice` 配音 | 用获批稿、用户选定的本期声线和[片头合同](references/intro-contract.json)制作。核易错读音与接句，交采用音及核验记录。 |
| `alignment` 对齐 | 用冻结的采用音制作实音时序和双语字幕，标镜界、动作触发和关键拟音时点。 |
| `visuals` / `sound` 画面与声音 | 两路共用对齐时序。画面交实际取景、动作段和接点，声音交旁白、配乐及拟音分轨与采用混音。 |
| `render` 渲染 | 从采用画面、字幕和混音合成出正式 MP4，核实际输入和导出规格。 |
| `review` 终检 | 从正式编码查字幕、画面接点、音轨和解码，登记文件哈希、实看与听审范围。 |
| `covers` 封面 | 用户确认封面主标题后，交两种比例的封面和发布文案。另有审图要求时，沿用本轮确认范围。 |
| `package` / `delivery` 打包与交付 | 按本轮采用成片核发布 PDF 和 ZIP。按已授权渠道交付，回验后登记采用指针和回执。 [交付分支](references/delivery-and-publishing.md) |

## 读当前需要的说明

从仓库根目录运行 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/read-stage.ts <阶段>`。接续时用 `--after <本会话已读阶段>`，返修加 `--repair`，遇到具体疑点再选对应 `--risk`。参数示例、岗位入口和问题索引都在[按需阅读指南](references/reading-guide.md)。

`read-stage.ts` 负责读取规则。已登记的阶段用 `production-state.ts` 检查依赖、运行命令和冻结证据。任务按场景或连续动作段交接时，给子 Agent 采用版本、实际参考、镜号和接点，成片与封面的复核直接看导出件。 [制作分工](references/agent-work.md) · [状态工具](references/state-tool.md)

收尾时，在本节留下采用文件、确认范围、验收证据和待核项。原音、成片和私有回执留在本地制作目录。跨节可复用的设定和问题分别记入[设定集规则](references/source-fidelity.md#新设定入库)和[制作错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)。
