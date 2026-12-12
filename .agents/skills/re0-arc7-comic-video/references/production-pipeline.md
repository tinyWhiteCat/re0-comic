# 制作工具与复现边界

本页记录脚本入口、已知限制和音画实现。阶段顺序见[执行规则](execution.md)，规格与验收分别见[默认规格](production-defaults.md)和[验收清单](quality-checklist.md)。命令从仓库根目录运行。

## 运行前检查

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-env.ts
```

Node 版本按 `package.json`，目前为 `>=22.12.0`；依赖缺失时先运行 `npm ci`。`check-env.ts` 自动检查 Node、`node_modules`、FFmpeg 的 `libx264`/`aac`/`ass`/`perspective` 支持，以及 `Noto Sans CJK SC` 与 `DejaVu Sans` 是否真实匹配（若在 macOS 等环境回退为 `PingFang.ttc`，会输出告警；传 `--strict-fonts` 则作为阻塞项报错）。云端调用沿用当前环境的代理与 CA 信任，日志不记录密钥。

镜头动效需要实现参考时查 `.agents/skills/video-shotcraft/SKILL.md`。缺失时先确认 `scripts/install_skill.sh` 存在，再按需运行 `bash scripts/install_skill.sh`。

正式开工与试听的确认范围见[阶段依赖](execution.md#阶段依赖)。

## 找到当前版本

按[采用指针与状态文件](state-tool.md#一份状态与明确依赖)定位本轮版本。核实际路径、哈希和本地音轨、模型、缓存及脚本是否可用。

## 已有脚本能做什么

| 入口 | 能力与限制 |
| --- | --- |
| `scripts/check-re0-intro.ts` | 核片头计划、实际请求和缓存身份。选择冰糖时加 `--check-body` 核全组默认参数、禁 `style` 与正文禁重复片头。 [片头检查](#片头读法与缓存检查) |
| 技能的 `scripts/read-stage.ts`、`search-errors.ts` | 按阶段、岗位或风险读取规则，按阶段和问题检索历史案例。 [按需阅读指南](reading-guide.md) |
| 技能的 `scripts/production-state.ts`、`check-storyboard-sources.ts`、`check-caption-layout.ts`、`check-release-package.ts` | 分别校验阶段依赖和证据绑定、分镜原著来源哈希和锚点、ASS 布局及时间重叠、发布 ZIP 条目与完整性。剧情与画面对应仍按[原著校对](source-fidelity.md)审查。 |
| 技能的 `scripts/check-title-layers.ts` | 核对题字图层、两份清单和系列片尾轮廓。见[片头片尾图层核对](#片头片尾图层核对)。 |
| 技能的 `scripts/extract-review-frames.ts` | 按成片帧号或动作词时码抽取 PNG，核输出帧与源时间戳。用法见[成片抽帧](#成片抽帧)。 |
| 技能的 `scripts/render-motion-preview.ts` | 保留超分/高分原图细节，用单张原图和相机起止参数试渲短片。用法见[单镜运镜试渲](#单镜运镜试渲)。 |
| 技能的 `scripts/check-phrase-gaps.ts`、`check-action-timing.ts`、`screen-long-shots.ts` | 按字尾和下一字起音筛查[词内停顿](#短语连读)，按实音与画面分段核[结果首帧和长镜头](#动作首帧与长镜头)。 |
| 技能的 `scripts/check-contact.ts` | 按实际运镜对齐原图与编码帧，检查停稳后的支点和背景。用法见[落稳后的局部比对](#落稳后的局部比对)。 |
| `src/server/openai-camera.ts`、`src/server/camera-render.ts` | 工作台规划运镜后用本地 FFmpeg 合成，支持 720p 预览。完整节成片另按生产规格对齐实音、烧录双语字幕。 [工作台入口和参数](../../../../README.md#使用-openai-编排运镜和转场) |
| `src/server/mimo-tts.ts` | 工作台冰糖语音的服务入口。独立制作先核可用的合成脚本和真实请求，旧版 MiMo CLI 参数见[语音接口记录](../../../../docs/mimo-tts.md)。 |
| `npm run voice:fish`、`npm run voice:gemini` | 按完整意群输入稿件。选择 Fish 音色时明确设置 `OPENROUTER_TTS_VOICE`。Gemini 的 Leda 归档候选用 `--profile leda`，其他 Gemini 音色显式指定 `--model` 和 `--voice`。 [Fish 音色档案](../../../../docs/voice-profiles/fish-audio-gentle-female-a.md) · [Leda 音色档案](../../../../docs/voice-profiles/gemini-leda.md) |
| 当期目录中的对齐、混音和渲染脚本 | 先读参数及依赖，再按采用分镜、音轨和时间线运行。仓库只跟踪通用阶段检查和片头校验等入口。旧脚本的 `--help` 是否只读，以脚本实际实现为准。 |

## 第一节已有输入的复现顺序

第一节的脚本参数、依赖、固定版本和完整命令链集中在[历史工具链快照](history/section01-toolchain.md#第一节已有输入的复现顺序)。

## 制作下一节时怎样复用

优先复用配置入口。按[中断与迁移](execution.md#中断与迁移)核本期计划、旧工具和写入范围，特别查镜号格式、镜数、首尾设置、音效编号及 `root` 拼接后的绝对路径。口播别名和显示文本分开。旧 `prepare-chapter-expressive.ts` 的 `speechText` 仅调整标点和空白，接入词组别名需要单独实现 `pronunciationOverrides`。

## 音画实现要点

### 片头读法与缓存检查

合成或复用前，对照用户指定的片头口播全文检查实际请求。只调整读法、语速或停顿时，保留指定口播的全部词句。默认使用[片头合同](intro-contract.json)。本节指定文案与默认稿不同时，留存本节规则，并用 `--policy` 指向该文件。请求 JSON 记录 `{ endpoint, body }`，认证信息由服务传入。以下为冰糖的全组校验示例。

```bash
npx tsx scripts/check-re0-intro.ts \
  --check-body \
  --plan data/productions/chapter070/sectionNN/video-vN/mimo-plan.json \
  --direction data/productions/chapter070/sectionNN/video-vN/voice-direction.json \
  --request-context data/productions/chapter070/sectionNN/video-vN/tts/records/intro-request.json
```

使用 Fish Audio 或 Gemini 时，用 `--plan` 和 `--direction` 校验片头计划，另存实际请求并核对口播、模型、音色和参数。分别检查片头和正文是否按本期计划合成，再核实际采用音与最终 AAC。

检查 MiMo 缓存时同时传 `--cache-record`、`--cache-audio` 和独立的 `--content-verification`。缓存身份 `identitySha256` 绑定规则版本、显示稿、口播稿、模型、声线及实际合成参数。实际音频哈希、缓存身份和独立内容证据都须匹配。参数说明可用 `npx tsx scripts/check-re0-intro.ts --help` 查看。

内容核对可存 `tts/records/intro-content-verification.json`，字段包括 `policySha256`、`audioSha256`、`method`、`literalBrandVerified`、`yuanZhuVerified`、`evidenceFile`、`evidenceSha256`。`policySha256` 使用检查器输出的规范化规则哈希。`evidenceFile` 可用绝对路径，或相对内容记录的路径。独立证据须绑定可复核的原始结果和音频哈希。

`raw-asr` 需要真实 `recognizedText` 和与其一致的 `rawResult.text`。`listening` 需要实际试听和两项读法检查。转写只给出数字 `0` 或字母近音时，对照实际录音的音节边界和声学证据。校验器核身份和证据，输出的 `actualListening` 为 `false`。

取包含品牌句和首句正文的采用音，分别检查 R、E、「零」的词内连读、「零」接篇名的短换气、整句语速及句尾接正文的留白。用音节起止定位停顿。比较整句语速时，可用音节数除以从首音节起音到末音节收音的时长。成片从实际 AAC 复核首尾音节和接缝，按采用音检查中英字幕。保留原始转写、测量和试听范围。只有技术证据时记 `actualListening: false`，用户反馈按实际确认范围另记。[配音清单](quality-checklist.md#配音) · [第 47 节片头复盘](../../../../docs/productions/chapter070/section47/retrospective.md#片头读音与画质)

### 其他音画要求

- MiMo 不提供逐词时间。正式字幕从冻结的采用音频另行对齐。第 28 节的 `alignment/align-ctc.ts --only <镜号或 intro>` 可更新一组，依赖本地 ONNX 模型和 `sherpa-onnx-node`，需先检查模型、运行库和配置路径。逐组缓存核模型、脚本、实际音频与显示稿、口播稿。对齐结果由 `alignment/build-subtitles.ts` 组成字幕；`alignment/audit-timing.ts` 用独立识别结果检查实音锚点。
- 第 28 节的 `render/render-video.ts` 接受 `--root`、`--jobs` 和 `--sample`。它读取本节时间线、相机计划、图层、ASS 和混音，按段合成，字幕在运镜后烧录。布局尺寸、样式和取样参数按本期实际计划。第 28 节的渲染和校验脚本属于本节工作区，迁移前检查其中相对路径、缓存键和帧率。
- `render/verify-video.ts --frames` 会从当前渲染清单定位 MP4、核文件哈希、解码和抽帧。要查样片，渲染和验收都传同一个 `--sample` 值。输出当前版本报告后，再按[终检清单](quality-checklist.md#成片终检)实看声画。

## 小范围修复与验证

1. 冻结旧采用目录和时间线。取实音或哈希匹配的对齐结果作裁接依据。按本期采样率和帧率换算样本边界，比例无法整除时使用一致的有理时间基准，避免逐段舍入累积。
2. 整帧对齐后按 `deltaFrames = newFrames - oldFrames`、`deltaSeconds = deltaFrames / fps` 更新时序。仅在替换点之后正文、原音和相对时序都相同时，才整段平移字幕、镜头、配乐与音效，否则重对齐受影响的区间。 [第二节案例](section02-lessons.md#局部替换的同步与验收)
3. 等长补录也会改变音节入点和字幕边界，按新实音更新相关 cue 及声音事件。画面与字幕时间未变时可复制视频流；字幕烧录起止改变时只重编相应段。合片核对视频包哈希、时间戳、实际帧数和段界，再按一致区间继承画面证据。第 28 节可参考 `render/check-patch-isolation.ts`。
4. 对旁白、混音 WAV 分别逐样本比较补丁窗外的 PCM。再按有效采样时间对齐两版 AAC 解码结果，记录窗内外的差值 RMS、峰值和异常时点。局部重编时同时核复用 AAC 包的负载、时间戳、时长与标志。后续改版沿用已修正的读音时，按新时间线定位这些词，对照上一采用版的解码窗，登记实际一致范围。复看最终画面进出点与更新的字幕，并从最终 AAC 连听目标词、补丁接缝和邻句。无法试听时分别登记实看的画面和完成的音频技术检查。 [第 28 节成片复盘](../../../../docs/productions/chapter070/section28/retrospective.md#配音字幕与成片)

声明时长与实解帧数分别核。选一段非整秒短样，将首末帧的呈现时间差加上末帧显示时长，与容器声明及对应音频样本的时长对照。恒定帧率下，N 帧应占 N / fps 秒，按这个时长接下一段。局部重编需要逐包保住解码顺序时，先检查原 I/P/B 与 B 参考帧，做一段等长试编。合片比较 PTS、DTS、包时长、标记及编码配置。复制 AAC 时核实未改包的字节及起始跳过样本信息。 [第 32 节封装与重编](../../../../docs/productions/chapter070/section32/retrospective.md#封装短样与局部重编)

核混音与最终 AAC 的对时，使用同一时间原点的混音、成片和实音时间线。`shots` 每项含字符串镜号 `id`、起止秒数 `start` 和 `end`。在仓库根目录运行以下命令。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-audio-offset.ts 混音.wav 成片.mp4 时间线.json
```

脚本保留音轨起始时间，统一解码为 16 kHz 单声道。每镜从混音选一段 0.1 至 0.5 秒的有声样本，两端为 ±100 毫秒搜索留足空间。参考窗与各候选窗分别去均值、按能量归一化。JSON 里的 `start`、`count`、`offset` 都以 16 kHz 采样为单位，正偏移表示成片声音较晚。逐镜相关峰唯一、相关系数至少 0.99 且偏移为零时，抽查通过。

退出码 1 表示输入或执行出错，2 表示有偏移或证据不足。遇到短窗、静音、越界、弱相关或多个相近峰值，另选邻近有声段复测，核容器时间戳、跳过样本和尾部填充。抽段结果只覆盖报告内的窗口，读音和听感另验。 [第 52 节片头取样越界](../../../../docs/productions/chapter070/section52/retrospective.md#复核范围)

发现窗外连续解码有残差时，先核 AAC 包字节一致性。定位差值的时点、持续区间和频段，测它相对原声的电平。再从补丁窗后的同一时码分别初始化两版解码，留出预卷后复测同一窗口。感知噪声替代（PNS）等解码器状态会受前序包影响。分别记录包字节、连续解码残差和独立解码结果，注明逐样本一致的对象与区间。

### 句末声调与旁白补丁

同一专名反复出现时，按采用文稿逐处定位。若遇句首识别漏字或强制对齐置信偏低，对照同声线的句中读法、源录音和制作音的有声区间，核音节完整性与剪接点。

多音字按词义和上下文确认读法。用户指定读音时，在口播计划里记录语音组、具体词位及带声调的拼音。读音覆盖限于指定位置，其余同字按各处词义判断。用 ASR 和强制对齐定位，再结合相邻音节分别听辨原音和候选。需要声学佐证时，按疑点对照韵母共振峰、基频走势及音节时长。

补录沿用已采用的声线和合成参数。按触发位置带上下文，句首可加入短引导句或前文末句，句末声尾不全可加辅助后句。找低电平停顿作裁点，确认该处的完整词组、换气及下一词的轻起音。有安全接点时用原窗样本数等长替换。需要腾出时间时，仅裁实测无有效语音的停顿，保留两侧音节的原采样和自然断句。按需用尾部静音补齐，记录裁掉和补入的样本数，保留原语速与音高。缺少安全接点时重新合成受影响语义组。重试次数按[补录上限](production-defaults.md)。

若接缝后的词变得含混，用同长短窗对比原音和接回后的音。切点已落进下一词的轻起音时，把接点前移到安全的位置，复核起音的原采样及实际字幕入点。 [第 48 节补录](../../../../docs/productions/chapter070/section48/retrospective.md#成片-v2-配音与字幕)

原始服务音频、归一化采用音频各留哈希，例如 `sourceAudioSha256` 与 `audioSha256`。在冻结混音中只替换对应旁白贡献，用固定增益按原有声道映射匹配，记录旁白增益和总增益。在有配乐和无配乐版本分别核窗外样本。完整补录句仍处在原字幕窗时可沿用窗口，同时刷新逐词时序。新音超窗时按实际边界重排。 [第五节句末声调案例](section05-revision-lessons.md#句末声调与最小音频修复)

## 短语连读

从本期稿里挑出应一口气读完的人名和后词、重复词或剪接处。按本句语气和相邻自然读法选间隔上限。下例用 120 毫秒区分第 51 节两个版本，仅作复测示例。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-phrase-gaps.ts 时间线.json 14 昴越看越怕 120
```

用配音段 `id` 查 `shots`，该段提供 `chars[{char,start,end}]` 或 `words[{char,t,end}]`，时刻单位为秒。脚本逐次匹配短语，计算下一字起音减前一字字尾，超过上限时返回 2。找不到短语、时码无效或缺字尾返回 1。仅有字首时回听实音，不能用下一字起点充当前一字字尾。跨段短语按原录音完整意群连听。

复核标记处及前后句，区分实际断词、自然停顿与对齐误差。按实音重排变化段，检查字幕、画面和拟音。即使间隙符合预期，也要听清实际措辞，逐句对照显示稿。[第 51 节「昴越看越怕」](../../../../docs/productions/chapter070/section51/retrospective.md#动作与旁白)

## 片头片尾图层核对

先把本期片头、片尾分别与[归档题字、成片预览和片尾原图](style-reference.md#运镜字幕与片头片尾)并排。标明哪一层偏了，哪一层保留。第 54-A 节 V1 只需改片头，V2 重画了正确的片尾，V3 才恢复原版。 [三版对照](../../../../docs/productions/chapter070/section54-A/retrospective.md#片头片尾)

核对合成脚本实际读取的路径。沿用第 54-A 节目录结构时，生成题字和渲染清单后从仓库根目录运行下列命令。第二个参数可省略，默认读[第 02 节归档原图](style-reference.md#片尾放置与抽查)。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-title-layers.ts \
  "<本期 video 目录>" "<系列片尾透明原图.png>"
```

- 计算 `titles/intro.png`、`titles/outro.png` 的 SHA-256，逐一核对 `titles/title-assets.json` 的 `intro.sha256`、`outro.sha256` 及 `visual/manifest.json` 的 `intro`、`outro`。核系列原图哈希及清单中 `sources.outro` 或旧版 `sources.mark` 的 `sha256`。若声明复用排好位置的图层，另查 `sources.outroPlaced.sha256`。目录或清单格式不同时，沿实际读取路径做等价核对。
- 片尾缩放和定位会改变文件哈希。脚本按可见笔画裁去透明边距，对照宽高比、整体轮廓和英文小字区域，输出右侧及底部留边。比较只用透明度，不判断颜色和片头笔意。退出码 1 表示文件或记录有误，2 表示来源缺记录或外观差异值得复查，0 表示未触发警报。脚本只读文件。
- 轮廓相近也要实看字形、颜色和入场效果。片头看完整显影、正文首句接入、题字退净。片尾看末条字幕退场、淡入中点和末帧。合成后与项目原图并排，确认笔触、英文、留边和机位。时序没变时用同帧号比对返修前后。

## 单镜运镜试渲

按本镜方案填输出画幅、帧率、帧数和相机参数。画幅边长用正偶数，帧率和帧数用正整数。`startCenter`、`endCenter` 是原图等比铺满目标画幅后，取景中心在画幅内的归一化坐标。`motionWindow` 用首帧到末帧的进度标记运动的起止，范围为 0 到 1。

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

在现有目录指定新的输出文件名。样片为单镜、无字幕、无声短片。脚本先核对实际解码帧数和平均帧率，再比较视频轨时长 `duration_ts × time_base` 和计划时长 `frames / fps`，容许半个时基单位的舍入差。正式合成也要核各段实解帧数和时长。连看实际编码并抽首、中、末帧，按[运镜与表情](production-lessons.md#运镜与表情)核取景。实音触发和字幕遮挡在叠正式声画后复验。

单镜试渲已调用 `scripts/lib/subpixel-camera.ts` 的 `subpixelCameraFilter(camera, frameCount, frameOffset = 0)`。制作当期正式合成脚本时沿用同一函数。按目标比例准备原图或连续动作帧，传入相机计划和完整运镜的帧数，在叠字幕和字标前按源画布坐标取样，保留小于一个像素的位移。同一机位拆成静帧和动作帧时，各片段传同一个完整帧数，`frameOffset` 传该片段相对运镜首帧的零基偏移。调用脚本负责实际输出的帧数、帧率及画幅。 [共用取样函数](../../../../scripts/lib/subpixel-camera.ts)

首轮从正式编码选实际出现的慢推、纵摇或同机位回移。按源 PTS 对齐连续帧，沿固定背景地标核取景方向、停步和反向跳动。遇到停跳时，查看正式合成的滤镜，确认它与样片共用取样函数。动画进出点另查机位和固定背景。 [第 33 节运镜复盘](../../../../docs/productions/chapter070/section33/retrospective.md#运镜与扇子)

## 动作首帧与长镜头

从仓库根目录运行。沿用本节已有时间线和画面清单，格式不同就导出所需字段。时刻为全片起点起算的秒数，帧号从 0 起，区间含首帧、不含结束帧。工具只读输入，示例中的报告请写入本次制作的新目录。

1. 时间线含 `fps` 和 `shots`。每镜记录字符串 `id`、`startFrame`、`endFrame`。需要对词的镜头另有逐字 `words`，如 `[{"char":"捂","t":361.883},{"char":"着","t":362.06}]`。也可直接读 `chars[{char,start}]`，每段只给一套字级时码。动作表的 `id` 指触发词所在的配音段。
2. 若整张原画一出现就能看见结果，用 `art` 标图号。画面清单的 `parts` 每镜含 `id`、`startFrame`、`frames` 和从段首开始的 `cuts`，每次切入记 `at` 和 `art`。整段只用一幅时可用 `originals: [[图号, 哈希]]`。默认找本镜中该图第一次入画的帧。只有明确从回忆等画面切回时才指定 `returnFrom`。
3. 同图改变取景或画面叠加动效时，用实际取景、图层记录或逐帧观察得到的 `firstFrame` 代替 `art`，在 `basis` 说明依据。不可把计划帧抄成实测值。重复词用从 1 起的 `occurrence`，词内位置用从 0 起的 `charIndex`。有意抢先或延后时，事先按演出设计写 `offsetMs` 和 `basis`。
4. 画面单独分段且切入时结果就可见，用 `visualId` 代替 `art`，按时间线 `visualShots[{id,startFrame,endFrame}]` 查唯一画面段。画面可以早于所在配音段，照实报告提前帧数。画面内有多次揭示或回切时，核清实际取景，按上面两种方法分别检查。

[第 51 节屋面切点](../../../../docs/productions/chapter070/section51/retrospective.md#屋面切点)的动作表为 `[{"id":"16B","token":"裂开的屋面","result":"切到孩子身后看旧缺口","visualId":"16"}]`。在 24 fps 下，「裂」起音后的首帧是第 7008 帧。第 7007 帧仍是画面 15B，左下角已有部分缺口。这里核对的是机位切换，细节何时可见要另看原帧。

[第 52 节](../../../../docs/productions/chapter070/section52/retrospective.md#动作和切点)的三个例子。回切后要等「捂」字才露出双手，同图的鞋底接触则要查裁切范围。

```json
[
  {"id":"22B","token":"这一次","result":"从回忆回到眼前","returnFrom":"15","art":"22"},
  {"id":"22B","token":"捂着","result":"双手捂眼","art":"22B"},
  {"id":"07","token":"抵住","result":"鞋底相抵","firstFrame":2253,"basis":"切前接触点在裁区外，切入帧可见"}
]
```

```bash
tools=.agents/skills/re0-arc7-comic-video/scripts
npx tsx "$tools/check-action-timing.ts" 时间线.json 动作.json 画面清单.json > 动作检查.json
npx tsx "$tools/screen-long-shots.ts" 时间线.json
npx tsx "$tools/screen-long-shots.ts" 时间线.json 成片.mp4 > 长镜检查.json
npx tsx "$tools/extract-review-frames.ts" 成片.mp4 动作检查.json 动作抽帧
```

动作检查报告记录各输入文件的 SHA-256。脚本取计划时刻或之后的第一帧作为目标帧。`deltaFrames` 负为早，正为晚。发现差异时保留报告、退出码为 2，输入错误为 1。确认词位、实图和切点后再决定如何调整。报告中的 `timingMatched` 只覆盖列出的动作及其时间。渲染前查计划用图，导出后再看取景里是否已露出结果。补录或改图后重取对应范围。

长镜检查优先按 `visualShots` 统计，未单列画面段时才用 `shots`。列出超过 10 秒的镜头，供试渲选段。带恒定帧率视频时，每约半秒取一次画面，避开底部四分之一，按各镜变化最小的约 3 秒内相邻缩图的平均亮度差排序。暗场、局部动作可能变化很小，转场、频闪也可能掩盖停滞。小屏连播，结合台词和有意留白判断。可把两份报告中非空的 `frames` 数组合入[成片抽帧](#成片抽帧)请求，保留原有字幕和镜界检查。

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

## 成片抽帧

从当前成片和采用时序选帧，覆盖每镜首中末、重要切点和实际可见区间内的字幕中点。每项填非空用途 `purpose`，在零起显示帧号 `frame` 和 `timeMs` 中二选一。按采用录音定位动作词，换算成相对成片首个有效显示帧的毫秒数（非负安全整数），计入片头及段前留白。`timeMs` 只填在抽帧请求里，`check-action-timing.ts` 的动作输入不接受这个字段。

```json
{"frames":[{"frame":0,"purpose":"片头首帧"},{"frame":120,"purpose":"字幕中点"},{"timeMs":244195,"purpose":"读到点头时看清坦萨的脸"}]}
```

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/extract-review-frames.ts \
  "<成片.mp4>" "<帧请求.json>" "<新抽帧目录>"
```

脚本忽略标记丢弃的包，按源 PTS 取 `timeMs` 时刻正在显示的帧和前后各一帧，首尾只取存在的邻帧。末帧结束时刻不在片内，末帧时长未知时只接受到它的起点。

触发字落在两帧之间且未设偏移时，观众看到的是前一帧，[动作首帧检查](#动作首帧与长镜头)的计划目标则是下一帧。先原速连播，再逐帧看触发时主体是否已入画、后续动作是否跟上。[坦萨点头](../../../../docs/productions/chapter070/section54-A/retrospective.md#第-18-镜坦萨点头)

脚本用于源视频包与显示帧逐一对应、各帧有唯一 PTS 的成片。它排序去重，保留同帧的各项用途，用平衡的 FFmpeg `select` 表达式一次抽取。`manifest.json` 绑定成片 SHA-256，按帧号登记 PNG 和经源时间戳核过的采样。FFmpeg 的 `pts:` 后有无对齐空格均可解析，实际 PTS 仍须与源时间戳匹配。再按[成片终检](quality-checklist.md#成片终检)实看并记录各项结果。

## 仓库依据

通用实现从 `package.json`、`scripts/check-re0-intro.ts`、`scripts/lib/re0-intro-contract.ts` 和技能的 `scripts/` 查起。第 28 节的对齐、渲染、返修脚本路径相对于 `data/productions/chapter070/section28/video-v1/`，详细证据索引见[制作复盘](../../../../docs/productions/chapter070/section28/retrospective.md)。
