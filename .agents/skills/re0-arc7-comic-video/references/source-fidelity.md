# 逐镜原著对应与校对

在现有分镜 JSON 中补原著依据，保留 `source`、`sourceSha256`、`sourceLines`、`sourceNotes`、`narration` 和 `frameDescription`。任务摘要引用路径。

## 本节只建立一次的资料

`sourceMapping` 收本节及相关前文，`sourceRefs` 用 `文档id#锚点id` 引原文。

- `documents` 填 `id`、仓库相对路径 `file`、`sha256`、`anchors`。主文档匹配 `source` 和 `sourceSha256`。锚点填 `id`、连续原文 `quote`，可附 `lineRange`（从 1 起，含末行）。回查最近一次换装与取放武器、建筑结构和历次受损。
- `events` 按原著顺序填 `id`、`summary`、`sourceRefs` 和主镜号 `shotIds`。同镜事件逐项标号，分清回忆与现实，保留原著留白。同一人连续发力，标明每次发力落在哪一拍、结果如何。[第 59-A 节第 12 镜](../../../../docs/productions/chapter070/section59-A/retrospective.md#尤尔娜迎击黑潮)第一踏劈开黑潮，第二踏掀街挡住反扑。
- `states` 填 `id`、`description`、`sourceRefs`，注明区间。身体、持物或认知改变时另记。分清事实与人物判断，包括不知、遗忘、误认、推测或确知。

谈条件查双方原话，必要时追到前节，记谁先提、对方要什么、各自答应什么。两个称呼的关系只按原著已揭晓的部分交代。

外形与动作矛盾，查同一个体前后的抓握、着地或发力方式。用 `visualRequirements` 分列原文出处与项目取舍，后文才揭晓的名字和能力不提前说。[剑斗兽四足](../../../../docs/productions/chapter070/section62/retrospective.md#剑斗兽四足)

半句话或答非所问，读到下一次回应，核请求、代价和计策用途。只补有据且人物当时已知的前因，保留刻意回避。重复台词逐次核缘由，再定眼神、嘴角和停顿。[第 60 节](../../../../docs/productions/chapter070/section60/retrospective.md#文森特的请求与米迪娅姆的道谢)米迪娅姆向阿尔先谢救命，提到死者后再谢安慰。分镜 V3 让她带着泪抬眼。

术语用前文所见解释。[第 58-B 节](../../../../docs/productions/chapter070/section58-B/retrospective.md#云龙和撤兵)先把「云龙」与云中白光联系起来，再讲普莉希拉猜测的两种可能。后文只供核实。

地图只标本段可证的地点、方位和用途。用来比较大小的地名留在解说里，补画的地貌和位置归入演出。

跨节道具回查此前采用的清晰特写。对照原文确认当前状态，同一状态共用参考。[第 59-B 节龙牙](../../../../docs/productions/chapter070/section59-B/retrospective.md#卡里昂的龙牙)参照第 58-B 节 01:10，分清本色与血迹、挂绳与配饰。

## 共享素材与逐镜状态

`visualDesign` 记用途、版本、原生尺寸、哈希、镜号、可见与批准范围。换图或改共用提示更新 `visualDesign.settingsRevision`。

- **续场** 接续同一动作，比前节尾帧、本节首帧和动作完成帧的握点、支点、承重、站位、地标和主光。只有归档图就标明成片待核。转场或换装只沿用仍有效的状态。补述核原姿势与受力。
- **持姿** 鞠躬、扯袖读到回应，标明保持到哪句。正反打核起身、松手时机。
- **轮回** 回忆按事件查前节采用图的起势、命中和结果。回放按原轮次画，切回本轮核伤势、鞋袜、持物和记忆。
- **换位** 按固定地标核离位、补位，分记伤处、衣料破口、血迹与神情。勿提前画倒地。只写伤痕时，破口和表情属演出。
- **缺图** 跨环境缺图时登记缺项，查前节其他采用图、记录和原著，或从对应的最终发布分镜提取内嵌图，记节号、版本、镜号、页码。留共用图和补画依据。有正式参考后，回查补定内容和暂排镜头。
- **场景** 按场次核用途、陈设和在场者。空间不明画俯视图，标门窗、座次和走位。正反打各一张核地标、光向。画残骸先查建筑原貌与损毁顺序，依地标和材质辨基座与跨街构件，沿近处断面、远山和天光查到转场（`--risk continuity`）。
- **造型** 核设定集版本和前节采用图，对照可用的远端 `main`，更新后复核。按剧情时点核年龄、衣装和伤势，同期服装优先于通用立绘。出图前查原著、前次返修和当期采用图，核共用提示与实际请求的参考图。近景母图核正脸、侧脸，侧身、背影和远景核衣装鞋袜。
- **细节** 指定部位按用户原图核全节出场图，含复用。放大查发缝、辫道、束点与随动。耳根、角与发束按播放尺寸辨轮廓。魔兽逐镜核伤损和遮挡。尚未到场者的定妆插画只画已揭示的能力，核缩图、切入与切回现场。
- **道具** 按设定核形制，按原文核数量、归属和揭示时点。按本人左右核佩戴、握持、支撑、松手及比例、遮挡。侧俯身核背带、肩线，刀刃可遮挡。

[`continuityTracks`](#逐镜状态检查) 用 `expectedValue` 固定状态。握法和形制分列，按变化分段。[战场草图](#战场草图)核阵形、射向和城内外。新配饰或阶段造型留首张清晰图和镜号[入库](#新设定入库)。

## 核对出图参考

对照[设定集](../../../../data/source-webp/chapter07/settings/README.md)核实际出图请求。前节只剩末镜时，先查对应剧情的角色条目和版本记录。共用提示与当场穿着、武器或街景冲突时，先改源头，再查所有引用它的任务。主镜和发布稿编号不同时，用原图路径和哈希对齐。

定妆图校脸，邻镜校站位。[米迪娅姆](../../../../docs/productions/chapter070/section59-A/retrospective.md#米迪娅姆的旅行衣和蛮刀)出门只取一把刀。[双蛮刀 P02](../../../../data/source-webp/chapter07/settings/props/02-medium-twin-blades.md)只校形制，从低持、回头到扛肩追同一把刀，反打和局部返修也要查。下例只检查指定候选。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-image-references.ts jobs.json \
  --candidate 29 --candidate 30 --base . \
  --require data/source-webp/chapter07/settings/props/sheets/02-medium-twin-blades.png
```

- 输入单个任务或任务数组。`candidate` 可为数字或字符串。顶层、`request` 或 `input` 内只用一组路径数组，字段为 `referenceImages`、`refs` 或 `referenced_image_paths`。任务路径相对 `--base`（默认当前目录）。不选 `--candidate` 则查全部任务。
- 必选 `--require 文件`，可加 `--forbid 文件`。两者可重复，路径相对当前目录，对同一批候选按 SHA-256 查缺图 `missing` 和误用图 `conflicts`。只禁用该镜不应传入的图。旧装图仅校姿势时注明用途，另附同期衣装图，旧装图不列入 `--forbid`。
- 局部返修只传底图时分两步核对。先用 `--require` 核初绘请求里的当期设定图，再用 `--require` 核返修请求里的底图。比对底图和上一步出图的哈希，若经裁切或转码则查变换记录。追到最终采用图，来源不明处标待核。
- 补齐缺图、撤下禁用图后重跑。其他格式可导出路径或核调用记录。哈希只核清单文件，另查回执与成图。握法、数量和形制查 `--risk props`。

## 逐镜状态检查

在 `visualDesign.continuityTracks` 中用 `key` 指定 `sourceState` 的独立字段，用 `from`、`to` 选镜号范围（含两端及中间子镜）。原有自由文本可保留。位置按地标记，左右手按人物自身判断。

```json
{
  "visualDesign": {
    "continuityTracks": [
      {"key":"同伴位置","from":"01","to":"02","expectedValue":"石阶旁","visibleAt":["01","02"]},
      {"key":"地面","from":"01","to":"02"}
    ]
  },
  "shots": [
    {"id":"01","sourceState":{"同伴位置":"石阶旁","地面":"完好"},
      "additionalFrames":[{"id":"01B","sourceState":{
        "同伴位置":{"value":"石阶旁","hiddenBy":"近景裁掉画左"},
        "地面":{"value":"台阶下开裂","reason":"重物落地"}
      }}]},
    {"id":"02","sourceState":{"同伴位置":"石阶旁","地面":"台阶下开裂"}}
  ]
}
```

状态不变沿用同一短语，变化时写新 `value` 和 `reason`。整项不可见时仍记录 `value`，另用 `hiddenBy` 注明原因。只遮住部分手指时，遮挡写进 `frameDescription`。漏记、区间错误或无因变化会使[结构检查](#结构检查工具)失败。

`expectedValue` 按原文或采用图预填。首幅、子镜和遮挡时段都要一致，`reason` 不能豁免。允许起身或换装前结束该区间。若动作在镜内发生，以变化前最后一幅子镜为终点。脚本只查记录，动作时机另对照实音。

`visibleAt` 可选，只列构图中必须看见这一项的主镜或子镜。镜号须在区间内，指定画面用 `hiddenBy` 会报错。上例允许 01B 切特写，02 必须带回同伴。若两翼须分别看清，分两项写。脚本看不出图里有没有人，出图后照表复核试裁。

`continuityReview` 默认列出变化和重新入画的接点。上例应并排看 01 和 02。同一抓点跨景别时，可用 `{"key":"抓衣的右手","from":"23","to":"27","compareVisible":true}` 补查状态相同的相邻可见镜头。切回比上次末幅与本次起幅，镜内改握另看前后两帧。[抓衣实例](../../../../docs/productions/chapter070/section58-B/retrospective.md#为什么抓衣改了四轮)

局部返修前按采用依据拆字段。例如武器形制从 01 保持到 04，右手正握到 03，04 才有意换手。形制写一段，握法另分两段，各设 `expectedValue`，跨景别加 `compareVisible: true`。`--previous 上版.json --preserve 握法` 会逐段核上版声明和本版记录，改值、删幅、调序或改起止镜号均报错。允许在区间内插入同状态子镜，包括遮挡。可重复传 `--preserve`，只选本轮要保留的字段。按 `preservationReview` 列出的画幅实看。旧版缺记录就按[保留图](execution.md#画面返修)人工对照，别倒填旧版。

## 战场草图

批量出图前在同一张俯视图上标阵地、目标和机位，按镜号并排放试裁草图。用 `visualRequirements` 区分原文、用户指定的构图和演出选择。以下取自第 96 节。

- **[草地和佩剑](../../../../docs/productions/chapter070/section96/retrospective.md#草地和佩剑)** 同看 10 至 12 镜。先画马蹄着地和落影，再叠长草，只压低踩过的部分。比对剑首、护手、双手握点和斜插入土的位置。修一处时沿用邻镜的草高和剑身角度。
- **[分兵和冲锋](../../../../docs/productions/chapter070/section96/retrospective.md#分兵和冲锋)** 先核数字指谁。数百到数千指石偶，原著没有写兹克尔带了多少人。按行军方向标左翼刃金人、右翼光人和正面石偶。15、16 镜都保留领头的两骑和后方步兵，前排战士的脸型、神态和动作各有不同。侧拍时飞箭从画左向右越过人马，沿箭尾、箭尖核到石偶中箭倒向。修射向也要保留冲锋队伍，回切 26a 一起查。
- **[城墙和缺口](../../../../docs/productions/chapter070/section96/retrospective.md#五角星城墙的朝向)** 第三顶点化为巨人，原处留下缺口。按用户俯视图从宫殿中轴看，远端一角、左右各一角、近端两角向内折成深凹。缺口在左下，巨人脚踩缺口外的田地。20、22、25、26 镜换机位时，先在图上沿视线排出脚底、断墙和宫顶的远近，再核草图里的遮挡。

出图前可把这次的构图选择写进 [`continuityTracks`](#逐镜状态检查)。例如 `{"key":"中路","from":"15","to":"16","expectedValue":"两骑和后方步兵","visibleAt":["15","16"],"compareVisible":true}`。逐镜填好 `sourceState`，先跑[结构检查](#结构检查工具)，再按 `continuityReview` 的镜号对照试裁。

换图前留上版原图和 JSON。用 `--previous` 比版，核画面时两份都取含原图路径的清单。先看 `artComparison.previousVerified`、`currentVerified` 和 `unverified`。只有文字稿时核图数是零，不能据此认定没有漏换。改共用提示也要回看涉及的原画。如果同镜号换了图，别处还在用这张旧图，`transitionReview` 会列出这些接点，包括改号的回切。这项提示只认文件内容完全相同、能读取且摘要无冲突的图。裁切、转码、局部重画和有意保留的旧画面，按用途逐处核对。

## 新设定入库

1. 策划和出图时查[设定集](../../../../data/source-webp/chapter07/settings/README.md)。场景、人物、兵器、载具等缺设定时，在本节摘要记名称、原著依据、镜号和候选图。换装、造型或道具状态变化按剧情补入原条目。
2. 只收本节已采用且可复用的图文。场景按需收空景、平面或反打，人物须看清外貌和服装，兵器须看清形制、比例与握法。说明固定特征和适用范围，区分原著依据与美术补充。按分类保存，更新索引和资产清单，登记采用来源、版本、路径、尺寸与哈希。候选图和临时状态留在本节记录。[会议室入库范例](../../../../docs/settings/chapter070/gurall-council-room.md)
3. 打开参考图和相对链接，检查 Git 能否跟踪图片、说明和索引。遇到忽略规则只放行相应设定目录，缓存、私有素材和回执留在本节目录。交接时列出单独提交设定的 `git add --` 路径、暂存区核对命令和建议提交说明。已获授权时按范围代办。

同一配饰可并排收录手中近景和佩戴后的全身或半身图。角色阶段造型注明适用地点和剧情，保留通用条目。见[第 57-B 节冰发卡与玛德琳](../../../../docs/productions/chapter070/section57-B/retrospective.md#正片-v2-返修)。

## 每镜五项信息

各主镜的 `shots[].sourceReview` 含以下五项必填数组，只有 `knowledge` 和 `forbiddenAdditions` 可为 `[]`。

| 字段 | 内容 |
| --- | --- |
| `sourceRefs` | 原文锚点字符串，含所引前文。 |
| `mustKeep` | 事件、条件、因果、时序、指代和对白含义。原文锚点逐字照录。改编对白保留原意和口气，转述注明是谁的意思。误会或接话记原词、听者理解与反应。逐项排除猜想时，每句配当事人已知的反例，未解的留作疑问。 |
| `knowledge` | 适用的 `states` ID，分记说话人和听者的判断。回忆按当时所见所知。跨轮喊名字时，核谁在哪一轮报过名，再定听者的反应。 |
| `visualRequirements` | 每项为对象，含 `description` 和 `basis`。原文明写（`explicit`）附非空 `sourceRefs` 数组。演出（`staging`）、用户要求（`user-direction`）和沿用采用图（`continuity`）用 `decisionReference` 字符串指向记录、反馈或参考图。演出须符合原著事实。 |
| `forbiddenAdditions` | 本镜不得新增或提前的心理、结果、人物和道具。 |

另填 `sourceReview.eventIds` 非空数组，与 `sourceMapping.events[].shotIds` 按主镜双向对应。子镜随主镜核原著。

校对前标 `status: pending`，人工核对后改为 `reviewed`。将 `narration`、`frameDescription` 的 UTF-8 字符串 SHA-256 分别写入 `checkedNarrationSha256`、`checkedFrameDescriptionSha256`。改稿后复查更新。原图另验，用户批准另记。

## 第三节历史经验怎样应用

| 镜头 | 应明确的边界 |
| --- | --- |
| 14：防备机关 | 原文说继续追踪和处理机关。草结前双手撑膝是演出，须看得出脚还没踏上机关。 |
| 18：高枝扑击 | 向下扑击见原文，机位和倾角属演出，双腿限制另引前文。 |
| 24：质问 | 责问的是抛弃幼女。她此时不知道路伊的罪，画面留在当前对话人物之间。 |
| 01：查看架后 | 原文写架后清洁遗漏，柜体留原位按用户要求，分别引用。 |

其他演出和依据见[最终案例](confirmed-cases.md)与[风格参考](style-reference.md)。

## 两次检查，各有范围

1. **生成前** 用 `read-narration.ts 分镜.json` 遮图连读。哪件事惹恼了对方？动作有何后果？笑点靠措辞，先让人听见铺垫的原话。论输赢先讲目标，再把两种假设分开说。人物想借哪条规则达到什么目的？追问指哪件事？换话题前，听得出谁问谁、如何回应吗？对照原文核[每镜五项信息](#每镜五项信息)，改后更新哈希，运行 [check-storyboard-sources.ts](#结构检查工具)。
2. **生成后** 按[分镜验收](quality-checklist.md#分镜)实看。局部修订按[变更影响](execution.md#变更影响)复核，角色偏差查全节同一造型。台词含义、剧情或画面方案变动时重核原著，跨场景或调序时扩大范围。

原著有变，先查受影响的锚点、状态和镜头，再更新版本和证据。用户确认只适用于原版本和原范围。

## 结构检查工具

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-storyboard-sources.ts 分镜.json --strict-craft
```

- **本版校对** 核原文（`--root`）、锚点、行号、事件互引和稿件哈希。`--strict-craft` 强制检查 `visualDesign.highlights` 三拍高光声明并拦截 `dialogueStyleReview` 中的生硬句式；可选 `visualDesign.handChecks` 内联核手部手性。`compareVisible` 列镜号，无需上版。
- 按 `additionalFrames.position` 核 `sourceState`，`visibleAt` 标必见镜号。`before` 在主镜前，默认 `after` 在后，带图 `landing` 最后。`dialogueReview` 查问答与引语，`nextSpoken` 接镜尾问句。
- **比版** 改口播或出图后加 `--previous 上版.json`。改 `settingsRevision` 或参考查 `reusedArtReview`。
- `narrationReview` 读改句及前后各一镜口播。`transitionReview` 核画面、机位、台词、状态与回切旧图，反打查起身、松手时机。只改 `scenePrompt` 也看图。

`valid` 仅验结构。`artComparison` 列核图数。改共用提示查受影响镜头。
