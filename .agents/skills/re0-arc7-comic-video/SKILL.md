---
name: re0-arc7-comic-video
description: 制作或修订 Re:0 第七章帝国篇漫画解说视频。按原著和项目设定制作分镜，经确认后完成配音、字幕、成片、封面及交付。按当前阶段和遇到的问题读取对应规则。
---

# Re:0 第七章漫画解说视频

以用户本轮范围为准，遵守仓库 AGENTS.md，中文用 Humanizer-zh 润色。采用版本和批准以本节记录为准，参数与发布格式见[默认规格](references/production-defaults.md)。

## 执行入口

1. 读本节 `production-state.json` 及适用的 `current-storyboard.json`、`current-video.json`、`current-materials.json`。缺指针时沿采用清单或回执追溯文件，如实记录缺失的证据。新节按需初始化。[状态工具](references/state-tool.md)
2. 策划时通读目标原著和必要前文，按 `source/novel/chapter070/` 定节号。实看当期设定集及续场采用图，为同场镜头先定共用的场景设计，再按场景派工。版本、镜号和取景约束记入任务摘要。 [场景设计](references/execution.md#场景设计) · [设定集](../../../data/source-webp/chapter07/settings/README.md) · [任务摘要](templates/episode-brief.md)
3. 每阶段开工运行 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/read-stage.ts <阶段>`。返修加 `--repair`，按风险加 `--risk`，用 `--stats` 看载入范围。续做或同步代码后先核版本。
   完整制作按[阶段分工表](references/agent-work.md#按阶段派工)启用子 Agent，从原著、设定和台词分开做起，再按完整动作段出图。每人用 `read-stage.ts --role <职责>` 只取本岗说明，主 Agent 给出采用版本、相关实图或实音、镜号和接点。成片与封面交另一人看实际导出。单项返修只派受影响的工作。 [任务交接](references/agent-work.md#任务交接)
4. 正式配音前取得当前完整分镜的明确确认。复用同版同范围的批准，实质改动重审受影响部分。已有阶段先 `check`，需要制作时 `run`，验收后 `freeze`。[阶段依赖](references/execution.md#阶段依赖) · [变更影响](references/execution.md#变更影响)
5. 把采用文件、变化范围、阻塞项及证据留在本节记录。原音、成片和私有回执留在 `data/productions/chapter070/`。按[新设定入库](references/source-fidelity.md#新设定入库)整理本节新增设定并交接提交。跨节可用的工具和检查方法接入技能的对应阶段。各节症状、具体修法和复验结果补入[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)，优先续写同类条目。

## 按问题取用

`--risk` 可重复传入。单查制作方法用 `read-stage.ts --lesson <主题>`。例如，核持弓和扶门的手势用 `read-stage.ts --role hands-props`，按实音核动作入点用 `read-stage.ts --role timing`。全部职责见 `read-stage.ts --help`。

| 遇到的问题 | 参数示例 |
| --- | --- |
| 现有参考难以说明走位、跨层视线、地形变化或受力 | `plan --risk scene` |
| 多场景、同场多机位、复杂动作或多镜返修 | `storyboard --risk parallel`、`visuals --repair --risk parallel` |
| 情节交代清楚了，角色的行动、选择或反应没有留下印象 | `plan --risk highlight`、`storyboard --risk highlight` |
| 造型偏离指定参考，藏身处被拍成空巷，或跨节衣装、陈设与回忆接不上采用图 | `plan --risk continuity`、`storyboard --risk continuity` |
| 倒悬或翻身姿势别扭、连续几轮动作看不出换向、命中数量或落地位置接不上 | `storyboard --risk continuity --risk action`，返修加 `--repair` |
| 折断道具时只有物件在变，或局部返修后邻镜的人物动作僵硬、凭空消失 | `storyboard --repair --risk action --risk continuity` |
| 家具遮挡、持物、身体受限或高处扑击 | `storyboard --risk space`、`--risk props`、`--risk body`、`--risk fall` |
| 开扇等持物动作、人物反应或局部合成残影 | `visuals --risk action` |
| 火舌像在伸缩、焰根偏离瞳孔、遮挡穿帮，或火烟碎屑切回远景后难辨 | `visuals --risk effects` |
| 首镜或运镜近裁时发糊，难以分清原图细节与编码质量 | `visuals --repair --risk image-quality` |
| 上一句压住下一句的起音，或台词、字幕和动作在切点接不上 | `review --risk seams` |
| 片头逐字顿读、开场口播生硬，或接正文时像另起一段 | `voice`、`voice --repair` |
| 用户听出专名反复念错，需要定位每一处并复核补录 | `voice --repair`、`--lesson pronunciation` |
| 动作声单听清楚，加入旁白和配乐后听不见 | `sound`、`--lesson sound` |
| 封面悬念、题字配色、装饰数量或缩略图辨字有问题 | `covers --risk cover` |

常用主题有运镜与表情 `motion`、清晰度 `image-quality`、读音与停顿 `pronunciation`、动作声音 `sound` 和片尾 `outro`。案例及实测参数见[错题集](../../../docs/productions/chapter070/error-catalog.md)。

## 阶段交接

| 阶段 | 交给下一步的产物 |
| --- | --- |
| `plan` | 原著依据、角色高光、各场共用设计、采用参考及分镜分工。 |
| `storyboard` | 核过原著与设定的编号彩图、逐镜台词、镜内动作或运镜说明、转场和估时，标出高光镜号，附批准范围。 |
| `voice` / `alignment` | 采用音、实测逐字时序与双语字幕。 |
| `visuals` / `sound` | 按冻结时序制作的画面段、动效和混音。 |
| `render` / `review` | 可解码的成片和绑定该文件的验收记录。 |
| `covers` | 获批主标题、独立排版的两种封面和发布文案。 |
| `package` / `delivery` | 实际检查的素材 ZIP、成片和各自交付回执。发素材时归档末镜原图供下节续场。 |

## 规则与参考

- [阶段验收](references/quality-checklist.md)规定实看、试听与技术核验范围。[源文与分镜记录](references/source-fidelity.md)用来核原著依据和演出选择。
- 第29节的会场、桌图与人物连续性按 `space`、`props`、`body` 查。[第29节复盘](../../../docs/productions/chapter070/section29/retrospective.md) · [第29节原稿与成片复核](references/confirmed-cases.md#第29节原稿与成片复核) · [第29节发布素材与交付](references/confirmed-cases.md#第29节发布素材与交付)
- 第 37 节记录了会客厅座次、入场与递烟分工、尾摆和插入特写的返修。 [第 37 节复盘](../../../docs/productions/chapter070/section37/retrospective.md)
- 第 39 节记录了马厩换机位、天守阁跨镜材质、成片多音字补录和横梁封面的复验。 [第 39 节复盘](../../../docs/productions/chapter070/section39/retrospective.md)
- 第 40 节用前篇采用原画接回忆，用同一机位核客栈的座次与交接动作，并逐处复核「昴」的读音。 [第 40 节复盘](../../../docs/productions/chapter070/section40/retrospective.md)
- 第 41 节记录了续场参考能证明哪些衣装细节、多人倒地后怎样随推进出画，以及封面如何按角色选色。 [第 41 节复盘](../../../docs/productions/chapter070/section41/retrospective.md)
- 第 43 节根据听感反馈重录了品牌句和首段正文，并记录了句首专名补录、客栈连续性、提示说完才离场、红光扩散和完整素材包的复验。 [配音验收](references/quality-checklist.md#配音) · [第 43 节复盘](../../../docs/productions/chapter070/section43/retrospective.md)
- 第 45 节可对照倒悬连射、折箭三拍、远景眼火和混音中的动作声，也记录了「魂」字九尾的验图和 Gmail 报错后的附件核验。 [第 45 节《魂婚》复盘](../../../docs/productions/chapter070/section45/retrospective.md)
- 第 46 节记录了路伊发型为何反复改偏、少年右瞳火怎样从点燃接到掌后，以及配音换句和发布稿片尾方位分别漏在哪一步。 [第 46 节《幼稚的匹夫之勇》复盘](../../../docs/productions/chapter070/section46/retrospective.md)
- 第 47 节可对照同一街道上的人物进出、路伊变向时的残影、薄地皮变厚的切点，以及片头口播全文与连读节奏的复验。 [第 47 节《不会消失的■■》复盘](../../../docs/productions/chapter070/section47/retrospective.md)
- [制作脚本](references/production-pipeline.md)收录片头检查、对齐、渲染及局部返修命令。片头文本和读法以[片头合同](references/intro-contract.json)为准。镜头动效需要实现参考时查 video-shotcraft。
- [交付操作](references/delivery-and-publishing.md)管理打包、真实接收验证及回执。历史平台查[旧交付经验](references/delivery-history.md)。
- 第 38 节的会客厅多机位接续、烟管下放和接信、审稿图清晰度及发布素材用图可按 `scene`、`action`、`image-quality` 和本阶段验收查取。 [第 38 节复盘](../../../docs/productions/chapter070/section38/retrospective.md)
