# 按需阅读指南

## 读取命令

在仓库根目录设置 `tools=.agents/skills/re0-arc7-comic-video/scripts`。下表参数接在 `npx tsx "$tools/read-stage.ts"` 后。

| 任务 | 参数与范围 |
| --- | --- |
| 选阶段 | 见 [SKILL.md](../SKILL.md)。`--help` 列入口，`plan --stats` 只看篇幅和章节。 |
| 续做 | `storyboard --after plan` 跳过同会话已读的策划说明。多阶段用逗号分隔。只看统计、岗位、专项或心得不算读过阶段。新会话或规则更新后重读。 |
| 返修 | 当前阶段或岗位加 `--repair`。后续阶段用 `--after visuals+repair` 跳过已读的 `visuals --repair`。写成 `--after visuals,repair` 只跳过基础说明和[通用返修规则](execution.md#变更影响)。 |
| 岗位 | `--role hands-props --risk hands` 读交接、本岗和手势说明。岗位不接 `--after`。`sound` 阶段管[配乐、音效生成](execution.md#声音时间线)与混音，`--role sound` 还管配音，已含读音和补录上限。裁接见下表。 |
| 专项 | 阶段或岗位可加多个 `--risk`。`--after` 保留显式指定的专项。单独读一个或多个 `--risk` 或一个 `--lesson` 时，只能另加 `--stats`。 |
| 单渠道 | `delivery --channel wormhole` 或 `delivery --channel gmail`。`--after delivery` 只跳过共用规格与取件说明。换渠道时重新指定，核相应操作和回执。 |

只改片头或片尾题字且音轨和时序不变时，依次读取下面三段说明。

```bash
npx tsx "$tools/read-stage.ts" visuals --repair --risk titles
npx tsx "$tools/read-stage.ts" render --after visuals+repair
npx tsx "$tools/read-stage.ts" review --after visuals+repair,render
```

若同时改音轨或时序，先在受影响的阶段加 `--repair`，再读 `render --repair` 和 `review`。`--after` 按实际读过的阶段填写。

## 按问题打开专项

按实际问题选专项。父项已含子项时只读一次，先后顺序不限。

| 问题 | 入口 |
| --- | --- |
| 阵形、射向、城内外 | `plan --risk scene` 试[战场草图](source-fidelity.md#战场草图)，`storyboard` 用 `visibleAt` 和 `--previous` 查必见主体与回切旧图。 |
| 高差、跨层视线、路线与指向 | `plan` 或 `storyboard` 加 `--risk scene`。场景岗读 `--role continuity --risk scene`。 |
| 轮回、回忆、换位、造型、道具或场景接不上 | `plan` 或 `storyboard` 加 `--risk continuity`，按场次、事件或道具查此前采用图。 |
| 口播、设定图或转场改动 | `storyboard --repair`。有上版时用 [check-storyboard-sources.ts](source-fidelity.md#结构检查工具) 加 `--previous 上版.json`，只改词也要比版。 |
| 角色高光、多次发力、多人协作 | `--risk highlight` 定三拍高光（蓄势→极点破局→余波留白），由 `check-storyboard-sources.ts --strict-craft` 核结构。分段或合稿用 `storyboard --risk parallel`，多镜动效返修用 `visuals --repair --risk parallel`。 |
| 家具遮挡、道具佩戴、身体受限、高处扑击、三指绷带 | 按问题给 `storyboard` 加 `--risk space`、`--risk props`、`--risk body`、`--risk fall` 或 `--risk bandage`。 |
| 人物跨镜变样、补画或局部漏查 | `--risk cast` 用[出场表](production-lessons.md#按角色核出场图)核实际用图，成片换图加 `--manifest`。`--risk continuity` 已含此项。 |
| 怀疑漏用设定图或混入过期衣装 | `storyboard --risk references` 核[出图参考](source-fidelity.md#核对出图参考)，脚本至少指定一张 `--require`，可另加 `--forbid`。只有禁用图时直接核请求。 |
| 手势、左右手、抛接、换握、断袖或手剑脱节 | `--risk hands`，单镜手性与 1:1 裁切用 `check-hand-poses.ts`。跨镜握点用[逐镜比对](source-fidelity.md#逐镜状态检查)，刚性握持查[握剑轨迹](production-pipeline.md#握剑轨迹)。只改形制先对照姿势图。上版已用 `expectedValue` 固定握法时，可加 `--previous 采用版.json --preserve 握法`。 |
| 连击、肩扛、腾空、落脚、俯卧、局部比例、缺画、面具下的视线、开门或抠图残边 | `--risk action` 已含 `hands` 和 `face`。整片动效配额与反偷懒查 `check-motion-budget.ts`，落稳后跳动查[局部比对](production-pipeline.md#落稳后的局部比对)。 |
| 转眼、双层眼皮、点头或头发边缘粘连 | `--risk face` 查眼神与头颈。微动作加 `--risk frames` 查连续帧。 |
| 固定机位的背景晃动、邻人跟动、忽糊忽清、发梢跳帧或人物冻结 | 分层试做时用 `--risk locked` 查[地标、纹理和动作区](production-pipeline.md#固定机位的局部动作)，终检在导出片复测。 |
| 角色串声、漏配、同人换声 | `voice` 先按[出场年龄与说话人](production-pipeline.md#fish-分角色配音)填 `speakerChecks`，按[开工表核实录音](production-pipeline.md#核对开工音色表与实录)，首批听长句、短答和对手接话。返修读 `voice --repair`。 |
| 换声后字幕还用旧时点 | `alignment` 先核采用音，按[字幕时间线](production-pipeline.md#双语字幕与时间线)查差异。 |
| 上一镜提前抬手、停顿没等完就动 | `--risk timing` 分查[跨镜起手与接触](production-pipeline.md#跨镜起手与接触)。 |
| 斜分屏漏边 | `visuals --risk motion` 查[显影边界](production-pipeline.md#单镜运镜试渲)。 |
| 片尾重复回切 | `visuals` [试剪两版](quality-checklist.md#对照时间线试渲)，`review` [连看定剪](quality-checklist.md#交片前连看)。 |
| 快速换姿、边缘缺损或回摆跳色 | `review --risk frames` 查[连续抽帧](production-pipeline.md#成片抽帧)，拼图另存后用 `--verify` 核原帧。 |
| 黑影、街面掀起、星光、眼火、喷焰、蔓延、碰撞、旋转 | `visuals --risk effects`。连续瞬移先用 `action` 排落点，再用 `effects` 查闪光和遮挡。`--lesson action` 合读两项和动作间隔。 |
| 台词费解、指代不清、玩笑或追问接不上 | [只读台词](#只读台词)。`--role dialogue --risk seams` 只加改稿示例，单独读 `--risk seams` 还含画面切点。`plan` 核问答和[重复台词的缘由](source-fidelity.md#本节只建立一次的资料)。 |
| 转场突兀、反应过早 | `storyboard --risk seams` 核反应和视线，区分缺词、缺画和切点不准。 |
| 断词、读音或片头连读 | 配音返修读 `voice --repair`，只查补录或裁接读 `--lesson pronunciation`，两者含同一套修法。有字尾时筛查[短语连读](production-pipeline.md#短语连读)。 |
| 发布稿把起音写成口播时长 | `package` 导出前用 [check-speech-timing.ts](delivery-and-publishing.md#打包) 查单字、起音与实测收音。 |
| 补录后核对时码 | 有实测起止的等长补录，用 `alignment --risk retakes` 或 `package --risk retakes` 核[替换端点](production-pipeline.md#补录后的口播时码)。其余按采用音重新对齐。 |
| 抛接像慢动作、离手错拍 | `alignment` 查[动作间隔](production-pipeline.md#动作首帧与长镜头)，`review --risk frames` 查离手到落点的连续帧。 |
| 画面提前、主体晚到、长镜停滞 | `alignment` 分列触发字，`visuals` 核 `heldCuts` 和[动作首帧](production-pipeline.md#动作首帧与长镜头)。叠化占去停顿时查[无字停顿](production-pipeline.md#无字停顿)。 |
| 成片时码反馈 | 先用 `--risk frames` 按[反馈版取帧](production-pipeline.md#成片抽帧)，换版用稳定镜号找范围。接话问题加 `--risk seams`。 |
| 运镜与表情 | `--lesson motion` 查表情和机位，`--risk motion` 查试渲与[隔帧停跳](production-pipeline.md#平移时的隔帧停跳)。 |
| 试裁、送审或成片发糊 | `--risk image-quality` 随阶段选取。`plan` 只读单幅试裁，`storyboard` 和 `--role boards` 另含全稿验收。已读试裁时直接补读[分镜原图验收](production-lessons.md#分镜原图验收)。成片或单独读取还含切镜表和运镜。 |
| 首尾题字或字幕遮挡 | `visuals` 查[布局和原图](style-reference.md#运镜字幕与片头片尾)，`--risk titles` 核[实际图层](production-pipeline.md#片头片尾图层核对)。 |
| 配乐太轻、空了很久 | `sound` 核配乐覆盖。另读 `--lesson sound` 查低电平区间。 |
| 耳鸣拖到下一镜、沙沙声、重击单薄或音轨偏移 | `sound` 查[分轨与复用](quality-checklist.md#音效选材与混音)。随切镜收声用 `stopBeforeVisualId`。区分[单个起声](production-pipeline.md#动作首帧与长镜头)和[抽窗对时](production-pipeline.md#小范围修复与验证)。`--lesson sound` 查 [measure-audio-window.ts](production-lessons.md#环境声与关键动作的瞬态) 同窗比对和听审案例。 |
| 独立海报、分镜高清插画或改姿势 | `--risk illustration`。已选原图换画幅、排普通题字用 `covers`。 |
| 封面与发布稿 | `covers` 先定[素材范围](production-defaults.md#当前默认规格)。标题未定才[提文字方案](quality-checklist.md#封面与简介)。新做特殊题字用 `covers --risk cover`，修改已有题字用 `covers --repair --risk cover`。只要封面图时跳过文案和打包。整包用 `package` 核 ZIP 内四份定稿。 |
| 送审、补交、附件超限或报错 | 按[交付范围](delivery-and-publishing.md#交付范围与取件)选渠道。分镜送审用 `delivery --channel wormhole` 取待审稿。上传或下载异常时单独读 `--risk transfer`。 |

单独查 `continuity`、`image-quality`、`effects` 时，`--risk` 与同名 `--lesson` 选一个即可。

## 只读台词

在仓库根目录运行，替换分镜路径和镜号。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-narration.ts" 分镜.json
npx tsx "$tools/read-narration.ts" 分镜.json --lint
npx tsx "$tools/read-narration.ts" 分镜.json --shot 09
npx tsx "$tools/read-narration.ts" 分镜.json --from 12 --to 14
```

- **首读** 从头读。只给试读者台词，不提示问题在哪一镜。请他指出第一处需要回读的原句，说说自己听成了什么意思。独自改稿时，在转折处停下复述，并用 `--lint` 排查电报四连句号、翻译腔套话、看图报站位和连续无角色原话的长段。
- **复读** `--shot` 带上前后各一段口播。跨镜铺垫用 `--from` 和 `--to` 读到追问处就停，包含两端。不指定起点就从头读，不指定终点就读到末尾。两种选法分开用，镜号须完整且有口播。
- **输出** 按播放顺序列出 `narration`（旧稿读 `page.voice`），含有词子镜和收尾画面，跳过无词镜。只输出文本，不合成语音。读后再[核原著与结构](source-fidelity.md#两次检查各有范围)。报告只能提示复查位置，换场和无问号的转述也要听。

## 查具体步骤或前例

[状态与冻结](state-tool.md) · [脚本参数](production-pipeline.md) · [原著校对](source-fidelity.md) · [分阶段验收](quality-checklist.md) · [交付经验](delivery-history.md) · [历史偏好](history/preferences.md)

错题可按阶段和现象检索，也可按节号查。默认显示匹配摘要，完整案例加 `--full`。

```bash
npx tsx "$tools/search-errors.ts" --section review --query 画面提前
npx tsx "$tools/search-errors.ts" --query section52 --limit 20
```
