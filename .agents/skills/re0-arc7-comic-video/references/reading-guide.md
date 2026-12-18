# 按需阅读指南

## 读取命令

在仓库根目录设置 `tools=.agents/skills/re0-arc7-comic-video/scripts`。下表参数接在 `npx tsx "$tools/read-stage.ts"` 后。

| 任务 | 参数与范围 |
| --- | --- |
| 选阶段 | 见 [SKILL.md](../SKILL.md)。`--help` 列入口，`plan --stats` 只列篇幅和章节。 |
| 同会话续做 | `storyboard --after plan` 跳过已读策划说明。多阶段用逗号分隔。统计篇幅、阅读岗位或专项说明均不算读过阶段。新会话或规则更新后重读。 |
| 返修 | 阶段或岗位加 `--repair`，读[变更影响](execution.md#变更影响)和对应修法。读过 `visuals --repair` 就填 `--after visuals+repair`。旧写法 `visuals,repair` 只跳过基础说明和通用返修规则。 |
| 岗位 | 如 `--role hands-props --risk hands`。含交接和本岗说明，不接 `--after`。`sound` 岗兼管配音与混音，需补录时看[有限语音返修](execution.md#有限语音返修)。 |
| 专项 | 可叠加多个 `--risk`。`--after` 会保留显式指定的专项，已读且未变的无需再加。单独读专项或 `--lesson` 时只可另加 `--stats`。 |
| 单渠道 | `delivery --channel wormhole` 或 `delivery --channel gmail`。切换渠道时重新指定，保留相应操作和共用收尾。 |

只改封面题字用 `covers --repair --risk cover`。只改片头或片尾题字且音轨和时序不变时，依次读取下面三段说明。

```bash
npx tsx "$tools/read-stage.ts" visuals --repair --risk titles
npx tsx "$tools/read-stage.ts" render --after visuals+repair
npx tsx "$tools/read-stage.ts" review --after visuals+repair,render
```

若同时改音轨或时序，先在受影响的阶段加 `--repair`，再读 `render --repair` 和 `review`。`--after` 按实际读过的阶段填写。

## 按问题打开专项

| 问题 | 入口 |
| --- | --- |
| 高差、跨层视线、追击路线或手势指向 | `plan` 或 `storyboard` 加 `--risk scene`。 |
| 回忆、换位、衣装、道具或场景接不上 | `plan` 或 `storyboard` 加 `--risk continuity`，按事件或道具回查此前采用图。 |
| 多人协作、角色高光 | 用 `--risk highlight` 选动作时刻。看不出谁替了谁，加 `--risk continuity`。分段或合稿用 `storyboard --risk parallel`，多镜动效返修用 `visuals --repair --risk parallel`。 |
| 家具遮挡、道具佩戴、身体受限、扑击、三指绷带 | `storyboard --risk` 后分别选 `space`、`props`、`body`、`fall`、`bandage`。 |
| 武器、人物造型画错，怀疑只引用了邻镜 | `storyboard --risk references` 按候选核[实际参考文件](source-fidelity.md#核对出图参考)。形制或持物侧另查 `--risk props`。 |
| 挥手别扭、抬手断袖、抓衣、换握、展臂、递物 | 只查手势和持物用 `--risk hands`。`--risk action` 已含这一节。同一抓点跨镜可启用[逐镜比对](source-fidelity.md#逐镜状态检查)。 |
| 肩扛、肢体比例、漏画、腾空、落脚、表情、渐显或抠图残边 | 分镜用 `storyboard --risk action`，动效返修用 `visuals --repair --risk action`。落稳后跳动查[局部比对](production-pipeline.md#落稳后的局部比对)。 |
| 点头带动背景或人物没动 | 固定机位首次查 `--risk locked`。终检在导出片上[复测动静两区](production-pipeline.md#固定机位的局部动作)，按峰值帧回看前后画格。 |
| 快速换姿、边缘缺损或回摆跳色 | `review --risk frames` 查[连续抽帧](production-pipeline.md#成片抽帧)。跟随裁框看肢体，固定裁框看补景。 |
| 吞没、烟火、碰撞、旋转或多层特效 | `visuals --risk effects` 查起点、遮挡、逐层变化和离画后的余迹。眼火先验单眼序列帧再看全景。 |
| 连续瞬移 | 预排落点用 `--risk action`，复核闪光、遮挡和比例用 `--risk effects`。单独读两项可用 `--lesson action`。 |
| 问答断档、旁白与切镜不合拍或叠化占去停顿 | 用 `--risk seams` 核台词和切镜。渲染前查[无字停顿](production-pipeline.md#无字停顿)，终检从成片复看接点。 |
| 转场沿用旧文或换设定后漏查旧图 | `storyboard --repair` 查验收要求。出图后给 [check-storyboard-sources.ts](source-fidelity.md#结构检查工具) 加 `--previous 上版.json`，对照本节两版。 |
| 断词、读音或片头连读 | `voice --repair`。只查补录方法用 `--lesson pronunciation`。有字尾时筛查[短语连读](production-pipeline.md#短语连读)。 |
| 画面提前、主体入画太晚或长镜停滞 | `alignment` 给切镜和同框反应分列触发字，`visuals` 核 `heldCuts`，查[动作首帧、前一帧和长镜头](production-pipeline.md#动作首帧与长镜头)。 |
| 运镜和清晰度 | `--lesson motion` 查运镜与表情，`--risk motion` 查单镜试渲，`--risk image-quality` 查实际裁区和放大倍数。 |
| 首尾题字、字幕遮挡或误换字标 | `visuals` 查[布局和原图](style-reference.md#运镜字幕与片头片尾)。核[图层](production-pipeline.md#片头片尾图层核对)时用 `visuals --repair --risk titles` 或 `render --risk titles`。 |
| 沙沙声、重击单薄或音轨偏移 | `sound` 查[分轨与复用](quality-checklist.md#音效选材与混音)，`--lesson sound` 查听审案例。区分[单个起声](production-pipeline.md#动作首帧与长镜头)和[整轨偏移](production-pipeline.md#小范围修复与验证)。 |
| 宣传海报、分镜高清大图或保留构图改姿势 | 独立绘制或返修均用 `--risk illustration`。转用已选原图走 `covers`，仅在还要绘制插画时加 `--risk illustration`。 |
| 封面或发布稿 | `covers --risk cover` 查标题、题字和双比例缩图。`package` 查 ZIP 内的四份定稿，复核发布文案和 PDF。 |
| 送审、补交或重传 | 先查[交付范围与取件](delivery-and-publishing.md#交付范围与取件)。分镜初审和重审用 `delivery --channel wormhole` 取当前待审稿。 |

`continuity`、`image-quality`、`effects` 的同名 `--risk` 和 `--lesson` 读取同一章节。阶段或岗位已有对应专项时，无须再读。

## 查具体步骤或前例

[状态与冻结](state-tool.md) · [脚本参数](production-pipeline.md) · [原著校对](source-fidelity.md) · [分阶段验收](quality-checklist.md) · [交付经验](delivery-history.md) · [历史偏好](history/preferences.md)

错题可按阶段和现象检索，也可按节号查。默认显示匹配摘要，完整案例加 `--full`。

```bash
npx tsx "$tools/search-errors.ts" --section review --query 画面提前
npx tsx "$tools/search-errors.ts" --query section52 --limit 20
```
