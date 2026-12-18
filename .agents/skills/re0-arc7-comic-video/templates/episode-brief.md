# 本节任务摘要

摘要保存在本节制作目录。先写接手位置，其余按需选填。未查项标「待核」。逐镜内容、参数、哈希与[验收结果](../references/quality-checklist.md)只引记录路径和条目。

## 本轮接手位置

换阶段、换版或中断时更新三行。

- **任务** 节号、标题、目标、交付范围及用户覆盖默认要求的原话。
- **进度** 已核到的镜号或语音组、`current-*` 指针、批准版本与范围、[状态文件](../references/state-tool.md)和检查记录。尚无采用版时写候选路径和待确认项。
- **下一步** 负责人、输入、待接镜头、阻塞项和换版后须复验的范围。

## 任务与版本

- **外部模型** 用户指定的型号和用途、[实际调用记录](../references/execution.md#外部模型与成片来源)、本地制作部分与复用版本。
- **原著与设定** 原著和当期设定路径、`visualDesign.settingsRevision`、剧情阶段与回忆镜头的前节图源。缺项记名称、依据、镜号及候选图。采用后补[设定条目与待提交路径](../references/source-fidelity.md#新设定入库)。
- **标题与口播** 原著标题、展示节名、实际片头口播、封面主标题及 B 站发布标题的版本和依据。遮字记原文和占位。节名口播另记授权、独立语义组与录音。
- **[分工](../references/agent-work.md#任务交接)** 每项一行，记负责人、镜号或时窗、输入版本、工作目录、接收者。接镜附前后段首尾图、状态和触发词。

## 创作决策

| 内容 | 决定或记录路径 |
| --- | --- |
| 分镜 | [逐镜记录](../references/source-fidelity.md)、交审稿及[角色高光](../references/execution.md#角色高光)对应的原文行号和镜号。动作、运镜及估时见 `frameDescription`。 |
| 场景 | [共用参考](../references/execution.md#场景设计)与母图版本、适用阶段和镜号，草图负责人和采用结果。[逐镜状态](../references/source-fidelity.md#逐镜状态检查)含走位、持物、支点及连续变化的前后对照。 |
| 演出 | [风格参考](../references/style-reference.md)的借鉴点与差异，分镜未收录的构图、特殊效果或用户改编依据。 |
| 试样 | [风险案例](../references/confirmed-cases.md)、[错题](../../../../docs/productions/chapter070/error-catalog.md)、对应镜号、短样与实看范围。按需附无字原画、[最紧裁切](../references/production-lessons.md#画面模糊与压缩块)和[专项检查结果](../references/reading-guide.md#按问题打开专项)。 |
| 声线 | 合成前引用本期[选声记录](../references/production-defaults.md)、合成参数、许可依据与待核用途。试听附同条件单轨、混音与交付记录。 |
| 片头口播 | [片头核验](../references/production-pipeline.md#片头读法与缓存检查)记录（`policySha256`、TTS 输入、预检和缓存）与原音、成片开场的听辨或转写依据。 |
| 首尾画面 | [图层清单](../references/production-pipeline.md#片头片尾图层核对)分列片头和片尾实看的项目原图、保留与重做的图层、合成预览。 |
| 声画时序 | 采用音、字幕、混音清单、[共用动作表与报告](../references/production-pipeline.md#动作首帧与长镜头)和[听审记录](../references/quality-checklist.md#分轨与成片听审)。按需附[无字帧记录](../references/production-pipeline.md#无字停顿)。 |
| [宣传画或高清插画](../references/production-lessons.md#宣传海报与分镜插画) | 对应原文时刻、构图和动作稿，用户选中版本与待改处。同镜脸部对照、原图尺寸、放大稿和实际用于封面的底图。 |
| 封面与文案 | 引用定题记录，附镜号、选用动作帧、系列参考、两版遮字和带字缩图、采用图及[B站文案](../references/production-defaults.md#b站发布文案)。 |

## 返修与交接

- **[反馈](../references/execution.md#变更影响)** 症状、依据、对应版本、改动目标、保留项和下游失效范围。成片分记用户反馈时码和实测动作区间，标 MP4 版本、全局帧与镜内帧。
- **画面** 母图、候选与邻镜对照，退回原因和下次调整。附转场、再次入画和沿用图的复核结果。手势引用同组全图、局部和[复核结论](../references/execution.md#画面返修)。快速换姿或抠图移动附[连续局部](../references/production-pipeline.md#成片抽帧)清单和实看区间。
- **声音** 原音和采用音、共用位置、接点、未改区间、实读与字幕差异、停顿与时码变化、额外合成次数。拟音复查在同一份听审记录中按事件编号补记。
- **复验** 输出与证据路径，注明实看、试听、技术检测、独立复核和沿用证据的范围。按需附新旧版同帧对照。列遗留问题的位置、影响和状态。
- **收尾** 工具缺项与适配方式、复盘和新增错题。统计记录含 token、TTS 次数、耗时和缓存命中，缺值写 `null`。

## 交付摘要

按[交付范围与取件](../references/delivery-and-publishing.md#交付范围与取件)引用本轮记录。邮箱、完整取件链接和回执只留在本节忽略目录。凭据留在环境配置中。

- **范围** 本轮文件、渠道、收件授权、附件限制和许可。额外附件注明用户要求，内部归档另存。
- **验包** 整包引用[四文件核验报告](../references/delivery-and-publishing.md#打包)、PDF 采用版本与混音署名依据。单项列文件和哈希。
- **回执** 引用[渠道私有记录](../references/delivery-and-publishing.md#完成交付)。Wormhole 标明下载回验和取件条件，Gmail 区分草稿、已接受、已发送读回和收件确认。
- **续场** 末镜镜号、采用版、归档原图、设定集索引及下节延续的状态。
