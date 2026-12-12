# 第30节《自称英雄的菜月・昴》制作复盘

2026 年 11 月 29 日（北京时间）。分镜修到 V3 后按用户指示生成视频。交付成片为 V1，24 个正文镜头，另有片头和片尾。全片 5 分 50.42 秒，含 107 条双语字幕。 [当前分镜](../../../../data/productions/chapter070/section30/current-storyboard.json) · [当前成片](../../../../data/productions/chapter070/section30/current-video.json)

## 分镜与原著

| 问题 | 本次处理 | 下次先查 |
| --- | --- | --- |
| 本地缺第29节采用尾帧，开场要续接族长交位。第03镜初稿的手又落在木箱上。 | 依据上节原著和复盘，把米泽尔妲放回窗边矮木箱。沿用剪短的深色头发和解剖右膝以下的包扎。第03镜让右手实际搭到右腿绷带上。 | 先定座位、主光和伤侧，再放大看手与绷带是否接触。新增窗格、通道和门洞作为本次构图记录。 [第29节分镜复盘](../section29/retrospective.md#分镜阶段) · [伤员大厅平面](../../../../data/productions/chapter070/section30/storyboard-v3/refs/scene-continuity.md) |
| 中译「路伊的另一边」曾让三人的座次排错。 | 查日文原著，确认昴坐在雷姆解剖右侧、路伊睡靠雷姆解剖左肩。从厅里正拍时，画面左至右为昴、雷姆、路伊。 | 用角色自身左右定座位，换机位后用石柱、墙面和木拐核对。逐段登记路伊靠肩、滑到膝上、被扶住和被抚发的位置。 [第30节原著](../../../../source/novel/chapter070/30.md#L251) · [日文原著](https://ncode.syosetu.com/n2267be/528/) |
| 第22镜初稿像站在墙前，沮丧和身体支点都不明显。 | V2 用斜侧中远景。昴单手贴墙，另一手垂下，低头落肩。第23镜接同一石墙旁的扶额近景。 | 并排看掌面、手腕和肩背的受力关系，再核邻镜的衣装、石柱和暖灯。 [第22、24镜返修](../../../../data/productions/chapter070/section30/storyboard-v2/records/revision-22-24.md) |
| 第24镜初稿的视线偏向观众，夏美装也被简化。V2 恢复对视和衣饰后，昴的眉眼仍显警惕。 | V2 拉宽到腰部，补出褶领、金边宽袖和金坠，让鼻尖和瞳孔朝阿尔的盔缝。V3 查第31节开场，取刚认出阿尔时睁眼、微张嘴的一拍。难堪和瞪视发生在后面的谈话里。 | 从前后节衔接处查情绪先后。局部修脸后，连看第23、24镜的视线、服饰和阿尔右手抓肩的接点，再叠最长字幕。 [第31节原著](../../../../source/novel/chapter070/31.md#L5) · [第24镜表情返修](../../../../data/productions/chapter070/section30/storyboard-v3/records/revision-24-expression.md) |

第16、19镜生成结果有完整图像响应，但工具没有给出可用的保存路径。两张图直接从原始响应恢复 PNG，再解码并登记原生尺寸和哈希。遇到同样情况，先查响应和落盘文件，再决定是否需要重画。 [V3 采用图清单](../../../../data/productions/chapter070/section30/storyboard-v3/records/asset-manifest.json)

成片 V1 的最后一个正文镜头用的是分镜 V3 第24镜。原图已归档供第31节接石廊对话，SHA-256 与采用清单及渲染输入一致，为 `cd17f3d65cfd68142a7d175f2b69942a91436cde26281f32730f87a04c3a56c2`。 [第30节末镜原图](../../../../data/source-webp/chapter07/settings/episodes/section30/sheets/storyboard-v3-shot-24.png)

## 配音与字幕

- **句首近音和补录裁接。** 冰糖默认参数合成 25 组，共 44 次成功请求，最终 11 组采用补录。同稿重录后，第01镜「古拉尔都市厅」、第05镜「交接完成了」和第17镜「雷姆问」恢复为预期转写。第04、09、13、20镜带前文补录，从实测静音处裁回正文。采用 PCM 与补录原音后缀逐样本一致，最终 AAC 复查未识别到辅助句。合成端为何出现句首差异仍不确定。 [配音复核](../../../../data/productions/chapter070/section30/video-v1/tts/voice-review.json) · [采用音清单](../../../../data/productions/chapter070/section30/video-v1/tts/adopted/manifest.json)
- **片头与专名的转写歧义。** 片头保留能识别到三个品牌音节的首录，实发「R E 零，帝国篇原住解说。」，显示稿写「原著」。最终 AAC 的 SenseVoice 转写为「阿以零帝国篇原著解说」，CTC 也给出近音。两套机器结果支持三个音节和「著」的 `zhù`，R、E 的英语字母音仍待听辨。第11镜试过 `Utakata` 候选，邻近的「路伊」又出现明显近音，最后采用汉字输入的补录。最终识别保留四拍，第三拍「卡」仍有近音歧义。 [最终 AAC 配音复核](../../../../data/productions/chapter070/section30/video-v1/tts/final-aac-voice-review.json)
- **儿化词的字位。** SenseVoice 没给第12镜「这儿」和第22镜「哪儿」的「儿」单独标时。两处字幕照原稿显示，边界从邻词和波形核对，「儿」的单字时标留空。第22镜另有独立 CTC 转写支持「哪儿」，第12镜未取得这项证据。最终 107 条字幕均有实音边界。 [时序审计](../../../../data/productions/chapter070/section30/video-v1/alignment/timing-audit.json)

## 运镜与混音

- **看见动作的时点。** 第16、19镜按实音字位，分别说到「古拉尔攻防战」和「挡在她前面」才切入回闪。第17镜采用路伊已经滑到雷姆膝上的静帧，旁白随后交代滑落。下次遇到同类动作，可以保留变化前后的两张图，按旁白或实际动作声切换。 [当前渲染清单](../../../../data/productions/chapter070/section30/video-v1/render/render-manifest.json) · [画面终检](../../../../data/productions/chapter070/section30/video-v1/review/visual-review.json)
- **拟音电平按实际用段测量。** 试混用整段衣料原音的峰值定增益，真正用到的轻声片段经裁切、低通和淡化后，四处事件窗只有约 −63 至 −61 dBTP。改为测处理后的用段再设固定增益，定稿分轨中第04、11、17、24镜的衣料声复测为 −37、−36、−35、−34 dBTP。 [预混方案](../../../../data/productions/chapter070/section30/video-v1/sound/preview/sound-plan.json) · [最终混音](../../../../data/productions/chapter070/section30/video-v1/sound/mix-report.json)
- **混音冻结过早。** 第一版在音效逐窗复核结束前就冻结了。四处衣料声改完后，按定稿重新核哈希并冻结，再封装成片。以后等分轨和整轨验收齐全，采用文件停止写入，再固定本阶段证据。 [首次冻结记录](../../../../data/productions/chapter070/section30/video-v1/records/stage-sound-before-effect-gain.json) · [定稿冻结记录](../../../../data/productions/chapter070/section30/video-v1/records/stage-sound.json)

终检从最终编码实看 196 帧，覆盖全部 107 个字幕中点，另用原尺寸查第12镜交握的手、第17镜扶肩和第20镜抚发。成片完整解码 8,410 帧，最终 AAC 实测 −19.05 LUFS、−2.60 dBTP。声音验收采用机器转写、波形和响度测量，人工试听仍待补。 [画面终检](../../../../data/productions/chapter070/section30/video-v1/review/visual-review.json) · [技术终检](../../../../data/productions/chapter070/section30/video-v1/review/technical-review.json)

## 封面与交付

- **封面题字和节号。** 初排用正式节名，小节号跟在系列名旁，装饰线还压到了系列名。系列名和装饰线分层排版后，用户把封面主标题定为「自称英雄的人」，并要求从第30节起在两版右上角醒目标原著节号。两种画幅分别构图，共用两行题字「自称／英雄的人」，在原尺寸和约 300 px 宽时核对读序、节号和人物眼睛。已交付的 PNG 原件收入项目，后续按当期构图定字号和留边。 [封面参考](covers/README.md) · [封面制作规格](../../../../.agents/skills/re0-arc7-comic-video/references/production-defaults.md)
- **Wormhole 已上云，匿名接收卡住。** Chromium 遇到环境代理的证书信任问题，转发保留 TLS 证书链和主机名校验。首次接收能见到文件列表，下载次数也扣了一次，浏览器却没有交出解密文件。接收规则漏了实际使用的官方域 `api000.backblazeb2.com`。停止卡住的会话后，在同一云端房间补齐接收域。发送页保持关闭，用全新匿名会话分块取回并解密，153,638,959 字节及 SHA-256 与原片一致。剩余次数从新匿名列表读回。 [本节成片记录](../../../../data/productions/chapter070/section30/current-video.json) · [上传与接收核验](../../../../.agents/skills/re0-arc7-comic-video/references/delivery-and-publishing.md#上传与核验)
- **Gmail 收件地址需要本轮确认。** 首次按历史邮件推断收件地址，自动审批拦下附件发送。用户确认具体邮箱后发送三件套 ZIP，从已发送读回收件地址、主题、正文和唯一附件的名称与字节数。SHA-256 对应本地采用包。 [本节素材记录](../../../../data/productions/chapter070/section30/current-materials.json) · [仅素材邮件流程](../../../../.agents/skills/re0-arc7-comic-video/references/delivery-and-publishing.md#仅素材邮件)
