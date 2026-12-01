# 第34节《马车上的纠纷》制作复盘

完整分镜共 26 镜，修至 V4 后获用户确认。采用 V4 制作的成片 V1 长 8 分 44 秒，1080p、24 fps，含 151 条中英字幕。发布素材采用用户指定的封面主标题「魔都之路」，B站发布标题沿用展示节名《马车上的纠纷》。 [采用分镜](../../../../data/productions/chapter070/section34/current-storyboard.json) · [采用成片](../../../../data/productions/chapter070/section34/current-video.json) · [采用素材](../../../../data/productions/chapter070/section34/current-materials.json)

## 分镜返修

| 问题 | 修法与复验 |
| --- | --- |
| V1 首次出场没交代换装，夏美的脸、头发和军服细节随镜头变化 | V2 改第 01、02、03、12 镜解说，更新 23 张彩图。第 01 镜随米迪娅姆掌缰、塔莉塔放哨交代行装，第 02 镜交代埃布尔的旅行装并点出阿尔仍戴铁盔，第 03 镜接上节送别裙装和本节女军师服。第 12 镜到盘问时才说塔莉塔为何穿男管家服。以第 33 节采用的脸型和假发、本节服装做母图，统一脸型、发带、帽羽和军服。比较侧面时按人物自身右侧追羽根，按视角判断它是否被帽面遮住。 [衣装与画面修订](../../../../data/productions/chapter070/section34/storyboard-v2-review/references/revision-brief.md) · [逐镜衣装复核](../../../../data/productions/chapter070/section34/storyboard-v2-review/qa/wardrobe-audit.md) |
| V2 第 04–07 镜车内人数、座次和空间仍有跳变，第 05 镜看不到中排的埃布尔 | V3 取第 02 镜作同机位母帧，锁住昴前排、埃布尔中排、阿尔后排，以及窗、凳背和过道。四镜分别交代阿尔指向、昴望窗、埃布尔摊手和抱臂，米迪娅姆与塔莉塔到第 08 镜才随外景入画。对照四张彩图同时数人、认座位、看视线，另按哈希核其余 22 张原图。 [座次记录](../../../../data/productions/chapter070/section34/storyboard-v3-review/references/conversation-blocking.md) · [V3 修订范围](../../../../data/productions/chapter070/section34/storyboard-v3-review/qa/revision-scope.json) |
| V3 第 11、12 镜换视角后，车窗、驾座和人物关系对不上 | V4 用同一辆车的实际投影对照远近两机位。双扣卷帘窗始终在左前侧，车头和外驾座在窗前，车尾维持闭合。昴靠窗，塔莉塔在同排内侧，米迪娅姆在外驾座，埃布尔已入暗舱，末排的阿尔可被遮住。成片连查第 11、12 镜和第 13、14 镜反打，确认同窗、内外高度差及人物眼线接得上。 [车窗机位与投影](../../../../data/productions/chapter070/section34/storyboard-v4-review/references/scene/README.md) · [成片画格](../../../../data/productions/chapter070/section34/video-v1/qa/continuity-final.md) |
| V3 第 24–26 镜马相对车头、驾座的位置不合理 | V4 用同一车马模型固定车首中轴。单匹蕾蒂在驾座前，两辕由驾驶台下的车架接到马身两侧，缰绳从米迪娅姆的手通向笼头。第 24 镜从低挡板上方见驾座三人和更前方的马耳、鬃颈。第 25、26 镜后拉时，驾座、挡板与人物自然遮住马。V4 合计只换第 11、12、24–26 镜，另 21 张按哈希核为原图。 [车窗与牵引轴](../../../../data/productions/chapter070/section34/storyboard-v4-review/references/window-and-hitch.md) · [V4 修订范围](../../../../data/productions/chapter070/section34/storyboard-v4-review/qa/revision-scope.json) |
| 第 19 镜塔莉塔横抱昴时显矮 | V2 按同一车厢地板重画接稳后的全身姿势。塔莉塔前后错步、膝微弯、躯干伸展，双臂分别托住上背和膝后，昴的双靴离地。复查同场地板高度、第 18–22 镜人物比例，以及接抱两处支点。 [第 19 镜修法](../../../../data/productions/chapter070/section34/storyboard-v2-review/references/revision-brief.md#第19镜) · [人体与动作复核](../../../../data/productions/chapter070/section34/storyboard-v2-review/qa/visual-review-18-22.json) |

狭小空间先锁座位和地标。同机位的动作变化可以从一张母帧改，反打或看不清牵引关系时用同一空间模型复核。核可见人数时，沿实际剧情位置检查谁被哪块车板、哪个人物挡住。 [错题集](../error-catalog.md#分镜与生图)

## 配音与音画

- **第 09、14、18 镜词首容易漏音。** 首轮朗读的「昴怀疑」「米迪娅姆」「阿尔问」在自动检查中出现词首缺失或近音。各带前镜末句重新用冰糖合成，在实测低电平间隙裁掉引导句，再按实际采用音重对齐。本节采用 27 组旁白，字幕沿用批准稿。对于第 18 镜的同一段最终 AAC，Whisper 转写为「二问」，用 CTC 重跑得到「阿尔问」，实际发音留待听辨。 [补录采用](../../../../data/productions/chapter070/section34/video-v1/voice/review/repair-adoption.json) · [正式音频对齐](../../../../data/productions/chapter070/section34/video-v1/alignment/timing-audit.json) · [成片 AAC 转写](../../../../data/productions/chapter070/section34/video-v1/qa/technical-17a5cb7e96eb/final-aac-transcripts.json)
- **第 19 镜的路伊一露头就落到字幕区。** 预检后抬高露头素材，片段起始留约半秒给眼睛、嘴和搭板手。逐字对齐把「扑」定位在 06:07.5125，成片取第 8820 帧切到 V4 的接抱全身图。随后由口播和第 20 镜交代埃布尔已经出舱。实看切前、切入及切后帧。第 13 镜长字幕掠过昴扶窗手下缘，第 19 镜字幕短暂覆盖路伊下脸与塔莉塔下胫，关键手势、接抱支点和昴的离地姿势仍清楚。 [出舱画面与剪接](../../../../data/productions/chapter070/section34/video-v1/visuals/README.md#第19镜与第26镜) · [成片画格](../../../../data/productions/chapter070/section34/video-v1/qa/continuity-final.md)
- **AAC 对时检查在第 21 镜的安静窗误报偏移。** 初版脚本直接找互相关峰，邻近较响的样本使最大峰偏离。改为按每个候选窗的能量归一化，再用同一成片对照混音母带。54 个检查窗的最大偏移为 0 样本，最低相关系数为 0.999775。终检解码 12,576 帧，实看 241 张去重画格，其中包含全部 151 条字幕的中点。最终 AAC 为 −19.0 LUFS、−2.5 dBTP。 [对时校验脚本](../../../../data/productions/chapter070/section34/video-v1/render/check-mux-audio.py) · [成片终检](../../../../data/productions/chapter070/section34/video-v1/qa/final-review.json)
- **片头首字母 R 仍待听辨。** 三个实际候选的自动转写均未完整识别英文字母。成片保留首选冰糖录音，转写一致识别「原著」，后两音的声学特征接近 E 与「零」，首音仍无充分证据。源音与最终混音的一致性已做技术核验，2.7 秒试听样已交。暂无人工听审记录。 [片头候选与采用说明](../../../../data/productions/chapter070/section34/video-v1/voice/review/intro-disposition.json) · [采用成片](../../../../data/productions/chapter070/section34/current-video.json)

## 封面与交付

- **封面草稿的帽羽和旗帜有偏差。** 4:3 近景初稿的帽羽尖贴到画面上缘，局部修回完整轮廓。16:9 道路远景出现无依据的小红旗和旗杆，局部去除，复看车窗、神情和路障。两版分别合成，再以原尺寸、250 px 和 300 px 检查「魔都之路」、右上节号「34」、人物和时长留位。 [封面制作记录](../../../../data/productions/chapter070/section34/materials-v1/art/cover-provenance.json) · [双画幅复核](../../../../data/productions/chapter070/section34/materials-v1/qa/independent-cover-review.json)
- **素材 ZIP 验好后漏走 Gmail。** 首次回复只给了本地文件，用户指出交付方式不符项目要求。按既有授权核对本人邮箱和已发送记录后，用 Gmail 补发同一份 ZIP，包内含两张封面、B站文案及获批的 26 页 V4 分镜 PDF。回读正文、收件箱与唯一附件，重新取回 ZIP 后核对字节数和 SHA-256。完成后更新素材采用记录，并原样归档 V4 第 26 镜无字原图。以后从本地验包走到交付时，以实际发送回执作为完成依据。 [打包清单](../../../../data/productions/chapter070/section34/materials-v1/package-manifest.json) · [采用素材](../../../../data/productions/chapter070/section34/current-materials.json) · [末镜归档](../../../../data/source-webp/chapter07/settings/README.md) · [素材邮件流程](../../../../.agents/skills/re0-arc7-comic-video/references/delivery-and-publishing.md#仅素材邮件)
- **Wormhole 以匿名下载验证交付。** 成片传完后关闭发送页，在新匿名会话取回完整 MP4，核字节数和 SHA-256。 [采用成片](../../../../data/productions/chapter070/section34/current-video.json)
