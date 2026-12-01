# 第33节《出发，踏上魔都之路》制作复盘

24 镜分镜修至 V3，用户确认后开始正式配音和制作。首版成片交付后，按反馈返修背景声、运镜、多音字和第21镜扇子，交付 V2。V2 时长 9 分 26.167 秒，1080p、24 fps，有 170 条中英字幕。发布素材用用户指定的封面主标题「去往魔都」。 [采用分镜](../../../../data/productions/chapter070/section33/current-storyboard.json) · [采用成片](../../../../data/productions/chapter070/section33/current-video.json) · [采用素材](../../../../data/productions/chapter070/section33/current-materials.json)

## 分镜返修

| 问题 | 依据与处理 |
| --- | --- |
| 雷姆在送行时穿什么 | 原著明确她穿便于奔走治伤的轻装，并交代她留在古拉尔。确认到的原文与后文都只支持这套衣服的用途，实际换衣时间和形制仍未交代。本节把象牙白蓝边上衣、灰蓝裙及右手木杖作为画面设定，从第09镜的入口送行沿用到第24镜走廊。按场合登记服装描述，后文的浴室用装属于庄园场景。 [本节送行原文](../../../../source/novel/chapter070/33.md#L207) · [本节制作记录](../../../../data/productions/chapter070/section33/episode-brief.md) |
| 第03镜塔莉塔穿错，旁白绕 | V1 按新族长的身份画了黑色高领衣和银色花扣，和上一节同一场会谈的采用图对不上。V2 从第32节已发素材的分镜 PDF 取第14、15镜彩图，恢复象牙白无袖交襟、斜皮带和皮护臂。旁白直接讲阿尔自认打不过塔莉塔、昴不愿再让阿尔冒险，随后接阿尔听出婉拒的反应。实看第02–04镜核服装、位置和阿尔右手的指向。 [第03镜复核](../../../../data/productions/chapter070/section33/storyboard-v2/records/visual-review-03.json) |
| 第15镜昴像别的人，改脸后神情仍不对 | V2 对照第13镜和夏美设定修正脸型、眉眼和长假发。V2 图里吃痛的反应还像斜瞪，雷姆的情绪变化也弱。V3 重读送行前后的对话，把顶背和道别拆开。昴舍不得走，被杖尖一顶才吃痛迈步，听到「我会等你回来」后怔住再抬眼。雷姆催行时克制，看他垂肩才叹气，皱着眉认真嘱咐。两张画面分别核五官、扶柱和持杖手、杖尖接点与试排字幕。成片用准备与接触关键帧交代顶背，并加入叹气和抬眼的短动作。 [送别原文](../../../../source/novel/chapter070/33.md#L485) · [身份修正](../../../../data/productions/chapter070/section33/storyboard-v2/records/visual-review-15.json) · [两拍表情复核](../../../../data/productions/chapter070/section33/storyboard-v3/records/shot-15-performance-review.json) |

## 背景声与多音字

- **持续沙沙声。** 在无配乐、无事件拟音的旁白停顿里，V1 最终 AAC 与相应的环境轨高度相关。来源是循环的室内合成空气声和室外树叶风声。V2 移除这些铺底，按原样本窗和增益重建 16 段动作拟音。对两版实际 AAC 从头解码后切同一采样窗，`05:09.300–05:09.550` 的 RMS 从 −53.96 降至 −115.98 dBFS，`09:10.300–09:10.550` 从 −52.34 降至 −94.88 dBFS。两处是抽查窗口，仍有低电平残余。 [分轨定位](../../../../data/productions/chapter070/section33/video-v2/sound/independent-noise-review.md) · [最终 AAC 同窗复测](../../../../data/productions/chapter070/section33/video-v2/sound/independent-v2-final-aac-qc.json)
- **第12镜「同行的人」的「行」。** 语境是一起赶路，读 xíng。在 TTS 输入中用同音替字「同形」引导冰糖补录，同句在低电平接点等长替换 2.65 秒，范围是成片约 `04:55.083–04:57.733`。窗外旁白 PCM 逐样本一致，补录的有效语音落在原 `12-03` 字幕窗。最终 AAC 中目标音的元音共振峰更接近 /i/，结合补录的音高回升，支持目标发音。自动转写仍会写作「行」，读法须查实音。 [补录与裁接](../../../../data/productions/chapter070/section33/video-v2/voice-fix/patch.json) · [字幕对齐](../../../../data/productions/chapter070/section33/video-v2/alignment/shot-12-patch-timing.json) · [最终 AAC 发音查验](../../../../data/productions/chapter070/section33/video-v2/review/final-aac-voice.json)

以上两项为分轨和声学查验，尚未做人工听审。片头英文字母与第24镜个别专名的声母也仍待人工听辨。 [片头与专名复核](../../../../data/productions/chapter070/section33/video-v1/review/final-aac-voice.json)

## 运镜与扇子

- **静镜运镜偏弱，前几镜发抖。** V1 的 `zoompan` 取整裁切会让本应缓慢连续的移动停几帧，再跳近一个像素，有时还会反向回跳。码流时间戳在稳定的 24 帧网格上。V2 用 `perspective` 逐帧按小数坐标采样，静镜加大推近、拉远或横移幅度，第02、15、18、21、24镜的人物动作采用固定机位。按实际编码追踪字幕以上的稳定背景点，扣除计划轨迹。V2 抽查 14 个区间的 661 对相邻帧，各区间第 99 百分位的最大值为速度误差 0.1221 像素/帧，相邻误差变化 0.1335 像素/帧²。再看首中末帧，检查放大后是否仍能看清脸、手和道具。 [运镜实测](../../../../data/productions/chapter070/section33/video-v2/review/camera-and-fan-review.json)
- **约 08:00，第21镜扇子像移进手里。** 逐帧定位到约 `08:07.375–08:07.458` 的收扇过渡，V1 同时画了来源不同的开扇扇面和闭扇，出现双重轮廓。V2 从同一握点和扇轴重建开扇等待画面及收扇段，扇叶在手的同一侧向同一条外骨收拢。闭合后接原伸手段，扇尖约在 `08:09.917` 到雷姆下颚外缘。成片实查开扇、收合、触颏及回静帧，字幕避开握点和触点。回静帧有一次约 0.38 像素的配准差，后续帧稳定。 [扇子动作复核](../../../../data/productions/chapter070/section33/video-v2/visuals/shot-21/qa/review.json) · [成片对照抽帧](../../../../data/productions/chapter070/section33/video-v2/review/camera-and-fan-final-frames.jpg)

## 首版终检与封装

- 第10镜「狮子心（Cor Leonis）」曾同时由字幕和渲染器添加。取消重复叠加，只重编该镜，核其余 25 个视频片段的哈希。另一次预封装的 AAC 真峰值为 −1.5 dBTP，比 −2 dBTP 的目标高。封装时固定下调 0.8 dB 后，复测为 −2.3 dBTP，视频流直接复制。 [第10镜修订记录](../../../../data/productions/chapter070/section33/video-v1/review/gloss-correction.json) · [首版终检](../../../../data/productions/chapter070/section33/video-v1/review/release-review.json)
- V2 完整解码 13,588 帧，逐包核视频时序和 48 kHz 音轨有效样本。从成片抽取 339 张帧图，包括 170 条字幕中点和动作、切点。实际画面复核以抽帧为主。最终混音 AAC 测得 −19.6 LUFS、−2.3 dBTP。 [V2 终检报告](../../../../data/productions/chapter070/section33/video-v2/review/technical-29fc745b3982/verify-final.json) · [后半段抽帧实看](../../../../data/productions/chapter070/section33/video-v2/review/technical-29fc745b3982/late-visual-inspection.json)
- 用含 AAC 的整片做运镜跟踪时，检测脚本裁帧后的默认帧率处理曾补出重复首帧。改为裁后重置时间戳并用 `-fps_mode passthrough` 输出，再按帧号对照视频包。这样能把抽帧造成的停顿与画面本身的跳位区分开。 [帧提取和跟踪脚本](../../../../data/productions/chapter070/section33/video-v2/review/check-camera-motion.ts)

## 封面与交付

- 第一版提议「昴去魔都，谁偷偷上了马车？」被用户认为不够简洁，也没有悬念。最终采用用户给的「去往魔都」，两种比例独立裁排，选第16镜雷姆目送马车的场景，B站标题使用本节展示节名。素材 ZIP 逐项核两张封面、B站文案和获批的 24 页分镜 PDF。末镜无字原图已按采用版本归档供续场。 [素材包记录](../../../../data/productions/chapter070/section33/materials-v1/records/package-manifest.json) · [设定集末镜](../../../../data/source-webp/chapter07/settings/README.md)
- V1 链接曾按用户的重试请求重传，记录里未确认用户侧的失败原因。最终 V2 在 Wormhole 上传后关闭发送页，以新匿名会话下载全片并比对 SHA-256。发布素材在收到明确的 Gmail 请求后发给本人，读回收件箱中的正文及 ZIP 的文件名和字节数。 [成片交付状态](../../../../data/productions/chapter070/section33/current-video.json) · [素材发送状态](../../../../data/productions/chapter070/section33/current-materials.json)
