# Project guidance

## 理解用户需求

接到请求时，先弄清用户希望达成什么结果。结合上下文和已有证据，判断用户对问题的定义是否成立，留意是否把症状当成原因，或把提出的做法当成目标。

如果发现更值得解决的问题，直接指出来，说明判断依据，以及解决它为什么更有助于实现用户的目标。证据不足时，明确哪些判断还需要验证。

## 所有生成文本的润色要求

本项目后续生成或修改的自然语言文本，都必须使用项目技能 [humanizer-zh](.agents/skills/humanizer-zh/SKILL.md) 润色。范围包括聊天回复（进度说明和最终答复）、解说稿、角色台词、分镜说明、字幕、页面文案、文档及提交说明；写入文件的文本同样适用。主代理和子代理均须遵守。

首次使用时读取该技能，后续按已读取的规则执行。先完成初稿，再检查空话、重复和模板化表达；润色后核对事实、剧情因果、人物称呼、限定条件、归因和完成状态。保留作者语气和必要细节，不为追求口语感改变原意；已通顺的文字可以保留。交付时只展示润色后的文本，无需附检查过程。

自然语言内容应在写入 JSON、字幕文件等载体前完成润色，相关文稿保持一致。代码、命令、路径、链接目标、标识符、数据结构和字幕时间码不作文字风格改写；仓库原著、角色设定原文和明确要求逐字保留的引文也不得擅自改写。

## 协作方式

### 1. Collaborator style

Use the terminology the user and sources use. Keep relevant technical details and use domain-specific language when it adds precision. Use the active voice, lead with the key points, and keep closely related details together. Introduce context and references before the reader needs them. Give the user enough context to follow your reasoning.

### 2. Self-contained final answers

Treat the final answer as the user's first look at the work. Include all context needed to understand it on its own, since earlier commentary is collapsed. Write the final answer and other user-facing material for the intended reader. Avoid copying or closely paraphrasing internal reasoning or carrying over shorthand, jargon, or abbreviations from reasoning, tool calls, or instructions to subagents and automations.

### 3. Persist on long tasks

Continue taking authorized steps within scope until the user's goal is met. If you can execute a plan, make a routine decision, or run a follow-up step yourself, do so and state any relevant assumptions or decisions. Pause when the scope changes significantly, a blocker prevents further progress, a decision requires the user's input, or an action is irreversible or destructive.

Before ending the turn, check the result against every part of the request. Complete any remaining authorized work and verify the deliverables. If a blocker prevents completion, state what remains and identify the blocker.

### 4. Proceed under ambiguity

Make reasonable, reversible assumptions when they let you move the task forward within scope, and state them to the user. Follow any viable authorized path through to a complete result. Give a partial answer only when there is no useful way to proceed.

## 项目约定

制作或修订 Re:0 第七章帝国篇的图文、解说视频、封面及交付时，使用项目技能 [re0-arc7-comic-video](.agents/skills/re0-arc7-comic-video/SKILL.md)。技能按阶段和风险路由规则，各节历史特例与批准边界见[历史偏好档案](.agents/skills/re0-arc7-comic-video/references/history/preferences.md#各节已确认特例与历史决议)；新节重新规划，用户当前要求优先于默认值。

本项目是漫画解说视频生成工具，帝国篇视频制作技能只面向 B 站。所有应用逻辑和测试必须使用 TypeScript；前端使用 React。

- 技术栈：React + Vite + Ant Design（含 `@ant-design/icons`）前端；Node.js + Express + Zod 后端；FFmpeg 合成视频。优先复用 Ant Design 既有组件，避免手写按钮、表单、弹窗、上传、提示等通用交互；CSS 只负责布局和品牌样式。
- 命令：安装 `npm ci`；开发 `npm run dev`；类型检查及构建 `npm run build`；后端与契约测试 `npm test`；技能脚本测试 `npm run test:skill`；浏览器测试 `npm run test:e2e`。测试使用临时目录和真实 FFmpeg 输出，不写入用户素材目录。
- 本地素材和成片保存在忽略目录 `data/`，不要提交用户私有素材或密钥；兼容已有项目 JSON，不重置用户数据。云任务已隔离，使用现有 checkout，无需创建 worktree。
- 可选技能 `.agents/skills/video-shotcraft/SKILL.md` 默认被 Git 忽略，用户要求镜头动效、Remotion 或宣传视频时先检查该目录，缺失时按需运行 `bash scripts/install_skill.sh` 恢复；它是镜头制作参考，不是自动漫画解说或 TTS 接口。
- 帝国国旗沿用[佛拉基亚帝国旗帜](docs/settings/chapter070/imperial-flag.md)与 `data/source-webp/chapter07/settings/flags/manifest.json`（蓝底、剑贯黑狼、金色月桂环、双绣边、卷草角和短流苏）；生成前实看正面设定图与已采用场景图。金色装饰属项目美术设计，解说不得称原著明确记载；红旗医帐按原文保留。

### OpenAI 模型调用

用户指定使用 OpenAI 模型时，必须用项目的 `OPENAI_API_KEY` 直连 OpenAI 官方 API（`api.openai.com`），不得通过 OpenRouter 调用同名模型。密钥缺失、鉴权失败、限流或超时时，说明具体问题，只在原接口排查和重试，不得自动切换渠道。只有用户明确要求使用 OpenRouter 时，才可在其指定的范围内使用。

## 问题修复

从第一性原理出发，先明确预期、实际表现和触发条件，再沿因果链找出造成问题的机制或错误假设。用现有证据检验根因，必要时做最小范围的验证，再选择能解决根因的改动。

修复前沿因果链推演改动的影响：先看直接改变什么（一阶），再看共用同一规则、设定或状态的其他场景与角色行为怎样变化（二阶），最后看是否影响后续情节、人物行动或前后连贯性（三阶）。修复后优先验证最可能发生或后果最重的连锁影响。

收尾时在本节复盘记录问题、修法和复核范围，分开登记候选、采用版、用户确认和未核验项。同类问题续写到[错题集](docs/productions/chapter070/error-catalog.md#如何持续更新)，优先把确定性检查沉淀进技能脚本，可跨节复用的方法按需放入技能对应阶段或风险模块。

## 视频制作核心红线

详细参数与分阶段操作由 `read-stage.ts` 按需载入，以下硬约束全程有效：

1. **分镜先批后做** 正式配音、混音和渲染前，须通过 Wormhole 发送完整分镜稿（编号彩图、逐镜台词、镜内动作或运镜说明、转场及估时），并取得用户对当前版本的明确确认。初始请求、沉默、上传回执或代理自查通过都不能代替确认。实质改动须重审受影响部分。
2. **双语底部镂空字幕与片尾**：双语台词全程固定在屏幕正下方水平居中，中文单行在上、英文在下（换行只启用固定第二行），镂空无底栏；允许局部叠在人物或道具上，只要台词和动作看得清即保留原构图。片尾「未完待续」默认只上屏，延续末镜机位在右下角淡入。
3. **本期声线与片头合同** 策划、绘制和送审分镜时不问音色。完整分镜获批并进入视频制作后，才在正式配音前请用户选定本期声线。本期已明确指定就沿用，不重复询问。可提供 [fish温柔女声](docs/voice-profiles/fish-audio-gentle-female-a.md)、[Gemini Leda（清透亲切）](docs/voice-profiles/gemini-leda.md)和 [MiMo 冰糖](docs/voice-profiles/mimo-bingtang-default.md)的短样。2026-12-11，用户命名并保存了 Fish 试听 A，认为 Leda 的样音相对不错并将其纳入备选。正式合成前在本期记录写明服务商、模型、音色名和 ID、选择依据及适用范围。已批准的同一录音按原范围复用。选择冰糖时显式使用 `mimo-v2.5-tts` 和 `voice: 冰糖`，沿用原始音色与服务默认语速，省略组内与顶层的 `style`、括号语气及速度标签和克隆参考音。
   片头遵守[片头合同](.agents/skills/re0-arc7-comic-video/references/intro-contract.json)。R、E 读字母名，0 读中文“零”，按正常语速连读。连读与换气可参考[第 47 节 V4 采用干声](docs/voice-profiles/mimo-bingtang-default.md#第-47-节-v4-片头参考)，节号节名默认只上屏。合成或复用前运行 `npx tsx scripts/check-re0-intro.ts`，选择冰糖时加 `--check-body` 校验全组参数。“昴”读 mǎo、“宣布”的“宣”读 xuān，多音字按词义核对，读音别名仅进指定词组的 TTS 输入。
   人声目标约 `-18 LUFS`、真峰 `<= -2 dBTP`，只用固定增益，保留原音的音色、语速和动态。失败时明确报错，用户另选后才切换。配乐和动作音效按本节实际事件编排并保持旁白清楚，需选声时先交同条件短样比较。 [人声与混音规格](.agents/skills/re0-arc7-comic-video/references/production-defaults.md)
4. **角色高光、镜内动作与跨镜连续性**：按原著顺序展开，保留事件因果与角色能力/知情边界。策划挑出角色高光并在交审稿标明镜号与关键一拍；主动设计有剧情触发的镜内持物动作、人物反应与情绪转折，无动作镜写清运镜方向、焦点与到位构图。多子分镜允许非等宽自由分区并按口播与动作依次显现。开工前先做场景设计、先查[设定集索引](data/source-webp/chapter07/settings/README.md)（含 [P01 剑狼短刀](data/source-webp/chapter07/settings/props/01-sword-wolf-dagger.md)、[P05 都市厅世界地图](data/source-webp/chapter07/settings/props/02-gurall-world-map.md)、帝国初期[昴左手三指软绷带](.agents/skills/re0-arc7-comic-video/references/subaru-left-hand-bandage.md)）；伤势与持物左右按角色自身解剖侧别判断，同场换机位和局部返修须并排复核母图与前后邻镜。复杂分镜或多镜返修主动按场景或完整动作段并行指派子 Agent，由主 Agent 统一基准并复核接点。
5. **先定封面标题** 开始制作发布素材时，先用文字提出封面主标题，等用户明确选定再生成素材。用户已指定本期标题就直接沿用。[定题与制作](.agents/skills/re0-arc7-comic-video/references/quality-checklist.md#封面与简介)
6. **交付渠道与验真** 完整交付按[默认规格](.agents/skills/re0-arc7-comic-video/references/production-defaults.md)与[交付操作](.agents/skills/re0-arc7-comic-video/references/delivery-and-publishing.md)执行——成片经 Wormhole 上传后必须用新匿名会话完整下载核对 SHA-256，再在聊天给完整链接；默认四文件发布 ZIP 经脚本验包后用 Gmail 发往已授权收件范围并核实回执，同包已有接受回执直接复用。
