# 阶段工具使用说明

续做、冻结或排查失效时查本页。状态工具校验依赖、文件和证据绑定，剧情、图像和听感按[阶段验收](quality-checklist.md)检查。

## 一份状态与明确依赖

在制作目录按[交付范围](delivery-and-publishing.md#交付范围与取件)找对应的采用指针。指针缺失或滞后时按[采用证据](execution.md#证据复用与交接)追溯清单、批准、文件哈希和回执。仅有候选文件不足以判定采用。

沿指针的 `productionState` 找状态文件，未登记时查本节的 `production-state.json`。历史节只补有证据的阶段。需要新建状态时才在仓库根目录运行 `init`。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts init data/productions/chapter070/sectionNN/production-state.json --with-plan
```

- `init` 只写模板，拒绝覆盖已有文件。`--with-plan` 只增设空的 `stages.plan`。登记任一策划输入或输出，或已有策划冻结记录时，`plan` 才是 `storyboard` 的前置阶段。新节照常做策划。未登记策划时，工具允许直接冻结分镜。[阶段依赖](execution.md#阶段依赖)
- 将 `episode` 设为本期标识。各阶段的 `inputs`、`outputs` 和 `freeze` 的证据路径都相对状态文件所在目录。登记实际配置、素材和产物，清单绑定资产哈希。
- `freeze` 分别整理本阶段的输入和输出。路径字符串完全相同时只保留第一次出现的位置。`check` 也按此规则核对旧清单，不改写状态文件。素材的出场次数和顺序另记在时间线或渲染清单里。
- `run` 在调用目录执行命令。`command` 数组须与 `--` 后的可执行文件和参数逐项一致。

## 执行与证据

用 `check <状态文件> <目标阶段>` 判断能否复用。文件和证据仍匹配时可沿用，用户确认范围另查原记录。

- 只报 `not-frozen` 表示本阶段尚未冻结，可按流程制作。
- `dependency:阶段名` 表示前置阶段未通过检查，先处理该阶段。
- `changed-dependency:阶段名` 表示前置阶段已通过检查，但与本阶段上次冻结时引用的版本不同。复核对本阶段的影响。

`read-stage.ts delivery` 提供各类交付说明。状态工具的 `delivery` 只用于整包，依赖 `package`，后者依赖 `review` 和 `covers`。送审、单发、重寄和追加渠道按[本轮范围](delivery-and-publishing.md#交付范围与取件)查原件和回执，不为触发 `run` 重冻当前版。

`run` 核前置文件与证据，只执行已配置的命令，跳过仍有效的冻结阶段。`covers` 核定题，工具无法从命令推断授权。

**配音执行与冻结**　在 `voice.inputs` 登记一份 [voice-plan.json](production-pipeline.md#fish-分角色配音)，另有本节片头合同时把 `intro-contract.json` 也列入输入。`run` 执行新命令前和 `freeze` 写入前均核节号、片头、模型、说话人和音色 ID。`freeze` 还会拦截本节使用但尚未实听定稿的 `candidate` 音色。`check` 仍按冻结快照核哈希，查看或重传既有成片无需改旧计划。

**封面生成前** 查[定题记录](quality-checklist.md#封面与简介)。用户已定题就引用原记录。

- `run` 执行 `covers` 命令前，令 `stages.covers.titleApproval` 指向 `inputs` 中的定题 JSON，例如 `covers/request.json`。记录含本期 `episode`、定题原文 `coverTitle`、`userApproved: true` 和指向用户答复的 `approvalReference`。生成命令从该记录读取标题，主 Agent 核实答复原文。
- 冻结时引用同一 `approvalReference`。换题用新确认记录，`changed-title-approval` 表示引用路径有变。仅复用或重传未变的旧定稿，无须补填字段。

**对齐冻结** `alignment.inputs` 登记实际采用音。`alignment.outputs` 中 `timeline.json` 和 `cues.tsv` 各一份时，`freeze` 自动[逐条核对](production-pipeline.md#双语字幕与时间线)。失败报首处差异，保留原状态。成功只在冻结记录中保存文件哈希，不生成独立字幕报告。改名或有多版时另查采用的两表。

下面的例子假设 `voice` 已冻结，本节已有字幕对齐脚本。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts run data/productions/chapter070/sectionNN/production-state.json alignment -- npx tsx data/productions/chapter070/sectionNN/align-subtitles.ts
```

命令成功后，按[阶段清单](quality-checklist.md)验收，再保存证据并运行 `freeze`。人工制作或独立审阅也按此顺序登记。以下是 `voice` 示例，使用时替换节号、路径和实际哈希。

```json
{
  "episode": "chapter070-sectionNN",
  "stage": "voice",
  "passed": true,
  "unresolvedIssues": [],
  "parametersChecked": true,
  "pronunciationChecked": true,
  "actualListening": true,
  "files": {
    "voice-plan.json": "实际SHA-256",
    "audio/manifest.json": "实际SHA-256"
  },
  "details": ["audio/listening-review.json"]
}
```

- 证据 JSON 单独保存，`files` 逐项列输入、输出及哈希。`details` 和第三方清单里的路径只作引用。需工具逐件复验的报告或素材，列入本阶段的输入或输出。
- `freeze` 要求 `passed: true`、`unresolvedIssues` 为空且文件哈希相符。[后续用途限制](execution.md#变更影响)另记。默认发布包另做[验包](delivery-and-publishing.md#打包)。
- `storyboard` 和 `covers` 需填 `userApproved: true` 和真实的 `approvalReference`。分镜引用覆盖当前完整稿的确认记录，局部重审时并列原批准版和修订页的确认。封面引用用户定题记录。只有用户要求审图时，才须另附当前成图的批准记录。定题不代表看过成图。
- `voice` 要求 `parametersChecked` 和 `pronunciationChecked` 均为 `true`。`actualListening` 只记录是否实听，示例假设已听并留有记录。仅做技术或识别检查填 `false`。工具只查字段，按[配音验收](quality-checklist.md#配音)把必听未听项和实质读音疑点列入 `unresolvedIssues`，解决后再冻结。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts freeze data/productions/chapter070/sectionNN/production-state.json voice audio/voice-review.json
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts check data/productions/chapter070/sectionNN/production-state.json voice
```

退出码 `0` 表示检查有效或命令成功，`2` 表示 `check` 发现阶段未冻结或已失效，`1` 表示配置、依赖、证据或命令错误。

主 Agent 顺序写状态。工具用含进程 PID 的 `.lock` 目录和旧内容比对防止并发覆盖，自动回收死进程锁。出现冲突时重读后再写。冻结目录只读，产物变化会使相关依赖检查失效。工具不会删缓存或自动付费重做。外部命令可能有副作用，运行前核对命令和授权范围。
