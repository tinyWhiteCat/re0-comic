# 阶段工具使用说明

续做、冻结或排查失效时查本页。状态工具校验依赖、文件和证据绑定，剧情、图像和听感按[阶段验收](quality-checklist.md)检查。

## 一份状态与明确依赖

状态文件留在本节制作目录。续做先查本轮采用指针，已登记 `productionState` 时沿它定位，否则查通常使用的 `production-state.json`。缺状态的历史节先按批准、采用清单和回执核文件，再登记有证据的阶段。新节需要配置状态时，从仓库根目录调用 `init`。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts init data/productions/chapter070/sectionNN/production-state.json --with-plan
```

`--with-plan` 将策划纳入依赖检查。历史状态可沿用从 `storyboard` 起步的十阶段格式。将 `episode` 填作本期标识，给各阶段填写实际 `inputs` / `outputs`，路径相对状态文件。通过 `run` 执行的阶段还要配置 `command` 字符串数组，与命令行 `--` 后的可执行文件和各参数完全一致。策划文件变更或命令变更时，`check` 会报告受影响的冻结状态。`init` 只写模板，并拒绝覆盖已有文件。

阶段依赖见[执行规则](execution.md)，以脚本依赖表为准。

每个阶段的输入应包含真正影响结果的配置或素材清单，输出应包含可追溯的产物清单；清单必须绑定实际资产哈希。工具不解释任意第三方manifest的嵌套结构：需要直接验证的文件应列入inputs/outputs，或由现有资产校验器验证后把结果绑定到阶段证据。不要只登记一个不随素材变化更新的文件名。

## 执行与证据

先用 `check <状态文件> <目标阶段>` 定位状态。有效冻结可沿用，失效时顺着报告找到变化的前置或文件。对本期已配置的命令使用 `run`。需要人工制作、工具生成或独立审阅的阶段，按阶段流程产出并检查文件后再登记证据。只交视频、只修封面等独立任务，可用相应的指针及回执记录完成。完整 `delivery` 冻结依赖 `package`，而 `package` 依赖 `review` 与 `covers`。

例如 `voice` 已冻结，要运行本期已有的字幕对齐命令。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts run data/productions/chapter070/sectionNN/production-state.json alignment -- npx tsx data/productions/chapter070/sectionNN/align-subtitles.ts
```

`run` 检查前置阶段的实际文件与证据是否仍有效。已有效冻结的目标直接跳过；命令成功后仍需检查与freeze，不会把退出码0冒充质量通过。它不自动生成缺失的配音或渲染脚本，也不解析成片内容。

完成检查后，保存一份阶段证据。例如voice的证据结构如下；哈希填写真实值，不可使用占位符冻结：

```json
{
  "episode": "chapter070-sectionNN",
  "stage": "voice",
  "passed": true,
  "unresolvedIssues": [],
  "parametersChecked": true,
  "pronunciationChecked": true,
  "actualListening": false,
  "files": {
    "voice-plan.json": "实际SHA-256",
    "audio/manifest.json": "实际SHA-256"
  },
  "details": ["audio/technical-review.json"]
}
```

`files` 覆盖该阶段配置的每个输入和输出。storyboard 与 covers 都要填写 `userApproved: true` 和真实的 `approvalReference`。分镜引用当前完整图文的用户确认；封面引用用户确认或明确指定主标题的记录，用户另要求先审图时补上当前图稿批准。各阶段均需 passed、无未解决项及文件绑定。voice 的 `actualListening: false` 表示仅完成技术/识别检查；仍有实质读音疑点就保留未解决项。

状态工具验证依赖、阶段证据及文件指纹。默认发布包的内容约束另执行[打包检查](delivery-and-publishing.md#打包)；历史阶段有效只代表已登记证据仍匹配。

```bash
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts freeze data/productions/chapter070/sectionNN/production-state.json voice audio/voice-review.json
npx tsx .agents/skills/re0-arc7-comic-video/scripts/production-state.ts check data/productions/chapter070/sectionNN/production-state.json render
```

退出码：0为有效/执行成功，2为check发现未冻结或失效，1为配置、依赖、证据或命令错误。`check` 默认只打印阶段、有效性和失效原因，不把长manifest或原文灌入对话。

状态文件由主执行者顺序写入；写入时创建带进程 PID 的 `.lock` 目录并比较旧内容，若前序进程异常中断留下死进程锁会自动回收，并发冲突时需重读再提交。冻结目录不允许后台任务改文件。阶段产物变更会使依赖检查失效；不会删缓存或自动付费重做。外部命令也可能有副作用，必须先按当前任务范围确认命令正确，不能把run视为安全沙箱。
