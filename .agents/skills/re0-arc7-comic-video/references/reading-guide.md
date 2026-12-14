# 按需阅读指南

## 读取命令

在仓库根目录运行。表中的参数接在 `npx tsx "$tools/read-stage.ts"` 后。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/read-stage.ts" storyboard --after plan
```

| 任务 | 参数与范围 |
| --- | --- |
| 读取阶段 | 从 [SKILL.md](../SKILL.md) 选阶段。`--help` 列入口，`plan --stats` 只列篇幅和章节。 |
| 同会话续做 | `--after plan,storyboard` 略过已读阶段的共用说明。只看统计、岗位或专项时不算读过该阶段。新会话或规则更新后重读。 |
| 返修 | 阶段或岗位加 `--repair`，读取[通用复验要求](execution.md#变更影响)和本阶段或岗位的返修方法。 |
| 子 Agent 接手 | `--role hands-props --risk action`。读取本岗、交接要求和指定专项，可加 `--repair`，不接 `--after`。`sound` 岗负责配音和混音，补录另读 `--lesson pronunciation`。 |
| 补读专项 | 多项用 `--risk action --risk effects`，可单独运行或跟在阶段、岗位后。`--after` 保留指定专项。`--lesson` 单独运行。 |
| 只办一个渠道 | `delivery --channel wormhole` 或 `delivery --channel gmail`。切换渠道时重新指定，始终保留该渠道操作和共用收尾。 |

读过 `visuals --repair` 后，在 `--after` 中写 `visuals+repair`，跳过该阶段的基础说明和返修方法。旧写法 `visuals,repair` 只跳过基础说明和通用返修规则。

例如只改题字，重渲和复核沿用已读的画面返修方法。

```bash
npx tsx "$tools/read-stage.ts" visuals --repair --risk titles
npx tsx "$tools/read-stage.ts" render --after visuals+repair
npx tsx "$tools/read-stage.ts" review --after visuals+repair,render
```

若还改了音轨或时序，第二步用 `render --repair --after visuals+repair` 补读声音与时序返修，第三步用 `review --after visuals+repair,render+repair`。

## 按问题打开专项

| 问题 | 入口 |
| --- | --- |
| 高差、跨层视线、追击路线或手势指向 | `plan` 或 `storyboard` 加 `--risk scene`。 |
| 画外位置、衣装、道具尺度、门内视野或损毁范围不一致 | `storyboard --risk continuity`，可做[逐镜状态检查](source-fidelity.md#逐镜状态检查)。 |
| 角色高光、分段协作 | 高光用 `--risk highlight`，分段、合稿或返修影响连续动作时用 `--risk parallel`。 |
| 家具遮挡、持物、身体受限、扑击、三指绷带 | `storyboard --risk` 后分别选 `space`、`props`、`body`、`fall`、`bandage`。 |
| 肢体缺失、翼根错位、翻身、持物、腾空、落脚、表情或逐渐显形 | 分镜用 `storyboard --risk action`，动效返修用 `visuals --repair --risk action`。落稳后跳动查[局部比对](production-pipeline.md#落稳后的局部比对)。 |
| 抠图残边、侧脸缺损或跳跃僵硬 | 动效用 `--risk action` 查姿势和遮罩。终检读 `review --risk frames`，将[连续区间和裁框](production-pipeline.md#成片抽帧)写入抽帧请求 JSON。 |
| 吞没、烟火、群像眼火、碰撞或碎屑 | `visuals --risk effects` 查起点、遮挡、停止位置和远景余迹。眼火先验单眼序列帧再看全景。 |
| 连续瞬移 | 预排落点用 `--risk action`，查闪光、遮挡和比例用 `--risk effects`。要同时查看两项时可单读 `--lesson action`。 |
| 问答断档、声画错位或叠化占去停顿 | `storyboard --risk seams` 核台词，渲染前查[无字停顿](production-pipeline.md#无字停顿)，`review --risk seams` 查成片接点。 |
| 转场还在写旧画面 | `storyboard --repair`，用 [--previous 对照分镜](source-fidelity.md#结构检查工具)。 |
| 断词、读音或片头连读 | `voice --repair`。只查补录方法用 `--lesson pronunciation`。有字尾时筛查[短语连读](production-pipeline.md#短语连读)。 |
| 画面提前、主体入画太晚或长镜停滞 | `alignment` 定触发字，`visuals` 查[动作首帧、前一帧和长镜头](production-pipeline.md#动作首帧与长镜头)。 |
| 运镜和清晰度 | `--lesson motion` 查运镜与表情，`--risk motion` 查单镜试渲，`--risk image-quality` 查实际裁区和放大倍数。 |
| 首尾题字、字幕遮挡或误换字标 | `visuals` 查[布局和原图](style-reference.md#运镜字幕与片头片尾)。核[图层](production-pipeline.md#片头片尾图层核对)时用 `visuals --repair --risk titles` 或 `render --risk titles`。 |
| 配乐重复、底噪、拟音或整轨偏移 | `sound` 查分轨，返修加 `--repair`。拟音用[动作检查](production-pipeline.md#动作首帧与长镜头)的 `--list-reuse` 查复用、`--sound-plan` 查起声，细节见 `--lesson sound`。整轨查[音轨对时](production-pipeline.md#小范围修复与验证)。 |
| 封面或发布稿 | `covers --risk cover` 查标题、题字和双比例缩图。`package` 查 ZIP 内 PDF 的跨页、转场与首尾说明，再核发布文案。 |
| 送审、补交或重传 | 先查[交付范围与取件](delivery-and-publishing.md#交付范围与取件)。分镜初审和重审用 `delivery --channel wormhole` 取当前待审稿。 |

`continuity`、`image-quality`、`effects` 的同名 `--risk` 和 `--lesson` 读取同一章节。阶段或岗位已有对应专项时，无须再读。

## 查具体步骤或前例

[状态与冻结](state-tool.md) · [脚本参数](production-pipeline.md) · [原著校对](source-fidelity.md) · [分阶段验收](quality-checklist.md) · [交付经验](delivery-history.md) · [历史偏好](history/preferences.md)

错题可按阶段和现象检索，也可按节号查。默认显示匹配摘要，完整案例加 `--full`。

```bash
npx tsx "$tools/search-errors.ts" --section review --query 画面提前
npx tsx "$tools/search-errors.ts" --query section52 --limit 20
```
