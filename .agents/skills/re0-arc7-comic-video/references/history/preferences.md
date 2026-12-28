# 历史偏好说明

这里保留被后续确认替代的方案，供追溯既有产物。开始本节任务时，先读本轮用户要求和目标节的版本、交付偏好记录，不从历史文件重新推导默认值。

## 交付平台

2026-10-30的项目记录曾将文叔叔设为后续视频默认平台。第一节访客上传当时观察为约24小时有效、无需提取码、仅支持下载；这不是永久的平台规则。

2026-11-12，用户在第7章第8节任务中要求使用 Wormhole，并纠正了视频再次使用文叔叔的做法。本节的分镜、视频及后续返修重发按 `data/productions/chapter070/section08/delivery-preference.json` 使用 Wormhole。文叔叔旧交付记录只作历史，不覆盖本节要求。其他节的既有交付事实仍保留在各自记录中。

第一节曾用 `data/productions/chapter070/section01/keyframes-v5/video/continuity/wenshushu-browser.ts` 进行浏览器上传。它是忽略目录中的临时脚本，不是本技能自带的稳定依赖，也不是网站 API。

## 片头作品名

第一节较早方案把 `Re:0` 展开为“从零开始的异世界生活”。后期第2节v4使用已试听的短读“从零开始，帝国篇原著解说”，其 `voice-direction.json` 明确 `Re:0 → 从零开始`。2026-11-12用户要求从项目既有记录查找作品名念法，第8节v2据此采用短读。

来源位置均相对仓库根目录，可能只保存在当前制作工作区：

- 第一节旧全称：`data/productions/chapter070/section01/keyframes-v5/video/continuity/intro-pronunciation/intro-metadata.json`。
- 第2节后期短读：`data/productions/chapter070/section02/video-v4-bingtang/voice-direction.json`、`storyboard-approval.json`及实际TTS清单。
- 第8节沿用依据：`data/productions/chapter070/section08/video-v2/revision/narration-final.json` 的 `projectIntroSource`。

这些记录证明各版本采用过的输入与交付，不等于用户逐字单独批准了每个读音。用户确认样音时，试听范围仍按实际文件和反馈记录。

2026-11-13复核发现，第8节v2仍额外播报了“本期第八节《名字》”。当天v6重制稿据第2节短片头和titleOnScreen记录，曾写成“从零开始，帝国篇原著解说。”，节号和标题只上屏。

用户随后明确纠正「开头应该念 RE 0 的字母和数字」。第 8 节 v6.1 文稿按此改为「RE 0，帝国篇原著解说。」节号和标题只上屏。当时拟用的 TTS 输入「R E 零，帝国篇原著解说。」在该次审稿时尚未合成或试听。

用户对第 8 节 v3 的 4 秒片头回复“读法正确”。该版 TTS 输入为“R，E，零，帝国篇原住解说。”。显示稿仍为“RE 0，帝国篇原著解说。”。原WAV为 `data/productions/chapter070/section08/video-v3/audio/groups/intro.wav`，SHA-256 `a4e4a8912d7073e871c37f64fcc56c72c165b936d4a4394be6ea1f95f8aee7be`，确认见同节 `video-v3/audio/intro-pronunciation-approval.json`。该次确认只覆盖这段片头的发音。新节使用[Fish 分角规则](../production-defaults.md)和[片头合同](../intro-contract.json)，不能凭这次试听直接复用旧音轨。

## 声音基线纠正

第1节早期确认过晓晓。第2节随后经历A“清澈轻柔”设计音色及多轮试听，最终在2026-11-02确认MiMo冰糖原始预设和默认速度，正式v4配置未传speed、pitch、style。第8节v2错误沿用晓晓。用户对46秒短样“读音和停顿正常”的反馈不等于批准改变音色。当时重制按冰糖的确认记录执行，审计见 `data/productions/chapter070/section08/revision-v3-review/voice-intro-baseline-audit.json`，旧确认样音的字节副本保存在其baseline-reference目录。

## 第一节工具与路径

第一节旧文档引用过 `docs/productions/`、`public/comics/`、`src/server/narration/edge.ts` 和 `video:*` 命令。当前 checkout 没有提供这些第一节制作入口；旧说明见[历史工具链快照](section01-toolchain.md)，不得直接当作现行命令执行。

## 各节已确认特例与历史决议

以下记录从项目顶层规则归档保留，供复现对应章节或查核批准边界；通用规则已合入[默认规格](../production-defaults.md)、[阶段验收](../quality-checklist.md)与[设定集索引](../../../../../data/source-webp/chapter07/settings/README.md)。

- **第 4、5 节展示节名**：第 4 节展示节名为《勇气的抉择》，第 5 节为《一个都不能丢》；原著标题、展示节名、封面主标题与发布标题分开登记。
- **第 8 节生图与交付状态**：用户明确不使用 Fal，按项目 ImageGen 工作流生成独立全幅图，如实记录原生尺寸，不把插值放大称为原生 4K。截至 2026-11-15，完整 `storyboard-v12-review` 已获明确确认，`video-v6` 及发布素材已按授权交付；后续先读该节 `current-*` 指针与采用清单，不恢复早期待审状态，也不重复发送相同素材。
- **第 9 节剑狼短刀入库边界**：2026-11-12 用户要求将第 9 节 v2 的小刀收入设定集（[P01 制作说明](../../../../../data/source-webp/chapter07/settings/props/01-sword-wolf-dagger.md)），右肩伤与后背新伤按角色自身解剖侧别分开核对。当时的设定入库操作本身不代表第 9 节完整分镜获批（后续分镜 v4 与视频 v2 进展见[第九节复盘](../section09-storyboard-lessons.md)）。
- **第 10 节成片全量字幕与证据计数**：[第 10 节复盘](../../../../../docs/productions/chapter070/section10/retrospective.md)确立初次完整成片须核全部 cue 的实际字形与关键伤手/接触点，新实看与旧证据继承分开计数；用户对成片的接受另存记录，不回写代理历史听审状态。
- **第 11 节 V3/V4 连读、声效与单轮交付范围**：2026-11-15 V3 中，用户要求品牌字母与数字按正常台词速度连读，试听候选 A 后回复“这个语速可以的”；剑击、大火、巨蛇嘶吼与爆炸按事件补足层次，火魔法沿已有轨迹加局部动效，日语低语因机械感获准移除。V3 交付后用户指出程序气流版巨蛇声怪异，试听实录与设计源对比后选定 D（Artninja 怪蛇表演设计源），V4 仅替换 8 处蛇声（采用状态查该节 `current-sound-audition.json` 与[第 11 节记录](../../../../../docs/productions/chapter070/section11.md)）。用户随后明确“这次只交付视频”，故 V4 素材仅归档不发邮件；该限制仅针对第 11 节 V4，不改变其他任务的 Gmail 默认规则。同节第 21 镜获批采用非等宽自由分格并按口播与动作顺序依次显现（[第 11 节复盘](../../../../../docs/productions/chapter070/section11/retrospective.md)）。
- **第 12 节片尾确认边界**：[第 12 节复盘](../../../../../docs/productions/chapter070/section12/retrospective.md)确立首镜先明确作用对象与因果、掌击核肩肘腕与掌背路径及受力。用户确认了 `outro-review-v1` 的片尾单图与最后一镜右下角预览，V3 已交付；该确认仅覆盖该片尾资产与布局，不扩大为整片验收，具体坐标、淡入时长与音效数仅用于第 12 节复现。
- **第 29 节桌图与第 32 节镜内动作**：古拉尔都市厅桌上地图统一采用 [P05 母图](../../../../../data/source-webp/chapter07/settings/props/02-gurall-world-map.md)，正反打按同一方位取景，解说字标另加图层（[第 29 节复盘](../../../../../docs/productions/chapter070/section29/retrospective.md)）。2026-11-30 用户认可[第 32 节](../../../../../docs/productions/chapter070/section32/retrospective.md)的镜内人物动作并希望后续常采用，交审分镜稿逐镜写明「镜内动作」或「运镜」。
- **第 47 节片头与同场换机位**：片头仅收到语速或停顿反馈时保留当期指定完整口播，分别核词内连读、接篇名换气、整句语速和接正文留白（干声备份见[第 47 节 V4 采用干声](../../../../../docs/voice-profiles/mimo-bingtang-default.md#第-47-节-v4-片头参考)）；同场换机位按前后采用图核在场人物、站位与持有物（[第 47 节复盘](../../../../../docs/productions/chapter070/section47/retrospective.md)）。
- **第 68 节原图与配音** 用户允许本节使用 1672×941 原图，成片仍输出 1920×1080。用户为本节选定 Fish 温柔女声，指定使用档案中的 OpenRouter 线路。两项选择仅限本节。
