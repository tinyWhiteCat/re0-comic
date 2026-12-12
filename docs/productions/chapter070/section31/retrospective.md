# 第31节《与老乡的谈心》制作复盘

分镜修到 V4，经用户确认后制作成片。成片 V2 又按反馈补录末镜的「吗」，时长为 5 分 40.708 秒，含 21 个正文镜头，另有片头和片尾。发布素材含两版「夺回英雄之名」封面、B站文案和 V4 分镜稿。[采用分镜](../../../../data/productions/chapter070/section31/current-storyboard.json) · [采用成片](../../../../data/productions/chapter070/section31/current-video.json) · [采用素材](../../../../data/productions/chapter070/section31/current-materials.json)

## 分镜返修

| 镜号与问题 | 本次处理 | 下次先查 |
| --- | --- | --- |
| 01 需要接上节阿尔抓住昴的肩，初版制作时手头缺上节采用原图。 | 同步远端提交 `822da2c` 后，V2 直接用第30节成片采用的 V3 第24镜无字图。V4 第01镜仍与归档图逐字节相同。 | 按上节成片和渲染清单找末个正文镜头。连续动作先对照手的接触点、视线和地标，再决定沿用原图还是换机位。[第30节末镜](../../../../data/source-webp/chapter07/settings/episodes/section30/sheets/storyboard-v3-shot-24.png) · [原著开场](../../../../source/novel/chapter070/31.md#L5) |
| 04 阿尔像扭断了脖子，盔底与肩线脱开。 | V3 改同轴斜侧双人镜，让腰胯、胸肩和头盔一起朝向昴。围巾接住盔底，沿第03、05镜对照视线与伤侧。 | 从脚或腰胯一路看到胸肩、颈根和盔缝。原地对话时优先调整整个人的站向。[第04镜返修记录](../../../../data/productions/chapter070/section31/storyboard-v3/records/revision-04.json) |
| 10 回忆切回石廊时，昴突然背对正在讲话的阿尔。 | 原著此处是阿尔继续劝说并拍背，昴随后才低头捂脸。V3 让昴转脸看向阿尔，阿尔从侧后方用右手拍他肩后的上背。掌心由肩背自然遮挡，露出指节，推近幅度收至约 1%。 | 回忆前后都看一次石廊站位。顺着肩肘腕查出手归属和接触，再连看收手与第11镜低头捂脸。[原著拍背与捂脸](../../../../source/novel/chapter070/31.md#L225) · [第10镜返修记录](../../../../data/productions/chapter070/section31/storyboard-v3/records/revision-10.json) |
| 20 阿尔边走边回头时，头盔和肩颈再次失调。 | V3 换侧边中远景，阿尔在前，脚和躯干朝右后拱门，头盔小幅回望斜后方的昴。沿第19至21镜保留转身迈步、回头催促、开始小跑三拍。 | 把行进方向和视线分开核对。盔壳的圆顶、中脊与盔缝应随同一结构转过去，再查围巾、颈根、包扎的左上臂和完整右臂。[原著走位](../../../../source/novel/chapter070/31.md#L483) · [第20镜返修记录](../../../../data/productions/chapter070/section31/storyboard-v3/records/revision-20.json) |
| 02、16 昴近侧的浅色轮廓其实是内袖，手腕和手指都看不清。 | V4 补出昴从白内袖伸出的裸右腕，手背朝镜头，拇指在身前，四指自然垂下。远侧左手由躯干和袖子遮挡。第02镜接右手扶额，第16镜保留阿尔撤手退开的距离。 | 放大沿肩、肘、袖口、腕看手别和指向，再用实际取景与双语字幕复查手的位置。[V4 返修记录](../../../../data/productions/chapter070/section31/storyboard-v4/records/revision-review.json) |

V3 复核了第04、10、20镜和相邻切点，V4 再核第02、16镜的全幅、手部和试排字幕。四个版本的逐镜中英台词与估时一致。最终批准绑定 V4 的图文稿、用图清单和 PDF。[V3 复核](../../../../data/productions/chapter070/section31/storyboard-v3/records/revision-review.json) · [V4 批准记录](../../../../data/productions/chapter070/section31/video-v1/records/storyboard-approval.json)

## 配音与字幕

- 第01镜首录的句首在两套转写里都有近音或缺字，带前句补录后都识别出「阿尔的右手」。22 组采用音里有 11 组用这类补录，在实测边界切去辅助句，核原录后缀与裁接结果逐样本一致，再重采样为制作音。第17镜补录虽改善「忽然」的转写，下文「暴食大罪司教」却出现新的近音，因此沿用首录。补录候选要查整组及邻词。[配音复核](../../../../data/productions/chapter070/section31/video-v1/voice/records/voice-review.json) · [采用音选择](../../../../data/productions/chapter070/section31/video-v1/voice/records/selection.json)
- 116 组字幕按采用实音落边界。第07镜「儿」、第08镜「啊」、第13镜「阿」和第20镜「就」缺少独立字位，字幕边界用邻词和波形复核。片头 R、E 和第20镜「就要」的读音仍待人工听辨。[时序审计](../../../../data/productions/chapter070/section31/video-v1/alignment/timing-audit.json) · [最终 AAC 配音复核](../../../../data/productions/chapter070/section31/video-v1/voice/final-review/final-aac-voice-review.json)
- 第02镜的「阿尔退一步，昴就跟一步」试排时遮到前鞋，按步伐拆成两条并缩短英文。最终编码里这两拍的鞋和右手清楚，随后解释时仍有少量鞋缘覆盖。第20镜第111条英文第二行局部压到前鞋，步势仍可辨。行走镜头要从成片核双行字幕和最大裁切，重点看脚落地的几帧。[字幕分句](../../../../data/productions/chapter070/section31/video-v1/alignment/cue-text.tsv) · [画面终检](../../../../data/productions/chapter070/section31/video-v1/review/visual-review.json)

## 单字声调返修

用户指出第21镜约 05:31 的「英雄幻想……吗」末字应读一声 mā。原朗读与目标的区别要回到声音判断，转写出「吗」或「妈」只能帮助定位。补录沿用冰糖的默认参数，TTS 输入用「妈」作读音别名，字幕仍写「吗」。有两侧静音的候选基频逐段下行，最终采用句内高平声更清楚的一版。所选音节没有干净的前静音，按频带变化在鼻音处裁入，加短淡化并用固定增益接回原句。[补录比选](../../../../data/productions/chapter070/section31/video-v2/voice-patch/patch-selection.json)

V2 只换约 0.504 秒的旁白窗。新声尾仍落在原字幕窗内，旁白及混音窗外 PCM 逐样本一致，视频编码包与时间戳一致。最终 AAC 中该音节三段基频中位数约为 307、318、314 Hz，声学证据支持高平调，人工试听仍待补。下次把停顿后的句末语气词放进高风险读音清单，同时核前后句、实际声尾和字幕边界。[混音补丁](../../../../data/productions/chapter070/section31/video-v2/sound/patch-mix-report.json) · [V2 终检](../../../../data/productions/chapter070/section31/video-v2/review/patch-review.json)

## 封面与交付

- **先看排出来的字。** 横版初排的「31」落到框下，系列名的装饰线穿过字形上沿。调好文字和线的位置后，在两种比例的原尺寸图里复查字形边缘、数字是否落在框里，再缩到各 300 像素宽核两行题字、节号和人物视线。[封面复核](../../../../data/productions/chapter070/section31/video-v2/covers/cover-review.json)
- **浏览器证书信任。** Chromium 直连 Wormhole 报 `ERR_CERT_AUTHORITY_INVALID`，同环境用受信 CA 验证的命令行请求返回 200。对 Wormhole 与实际使用的官方存储域转发 HTTPS 和 WSS，保留证书链与主机名校验。原版和补音版各自关发送页，用新匿名会话完整下载并解密，再核字节数和 SHA-256。两版均验证了下载，在线播放未验证。私有回执保存在各版的 `delivery/wormhole.json`。[上传与接收核验](../../../../.agents/skills/re0-arc7-comic-video/references/delivery-and-publishing.md#上传与核验)
- **素材包复验。** 发布 ZIP 中的 23 页 PDF 与获批 V4 原件逐字节一致。Gmail 已发送记录核对了正文和唯一 ZIP 附件的名称与字节数。附件工具无法取回 ZIP 字节，SHA-256 以本地采用包为准。V4 第21镜无字原图已归档，原件与归档图哈希相同。[打包核验](../../../../data/productions/chapter070/section31/video-v2/materials/package-check.json) · [第31节末镜](../../../../data/source-webp/chapter07/settings/episodes/section31/sheets/storyboard-v4-shot-21.png)
