# 本节任务摘要

存入本节制作目录。换阶段、换版或中断时更新下面三行。其余按需填写，未查项标「待核」。逐镜内容、参数、哈希和[验收结果](../references/quality-checklist.md)只引原记录的路径和条目。

## 本轮接手位置

- **任务** 节号、标题、目标、交付范围及用户覆盖默认要求的原话。
- **进度** 已核到的镜号或语音组、`current-*` 指针、批准版本与范围、[状态文件](../references/state-tool.md)和检查记录。尚无采用版时写候选路径和待确认项。
- **下一步** 负责人、输入、待接镜头、阻塞项和换版后须复验的范围。

## 任务与版本

- **外部模型** 用户指定的型号、用途和范围，[实际调用记录](../references/execution.md#外部模型与成片来源)、本地制作部分与复用版本。
- **原著与设定** 正文、分支前文、当期设定、`visualDesign.settingsRevision`、剧情阶段及回忆图源。缺项记名称、依据、镜号和候选图，采用后补[设定条目与待提交路径](../references/source-fidelity.md#新设定入库)。
- **标题与口播** 原著标题、展示节名、实际片头口播、封面主标题和 B 站发布标题的版本与依据。封面标题标「待确认」或「已定」，已定附原文和确认记录。遮字记原文和占位，节号或节名口播另记授权、独立语义组与录音。
- **[分工](../references/agent-work.md#任务交接)** 每项一行，记负责人、镜号或时窗、输入版本、工作目录、写入范围和接收者。接镜附前后段首尾图、状态和触发词。

## 创作决策

已在清单里写明的选择，仅补例外及原因。对会反复用到的难点，各记一行，沿用下表里的证据路径。

> 以第 96 节第 31 镜为例，发卷在回摆时换画。先试一整次往返，发根跟头、卷心与发梢不跳。若发梢错位就对齐轮廓补中间帧。记试片路径、复看结论和共用这组画稿的镜号。

| 环节 | 记录入口 |
| --- | --- |
| 分镜 | [逐镜记录](../references/source-fidelity.md)、[角色高光](../references/execution.md#角色高光)的原文行号与 `visualDesign.highlights` 三拍镜号、`frameDescription`、估时、交审稿及修订页。附 `read-narration.ts --lint`、`check-hand-poses.ts` 1:1 裁切与 `check-storyboard-sources.ts --strict-craft` 结论。同镜换人时在镜内说明标出谁说、拍谁、何时切，留在听者时注明用意。附主画与补画的原图清单，增强图保留原生尺寸和来源。按需引[出场复核](../references/production-lessons.md#按角色核出场图)与返修镜号。 |
| 场景 | [共用参考](../references/execution.md#场景设计)、同场前节采用图、道具首末次入画镜号与图源、草图负责人及采用结果、母图版本、共用提示适用的阶段与镜号、[逐镜状态](../references/source-fidelity.md#逐镜状态检查)。 |
| 演出与试样 | [风格参考](../references/style-reference.md)、改编依据、[风险案例](../references/confirmed-cases.md)、[错题](../../../../docs/productions/chapter070/error-catalog.md)、`motion-budget.json` 的 S/A/B 分级配额与 `check-motion-budget.ts` 结果、先试的镜号或语音组、要看清或听清的细节、实测结果及可沿用范围。分层试做记收手后露出的底图和同框静止区。附[最紧裁切](../references/production-lessons.md#画面模糊与压缩块)报告和实看结果。分格或推近时，记录试画和全稿中 `priorityReview` 的镜号与复看结论。按需附无字原画与[专项检查结果](../references/reading-guide.md#按问题打开专项)。 |
| 配音 | 引用[分角计划](../references/production-pipeline.md#fish-分角色配音)、开工表哈希和[听审核对结果](../references/production-pipeline.md#核对开工音色表与实录)。按组关联镜号、说话人、音色 ID、实发请求、原音哈希和许可。逐人记性别和年龄依据、首句与接话的实听结论，复用注明来源和范围。 |
| 片头口播 | [片头核验](../references/production-pipeline.md#片头读法与缓存检查)记录（`policySha256`、TTS 输入、预检和缓存）与原音、成片开场的听辨或转写依据。 |
| 配乐与音效 | 引用[声音时间线](../references/execution.md#声音时间线)，按场景和事件编号记 Sound 采用轨、配乐转折、动作接触帧、高光试混与成片复听结论。 |
| 声画时序 | 采用音、字幕、[共用动作表与报告](../references/production-pipeline.md#动作首帧与长镜头)、[首尾图层](../references/production-pipeline.md#片头片尾图层核对)、混音及[听审记录](../references/quality-checklist.md#分轨与成片听审)。关键答话记切入词、姿势保持到的字和松手或起身帧，笑点或身份揭晓记双语字幕首显帧。区分末字起音与实测收音。短动作附实测间隔与连续抽帧范围，斜分屏附显影前、中、后的边界帧。按需附[无字帧记录](../references/production-pipeline.md#无字停顿)。 |
| [独立插画](../references/production-lessons.md#宣传海报与分镜插画) | 原文时刻、构图和动作稿、用户选中版本与待改处、同镜脸部对照、原图尺寸、放大稿和实际封面底图。 |
| 封面与文案 | 引用定题记录，按所需画幅列镜号、选用动作帧、系列参考、遮字与带字缩图和采用图。按需附[B站文案](../references/production-defaults.md#b站发布文案)。 |

## 返修与交接

- **[反馈](../references/execution.md#变更影响)** 对应版本、症状、原因、依据、目标、保留项及下游影响。有成片时码时引用[反馈版定位报告](../references/production-pipeline.md#成片抽帧)，记录镜号和动作、实测区间（全局帧和镜内帧）与新版回看位置。列清同一处历次问题和本轮逐项复查结果。
- **画面** 改前写一行「只改___，以___为准。保留___，对照___版___镜」。改后附母图、局部返修底图及其来源、候选与邻镜对照，退回原因和下次调整。附转场、再次入画和沿用图的复核结果。持物连击记关掉兵器后的手部轮廓、恢复后的握点与露刃长度、回弹及触击前后帧。同一手势的各幅画稿附全图、局部和[复核结论](../references/execution.md#画面返修)。快速换姿或抠图移动附[连续帧](../references/production-pipeline.md#成片抽帧)清单和实看区间。
- **声音** 原音、采用音、共用位置、接点、未改区间、实读与字幕差异、停顿与时码变化、额外合成次数。补录记组号、疑点、采用哪一遍和理由。拟音按事件编号关联各阶段的听审记录。底声返修记复听结论，测过电平再附[同窗对照](../references/production-lessons.md#环境声与关键动作的瞬态)。
- **[复验](../references/execution.md#证据复用与交接)** 指向本版结果，区分实看、试听、技术检测、独立复核与沿用范围。按需附新旧版同帧对照。列遗留问题的位置、影响和状态。
- **收尾** 工具缺项与适配、复盘和新增错题。统计记录含 token、TTS 次数、耗时和缓存命中，缺值写 `null`。

## 交付摘要

- **[范围](../references/delivery-and-publishing.md#交付范围与取件)** 按本轮要求分列应交文件、实际附件和缺项，写清渠道、收件授权、附件限制和许可。额外附件注明用户要求，内部归档另存。
- **验包** 单项引文件和哈希，整包引[四文件核验报告](../references/delivery-and-publishing.md#打包)、PDF 采用版与混音署名依据。邮件版另引改动和比对结果。
- **[回执](../references/delivery-and-publishing.md#完成交付)** 单发与整包分别记录。Wormhole 标明下载回验和取件条件，Gmail 区分草稿、已接受、已发送读回和收件确认。回验后在授权聊天交完整取件链接。仓库内仅在本节忽略目录保存邮箱、链接与回执，凭据留在环境配置中。
- **续场** 末镜镜号、采用版、归档原图、设定集索引、接回这条故事线的节号与延续状态。
