# 风格参考

以原著和已确认的角色设定为准。[默认规格](production-defaults.md) · [最终案例](confirmed-cases.md)

## 参考来源与确认边界

按需查看下表。图稿批准范围查当期分镜和成片记录，试听范围查对应声线档案，如[冰糖](../../../../docs/voice-profiles/mimo-bingtang-default.md)。

| 制作内容 | 参考与看点 |
| --- | --- |
| 日常/回忆彩图 | [第 40 节 01 镜](../../../../data/source-webp/chapter07/settings/episodes/section40/sheets/storyboard-v11-shot-01.png)用镜中反射交代昴醒后的发现。 |
| 对话/人物关系彩图 | [第 50 节 24 镜](../../../../data/source-webp/chapter07/settings/episodes/section50/sheets/storyboard-v2-shot-24.png)是末镜。昴一手指向奥尔巴特，一手牵着路伊，尤尔娜站在两人身后。 |
| 动作/冲击彩图 | [第 40 节 16 镜](../../../../data/source-webp/chapter07/settings/episodes/section40/sheets/storyboard-v11-shot-16.png)的回忆画面用并指的接触点和对方后仰交代受力。 |
| 自然解说与情绪衔接 | [第 43 节开场](../../../../docs/productions/chapter070/section43/retrospective.md#片头连读与专名)用「昴一行人想变回原样，就得先陪奥尔巴特比一场」把人物目标接到对方的条件上。 |
| 字幕与片头片尾实现 | 看[第 50 节片头](../../../../docs/productions/chapter070/section50/intro/README.md)的透明题字怎样接入正文字幕。[片尾字标](#片尾放置与抽查) |
| 封面与标题 | 对照[第 30 节「自称英雄的人」](../../../../docs/productions/chapter070/section30/covers/README.md)两种画幅的构图、题字层次和右上角节号。 |
| 已确认音色 | 对照[本期声线](production-defaults.md)的确认样音，连听两句的语速、语气、重音和换气。[冰糖干声](../../../../docs/voice-profiles/samples/re0-empire-arc-intro-approved.wav)和[当时参数](../../../../docs/voice-profiles/mimo-bingtang-default.md#已确认参数)仅供参考。 |
| 已确认RE0连读 | 「RE 0 帝国篇原著解说」的连读和换气可听[冰糖 B 重录版](../../../../docs/voice-profiles/mimo-bingtang-default.md#当前片头口播)。复用须在本期批准范围内，按[片头合同](intro-contract.json)核声线、口播全文、请求及 WAV 哈希。 |

## 彩图：动画插画质感与可读的动作

选场面相近的彩图，比照轮廓、光色、站位和受力方向。表情和动作要一眼可辨，避开像素画、黑白漫画页和带气泡的多格版式。

动作起因不明时，按原文用起幅或子镜交代原状，如抽脚前先画清靴子陷在坑里。倒影特写保留道具的边沿和纹样。碰撞先画清接触点，再加闪光。

昴出场时，查 `data/source-webp/chapter07/settings/characters/sheets/` 的原画，按现实、回忆和服装选成年或幼年昴。按本镜地点与视角构图，伤亡和破坏依原著。

## 解说：原因接动作，冲突带情绪

开场交代人物处境和眼前目标，再讲行动。[第 12 节](../../../../docs/productions/chapter070/section12/retrospective.md)原稿先说“容器”再补“容器就是昴”，打断了叙事。定稿直接讲昴重伤昏迷，体内诅咒相争、彼此牵制。连读前两段，听清术语指谁。

用有原文依据的短对白和反应接镜，推测归给原人物。关系冲突要留足理解时间。压缩对话时保留提议和拒绝理由，以及引起误会的反问或试探。独白后接回问句，让人听清问的是谁、谁还不知道答案。

遮图连读，把「我、您、他」换回人名。相邻两句指代换人，点名或引用原话。误会还要听清双方各说的时间。[第 61 节](../../../../docs/productions/chapter070/section61/retrospective.md#对白和动作衔接)昴说睡着前在魔都，塞西答的是他睡着时躺在哪张床上。

次要动作点到为止。第 1 节黄发女孩摔倒就讲得太久。少用逐镜报动作、等长概述、机械的“与此同时”和固定反问。润色后[对照原著](source-fidelity.md#两次检查各有范围)核动机、引语和转述。

## 场景配乐

曲目数随剧情定。现场演奏单独成轨，按听者位置调远近。旁白停顿时可稍抬旋律，语气转折处给反应和动作声留空间。[声音时间线](execution.md#声音时间线)

第 21 节用《Lord of the Land》带出兹克尔，战败后换《Angevin》，转到古拉尔困守。宴会先听席间交谈，讲到琴弦才引入《Teller of the Tales》的拨弦，席声渐静。舞姬开口前收琴，留出切镜的轻金属声。采用记录见 `data/productions/chapter070/section21/video-v1/audio/` 下的 `sound-plan.json` 和 `mix-report.json`。

## 运镜、字幕与片头片尾

- **双人镜** 沿视线横移或推拉，表情接台词，到位留一拍。人物或背架贴近画边时减小幅度。[画面与动效](quality-checklist.md#画面与动效)
- **篝火** 第 14 节沿原画笔触微调火形和亮度，先处理火塘反光与向火的衣缘，再让窗门日光沿原方向缓变。实拍元素须匹配边缘、颗粒、色温和光源位置。
- **片头题字** 动笔前看第 50 节的[透明题字](../../../../docs/productions/chapter070/section50/intro/intro-title.png)、[成片六帧](../../../../docs/productions/chapter070/section50/intro/opening-preview.jpg)和[片尾双语原图](#片尾放置与抽查)。画节名时跟随本期片尾的笔画粗细、收笔走势和淡入淡出节奏。保留冷白裂纹、淡紫细描边和荆枝。仅给印刷体换色或给手写字加扫光，容易丢掉笔意。
- **首镜排版** 长节名试排单行和分行，叠上 `RE 0`、节号和首句双语字幕。按明暗找留白，题字避开脸、手和动作。[第 45 节](../../../../docs/productions/chapter070/section45/retrospective.md#片头字幕与动作声)把「魂婚」放在门板暗部。
- **小屏复看** [第 52 节](../../../../docs/productions/chapter070/section52/retrospective.md#片头题字与片尾呼应)把品牌、篇名与节号收成一行，避免星线混进屋瓦反光。[第 53 节](../../../../docs/productions/chapter070/section53/retrospective.md#分镜台词与发布图)按片尾笔势重画节名，叠首句字幕看完整显影和退净两处。

## 片尾放置与抽查

透明画布常宽于字标。按缩放后可见的笔画、光晕和装饰定位，完全显影时核右侧和底部留边。用户要求先审图时，交效果单图与末镜合成图，获批后渲染。同范围批准可复用。[默认规格](production-defaults.md) · [成片终检](quality-checklist.md#成片终检) · [第 26 节片尾](../../../../docs/productions/chapter070/section26/retrospective.md#片尾与发布素材)

- **布局** [第 12 节](../../../../docs/productions/chapter070/section12/retrospective.md)的字标位置、大小和淡入时长仅在该节获批。复做该版时查 `data/productions/chapter070/section12/approvals/outro-review-v1-user-approval.json`。
- **源图** [第 50 节](../../../../docs/productions/chapter070/section50/retrospective.md#发布素材与交付) V2 与第 29 节 V2、V3 同用 `data/productions/chapter070/section02/video-v4-bingtang/overlays/outro-re0.png`，SHA-256 为 `873e0075319fde20f4b226fdacbf79603f851cec630f9089b3e5a013811b0aa1`。缺图时查 `data/productions/chapter070/section01/keyframes-v5/video/continuity/delivery/outro-re0.png` 或其他采用备份并核哈希，按当期时间线与已交付 MP4 核布局和淡入。

## 封面与标题：人物冲突与悬念

- **海报参考** 只借鉴构图时可按新画幅重排。[第 57-B 节海报](../../../../docs/productions/chapter070/section57-B/posters/README.md)中，用户喜欢 V6 的低机位和近景对手。动作修订可看 V8，人物特写可看 V4。
- **标题** 自拟时可借鉴《猎人》的悬念感，词间不加 x，画里的交叉发卡可保留。第 3 节「无法原谅的人」既指昴无法原谅路伊，也指雷姆无法接受昴抛下孩子。双行标题要贴合当期冲突。用户认为「他只想道歉／她只想离开」生硬。
- **参考** 出图前实际查看用户提供或本项目已采用的 1–3 张同系列封面，记笔势、主副字层级、色彩、人像重心和标识留边。聊天截图加记来源和可见范围。[封面清单](quality-checklist.md#封面与简介)
- **题字讲哪一段** 用户指定在字上表现剧情时，先写清底图选哪一幕、哪个字的哪一笔变成什么。底图可留在同一时刻，让笔画呼应另一幕。[第 60 节「毁灭与新生」](../../../../docs/productions/chapter070/section60/retrospective.md#封面题字与发布素材)画坦萨回头，红琉璃城从「毁灭」的断笔间崩塌，「生」的撇锋化成拉起昴的手。单看题字，再看两版缩图。若只见水花看不清握腕，放大握点、收掉周围碎浪，复查字形。
- **构图** 两种比例共用主标题和故事重心，题字位置随画幅调整。[第 57-B 节](../../../../docs/productions/chapter070/section57-B/retrospective.md#发布素材-v2)用同一插画，16:9 沿冰面横排，4:3 在右下分两行，避开触冰的指尖和靴子。第 14 节用米白刷字和朱红笔势呼应面具与火光，4:3 标题居中靠下，16:9 放左下。该节仅分镜明确获批，视频和封面为已交付修改版。
- **单字返修** [第 13 节](../../../../docs/productions/chapter070/section13/retrospective.md)两版都画昴与埃布尔隔火对峙，题字参考第 6、8 节截图。局部放大「神」、拉长指定竖画后，核邻字、节号、底图和整行重心。

## 使用与维护

选 1–3 个正例，记持久路径、借鉴点和本期差异。素材留在本地生产目录，参数引用原文件。换环境缺图时沿采用记录查找。按实际看图、试听和用户确认范围更新对应条目。

- 第 2 节的冰糖原始试听和带「第七章第二节」的连读样本限当时的文字与[批准范围](../../../../docs/voice-profiles/mimo-bingtang-default.md#已确认的第二节连读片头)。
- 第 3 节在 `data/productions/chapter070/section03/` 下，`storyboard-v5/` 有获批彩图和解说，`video-v1/` 有成片抽帧、封面和批准记录。
- 第 12 节首镜、耳光、读音和片头片尾见[该节复盘](../../../../docs/productions/chapter070/section12/retrospective.md)。
