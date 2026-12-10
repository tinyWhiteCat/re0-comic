---
name: re0-arc7-comic-video
description: 制作或修订 Re:0 第七章帝国篇漫画解说视频。按原著和项目设定制作分镜，经确认后完成配音、字幕、成片、封面及交付。按当前阶段和遇到的问题读取对应规则。
---

# Re:0 第七章漫画解说视频

以用户本轮范围为准，遵守仓库 [AGENTS.md](../../../AGENTS.md)，中文用 [humanizer-zh](../humanizer-zh/SKILL.md) 润色。采用版本和批准以本节记录为准，参数与发布格式见[默认规格](references/production-defaults.md)。

## 执行入口

1. 首次运行或换环境先执行 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-env.ts` 核对 Node、FFmpeg 滤镜与字幕字体匹配。读本节 `production-state.json` 及适用的 `current-storyboard.json`、`current-video.json`、`current-materials.json`；缺指针时沿清单或回执追溯，新节按需初始化。[状态工具](references/state-tool.md) · [制作工具与脚本](references/production-pipeline.md)
2. 策划时通读目标原著和必要前文，按 `source/novel/chapter070/` 定节号。实看当期[设定集](../../../data/source-webp/chapter07/settings/README.md)及续场采用图，为同场镜头先定共用[场景设计](references/execution.md#场景设计)，再按场景派工，把版本、镜号和取景约束记入[任务摘要](templates/episode-brief.md)。
3. 每阶段开工运行 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/read-stage.ts <阶段>`。同一会话连续推进时传 `--after <已读阶段>` 跳过重复章节；返修加 `--repair`，按风险加 `--risk`，用 `--stats` 看载入体积。
   完整制作按[阶段分工表](references/agent-work.md#按阶段派工)启用子 Agent。子 Agent 用 `read-stage.ts --role <职责> [--risk <主题>] [--repair]` 只取本岗说明、本岗规格与对应风险，主 Agent 交接采用版本、相关实图或实音、镜号和接点。成片与封面交独立复核看实际导出。
4. 正式配音前取得当前完整分镜的明确确认。复用同版同范围批准，实质改动重审受影响部分。已有阶段先 `check`，需要制作时 `run`，验收后 `freeze`。[阶段依赖](references/execution.md#阶段依赖) · [变更影响](references/execution.md#变更影响)
5. 采用文件、变化范围、阻塞项及证据留在本节记录；原音、成片和私有回执留在 `data/productions/chapter070/`。按[新设定入库](references/source-fidelity.md#新设定入库)整理新增设定并交接提交。确定性检查优先接入脚本；症状、修法与复验补入[错题集](../../../docs/productions/chapter070/error-catalog.md#如何持续更新)，查阅历史错题时用 `search-errors.ts` 按阶段和关键词过滤，避免整篇读入 89 KB 全文。

## 按问题取用

`--risk` 可重复传入；单查方法用 `read-stage.ts --lesson <主题>`；查历史同类案例用 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/search-errors.ts --section <阶段> --query <关键词>`。

| 遇到的问题 | 参数示例 |
| --- | --- |
| 现有参考难以说明走位、跨层视线、地形变化或受力 | `plan --risk scene` |
| 多场景、同场多机位、复杂动作或多镜返修 | `storyboard --risk parallel`、`visuals --repair --risk parallel` |
| 情节交代清楚了，角色的行动、选择或反应没有留下印象 | `plan --risk highlight`、`storyboard --risk highlight` |
| 造型偏离指定参考，藏身处被拍成空巷，或跨节衣装、陈设与回忆接不上采用图 | `plan --risk continuity`、`storyboard --risk continuity` |
| 倒悬或翻身姿势别扭、连续动作看不出换向、命中数量或落地位置接不上 | `storyboard --risk continuity --risk action`，返修加 `--repair` |
| 折断道具时只有物件在变，或局部返修后邻镜人物僵硬、凭空消失 | `storyboard --repair --risk action --risk continuity` |
| 家具遮挡、持物、身体受限、高处扑击或帝国初期昴左手软绷带 | `storyboard --risk space`、`--risk props`、`--risk body`、`--risk fall`、`--risk bandage` |
| 开扇等持物动作、人物反应或局部合成残影 | `visuals --risk action` |
| 火舌像在伸缩、焰根偏离瞳孔、遮挡穿帮，或火烟碎屑切回远景后难辨 | `visuals --risk effects` |
| 首镜或运镜近裁时发糊，难以分清原图细节与编码质量 | `visuals --repair --risk image-quality` |
| 上一句压住下一句起音，或台词、字幕和动作在切点接不上 | `review --risk seams` |
| 片头逐字顿读、开场口播生硬、接正文断气，或专名反复错读需补录 | `voice --repair`、`--lesson pronunciation` |
| 动作声的材质不对、听成两次触地，或加入旁白和配乐后听不清 | `sound`、`--lesson sound` |
| 配乐换了几段，听起来还是单调 | `sound` |
| 封面悬念、题字配色、装饰数量或缩略图辨字有问题 | `covers --risk cover` |

## 阶段交接

| 阶段 | 交给下一步的产物与脚本门禁 |
| --- | --- |
| `plan` | 原著依据、角色高光、各场共用设计、采用参考及分镜分工。 |
| `storyboard` | 通过 `check-storyboard-sources.ts` 的编号彩图、逐镜台词、镜内动作或运镜说明、转场和估时，标出高光镜号，附批准范围。 |
| `voice` / `alignment` | 通过 `scripts/check-re0-intro.ts --check-body` 的采用音、实测逐字时序与双语字幕。 |
| `visuals` / `sound` | 按冻结时序制作的画面段（可先用 `render-motion-preview.ts` 试渲）、动效、声音分轨和混音。 |
| `render` / `review` | 通过 `check-caption-layout.ts`、可完整解码并用 `extract-review-frames.ts` 抽帧实看的成片与验收记录。 |
| `covers` | 获批主标题、独立排版的 4:3 与 16:9 封面和 B 站发布文案。 |
| `package` / `delivery` | 通过 `check-release-package.ts --strict-bilibili` 的素材 ZIP、成片、交付回执及归档末镜原图。 |

## 规则与参考索引

- [阶段验收](references/quality-checklist.md)：规定各阶段实看、试听与技术核验项；[源文与分镜记录](references/source-fidelity.md)：核原著依据与演出边界。
- [制作脚本](references/production-pipeline.md)：收录环境预检、片头与声线检查、运镜试渲、抽帧及增量返修命令；片头读法以[片头合同](references/intro-contract.json)为准。
- [交付操作](references/delivery-and-publishing.md)：管理发布包核验、Wormhole 匿名回验、Gmail 回执及末镜归档；旧平台排错查[旧交付经验](references/delivery-history.md)，历史特例查[历史偏好说明](references/history/preferences.md)。
- 单节典型复盘按需直查 `docs/productions/chapter070/section{29,37,38,39,40,41,43,45,46,47,48}/retrospective.md` 或运行 `search-errors.ts` 定位。
