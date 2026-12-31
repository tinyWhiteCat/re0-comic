# 制作工具与复现边界

本页记录脚本入口、已知限制和音画实现。阶段顺序见[执行规则](execution.md)，规格与验收分别见[默认规格](production-defaults.md)和[验收清单](quality-checklist.md)。命令从仓库根目录运行。

## 运行前检查

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-env.ts
```

Node 版本见 `package.json`，依赖缺失时运行 `npm ci`。`check-env.ts` 检查 Node、`node_modules`、FFmpeg 的 `libx264`、`aac`、`ass`、`perspective` 支持及 `Noto Sans CJK SC`、`DejaVu Sans` 的实际匹配。字体回退默认告警，`--strict-fonts` 下报错。云端沿用环境代理与 CA 信任，日志不记录密钥。

镜头动效需要实现参考时查 `.agents/skills/video-shotcraft/SKILL.md`。缺失时先确认 `scripts/install_skill.sh` 存在，再按需运行 `bash scripts/install_skill.sh`。

正式录音见[阶段依赖](execution.md#阶段依赖)。用户要求试听时按[短样交付](delivery-and-publishing.md#短样交付)处理。

## 找到当前版本

按[采用指针与状态文件](state-tool.md#一份状态与明确依赖)定位本轮版本。核实际路径、哈希和本地音轨、模型、缓存及脚本是否可用。

## 已有脚本能做什么

| 入口 | 能力与限制 |
| --- | --- |
| `scripts/check-re0-intro.ts` | 核对片头计划、实际请求和缓存身份。[片头检查](#片头读法与缓存检查) |
| 技能的 `scripts/read-stage.ts`、`search-errors.ts` | 按阶段、岗位或风险读取规则，按阶段和问题检索历史案例。 [按需阅读指南](reading-guide.md) |
| 技能的 `scripts/production-state.ts`、`check-storyboard-sources.ts`、`check-caption-layout.ts`、`check-release-package.ts` | 分别校验阶段依赖和证据绑定、分镜原著来源哈希和锚点、ASS 布局、时间重叠及[无字停顿](#无字停顿)、发布 ZIP 条目与完整性。剧情与画面对应仍按[原著校对](source-fidelity.md)审查。 |
| 技能的 `scripts/check-image-references.ts`、`check-cast-review.ts` | 按文件内容核对[候选任务的参考图](source-fidelity.md#核对出图参考)或[采用画稿的出场记录](production-lessons.md#按角色核出场图)。 |
| 技能的 `scripts/check-title-layers.ts` | 核对题字图层、两份清单和系列片尾轮廓。见[片头片尾图层核对](#片头片尾图层核对)。 |
| 技能的 `scripts/check-action-timing.ts` | 核[动作词、画面首现与停留、拟音起声与指定收声切点](#动作首帧与长镜头)，提示沿用上镜的换图，生成后续落点抽帧请求，查分层素材复用和环境声覆盖。 |
| 技能的 `scripts/locate-feedback.ts`、`extract-review-frames.ts` | 按反馈版切镜表定位，再按帧号、词位或区间[抽取 PNG](#成片抽帧)，可跟随主体裁图、核时间戳和筛查[隔帧停跳](#平移时的隔帧停跳)。 |
| 技能的 `scripts/build-ffconcat.ts` | [按累计帧数生成拼接清单](#恒定帧率分段合片)，或用 `--check` 单独检查成片视频包时序。 |
| 技能的 `scripts/render-motion-preview.ts` | 用单图和相机起止参数[试渲短片](#单镜运镜试渲)，估算最紧裁区。 |
| 技能的 `scripts/screen-camera-crops.ts` | [最紧裁切](production-lessons.md#画面模糊与压缩块)按输入选模式。单图试裁用 `--sample`，样图清单或全稿用 `--storyboard` 核单幅原生尺寸并估算裁区，可加 `--preflight` 提示缺倍率或放大至少 2 倍的图。`--cuts` 按画段查主画与补画，正式相机模式逐帧核算原图和增强图。 |
| 技能的 `scripts/check-cue-timing.ts` | 按[采用时间线核双语字幕](#双语字幕与时间线)的文字、首显和退场帧。 |
| 技能的 `scripts/check-phrase-gaps.ts` | 按字尾与下一字起音筛查[词内停顿](#短语连读)。 |
| 技能的 `scripts/check-still-order.ts` | [排版前](delivery-and-publishing.md#打包)按发布稿阅读顺序核对成片镜号、选图时码与分段覆盖。 |
| 技能的 `scripts/check-speech-timing.ts` | [排版前](delivery-and-publishing.md#打包)按镜核对口播栏和字级起音。另有实测收音才能标口播结束。 |
| 技能的 `scripts/check-retake-timing.ts` | 核对[等长补录替换的口播端点](#补录后的口播时码)，列出同句字幕时间供实听。 |
| 技能的 `scripts/screen-long-shots.ts` | 按画面分段筛查[长镜头和低变化段](#动作首帧与长镜头)。 |
| 技能的 `scripts/check-audio-offset.ts`、`measure-audio-window.ts` | 前者[抽查混音与成片对时](#小范围修复与验证)，后者[按声道比同一时段的全频和窄带电平](production-lessons.md#环境声与关键动作的瞬态)。 |
| 技能的 `scripts/check-grip.ts` | 从[双层轨迹](#握剑轨迹)核握点、角度、剑长和触击。 |
| 技能的 `scripts/check-hand-poses.ts` | 按二维手性核对解剖左右手、伸向、掌背朝向、拇指侧与正反握刃向，并可导出 1:1 手部局部 PNG。 |
| 技能的 `scripts/check-motion-budget.ts` | 按 S/A/B 三级镜头配额审查视觉方案，拦截全片单图慢推、高光无分层动作与变速冲击、超 4.5 秒人物僵直及碰前淡出。 |
| 技能的 `scripts/check-contact.ts` | 按实际运镜对齐原图与编码帧，检查停稳后的支点和背景。用法见[落稳后的局部比对](#落稳后的局部比对)。 |
| 技能的 `scripts/check-locked-shot.ts` | 从[固定机位的连续画格](#固定机位的局部动作)分查背景位移、纹理变化和相邻帧跳动。 |
| `src/server/openai-camera.ts`、`src/server/camera-render.ts` | 工作台规划运镜后用本地 FFmpeg 合成，支持 720p 预览。完整节成片另按生产规格对齐实音、烧录双语字幕。 [工作台入口和参数](../../../../README.md#使用-openai-编排运镜和转场) |
| 技能的 `scripts/check-voice-cast.ts` | [核对开工音色表与实录](#核对开工音色表与实录)，列出需逐人听审的候选、新角色和换声。 |
| `npm run voice:fish` | 按[分角计划](#fish-分角色配音)逐组传入 Fish 音色，首次试录、长录和补录共用同一入口。 |
| 当期目录中的对齐、混音和渲染脚本 | 先读参数及依赖，再按采用分镜、音轨和时间线运行。仓库只跟踪通用阶段检查和片头校验等入口。旧脚本的 `--help` 是否只读，以脚本实际实现为准。 |

## 第一节已有输入的复现顺序

第一节的脚本参数、依赖、固定版本和完整命令链集中在[历史工具链快照](history/section01-toolchain.md#第一节已有输入的复现顺序)。

## 制作下一节时怎样复用

优先复用配置入口。按[中断与迁移](execution.md#中断与迁移)核本期计划、旧工具和写入范围，特别查镜号格式、镜数、首尾设置、音效编号及 `root` 拼接后的绝对路径。口播别名和显示文本分开。旧 `prepare-chapter-expressive.ts` 的 `speechText` 仅调整标点和空白，接入词组别名需要单独实现 `pronunciationOverrides`。

## Fish 分角色配音

先按说话人拆稿。旁白读解说、引语前的提示和转述。直接对白、心声、画外喊话和角色笑声交给本人。镜头拍着听者时仍按实际发声者分配。同镜两人接话就写两组，交叠的喊声各录一轨，按实音排间隔。镜号、角色名和表演说明不读进正文。

**维护音色表**　改动[跨节音色表](../../../../docs/voice-profiles/arc7-fish-cast.json)前先核[开工副本](state-tool.md#一份状态与明确依赖)。按人物身份归并译名和化名，冒名者另列。无名角色用跨镜稳定的称呼。首见角色由制作方从 [Fish 普通话音色库](https://api.fish.audio/model?language=zh&licensed=true&page_size=100)匹配音色，写入 `speaker`、可选的 `aliases`、`voice`、`title`、`direction` 和 `status`。不同角色可共用同一个 `voice`，各自保留独立的表演要求和采用记录。用户否决的音色 ID 只记入对应角色的 `rejectedVoices`，该角色换声和补录时都要避开。按 `https://fish.audio/zh-CN/m/{voice}/` 回查来源。音色库的许可标签不能代替实际用途核验。

`candidate` 表示预选。先查原文和人设，核对角色的性别和出场时的年龄。没有明写的，分记已知线索和演绎选择。共用音色也按[配音验收](quality-checklist.md#配音)逐人试录，定音后在本节听审记录写明节号与依据。未通过就另选 Fish 音色，重建受影响的计划并复听。已采用音色跨节固定。旧旁白录音不能剪成角色对白。

**生成本节计划**　在本节忽略目录保存台词，`episode` 与阶段状态一致。每组写独立的 `id`、`speaker`、字幕原文 `displayText` 和实际口播 `text`，正文用 `shotIds` 关联分镜。下面是结构示例。

```json
{
  "episode": "chapter070-sectionNN",
  "groups": [
    {"id":"intro","speaker":"旁白","displayText":"RE 0，帝国篇原著解说。","text":"R E 零，帝国篇原著解说。"},
    {"id":"01a","shotIds":["01"],"speaker":"奥托","displayText":"你听见了吗？","text":"你听见了吗？"},
    {"id":"01b","shotIds":["01"],"speaker":"加菲尔","displayText":"听见了。","text":"听见了。"}
  ]
}
```

**同人不同形态** 先按获批对白和出场年龄列出易混的组号，别从待核的配音表反抄。可在 `lines.json` 顶层加 `"speakerChecks":[{"groupIds":["45-1","47-1","48-1"],"speaker":"幼年昴"}]`，与 `groups` 并列。这里的组号来自[第 96 节](../../../../docs/productions/chapter070/section96/retrospective.md#幼年昴的音色)。新计划按出场形态写「幼年昴」或「常态昴」，前者用 TDKpro，后者仍需试录定音。字幕仍可写「昴」。第 98 节旧计划的「昴」也用 TDKpro，保留原记录。每个正文组最多指定一次，别把片头列进来。组号改动同步改清单，实际录音仍按 `groups` 分发。

脚本按音色表归并别名，核指定的组号、角色与音色 ID。若音色表另列幼年角色，计划却用通称或常态名，且句首方括号明确写了「童声」「八岁小男孩」等提示，脚本会提醒复查。已填音色 ID 且与幼年条目相同的旧组可沿用，显式的 `speakerChecks` 仍核角色名。它只识别部分提示，不根据对白猜年龄。角色、提示或分组有误时回到获批稿核对，改正后重建计划，别只换 ID。复用旧录音时核当时的音色表、实发请求和原音。

在仓库根目录执行。`--check` 校验台词表并补齐模型和音色。只在新版本目录生成计划，保留已冻结版本。

```bash
d=data/productions/chapter070/sectionNN/video-vN
npm run --silent voice:fish -- --plan "$d/lines.json" --check > "$d/voice-plan.json"
```

**逐组录音**　通过[片头预检](#片头读法与缓存检查)后，按[首批实听](quality-checklist.md#配音)试录，逐组传入 `--group`。现有项目客户端通过 OpenRouter 调用 `fish-audio/s3-pro:free`，仅路由到 Fish Audio。沿用有效的渠道授权，凭据留在环境中。分角模式按计划逐组传 ID，忽略环境默认音色。每组限 4000 字符，超长按完整意群拆开。输出 MP3 旁保存同名的 `.mp3.request.json`，只含实发端点和请求体。补录指定原组号和新输出路径，不覆盖原音。

```bash
npm run voice:fish -- --plan "$d/voice-plan.json" --group 01a --output "$d/01a.mp3"
```

`--check` 和逐组录音都检查片头、重复组号、缺失说话人、角色已排除的音色和已填 ID 是否与登记一致。录音和[阶段工具](state-tool.md#执行与证据)还要求计划包含模型及每组音色。逐句对照获批稿核漏句、归属和表演，不能仅凭结构检查认定通过。

### 核对开工音色表与实录

`d` 为计划目录，`stateDir` 为状态文件目录。候选、新角色和换声各在 `"$d/cast-review.json"` 记一条，格式为 `{episode,baselineSha256,reviews:[{speaker,voice,review,evidence:[{id,sha256}]}]}`。用实际音色 ID，试听字母只在当轮有效。`review` 记听到的接话和采用理由，`evidence` 只列听过的本角色组号和原 MP3 摘要。换声或换录音后重听并更新对应记录。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
stateDir=data/productions/chapter070/sectionNN
npx tsx "$tools/check-voice-cast.ts" "$d/voice-plan.json" --baseline "$stateDir/cast-initial.json" --review "$d/cast-review.json" --trial
```

- `--trial` 只核表中听过的组，至少一组，允许候选。全员沿用时按[定音规格](production-defaults.md#当前默认规格)实听即可。
- 默认查计划同目录的 `组号.mp3` 和 `组号.mp3.request.json`，片头兼容 `001.mp3`。单跑可用 `--requests` 另选目录。改名和补录用 `--files voice-files.json` 映射，如 `{"01a":"takes/01a-2.mp3"}`，相对录音目录，省略未改名组。带引导句补录时，计划 `text` 保留完整实发输入，`displayText` 沿用获批字幕。路径表指向 API 原音，裁后的采用音另存。
- 登记开工表后，[冻结配音](state-tool.md#执行与证据)自动核全部请求和原音。单跑去掉 `--trial`，全员沿用且无听审表时也省略 `--review`。复查旧版用 `--cast` 指定当时的表。看 `speakers` 的 `baseline`、`changed` 和 `needsReview`，另查 `unusedChanges` 中未出场的角色。核对不符退出 2，输入错误退出 1。听感和授权另核。

## 音画实现要点

### 片头读法与缓存检查

合成或复用前核对[片头合同](intro-contract.json)。改读法或停顿时保留片头全文。用本节自定合同时，给分组、合成和片头检查命令都加 `--policy "$d/intro-contract.json"`。

```bash
npx tsx scripts/check-re0-intro.ts --plan "$d/voice-plan.json" --direction "$d/voice-direction.json"
```

声线配置的 `groups` 中保留唯一的 `intro`，`displayText` 和 `speechText` 分别对照显示稿和实际口播。合成前先验计划，按上例把 `--group` 改成 `intro`，输出到 `"$d/intro.mp3"`。实发后给检查命令加 `--request-context "$d/intro.mp3.request.json"`。保存脱敏的实际请求 `{ endpoint, body }`，核模型、`voice`、`input`、MP3 格式和 Fish 单一供应商。不要记录请求头。

检查 Fish 片头缓存时，同时传 `--request-context`、`--cache-record`、`--cache-audio` 和独立的 `--content-verification`。缓存身份 `identitySha256` 绑定规则版本、显示稿、口播稿、模型、声线及实际合成参数。实际音频哈希、缓存身份和独立内容证据都须匹配。参数说明可用 `npx tsx scripts/check-re0-intro.ts --help` 查看。

内容核对可存 `tts/records/intro-content-verification.json`，字段包括 `policySha256`、`audioSha256`、`method`、`literalBrandVerified`、`yuanZhuVerified`、`evidenceFile`、`evidenceSha256`。`policySha256` 使用检查器输出的规范化规则哈希。`evidenceFile` 可用绝对路径，或相对内容记录的路径。独立证据须绑定可复核的原始结果和音频哈希。

`raw-asr` 需要真实 `recognizedText` 和与其一致的 `rawResult.text`。`listening` 需要实际试听和两项读法检查。转写只给出数字 `0` 或字母近音时，对照实际录音的音节边界和声学证据。校验器核身份和证据，脚本自身的 `actualListening` 为 `false`，实际听辨范围另记。

取包含品牌句和首句正文的采用音，分别检查 R、E、「零」的词内连读、「零」接篇名的短换气、整句语速及句尾接正文的留白。用音节起止定位停顿。比较整句语速时，可用音节数除以从首音节起音到末音节收音的时长。成片从实际 AAC 复核首尾音节和接缝，按采用音检查中英字幕。保留原始转写、测量和试听范围。只有技术证据时记 `actualListening: false`，用户反馈按实际确认范围另记。[配音清单](quality-checklist.md#配音) · [第 47 节片头复盘](../../../../docs/productions/chapter070/section47/retrospective.md#片头读音与画质)

### 其他音画要求

- Fish 合成不返回逐词时间。正式字幕从冻结的采用音频另行对齐。第 28 节的 `alignment/align-ctc.ts --only <镜号或 intro>` 可更新一组，依赖本地 ONNX 模型和 `sherpa-onnx-node`，需先检查模型、运行库和配置路径。逐组缓存核模型、脚本、实际音频与显示稿、口播稿。对齐结果由 `alignment/build-subtitles.ts` 组成字幕；`alignment/audit-timing.ts` 用独立识别结果检查实音锚点。
- 第 28 节的 `render/render-video.ts` 接受 `--root`、`--jobs` 和 `--sample`。它读取本节时间线、相机计划、图层、ASS 和混音，按段合成，字幕在运镜后烧录。布局尺寸、样式和取样参数按本期实际计划。第 28 节的渲染和校验脚本属于本节工作区，迁移前检查其中相对路径、缓存键和帧率。
- `render/verify-video.ts --frames` 会从当前渲染清单定位 MP4、核文件哈希、解码和抽帧。要查样片，渲染和验收都传同一个 `--sample` 值。输出当前版本报告后，再按[终检清单](quality-checklist.md#成片终检)实看声画。

## 恒定帧率分段合片

分段编码后先核帧率、时间基和编码参数是否一致。按定剪顺序逐段确认文件版本和实解帧数，再填写清单。相对路径从生成的 `ffconcat` 所在目录算起。

```json
{"fps":24,"parts":[{"file":"parts/01.mp4","frames":80},{"file":"parts/02.mp4","frames":92}]}
```

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/build-ffconcat.ts" 分段.json > 视频.ffconcat
```

脚本把累计帧数换成微秒并取整，相邻切点之差写入 `duration`。[第 65 节](../../../../docs/productions/chapter070/section65/retrospective.md#制作中发现的问题)曾对每段独立取整，总帧数正确，后 3356 帧却提前了 1/24000 秒。

合片后，在[抽帧请求](#成片抽帧)里填定剪的 `expectedVideo`，或单独运行下列命令。`--check` 只从清单取帧率和总帧数，不读分段文件，也不核镜序。两者共用检查逻辑，按实际时间基核显示顺序的 PTS 间隔、包顺序的 DTS 递增和总包数。每帧占整数刻度时，一刻度偏差也会报错。帧间隔无法用整数刻度表示时，允许两次时间戳取整造成的一刻度差。另做[全片解码与声画复核](quality-checklist.md#成片终检)。

```bash
npx tsx "$tools/build-ffconcat.ts" 分段.json --check 成片.mp4
```

## 小范围修复与验证

1. 冻结旧采用目录和时间线。取实音或哈希匹配的对齐结果作裁接依据。按本期采样率和帧率换算样本边界，比例无法整除时使用一致的有理时间基准，避免逐段舍入累积。
2. 整帧对齐后按 `deltaFrames = newFrames - oldFrames`、`deltaSeconds = deltaFrames / fps` 更新时序。仅在替换点之后正文、原音和相对时序都相同时，才整段平移字幕、镜头、配乐与音效，否则重对齐受影响的区间。 [第二节案例](section02-lessons.md#局部替换的同步与验收)
3. 等长补录也会改变音节入点和字幕边界，按新实音更新相关 cue 及声音事件。画面与字幕时间未变时可复制视频流；字幕烧录起止改变时只重编相应段。合片核对视频包哈希、时间戳、实际帧数和段界，再按一致区间继承画面证据。第 28 节可参考 `render/check-patch-isolation.ts`。
4. 对旁白、混音 WAV 分别逐样本比较补丁窗外的 PCM。再按有效采样时间对齐两版 AAC 解码结果，记录窗内外的差值 RMS、峰值和异常时点。局部重编时同时核复用 AAC 包的负载、时间戳、时长与标志。后续改版沿用已修正的读音时，按新时间线定位这些词，对照上一采用版的解码窗，登记实际一致范围。复看最终画面进出点与更新的字幕，并从最终 AAC 连听目标词、补丁接缝和邻句。无法试听时分别登记实看的画面和完成的音频技术检查。 [第 28 节成片复盘](../../../../docs/productions/chapter070/section28/retrospective.md#配音字幕与成片)

选非整秒短样，用末帧 PTS 减首帧 PTS 再加末帧时长，对照容器声明。恒定帧率按[实解总帧数除以帧率](#恒定帧率分段合片)核时长。局部重编要保住解码顺序时，查原 I/P/B 与 B 参考帧，等长试编后比较 PTS、DTS、包时长、标记及编码配置。[第 32 节封装与重编](../../../../docs/productions/chapter070/section32/retrospective.md#封装短样与局部重编)

**AAC 尾部** 用 `ffprobe -v error -select_streams a:0 -show_entries stream=start_time,duration_ts,time_base,sample_rate 成片.mp4` 查音轨。核起点后，用 `duration_ts × time_base × sample_rate` 对照每声道计划有效采样数，另查起始跳样和末包有效时长。若尾差仅来自 MP4 时间刻度取整，将 `-movie_timescale` 设为能精确表示帧和采样时长的值，从完整源流重新封装，再核时长与流哈希。

只改画面并原样复制 MP4 的整轨 AAC 时，新旧版各运行 `ffprobe -v error -select_streams a:0 -show_packets -show_data_hash sha256 -of json 成片.mp4`，再在文件名前加 `-ignore_editlist 1` 各查一次。按同一读法比新旧版的包时间戳、时长、标志、负载哈希和起始跳样，另比正常播放时整轨解码的 PCM。文件内偏移可以变。若两种读法包数不同，查编辑列表是否截去尾部短包。[第 61 节](../../../../docs/productions/chapter070/section61/retrospective.md#塞西的左手)播放时读到 29,833 包，文件实际存了 29,834 包。

核混音与最终 AAC 的对时，使用同一时间原点的混音、成片和实音时间线。`shots` 每项含字符串镜号 `id`、起止秒数 `start` 和 `end`。在仓库根目录运行以下命令。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-audio-offset.ts 混音.wav 成片.mp4 音轨检查窗.json
```

脚本保留音轨起始时间，统一解码为 16 kHz 单声道。每镜从混音选一段 0.1 至 0.5 秒的有声样本，两端为 ±100 毫秒搜索留足空间。参考窗与各候选窗分别去均值、按能量归一化。输出报告 `windows[]` 的 `start`、`count`、`offset` 都以 16 kHz 采样为单位，正偏移表示成片声音较晚。逐镜相关峰唯一、相关系数至少 0.99 且偏移为零时，抽查通过。

退出码 1 表示输入或执行出错，2 表示有偏移或证据不足。遇到短窗、静音、越界、弱相关或多个相近峰值，另选邻近有声段复测，核容器时间戳、跳过样本和尾部填充。抽段结果只覆盖报告内的窗口，读音和听感另验。 [第 52 节片头取样越界](../../../../docs/productions/chapter070/section52/retrospective.md#复核范围)

发现窗外连续解码有残差时，先核 AAC 包字节一致性。定位差值的时点、持续区间和频段，测它相对原声的电平。再从补丁窗后的同一时码分别初始化两版解码，留出预卷后复测同一窗口。感知噪声替代（PNS）等解码器状态会受前序包影响。分别记录包字节、连续解码残差和独立解码结果，注明逐样本一致的对象与区间。

### 句末声调与旁白补丁

识别漏字或置信度低时，按[有限语音返修](execution.md#有限语音返修)核词位、候选和补录次数。用户指定读音时，记录语音组、词位和带声调的拼音，其他位置按语义判断。

沿用原说话人的 Fish 音色和合成参数。句末收声不全可带一句后文试录，裁掉辅助句后核目标句完整性。在实测无有效语音的停顿处裁接，保留换气和下一词的轻起音。等长替换时以原窗样本数为准，仅裁静音，必要时在尾部补静音，记录裁掉和补入的样本数。

若接缝后的词变得含混，用同长短窗对比原音和接回后的音。切点已落进下一词的轻起音时，把接点前移到安全的位置，复核起音的原采样及实际字幕入点。 [第 48 节补录](../../../../docs/productions/chapter070/section48/retrospective.md#成片-v2-配音与字幕)

API 原音和采用音各留哈希，如 `sourceAudioSha256` 与 `audioSha256`。在新版混音副本中只替换对应旁白，用固定增益按原有声道映射匹配，记录旁白增益和总增益。按上文方法分别核有配乐和无配乐时的窗外样本。 [第五节句末声调案例](section05-revision-lessons.md#句末声调与最小音频修复)

### 补录后的口播时码

[check-retake-timing.ts](../scripts/check-retake-timing.ts) 只核有实测起止的等长补录，限整句、句首或句尾。首参用本轮导出已合入补录时码的时间表副本。[第 66 节初录表](../../../../docs/productions/chapter070/section66/retrospective.md#补录后的时码)仍保留旧值，用它只能复现差异。

```bash
video=data/productions/chapter070/sectionNN/video-vN
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-retake-timing.ts \
  "<本轮导出时间表.json>" "$video/fixes/edits.json" "$video/fixes/asr"
```

- **导出时间表** 每个 `shots[]` 有 `id` 和 `captions[]`。每条字幕含中文 `zh`、显示起止 `start/end`、口播起止 `onset/release`，时间单位为秒。发布稿另按同一版字级时间线的 `cues[]` 核[口播栏](delivery-and-publishing.md#打包)。
- `edits.json` 是补录数组。每项填唯一 `id`、实际替换的显示稿 `zh`（含标点）、替换窗的全片起点 `start`、时长 `duration` 和补录音频 `sha256`。对齐目录的 `<id>.json` 提供同一 `id`、`sha256` 和片段内的 `chars[{start,end}]`。有裁头时用实际接入片段重新对齐，核两份记录的音频哈希一致。
- **判读** 按发声区间定位。句首只重算起音，句尾只重算收音，整句两端都算。`voiceMs` 与 `expectedMs` 的替换端相差至少 1 毫秒返回 2，核实差异后更新副本再查。输入有误、跨句、只换句中或同一句多次替换返回 1，改按采用音逐句对齐。
- **另行复听** 保留端沿用输入值，`subtitleMs` 只列显示时间。对照冻结原声核保留端，按新实音查读音、接缝、字幕和动作。包内页按[发布稿验收](quality-checklist.md#打包与交付)核对。

## 短语连读

从本期稿里挑出应一口气读完的人名和后词、重复词或剪接处。按本句语气和相邻自然读法选间隔上限。下例用 120 毫秒区分第 51 节两个版本，仅作复测示例。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-phrase-gaps.ts 逐字起止.json 14 昴越看越怕 120
```

用配音段 `id` 查 `shots`，该段提供 `chars[{char,start,end}]` 或 `words[{char,t,end}]`，时刻单位为秒。脚本逐次匹配短语，计算下一字起音减前一字字尾，超过上限时返回 2。找不到短语、时码无效或缺字尾返回 1。字间隔检测需要逐字、互不重叠的起止时码。仅有字首或整词区间时回听实音，不用下一字起点充当前一字字尾。跨段短语按原录音完整意群连听。

连听前后句，逐句核显示稿，区分断词、自然停顿与对齐误差。两句紧连时，比前句末字收音、后句起音和实际换字帧。若提前上屏截断前句，只把这次切换移到后句起音，带字幕复查两句、画面和拟音。[第 51 节「昴越看越怕」](../../../../docs/productions/chapter070/section51/retrospective.md#动作与旁白)

## 片头片尾图层核对

先把本期片头、片尾分别与[归档题字、成片预览和片尾原图](style-reference.md#运镜字幕与片头片尾)并排。标明哪一层偏了，哪一层保留。第 54-A 节 V1 只需改片头，V2 重画了正确的片尾，V3 才恢复原版。 [三版对照](../../../../docs/productions/chapter070/section54-A/retrospective.md#片头片尾)

核对合成脚本实际读取的路径。沿用第 54-A 节目录结构时，生成题字和渲染清单后从仓库根目录运行下列命令。第二个参数可省略，默认读[第 02 节归档原图](style-reference.md#片尾放置与抽查)。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-title-layers.ts \
  "<本期 video 目录>" "<系列片尾透明原图.png>"
```

- 计算 `titles/intro.png`、`titles/outro.png` 的 SHA-256，逐一核对 `titles/title-assets.json` 的 `intro.sha256`、`outro.sha256` 及 `visual/manifest.json` 的 `intro`、`outro`。核系列原图哈希及清单中 `sources.outro` 或旧版 `sources.mark` 的 `sha256`。若声明复用排好位置的图层，另查 `sources.outroPlaced.sha256`。目录或清单格式不同时，沿实际读取路径做等价核对。
- **外观** 缩放和定位会改变哈希。脚本按透明度裁去空白，比较宽高比、轮廓和英文小字。默认报告右侧和底部留边，不判位置。
- **位置** 仅当图层与成片同尺寸、右侧与底部都应留 N 像素时，加 `--expected-margin N`。合成另有平移时，按实际像素填 `--offset-x` 和 `--offset-y`，默认 0，向右、向下为正，负值写作 `--offset-x=-2`。对照原图层的 `bounds` 和平移后的 `placement.bounds`。已移入图层的偏移不要再算。
- **第 82 节** 右侧留 54 像素，底部留 240 像素。字标下移后两边各留 54 像素。等价参数 `--expected-margin 54 --offset-y 186` 只适用于这次合成。该节 `movie` 目录缺上述标准清单，不能直接套用命令。可将系列原图与片尾图层解码为 PNG 对象，调用 `compareOutro(reference, layer, { expectedMargin: 54, offsetY: 186 })`，另核实际渲染输入的哈希。
- **退出码** 1 表示文件、记录或参数有误，2 表示来源记录缺失、外观差异、裁切或留边不符，0 表示未触发警报。
- **成片** 并排核笔触、颜色、英文、留边和机位。看片头显影、首句接入和题字退净。片尾从末条字幕退场看到淡入初段，查投影或光晕是否早于笔画，再核中点与末帧。时序没变时用同帧号比对返修前后。

## 单镜运镜试渲

此脚本适用单图起止运镜，先等比铺满画幅，再对缩放倍数 `zoom` 做 smoothstep 插值。画幅边长用正偶数，帧率和帧数用正整数。`startCenter`、`endCenter` 是原图等比铺满目标画幅后，取景中心在画幅内的归一化坐标。`motionWindow` 用首帧到末帧的进度标记运动的起止，范围为 0 到 1。

```json
{
  "width": 1920, "height": 1080, "fps": 24, "frames": 96,
  "camera": {
    "startZoom": 1, "endZoom": 1.1,
    "startCenter": [0.5, 0.5], "endCenter": [0.54, 0.48],
    "motionWindow": [0.1, 0.85], "easing": "smoothstep"
  }
}
```

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/render-motion-preview.ts \
  "<原图.png>" "<相机参数.json>" "<新样片.mp4>"
```

输出到现有目录下的新文件。样片无声、无字幕。脚本核实际解码帧数、平均帧率和视频轨时长，`duration_ts × time_base` 与 `frames / fps` 的差值须在半个时基单位内。正式合成逐段核帧数和时长，叠正式声画后复验动作词和字幕遮挡。

返回输入尺寸 `inputSize`、估算的最紧裁区 `tightestInputCrop` 和横向放大倍数 `inputScaleX`。若输入增强图，数值只代表增强图。原生细节按[实际裁区](production-lessons.md#画面模糊与压缩块)另核。

正式合成沿用这套单图方案时，先按目标比例准备画布，叠字前调用 [subpixelCameraFilter](../../../../scripts/lib/subpixel-camera.ts) 保留亚像素位移。同机位拆段时共用完整运镜的 `frameCount`，`frameOffset` 填各段相对运镜首帧的零基偏移。多关键帧或分层合成用各自的正式相机试渲。

**斜分屏显影** 在原图标出分隔线两端。清晰层和模糊层共用裁区，每帧按运镜投影分隔线，逐行算交点。相邻格共用取整后的边界，按 `[左, 右)` 取列，最右格的右界填画幅宽度。整格转清时，格内共用显影进度。显影前、中、后沿斜线和四边查提前露出的清晰区、残余模糊带和白线。

慢推、纵摇或回移出现停跳时，按源 PTS 对齐试渲与成片，沿固定地标追踪位移和方向，核两版的取样方法及动画进出点。[第 33 节运镜复盘](../../../../docs/productions/chapter070/section33/retrospective.md#运镜与扇子)

### 平移时的隔帧停跳

连续运镜每个输出帧都要取当帧机位。角色可有意保留同一姿势，背景仍随相机移动。先核 PTS，再查相机时间步长、坐标取整、重复取帧和缓存键。[第 60 节](../../../../docs/productions/chapter070/section60/retrospective.md#平移时的停跳)初版每秒输出 24 帧，47 镜的机位每秒只更新 12 次。

在同一镜连续移动期间，用固定裁框对准有纹理的远景，避开字幕、人物动作、闪光和停稳段。上面 96 帧的样片可取第 24 至 56 帧（零起，末帧包含在内）。按[成片抽帧](#成片抽帧)运行 `extract-review-frames.ts`，传入样片、下列请求文件和新输出目录。改查全片时，区间两端和 `points` 中的帧号都加上镜头起点。

```json
{"frames":[{"startFrame":24,"endFrame":57,"purpose":"运镜中的静态轮廓",
  "crop":{"width":544,"height":288,"points":[[24,320,224]],"cadence":true}}]}
```

`crop.cadence` 只用于至少九帧的单点固定裁框，可与 `deltaThreshold` 同用。`ranges[].cadence.pairs` 记录相邻帧 RGB 各通道的平均绝对差（0–255），按 `fromFrame` 奇偶分组算中位数。两对一组，末尾落单的一对只计入中位数。

- `irregular-pts` 表示帧间隔波动超出舍入余量，先核时间线。`low-change` 表示两组中位数都小于 0.5，换地标或另选运动段。
- 在至少四分之三的组中，同一奇偶位置的差值不超过另一对的一半，且较大值至少为 0.5，标为 `alternating`。其余记 `no-pattern`。此筛查只提示隔帧交替，不测像素位移，也不判断整片流畅度。对照实测相机轨迹，按相同取景原速复看前后版本。

## 动作首帧与长镜头

按镜号和事件编号合并冻结的动作计划与本版实测值，再导出检查用 JSON 数组。保留原计划和冻结文件。动作检查用带帧界和字首的时间线，长镜检查只需帧率和画面段帧界。[音轨检查窗](#小范围修复与验证)按秒，[短语检查](#短语连读)还需字尾。仅当字段齐全且时间原点相同才共用文件。下文时间为全片绝对秒，帧号从 0 起，区间含首帧、不含结束帧。

1. 时间线含 `fps` 和 `shots`。每个配音段记录字符串 `id` 和整数帧号 `startFrame`、`endFrame`。需对词时另填逐字 `words`，如 `[{"char":"捂","t":361.883},{"char":"着","t":362.06}]`。也可直接读 `chars[{char,start}]`，每段只给一套字级时码。每项动作写配音段 `id`、触发词 `token` 和可见结果 `result`，再从下面三种定位方法中选一种。
2. 若整张原画一出现就能看见结果，用 `art` 标图号。画面清单的 `parts` 每镜含 `id`、`startFrame`、`frames` 和 `cuts`。每次切入记全片绝对秒 `at` 和图号 `art`，首项对应段首帧。整段只用一幅时可用 `originals: [[图号, 哈希]]`。默认找本镜中该图第一次入画的帧。只有明确从回忆等画面切回时才指定 `returnFrom`。
3. 同图变焦或局部动效用实测 `firstFrame`，在 `basis` 写清依据，如裁区、图层记录或逐帧观察。不可把计划帧抄成实测值。
4. 画面单独分段且切入时结果就可见，用 `visualId` 代替 `art`，按时间线 `visualShots[{id,startFrame,endFrame}]` 查唯一画面段。跨段切镜时保留实测帧与计划帧的差值。段内多次揭示或回切时，按每次变化另选 `art` 或 `firstFrame`。

重复词用从 1 起的 `occurrence`，词内位置用从 0 起的 `charIndex`。默认对齐触发字起音。动作的 `offsetMs` 和 `basis` 用于预先说明有意错开的时间和原因。计划帧仍须在触发词所在配音段内。跨段实测可按独立切镜 `visualId` 或局部动作的 [`firstFrameShotId`](#跨镜起手与接触) 定位。

**答话要留到哪个字** 第 68 节第 13 镜里，昴提问，总督答「心与冰并无关联」。若决定让观众看到总督说到「联」，可按这段实音和字幕切点填写。

```json
[{"id":"13","token":"总督居然","result":"总督认真作答","visualId":"13B",
  "offsetMs":-46,"basis":"随答话字幕切入总督近景","holdThrough":{"token":"无关联"}}]
```

`holdThrough` 只配合 `visualId` 使用，在同一配音段内找词。默认查末字起音对应的首帧，重复词另填 `occurrence`，指定其他字用 `charIndex`。`offsetMs` 只调整入画时机。目标帧落在画面段外时，`checks[].holdCheck.matched` 和 `timingMatched` 都为 `false`。例中画面从第 3071 帧切入，到第 3169 帧换景，应包含「联」的第 3154 帧。报告还会请求抽取入画到目标字之间的中点、画面段末帧和下一帧。按这些帧看导出片的构图和表情，连听到下一句。若有意提前切给听者，按实际表演选择停留位置，另查听者反应。

**切点和无声反应** 按触发词分行，无声动作省略 `foley`。第 57-A 节第 22 镜在「低下头」的「下」字查塔莉塔低头，用 `firstFrame` 和 `basis` 标分层变化。再按「想杀你」用 `art` 查米迪娅姆张口。脚本补抽同段相邻计划帧的中点。连看两拍间的 3.5 秒，查第二人是否提前反应。[同框反应](../../../../docs/productions/chapter070/section57-A/retrospective.md#视频-v1-的动作时序)

**只挪一个切点** 按反馈版实测切点计算目标帧，再相对词位填写偏移。[第 57-A 节 29A](../../../../docs/productions/chapter070/section57-A/retrospective.md#远景早了一秒) 要求远景晚一秒。24 fps 下切点后移 24 帧，首字「一」对应第 6780 帧，横扫另列，仍在第 6826 帧入画。

```json
[{"id":"29A","token":"一截","result":"切到三人远景","art":"visuals/roof/29A-before.png","offsetMs":958.333333,"basis":"旧切点 6779 按要求后延 24 帧，目标 6803，比触发字的显示帧晚 23 帧"}]
```

**逐渐显形** 试渲后可加 `progress`，至少记起点、中间状态和结果。全片帧号严格递增，末项等于该结果的实测首帧。用 `firstFrame` 或 `art` 时，各阶段都在实测首帧对应的配音段内。独立切镜 `visualId` 可跨配音段。

```json
[{"id":"17","token":"飞龙","result":"最前方飞龙的翼膜完全合焦","firstFrame":5583,
  "basis":"逐帧看同一头飞龙从远处靠近，辨出翼形早于合焦",
  "progress":[{"frame":5515,"label":"远处小点"},{"frame":5529,"label":"黑点拉长"},
              {"frame":5540,"label":"翼形可辨"},{"frame":5560,"label":"看清颈尾"},
              {"frame":5583,"label":"翼膜完全合焦"}]}]
```

报告的 `progressIntervals` 列出各段帧差和秒数，`frames` 收录阶段帧及可取的中点。按原速检查能否[一路跟住同一主体](production-lessons.md#连续动作与人物轮廓)。首次接触等瞬时动作可省略 `progress`，对照空隙消失前后两帧。首现恰在切点时也要看上一镜末帧。

[第 51 节屋面切点](../../../../docs/productions/chapter070/section51/retrospective.md#屋面切点)的动作表为 `[{"id":"16B","token":"裂开的屋面","result":"切到孩子身后看旧缺口","visualId":"16"}]`。在 24 fps 下，「裂」起音后的首帧是第 7008 帧。第 7007 帧仍是画面 15B，左下角已有部分缺口。这里核对的是机位切换，细节何时可见要另看原帧。

[第 52 节](../../../../docs/productions/chapter070/section52/retrospective.md#动作和切点)的三个例子。回切后要等「捂」字才露出双手，同图的鞋底接触则要查裁切范围。

```json
[
  {"id":"22B","token":"这一次","result":"从回忆回到眼前","returnFrom":"15","art":"22"},
  {"id":"22B","token":"捂着","result":"双手捂眼","art":"22B"},
  {"id":"07","token":"抵住","result":"鞋底相抵","firstFrame":2253,"basis":"切前接触点在裁区外，切入帧可见"}
]
```

**段首与回切** [第 64 节第 35 镜](../../../../docs/productions/chapter070/section64/retrospective.md#成片-v3-朝向和传剑)先见獠牙，喊「赫莱茵」才回场内。用 `art` 查传剑两人首次入画，只查 `returnFrom` 会漏掉旧版段首提前露出的 44 帧。若多个图号都画了传剑两人，逐幅看后用实测 `firstFrame`。

**同词多次落点** `followThrough` 只填同一触发词下首现后的实测落点，帧号严格递增，可跨段。脚本补抽落点前后帧和相邻落点中点。触墙、瓦崩和巨臂反折各有触发词，分行绑定拟音。局部或跨段检查填全片 `frames`。缺省时依次取画面清单总帧数、音效表全长 `duration`（秒）、最后一段结束帧。

**抛接与短动作** 第 35 镜按「扔」字起音对齐挥臂，接触剑柄当帧握紧。下例仅适用于这次 24 fps 传剑。已绑定 `foley`，运行时加 `--sound-plan`，提供含 F35-01 和 F35-02 的实测音效表。

`抛接动作.json`

```json
[{"id":"35","token":"扔","result":"持剑挥臂","firstFrame":8861,"basis":"手臂向前挥，手指仍扣住剑柄",
  "foley":[{"id":"F35-01"}],
  "followThrough":[{"frame":8866,"label":"松手","expectedFrames":5},
                   {"frame":8873,"label":"握紧","expectedFrames":7,"reviewAllFrames":true,"foley":[{"id":"F35-02"}]}]}]
```

- `checks[].followThroughIntervals` 列实测帧差和秒数。`expectedFrames` 填本拍与上一拍的计划帧差，第一段从实测首现算。未定节奏就省略，按原速判断快慢。
- `reviewAllFrames:true` 将上一拍前一帧到本拍后一帧的连续区间加入 `frames`，两端按全片边界截取。上例把 `[8865,8875)` 交给[成片抽帧](#成片抽帧)，从仍握剑看到接稳后。只给短暂换握、遮挡等需要逐帧看的段落启用。动作朝向、穿掌和速度感仍需看成片。

**逐声对时** 混音后将关键起声的事件编号绑到相应动作帧，记录分轨起声的测量方法。`first` 填实测有效起声的全片秒数，不能用排程、文件起点或峰值代填。有意错开时在该声的绑定里另填 `offsetMs` 和 `basis`，如提前 120 毫秒的气流声用 `-120`。同一口气跨镜只绑一次起声，另有远景声层才单列。

**随切镜收声** 只给需要在指定画面段前退净的声层加约束。动作或 `followThrough` 的绑定可写 `"foley":[{"id":"F12-2","stopBeforeVisualId":"13"}]`。在 `--sound-plan` 对应事件中填 `last`，即分轨最后一个有效样本的全片秒数，注明测量阈值。排程 `end` 和混音总电平都无法证明这条声层何时结束。

切点取时间线 `visualShots` 中指定画面段的 `startFrame / fps`。`last` 必须严格早于切点，起声的半帧容差不适用于收声。`foleyChecks[].stop.deltaMs` 为末样本相对切点的毫秒差，负值表示提前。缺镜号或缺实测值属于输入错误。`frames` 附切点两侧帧。[第 60 节](../../../../docs/productions/chapter070/section60/retrospective.md#火焰爆炸和耳鸣)只查爆炸耳鸣到第 13 镜的边界，坑底风声可跨镜。复听成片 AAC，确认无残响、突断或误消音。

以下用[第 56-A 节三次显形](../../../../docs/productions/chapter070/section56-A/retrospective.md#瞬移时的跑姿和阶前落脚)演示。仅摘取相关词位、切点和拟音，保留全片帧号。

`帧时间线.json`

```json
{"fps":24,"frames":8813,"shots":[{"id":"12","startFrame":2410,"endFrame":2457,
  "words":[{"char":"瞬","t":101.2975},{"char":"移","t":101.4575}]}]}
```

`画面清单.json`

```json
{"parts":[{"id":"12","startFrame":2410,"frames":47,
  "cuts":[{"at":100.41666666666667,"art":"11"},{"at":101.33333333333333,"art":"12"}]}]}
```

`声画动作.json`

```json
[{"id":"12","token":"瞬移","result":"第一次显形","art":"12","foley":[{"id":"F15"}],
  "followThrough":[{"frame":2489,"label":"第二次显形","foley":[{"id":"F17"}]},
                   {"frame":2526,"label":"第三次显形","foley":[{"id":"F19"}]}]}]
```

`音效表.json`

```json
{"fps":24,"events":[{"track":"effects","id":"F15","first":101.33425},
                    {"track":"effects","id":"F17","first":103.70925},
                    {"track":"effects","id":"F19","first":105.25094}]}
```

在仓库根目录运行。示例首现在第 2432 帧，三个起声均在半帧以内。未用 `art` 时可省略画面清单。省略后无法检查段首沿用上镜和切点帧号冲突。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/check-action-timing.ts" 帧时间线.json 声画动作.json 画面清单.json --sound-plan 音效表.json > 声画检查.json
```

其他检查按需选用。混音前的 `动作.json` 不含 `foley`。复用和长镜检查用本期完整清单。两条 `--list-reuse` 命令择一，选项按现有记录增减。

```bash
npx tsx "$tools/check-action-timing.ts" 帧时间线.json 动作.json 画面清单.json > 动作检查.json
npx tsx "$tools/check-action-timing.ts" --list-reuse 音效表.json
npx tsx "$tools/check-action-timing.ts" --list-reuse 音效表.json --layers 日常拟音.json --layers 重击.json --aliases 别名.json --ambience 环境声.json
npx tsx "$tools/screen-long-shots.ts" 帧时间线.json
npx tsx "$tools/screen-long-shots.ts" 帧时间线.json 成片.mp4 > 长镜检查.json
```

动作报告记录输入文件的 SHA-256。目标帧取计划时刻或其后最先开始显示的帧。

- `checks[].deltaFrames` 是实测首帧减目标帧。负数表示提前，正数表示延后。
- `checks[].followThroughIntervals[].deltaFrames` 是实测间隔减 `expectedFrames`。负数表示用时短，正数表示用时长。未填计划帧差时不输出此项。
- `foleyChecks[].deltaMs` 是有效起声相对实测动作帧及预设偏移的毫秒差。

首帧或动作间隔偏离计划、拟音起声偏差超过半帧、指定收声不符或切点冲突时，报告标明 `timingMatched=false`，退出码为 2。输入错误返回 1。

`heldCuts` 标出段首沿用上一段末图的相邻段。`startFrame` 是段首，`firstChangeFrame` 是首次换图帧。后者为 `null` 时整段同图，另查分层、变焦与裁切。`listed` 只表示同镜号有动作首帧落在换图帧。漏列的换图补抽前后帧，有时序要求的切点补入动作表。若 `cuts[].frame` 与 `at` 不符，以 `at` 计算，差异记入 `cutConflicts`。

传入 `--sound-plan` 后，`unboundFoley` 按音效表顺序列出未绑定到动作或后续落点的 `effects` 事件。每项保留 `id` 和实测起声 `first`（全片秒），缺实测时为 `null`。局部抽查可用整片音效表，未绑定项不影响时序结果和退出码。

`unboundFoley` 为空只说明表内拟音都已绑定。完全没有绑定时，`--sound-plan` 报输入错误。逐声复听和范围记录见[混音验收](quality-checklist.md#音效选材与混音)。

**查录音复用和底声** `--list-reuse` 读取 `events` 中 `track` 为 `effects` 的事件，单独运行，不与 `--sound-plan` 混用。

- `sourceReuse` 保留主素材 `file` 的原始统计。`materialReuse` 合并主素材、`layers` 和 `sources`。项可写编号或对象，对象按 `material`、`file`、`id` 取首个可用标识。数字与同值字符串合并，每个事件内同源只计一次。两表只列跨事件复用。
- 外部分层用 `--layers`，每份清单传一次。`events` 按唯一 `id` 匹配，核可用的帧率、起点 `start` 和源文件名。同一事件的声层只写在音效表或一份分层清单中。
- 核原录音哈希或合成记录后，用 `--aliases` 传同源映射，如 `{"leather":"cloth"}`。同一编号须指向同一素材，合成信号单独标识。成品哈希不能证明原录音同源。
- `missingDetails` 标出既无声层也无来源记录，或有未标识项的事件。对照原清单补证。`layerCounts` 按层数降序，串听密集动作，查颤音和多余起声。脚步与撞击听起来相似时，即使素材不同也试关低频层。按鞋底、地面和受力重选声音，带旁白复听轻重和步态。
- `--ambience` 读取同版 `fps`、全长 `duration` 和 `beds[{material,from,to}]`，时间为秒。`ambience.byMaterial` 按素材统计，`ambience.overall` 合并所有声层的排程，含淡入淡出。`ambience.overall.longestRun` 给出最长连续段的起止帧（不含结束帧）和秒数，无覆盖帧时为 `null`。实际听感按[混音验收](quality-checklist.md#音效选材与混音)核对。

长镜检查优先用 `visualShots`，缺省用 `shots`。只传时间线时列出超过 10 秒的候选。传入同时间线的恒定帧率视频后，每约半秒采样一次，排除底部四分之一，按各镜约 3 秒内最小的平均亮度变化排序。暗场、局部动作和频闪会影响排序，需按原速连看。[合并抽帧](#成片抽帧)

### 跨镜起手与接触

从前一镜找手离开原姿势的首帧，再找手碰到目标的首帧。按实音区分蓄力和抢拍。拟音绑在发声那一拍。

- `id` 始终指触发词所在配音段。局部动作在 `firstFrame` 填全片零起帧号，`basis` 记实测依据。
- 仅当 `firstFrame` 跨配音段时，加 `firstFrameShotId` 指向实际入画的 `shots` 段，`progress` 各帧也须在该段。独立切镜用 `visualId`。
- 同一触发词下，首现后的落点写入 `followThrough`，可跨段。

[第 67 节](../../../../docs/productions/chapter070/section67/retrospective.md#起手和落点)的两段摘录。句末「吧」起音约 425.258 秒，估计再过 460 毫秒收音。这个偏移只用于该句。

`跨镜词位.json`

```json
{"fps":24,"shots":[
  {"id":"37","startFrame":9902,"endFrame":10161},
  {"id":"38","startFrame":10161,"endFrame":10368,"words":[{"char":"吧","t":425.258},{"char":"抓","t":426.398}]}
]}
```

`跨镜动作.json`

```json
[
  {"id":"38","token":"吧","offsetMs":460,"result":"抬手","firstFrameShotId":"37","firstFrame":10078,
   "basis":"应等句尾收音。第 10077 帧还抱臂，下一帧爪子已举到头顶。"},
  {"id":"38","token":"抓","result":"抓住","firstFrame":10234,"basis":"上一帧爪子悬空，这一帧贴住头发。"}
]
```

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-action-timing.ts 跨镜词位.json 跨镜动作.json > 跨镜对时.json
```

本例退出码为 2，`deltaFrames` 为 −140、0，表示起手早了 140 帧，接触准时。V3 第 10218 帧才起手，更新首项的 `firstFrame`、`basis` 并删掉 `firstFrameShotId` 后两项均为 0。脚本只核填报值，须带声连看并查[中间姿势](#成片抽帧)。

## 握剑轨迹

按[手势与持物画法](production-lessons.md#手势与持物画法)看完整动作。刚性握持且手、剑能分别导出轨迹时，再用下列检查量出偏差。[第 92 节冰剑戏](../../../../docs/productions/chapter070/section92/retrospective.md#两场冰剑戏为什么反复改)

运行 `npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-grip.ts 握剑轨迹.json`。从两层各自的实际变换取值，统一到运镜前的同一像素坐标系，别把计划值填两遍。手绘、脱手、主动转柄或强透视镜头直接看画面。

- 顶层填 `{startFrame,frameCount,maxGapPx,maxAngleDeg,tracks}`。帧号从 0 起，`maxGapPx` 限握点偏移和剑尖落点偏差，`maxAngleDeg` 限柄与握轴夹角。按本镜构图和允许误差设值。
- 每只手填 `{hand,maxStepPx,minBladePx,samples,hits}`。按试渲定单帧最大位移，按同角度参照分别定近远手最短露刃。每帧一条 `{frame,palm:[x,y],axisDeg,weapon}`，`palm` 取手上应握住柄的点，`axisDeg` 是手形决定的指向剑尖的角度，向右为零，顺时针为正。
- 空手省略 `weapon`，有剑填 `{grip:[x,y],tip:[x,y],guardPx,state}`。从握点到护手的距离为 `guardPx`。状态选 `forming`、`whole`、`broken`，只对完整剑身查长度。每条轨迹至少含一帧完整剑。
- `hits` 按帧号列剑尖触击的 `{frame,point:[x,y],breaks}`，接点取对手当帧轮廓。接触时必须是 `whole`。不断填 `breaks: false`。下一帧断裂填 `breaks: true`，前一帧须为 `whole`，下一帧为 `broken`。无剑尖触击填空数组，刃侧接触另看原画。差异退出 2，输入错误退出 1。

## 落稳后的局部比对

从动作表分别导出两份输入，制作备注留在原表。[check-action-timing.ts](#动作首帧与长镜头) 用全片帧号 `firstFrame` 查结果何时可见。`check-contact.ts` 用输入视频内的 `startFrame` 查落稳后是否跳动。第 53 节第 17 镜始于全片 F4727，镜内第 16、41 帧对应 F4743、F4768。

同机位用到位原图对照落稳至下次触发后的连续帧。腾空、复杂透视或受力形变另行实看。[动作分层](production-lessons.md#落脚与连续接触) · [第 53 节两版实测](../../../../docs/productions/chapter070/section53/retrospective.md#两版实测)

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-contact.ts \
  "<片段.mp4>" "<到位原图.png>" "<配置.json>" > "<比对结果.json>"
```

例中三帧共向左平移两像素。按镜头改填坐标。PNG 用不透明彩图。视频按原始方向读第一条非封面视频流，须标明 BT.709、有限范围、8 位平面 YUV 420、422 或 444。

```json
{
  "startFrame": 40,
  "transforms": [[1, 0, 0], [1, -1, 0], [1, -2, 0]],
  "regions": {"heel": [337, 393, 423, 469], "toes": [467, 430, 597, 498], "tiles": [365, 497, 574, 533]}
}
```

- `startFrame` 从 0 起。`transforms` 每帧填一组 `[等比缩放, 水平平移, 垂直平移]`，按原图到输出画面的方向计算，包含裁切、推拉、边界限制和回弹。若原图左上裁掉 `left, top` 个像素再放大 `s` 倍，填 `[s, -left*s, -top*s]`。旋转、非等比变形或不同景深层各自移动时，改用分层对照。
- `regions` 在原图分别框出接触部位和邻近稳定地标。矩形为 `[左, 上, 右, 下]`，不含右边和下边。选有辨识度的纹理，避开字幕、遮挡和变光。工具每隔两个源像素取样，在预计位置横纵各 ±3 个输出像素内寻找亮度最接近的整数偏移。
- 先看 `all` 里触发前后的 `dx, dy` 和原位平均亮度绝对误差 `mae`。肢体和地标一起偏，先核相机参数。只有肢体偏，查支点和遮罩。偏移为零但误差突变，放大看轮廓、换底和投影。结果碰到搜索边界、光源或景深改变时，回看连续帧或关掉光效再比。`stats` 只汇总最大值，是否通过须看画面。

## 固定机位的局部动作

仅用于机位、光线稳定的区间。从起手前取到收势后。`still` 选动作边缘附近的窗棂等背景纹理，同框邻人应静止时另框脸部或衣领。`motion` 框住应动的眼睑、脸颊或手指。避开字幕、闪光、烟雾和无关遮挡。有意推拉或平移时，若有到位原图和逐帧等比缩放、平移参数，用[落稳后的局部比对](#落稳后的局部比对)查支点。其他情况另渲固定机位短样。

下面是[第 58-A 节点头](../../../../docs/productions/chapter070/section58-A/retrospective.md#点头时的背景)的 1920 × 1080 单镜示例。存为 `regions.json`，在仓库根目录运行。输入换成整片时，给镜内起点加上该镜全片起始帧。

```json
{
  "startFrame": 166,
  "frameCount": 62,
  "still": {
    "street": {"rect": [40, 60, 400, 630], "maxMae": 1.5},
    "roof": {"rect": [468, 36, 218, 150], "maxMae": 1.5}
  },
  "motion": {"cheek": {"rect": [892, 170, 386, 504], "minMae": 8}}
}
```

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-locked-shot.ts 片段.mp4 regions.json
```

- 视频从零计帧，至少两帧。矩形按未旋转的原尺寸填 `[左, 上, 宽, 高]`，与 `check-contact.ts` 的右下角坐标有区别。`still`、`motion` 各至少一处。
- 每帧与起始帧逐像素比较，按区域求平均绝对灰度差（0–255）。`peakMae` 是区间峰值，`peakFrame` 是首次达到峰值的比较帧。静止区峰值不超过 `maxMae`，动作区峰值不低于 `minMae`。阈值按同机位静止段的编码波动与目标动作幅度选，示例数字仅适用于该样本。
- 指尖、发梢等连续平移时，给 `motion` 的选区加 `"step":{"maxStepPx":4,"radius":16}`。固定框选一处能贯穿全段的独特纹理，避开静止大块背景。按试样、帧率和动作幅度选每帧允许的像素数。水平和垂直搜索半径均为 `radius`，须大于限值且不超过 64，四周留足空间。故意跳切、推镜或形状大变时另看片。
- `displacement.peak` 报相邻帧间位移最大的后一帧 `frame`、横纵位移 `dx/dy`（右、下为正）、直线距离 `px` 和匹配后的平均灰度差 `residualMae`。距离超限、前帧采样全同或最佳匹配并列均不通过，后两种见 `ambiguousFrame`。脚本每帧在原框抽样比对下一帧附近的纹理，无法跟随移出选区的物体。边界命中、残差大或换画时，直接看前后帧，必要时换框或缩短区间。
- 查短暂变糊时，在静止区或动作区的纹理框加 `minEdgeRatio`（0 < 值 ≤ 1）。`edges.ratio` 是各帧横纵相邻像素平均绝对灰度差的最小值除以最大值。低于阈值或全段无纹理时不通过。对照 `edges.weakestFrame` 和 `edges.strongestFrame` 排除遮挡。整段都糊时仍须与母图比细节。
- [第 67 节第 12 镜](../../../../docs/productions/chapter070/section67/retrospective.md#静止背景)对单镜取 `startFrame: 0`、`frameCount: 202`。拱门选区 `{"rect":[608,192,128,166],"maxMae":1.5,"minEdgeRatio":0.85}` 的比值从 V2 的 0.565 变为 V3 的 0.992。选框需避开经过拱门下方的爪子。
- 回看峰值帧前后，排除光影和遮挡。邻人和背景一起偏，查机位。只有邻人跟动，重分人物层。纹理突然变糊，查[补景切换](production-lessons.md#同机位的人物反应)。动作区变化过小，先核选框，再查是否误用定格帧。修后用同一组有效选框复测，原速看动作是否自然。

## 双语字幕与时间线

自动核对的条件见[冻结对齐](state-tool.md#执行与证据)。要查逐条差异和留白，或输出改名、有多版时，在仓库根目录指定实际采用的两份文件。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-cue-timing.ts timeline.json cues.tsv
```

- `timeline.json` 含 `fps`、`frames` 和有序的 `shots`。每个配音段记 `id`、全片起帧 `frame`、帧数 `count` 和 `cues`。字幕的 `start`、`end` 用段内秒数，乘帧率四舍五入后加 `frame`。可跨画面切点，但不能越过所属配音段。双语正文用 `zh`、`en`。
- `cues.tsv` 无表头，每行依次为段号、全片首显帧、退场帧、中文、英文，制表符分隔。首帧为 0，退场帧不显示该条。脚本逐行核顺序、帧号和原文，不核音轨。
- 独立运行时，`inputs` 列两份输入哈希，`gaps` 列段内相邻字幕的空档。`afterCue` 从 1 起算，`gapFrames` 是下一条首显帧减本条退场帧，允许为零。实际停顿另听录音。[第 88 节](../../../../docs/productions/chapter070/section88/retrospective.md#成片-v3)第 24 镜笑点前空了 6 帧，第 31 镜转折前空了 7 帧。

[动作检查](#动作首帧与长镜头)和[发布稿口播栏](delivery-and-publishing.md#打包)用全片秒数。各脚本的 `shots` 结构不同，按用途导出，保留原时间线。

## 无字停顿

用停顿展示动作时，先按实音确定要看清的连续帧 `[startFrame, endFrame)`。再从实际切镜表扣掉两端转场，填可用画面 `[clearStartFrame, clearEndFrame)`，这一步不扣字幕。帧号和字幕共用起点，首帧为 0，结束帧不计入。

```json
{"fps":24,"holds":[{"startFrame":6815,"endFrame":6827,"clearStartFrame":6815,"clearEndFrame":7031}]}
```

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-caption-layout.ts \
  --clean-holds holds.json captions.ass
```

[第 55-A 节第 27 镜](../../../../docs/productions/chapter070/section55-A/retrospective.md#正片第一版)从第 6808 帧开始叠化，第 6815 帧画面才清楚，下一句字幕在第 6827 帧出现。本例有 12 帧无字画面，其他镜头按动作需要定时长。脚本检查预留帧是否全在可用区间内，以及所选字幕样式有无占用这些帧。转场是否结束、其他图层是否遮挡、动作是否到位，仍需抽帧实看。

`--clean-holds` 适用于恒定整数帧率和标准百分秒时间戳，一次传一份 ASS。分段时间轴按各段原点换算帧号，逐份检查。多份 ASS 的整体版式仍按原命令一起核对。使用 PNG 图层时，按图层实际显示帧做同样的区间检查。两种方式均按[成片终检](quality-checklist.md#成片终检)实看动作到位和字幕退净后的有效停留。

## 成片抽帧

按[终检清单](quality-checklist.md#成片终检)把同版动作、正式相机、长镜与反馈报告的 `frames` 合并为一次抽帧请求。单项可直接传含非空 `frames` 数组的报告。`--cuts` 只估算画段，须用实际取景核出帧号再补入请求。

**按反馈版本取帧** 先对照交付记录选 MP4 和切镜表。恒定帧率用 [locate-feedback.ts](../scripts/locate-feedback.ts)。可变帧率跳过定位命令，直接按下文的 `timeMs` 抽帧，省略 `expectedVideo`。

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/locate-feedback.ts" 切镜.json --version V2 --fps 24 --cuts-sha256 切镜表哈希 --video-sha256 成片哈希 07:47 > 定位-V2.json
```

切镜表只选一种画面清单。从第 0 帧连续覆盖全片，含起帧、不含结束帧。`frames` 可从末段推算，`fps` 缺失时用 `--fps` 补齐。

| 画面清单 | 每段字段 | `sameArt` 复用依据 |
| --- | --- | --- |
| `scenes` | 镜号 `id`、唯一画段名 `visualId`、`frame`、`endFrame`、原图路径 `art`、文件哈希 `sha256` | 按清单声明的原图哈希匹配，改名仍能找到。实际文件另用[裁切检查](production-lessons.md#画面模糊与压缩块)核验。 |
| `segments`、`list` 或 `shots[{id,f0,f1,frames}]` 中的 `frames` | `id,f,end` | 按画号 `art` 匹配，省略时用画段 `id`。嵌套画段取外层 `id` 作镜号。 |
| `shots` 按镜头给起帧和帧数 | `id,frame,count` 或 `id,frame,frames` | 按 `art` 或唯一镜号 `id`。可带 `cues`，镜界按画面算。含配音字时只认带 `videoSource` 的 `frame/count`。同镜有多幅 `drawings` 时只定位到镜。`drawingCount` 是素材数，换图、叠画和复用按成片另核。 |
| `visualShots` 或按画面分段的 `shots` | `id,startFrame,endFrame` | 按 `art` 或画段 `id`。这种格式的 `shots` 含配音字时另配 `visualShots`。 |

- 时码填 `分:秒[.毫秒]`。`matches` 列出当前画段、前后不同原图和复用段。用 `scenes` 时，输出的 `shotId` 是镜号，`id` 是原图路径。
- `--version` 标明反馈版。定位时用 `--cuts-sha256` 核切镜表，抽帧时才核 `--video-sha256` 指定的 MP4。哈希取自该版验收记录，缺失时省略对应参数，另查交付记录。帧数和配音相同也可能换过画。
- 跨镜反馈先定位起止时码和疑点，沿动作往前找起势，往后看到收势或反应。换声或调序后，按镜号、原话和动作重找新版帧号。
- 跨版加 `--target 新版时间线.json --target-version V3`，可另给 `--target-fps`、`--target-cuts-sha256`。两版都写了字符串 `episode` 时，节号不符会报错。缺项时自行核节号。`segments`、`list`、`visualShots` 须显式给 `shotId`。按画面分段的 `shots` 缺 `shotId` 时用 `id`。
- `target.matches` 按稳定镜号合并相连画段，给出新版回看范围，含首帧、不含结束帧，时码向上取整到毫秒。缺镜或同号画段不相连看 `issue`。拆镜、改号另查原话与动作。顶层 `frames`、`expectedVideo` 始终属于反馈版。[第 61 节](../../../../docs/productions/chapter070/section61/retrospective.md#下一节优先检查)的 07:47 在 V1 是 40，V2 是 39a。
- `定位-V2.json` 可直接抽帧。合并同版请求时保留 `expectedVideo`，用 `totalFrames` 和 `fps` 核帧数与时序，PTS 按显示顺序连续，DTS 按包序严格递增。`expectedVideo.sha256` 对应 MP4，顶层 `sha256` 对应切镜表。

**抽帧请求** 每项填非空 `purpose`，选零起显示帧号 `frame`、毫秒 `timeMs` 或区间 `[startFrame,endFrame)`。`timeMs` 从成片首帧起算，取非负整数，按采用音定位时计入片头和留白。

```json
{"frames":[
  {"frame":0,"purpose":"片头首帧"},
  {"timeMs":5000,"purpose":"落脚词位"},
  {"startFrame":105,"endFrame":128,"purpose":"腾空至站稳的侧脸",
   "crop":{"width":180,"height":144,"points":[[105,240,280],[115,350,160],[127,470,245]],
           "context":{"before":[85,210,285],"after":[141,480,248]}}},
  {"startFrame":119,"endFrame":128,"purpose":"前脚和台阶",
   "crop":{"width":320,"height":178,"points":[[119,340,700]],"deltaThreshold":20}}
]}
```

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/extract-review-frames.ts \
  "<成片.mp4>" "<帧请求.json>" "<新抽帧目录>"
```

拼图后或复用抽帧前，按本工具的 `manifest.json` 核对已登记的全图和局部 PNG。缺图或字节变化时，按报错文件名定位，核源视频后从同版重抽。`--verify` 不解码视频，也不检查抽帧请求是否漏选。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/extract-review-frames.ts --verify "<原抽帧目录>"
```

脚本忽略标记丢弃的包。`timeMs` 按源 PTS 取当时正在显示的帧及前后各一帧。首尾只取存在的邻帧，末帧结束时刻不在片内，时长未知时只接受到末帧起点。[动作首帧检查](#动作首帧与长镜头)在零偏移时取起音处或之后开始的第一帧。若起音落在一帧中途，两者相差一帧。[坦萨点头](../../../../docs/productions/chapter070/section54-A/retrospective.md#第-18-镜坦萨点头)

**连续区间**　取起始帧到 `endFrame - 1`，不填 `crop` 就只取全图。上例连续取第 105 至 127 帧，另存 23 张侧脸和 9 张脚部局部。侧脸还补取第 85、141 帧。重叠部分保留两份局部，全图只存一次。

- 用合成记录或原尺寸样帧定框。`width`、`height` 为像素宽高，`points` 每项是整数 `[帧号,左,上]`。单点固定在区间首帧的位置。移动时从首帧标到末帧，帧号严格递增，中间逐帧线性插值取整。转向处补标，切机位另开区间。脚本只按给定坐标裁图，主体是否出框要看全图。
- `manifest.json` 的 `ranges[].pointSamples` 统计单点请求（含时码邻帧）覆盖的不同帧数。区间补齐其余帧。`frames[].crops` 记裁框、路径和哈希。局部图在 `crop-序号/`，按全图帧号排列。
- 镜内帧换成正片帧要加上镜头起点。[第 56-B 节](../../../../docs/productions/chapter070/section56-B/retrospective.md#第一次复查漏掉了什么)第 39 镜从全片第 14099 帧开始，镜内 307 至 342 帧对应 `startFrame: 14406`、`endFrame: 14442`。

**短动作漏检** 按实际起势和收稳时点选帧。[第 67 节第 40 镜](../../../../docs/productions/chapter070/section67/retrospective.md#导出和验收)里，V2 的三次转眼全在镜内第 0、47 帧之间。对该单镜 MP4 在 `frames` 加入下项，连续看双眼和眼角。取全片时把两个边界和裁框点的帧号都加上 10630。

```json
{"startFrame":15,"endFrame":47,"purpose":"转眼、停留和看回","crop":{"width":512,"height":288,"points":[[15,683,248]]}}
```

这 32 帧原先全部漏抽。补取后顺序看局部，再带声看全景，判断视线和节拍。

**动作前后**　连续区间外的两端姿势可用 `crop.context` 补取。`before`、`after` 各填一个 `[帧号,左,上]`，沿用裁框宽高。前者早于 `startFrame`，后者从 `endFrame` 起。只补两帧的全图与局部，不跨空档插值，不计入 `pointSamples` 或相邻帧差。只有一侧可见时另取单帧或短区间。

[第 59-B 节的右袖](../../../../docs/productions/chapter070/section59-B/retrospective.md#为什么修好了手还要返工)以第 42 镜起点 11155 加镜内帧号。屈肘时查连续帧，另看 11400（07:55 垂袖）和 11544（08:01 举稳）。按 `ranges[].context` 找同号全图和局部，并排看肩、肘、腕，带声复看整段。取齐帧数只说明抽样范围。

**色块跳变** 固定裁框覆盖可疑边缘和周围背景。仅单点且至少两帧时可设 `crop.deltaThreshold`，取 0–254 的整数。相邻帧任一 RGB 通道绝对差大于阈值，该像素计一次。`ranges[].delta.pairs` 记 `fromFrame`、`toFrame` 和 `changedPixels`，`peak` 给出首个最大值所在帧对。计数含主体、运镜、字幕、飘雪和压缩的影响，只用于定位。

先看峰值前后，再看旧版异常位置和整次回摆。两版时序相同就对齐同框同帧，否则按动作重新定位。隔离补景变化时，另在编码前锁定机位、关闭粒子，排除两帧运动物体覆盖的区域。

**平移卡顿** 对固定地标裁框加 `crop.cadence`，读 `ranges[].cadence`，核奇偶帧变化是否反复交替。选区与限制见[平移时的隔帧停跳](#平移时的隔帧停跳)。

[第 58-B 节手边的雪地](../../../../docs/productions/chapter070/section58-B/retrospective.md#手边的雪地)取 `[1978,1997)`，左上角 `(750,30)`，裁框 `486×684`，阈值 20。第 1979 至 1980 帧的变化像素从 15,780 降至 1,134，新峰值在第 1990 至 1991 帧。

输入须为每个视频包对应一帧、各帧 PTS 唯一的成片。脚本合并同帧用途，一次解码并核源时间戳与输出数量。清单绑定成片、请求和 PNG 的 SHA-256。画面按[成片终检](quality-checklist.md#成片终检)实看。

## 仓库依据

通用实现从 `package.json`、`scripts/check-re0-intro.ts`、`scripts/lib/re0-intro-contract.ts` 和技能的 `scripts/` 查起。第 28 节的对齐、渲染、返修脚本路径相对于 `data/productions/chapter070/section28/video-v1/`，详细证据索引见[制作复盘](../../../../docs/productions/chapter070/section28/retrospective.md)。
