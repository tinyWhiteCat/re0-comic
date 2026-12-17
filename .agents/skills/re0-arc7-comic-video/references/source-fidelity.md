# 逐镜原著对应与校对

在现有分镜 JSON 中补原著依据，保留 `source`、`sourceSha256`、`sourceLines`、`sourceNotes`、`narration` 和 `frameDescription`。任务摘要引用路径。

## 本节只建立一次的资料

分镜 JSON 的 `sourceMapping` 含三个数组。`sourceRefs` 用 `文档id#锚点id` 引用原文。

- `documents` 登记本节和必要前文的 `id`、仓库相对路径 `file`、`sha256` 和 `anchors`。主文档须匹配 `source` 和 `sourceSha256`。每个锚点填 `id`、连续原文 `quote`，可附 `lineRange`（从 1 起，含末行）。
- `events` 按原著顺序列关键事件的 `id`、`summary`、`sourceRefs` 和主镜号 `shotIds`。合并段落仍逐项标镜号，区分回忆与现实，保留原著留白。
- `states` 按剧情阶段和适用区间填 `id`、`description`、`sourceRefs`。认知、身体状态或持有物变化时另立条目。区分事实与人物判断，辨明不知、遗忘、误认、推测和确知。

改写口播时，锚点保留原词，按 `mustKeep` 核条件、因果、时序和指代。回闪要核当事人当时看到了什么。[第 28 节](../../../../docs/productions/chapter070/section28/retrospective.md#分镜返修)用「魔力过载」解释「魔力醉」。环境魔力浓度超出身体耐受，异样在藏戒被踩碎一段时间后才出现，触发和后果要分开记。

地图按台词标出本段可证的地点、方位和用途。只作大小比较的地名留在解说里，补画的位置和地貌归入演出。

## 共享素材与逐镜状态

在 `visualDesign` 或同等字段记参考图用途、版本、可见范围和适用镜号。各镜用 `knowledge` 引状态，`visualRequirements` 写变化，续场图和用户参考填入 `decisionReference`。

- **续场** 按采用指针核前节事件与归档末镜。并排看上节尾帧、本节首帧和动作完成帧，查抓点、支点、承重、站位、地标和主光。直续时旁白从新信息讲起。动作跨节时只取下节开场对同一瞬间的补述，核末镜姿势与受力，后续结果留到下节。
- **换位与受伤** 固定地标，核谁离开、谁占了原位。分开记伤处、衣料破口、血迹和当下神情。原文只写伤痕时，破口宽度和表情按演出标注，勿提前画出倒地后的状态。
- **缺图** 画外细节查前节其他采用图、制作记录和原著。跨环境缺图时登记缺项，沿采用指针查找，或从对应的最终发布分镜提取内嵌图，记节号、版本、镜号和页码。保留共用图、补画依据和演出说明。取得正式参考后，回查用补定内容或文字暂排的镜头。
- **场景** 多人对话用俯视图标门窗、邻座和走位，先核正反打各一张。画残骸先查建筑原貌与损毁顺序，标保留结构、缺口和人物脚下的地标。分清人在废墟旁还是从远处看。
- **造型** 实看用户点名的原图，指定部位和状态以该图为准，其余依当期[设定集](../../../../data/source-webp/chapter07/settings/README.md)。用近景母图核脸、发式和衣装，再看侧身、背影和远景。发缝、辫道或束点难辨时取采用图局部，记版本与镜号。统一造型时按镜序比对全节出场图（含复用图），区分固定特征与运动变化。
- **换装与插画** 跨节换装时用前节采用图核脸与发式，按本节依据定新装。首次看清时用画面或短句交代变化，原因按原著时点揭示。尚未到场的角色可用定妆插画表现有依据的能力，缩小核可读性，注明切入和切回现场的接点。[第 46 节复盘](../../../../docs/productions/chapter070/section46/retrospective.md#人物与剧情)
- **道具与接触** 初绘和返修都核实际传入的设定图。按设定认形，按原文定数量、归属与揭示时点，按邻镜核比例和遮挡。配饰和持物按角色自身左右记握持、支撑与松开。

多人留位、损毁或持物侧易错时，可启用[逐镜状态检查](#逐镜状态检查)（`continuityTracks`）。新配饰或阶段造型首次看清时，记下镜号和对照图，供[入库](#新设定入库)时选用。

## 核对出图参考

逐项核对出图任务引用的图片。定妆图校人脸，道具图校形制，邻镜校站位。检查武器时从首次露出追到反打和局部返修。下例只选需要[双蛮刀 P02](../../../../data/source-webp/chapter07/settings/props/02-medium-twin-blades.md)参考的候选。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-image-references.ts jobs.json \
  --candidate 29 --candidate 30 --base . \
  --require data/source-webp/chapter07/settings/props/sheets/02-medium-twin-blades.png
```

- 输入可为一个任务对象或任务数组。候选编号取自 `candidate`，支持数字和字符串。参考图字段用 `referenceImages` 或 `refs`。任务中的相对路径按实际出图工作目录 `--base` 解释，默认当前目录。`--require` 相对当前目录，可重复。省略 `--candidate` 时逐项检查全部任务。
- 逐任务按 SHA-256 核每张必需图。查 `missing`，补进出图请求后再跑。其他格式可从请求导出路径清单或直接核调用记录。结果只证明文件列入清单。另核回执与成图，握法、数量和形制查 `--risk props`。

## 逐镜状态检查

在 `visualDesign.continuityTracks` 中用 `key` 指定 `sourceState` 的独立字段，用 `from`、`to` 选镜号范围（含两端及中间子镜）。原有自由文本可保留。位置按地标记，左右手按人物自身判断。

```json
{
  "visualDesign": {
    "continuityTracks": [
      {"key":"同伴位置","from":"01","to":"02"},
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

状态不变沿用同一短语。出画时保留 `value`，用 `hiddenBy` 记裁切或遮挡。变化时写新 `value` 和 `reason`。漏记、区间错误或无因变化会使[结构检查](#结构检查工具)失败。按 `continuityReview` 复看变化和重新入画的接点，核实图中人物、衣袖、破损范围与变化原因。上例将 01 和 02 并排看。省略 `continuityTracks` 时仍核原著对应。

## 新设定入库

1. 策划和出图时查[设定集](../../../../data/source-webp/chapter07/settings/README.md)。场景、人物、兵器、载具等缺设定时，在本节摘要记名称、原著依据、镜号和候选图。换装、造型或道具状态变化按剧情补入原条目。
2. 只收本节已采用且可复用的图文。场景按需收空景、平面或反打，人物须看清外貌和服装，兵器须看清形制、比例与握法。说明固定特征和适用范围，区分原著依据与美术补充。按分类保存，更新索引和资产清单，登记采用来源、版本、路径、尺寸与哈希。候选图和临时状态留在本节记录。[会议室入库范例](../../../../docs/settings/chapter070/gurall-council-room.md)
3. 打开参考图和相对链接，检查 Git 能否跟踪图片、说明和索引。遇到忽略规则只放行相应设定目录，缓存、私有素材和回执留在本节目录。交接时列出单独提交设定的 `git add --` 路径、暂存区核对命令和建议提交说明。已获授权时按范围代办。

同一配饰可并排收录手中近景和佩戴后的全身或半身图。角色阶段造型注明适用地点和剧情，保留通用条目。见[第 57-B 节冰发卡与玛德琳](../../../../docs/productions/chapter070/section57-B/retrospective.md#正片-v2-返修)。

## 每镜五项信息

每个主镜填写 `shots[].sourceReview`，保留原台词和画面字段。下表五项均为必填数组，只有 `knowledge` 和 `forbiddenAdditions` 可为 `[]`。

| 字段 | 内容 |
| --- | --- |
| `sourceRefs` | 原文锚点字符串 `文档id#锚点id`，含所引前文。 |
| `mustKeep` | 保留事件、因果和对白含义，非逐字对白用转述。误会跨镜时，记下哪句话引起误会、对方听成了什么。 |
| `knowledge` | 本镜适用的 `states` ID，分开记说话人和听者当时的判断。无适用状态填 `[]`。 |
| `visualRequirements` | 每项为对象，含 `description` 和 `basis`。原文明写（`explicit`）附非空 `sourceRefs` 数组。演出（`staging`）、用户要求（`user-direction`）和沿用采用图（`continuity`）用 `decisionReference` 字符串指向记录、反馈或参考图。演出须符合原著事实。 |
| `forbiddenAdditions` | 本镜不得新增或提前的心理、结果、人物和道具。无额外限制填 `[]`。 |

另填 `sourceReview.eventIds` 非空数组，与 `sourceMapping.events[].shotIds` 按主镜双向对应。子镜随主镜核原著，另查转场和已声明的状态变化。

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

1. **生成前** 查关键事件有无遗漏，逐项核陈述、因果、人物知情与身体状态、引语、转述和演出依据。登记校对结果后运行[结构检查](#结构检查工具)。
2. **生成后** 实看动作、空间、表情、人体和道具。只修绘制错误时查改动及邻镜。台词含义、剧情或画面方案有实质变化时重查相关镜及邻镜的原著依据，跨场景或全节顺序变化时扩大范围。

原著有变时先核差异及受影响的锚点、状态和镜头，再更新版本与证据。用户确认只适用于当时的图文版本和范围。

## 结构检查工具

新稿出图前保存 [`sourceMapping`](#本节只建立一次的资料) 和 [`sourceReview`](#每镜五项信息)，从仓库根目录运行。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/check-storyboard-sources.ts data/productions/chapter070/sectionNN/storyboard.json
```

源文件路径相对仓库根目录，可用 `--root ROOT` 改根目录。工具核原文哈希、锚点与行号、事件与主镜的双向引用、状态、五项字段和 `reviewed` 文稿哈希。人工核事件覆盖、语义、知情边界和画面。旧稿缺字段会报错，已批准的沿用原记录。报告随分镜 JSON 交接，原始依据留在本地。

返修加 `--previous 上版.json`，展开 `additionalFrames` 子镜，比对 `art` 或 `image` 原图、机位、文稿和 `sourceState`。按 `transitionReview` 复看前镜转场与后镜起幅，提醒不改变主镜校对结果。
