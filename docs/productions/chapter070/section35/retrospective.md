# 第35节《彻夜详谈》制作复盘

24 镜分镜修至 V3 后获用户确认。成片 V1 长 8 分 57.667 秒，1080p、24 fps，含 190 组中英字幕。 [采用分镜](../../../../data/productions/chapter070/section35/current-storyboard.json) · [采用成片](../../../../data/productions/chapter070/section35/current-video.json)

## 分镜返修

| 用户指出的问题 | 修法与复验 |
| --- | --- |
| 第 18 镜昴回身姿势别扭 | V1 的双靴轮廓挤在一起，脚跟抬起，肩与髋的转向难读。V2 改画停步回应的一拍，两脚踩地，从腿、髋到肩和视线都转向塔莉塔。成片连查第 17 镜起身、第 18 镜车旁回望和第 19 镜进车。 [第 18 镜返修](../../../../data/productions/chapter070/section35/storyboard-v2-review/references/repair-18.json) |
| 第 21 镜昴的表情不像他 | 压眉斜瞪提前带出了下一镜质问的情绪。依据昴和夏美的设定图，对照第 20 镜的惊讶和第 22 镜的质问，放松眉眼和嘴角，保留对埃布尔的不解。复查推进末帧的侧脸、肩线与接下来的指窗手。 [第 21 镜返修](../../../../data/productions/chapter070/section35/storyboard-v2-review/references/repair-21.json) |
| 第 24 镜 V1 睡姿像悬空，V2 又离埃布尔太近 | V1 的座板和凳腿被挡住，画上只剩凳背顶沿。V2 抬高机位，露出座板和凳腿，肩、胯和腿有了支点。为了让支撑一眼可见，画面又把昴挪得太近，漏核了原著第 567 行的「尽可能远离埃布尔」。V3 从入口沿右过道看进去，埃布尔留在原座，昴睡在布帘前男区最后一排，两人之间隔一整排空凳。座位排次是本镜构图。成片从第 23 镜连查到片尾，仍能看清空凳、凳腿和昴身体的落点。 [原著第 567 行](../../../../source/novel/chapter070/35.md#L567) · [V2 承托修订](../../../../data/productions/chapter070/section35/storyboard-v2-review/references/repair-24.json) · [V3 距离修订](../../../../data/productions/chapter070/section35/storyboard-v3-review/references/repair-24.json) · [成片重点镜头复核](../../../../data/productions/chapter070/section35/video-v1/qa/visual-qa-4a01d88e3397/focused-visual-review.json) |

同一镜头换机位时，把原著要求的人物距离和新姿态的支撑一起核。第 24 镜靠空排与过道交代远近，靠座板、凳腿与接触阴影交代身体承重。 [错题集](../error-catalog.md#分镜与生图)

## 运镜、字幕与编码

- **首版运镜偏弱。** 用户反馈后，V2 调整了 20 镜的推进或横移。第 04 镜推进由 5% 加到 11.5%，第 22 镜沿窗内视线横移约全幅的 5.2%。第 18、24 镜用全幅保住落脚、座位间距和承托。用第 04、07、12、22 镜制作 22 秒样片，V3 采用同一套运镜。 [V2 改动范围](../../../../data/productions/chapter070/section35/storyboard-v2-review/references/revision-scope.json) · [运镜样片](../../../../data/productions/chapter070/section35/storyboard-v2-review/delivery/motion-preview.mp4)
- **初轮运镜样片推进方向反了，画边拖出长条。** 抽看首、中、末帧时发现取景框坐标被当成 FFmpeg 透视滤镜的输出四角，整幅图被压进了框内。修正后取源图上的四角，逐帧约束取景范围，再看固定背景、画面四边和关键手势。初轮症状见当次抽看记录，当前脚本和样片为修正后版本。 [样片渲染脚本](../../../../data/productions/chapter070/section35/storyboard-v2-review/render-motion-preview.ts#L40)
- **终检抽帧一度误报时间戳。** FFmpeg 日志在较大的 PTS 下省掉了字段后的填充空格，检查脚本误拒了已经抽好的帧。放宽日志解析的空格条件后，复用这一次抽出的帧，逐一核对 282 张实际 PTS。实看其中全部 190 条双语字幕的中点。局部字幕掠过营火、静置的手和靴子，关键脸部、手势与着地仍清楚。第 24 镜的末条字幕退出后，右下字标才在同一画面淡入。 [抽帧脚本](../../../../data/productions/chapter070/section35/video-v1/qa/extract-final-frames.ts#L263) · [成片终检](../../../../data/productions/chapter070/section35/video-v1/qa/final-review.json)

## 配音

- **七镜的专名转写出现近音偏差。** 第 07、19、24 镜用相同冰糖参数和文稿再录，米迪娅姆、昴、卡欧斯弗莱姆的识别改善。第 06、09、14、15 镜带上一镜末句重录，在实测低电平处裁掉引导句，校验保留段与该次录音的 PCM 后缀逐样本一致，再按采用音对齐字幕。SenseVoice 从最终 AAC 回读出四处目标词首，Whisper 在第 06、14 镜仍有近音分歧。 [配音复核](../../../../data/productions/chapter070/section35/video-v1/voice/qa/voice-review.json) · [最终 AAC 复核](../../../../data/productions/chapter070/section35/video-v1/voice/qa/final-aac-review.json)
- **片头首个 R 仍待实际听辨。** 三条候选中采用直接输入 `R E 零，帝国篇原著解说。` 的 2.72 秒冰糖录音。源音与最终 AAC 的转写均识别到「原著解说」，声学检查显示首音有独立起声，三个发声单元相邻。首音究竟是字母 R 还是接近「艾」，现有机器证据仍有歧义，尚无人工试听记录。跨节复用前先听辨这一个音。 [片头采用记录](../../../../data/productions/chapter070/section35/video-v1/voice/qa/intro-adoption.json)
- **封装复验。** 对比四处补录和片头共五个窗口的混音母带与最终 AAC，最佳偏移均为 0 样本。整片完整解码 12,904 帧，AAC 为 −19.18 LUFS、−2.63 dBTP。 [实际 AAC 复核](../../../../data/productions/chapter070/section35/video-v1/voice/qa/final-aac-review.json) · [封装清单](../../../../data/productions/chapter070/section35/video-v1/render/render-manifest.json)

## 交付

- **浏览器证书校验失败。** 审稿上传时 Chromium 报 `ERR_CERT_AUTHORITY_INVALID`。用云环境的受信代理与 CA 转发官网和实际存储节点，保留 HTTPS、WSS 的证书链与主机名校验。V1、V3 分镜 PDF 和包含 V2 PDF、运镜样片的 ZIP 均取回核验。 [交付操作](../../../../.agents/skills/re0-arc7-comic-video/references/delivery-and-publishing.md#上传与核验)
- **成片首轮已传完，取件链接却没保存。** 脚本写死了 `/download/` 路径，拒绝官网实际返回的完整链接，随后关闭了发送页。改为先从官网保存完整地址到私有记录，核域名及 `#` 解密片段后再关页。重传一次后，从新匿名会话下载解密 101,757,756 字节，大小与 SHA-256 均与原片一致。上传和取件各有 21 个成功的存储请求。站内播放尚无测试记录。 [采用成片与私有回执入口](../../../../data/productions/chapter070/section35/current-video.json)
