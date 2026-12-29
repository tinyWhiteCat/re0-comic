# RE:FRAME · re0-comic

漫画解说视频生成工具。导入漫画图片，编辑逐镜解说和时长，生成或导入配音，再导出带中文字幕的 MP4。可选用 OpenAI 为已确认的分镜编排运镜和转场。

故事画廊位于 `/gallery`，也可从工作台右上角进入。展示已收录的第七章角色原画和道具设定，支持名称或编号搜索、排序、分页与大图预览，并预留漫画彩图分类。图片清单位于 `src/client/artworks.ts`，通过静态导入随构建打包；新增已授权图片时，在清单中添加资源、标题、唯一编号和分类（`original` 角色原画、`prop` 道具设定、`comic` 漫画彩图），不会自动公开本地素材目录。

制作参考从[设定集索引](data/source-webp/chapter07/settings/README.md)进入。剑狼短刀已收录统一多视图和[制作说明](data/source-webp/chapter07/settings/props/01-sword-wolf-dagger.md)，后续绘制同一把小刀时直接引用。

## 第七章视觉设定

[第 57-B 节《冰与火的华尔兹》海报参考](docs/productions/chapter070/section57-B/posters/README.md)收录三张竖版原图，可对照双人合击的构图、动作修订和人物特写。各节精选海报保存在 `docs/productions/chapter070/section{节号}/posters/`。

可复用的视觉设定见[第七章设定索引](docs/settings/chapter070/README.md)。[佛拉基亚帝国旗帜](docs/settings/chapter070/imperial-flag.md)沿用第六节已采用的深蓝金绣设计，保存独立正面图、场景母图、设计说明和资产清单，供后续分镜与封面统一引用。

## 技术栈

应用前后端、共享类型和测试全部使用 **TypeScript**：

- **React + Vite**：前端组件和开发构建。
- **Ant Design + @ant-design/icons**：布局、菜单、按钮、上传、输入框、时长输入、画幅选择、卡片、图片预览、删除确认、状态提示和下载入口。
- **Node.js + Express**：本地 API、素材管理和异步视频任务。
- **Zod**：前后端共享数据类型与运行时校验。
- **FFmpeg**：图像拼接、配音处理和中文字幕烧录。

组件库调研与选型依据见 [UI 组件库选型](docs/ui-library-selection.md)。通用交互优先使用现成组件，项目 CSS 仅负责布局和品牌样式。音视频播放使用浏览器原生播放器。

## 安装与运行

依赖：Node.js **22.12+**（推荐 Node 24）、npm、FFmpeg/ffprobe（包含 libx264、libass）、中文字体（推荐 Noto Sans CJK）。应用不再依赖 Python。

```bash
npm ci
npm run dev
```

开发模式：Vite 监听本机 5173 端口，API 监听 8000 端口；Vite 自动代理 `/api` 和 `/files`，浏览器操作前端即可。

构建后运行：

```bash
npm run build
npm start
```

此时 8000 端口同时提供前端产物和 API。`npm start` 使用 tsx 执行 TypeScript 后端，需保留 npm 安装的开发依赖。`PORT` 可调整 API 端口（开发模式修改端口时需同步调整 Vite 代理）；`DATA_DIR` 可指定独立数据目录。服务仅绑定 `127.0.0.1`，目前用于本地单用户工作台，不提供公网鉴权和多用户隔离。

## 工作流

本节介绍通用网页工作台和命令行工具。工作台可为作品选择音色，帝国篇制作技能另按[角色音色表](docs/voice-profiles/arc7-fish-cast.json)配音。

1. 新建作品，填写名称，选择 9:16 竖屏或 16:9 横屏。
2. 批量导入 PNG/JPG/WebP 漫画图片，按文件选择顺序添加分镜。单文件最多 25 MB，图片最多 4000 万像素，一个作品最多 100 个分镜。
3. 输入每个镜头的解说和 0.5–30 秒停留时长，使用箭头调整顺序，或确认删除分镜。
4. 在「声音与输出」选择 Fish Audio、Gemini 或 MiMo 音色生成配音，也可导入已有的 MP3、WAV、M4A。导入的整段配音过长会裁切，过短会补静音。没有配音时导出无声视频。
5. 保存草稿并合成视频。完成后可预览成片、下载 MP4 和独立 SRT 字幕。

导出为 720p / 24 fps，图片等比完整显示并留边，字幕烧录到画面。中文长文案按 22 字换行。导入整段配音时，请按听感调整各镜头时长。

素材、草稿和视频位于忽略目录 `data/<项目编号>/`。保存草稿、导入素材、切换或新建作品时会持久化当前编辑；关闭页面前如有未保存修改会提示。迁移前 Python 版的项目 JSON 和素材文件继续兼容。服务重启会将中断的合成标记为失败，保留草稿供重试。合成期间对应项目锁定修改，其他作品仍可编辑。

### 选择音色并生成配音

工作台的备选包括 fish温柔女声、Gemini · Leda（清透亲切）和冰糖，也可选择服务端配置的 Fish Audio 或 Gemini 音色。冰糖使用小米 `mimo-v2.5-tts` 的预设音色和默认语速。[Fish 音色档案](docs/voice-profiles/fish-audio-gentle-female-a.md) · [Leda 音色档案](docs/voice-profiles/gemini-leda.md) · [冰糖音色记录](docs/voice-profiles/mimo-bingtang-default.md)

服务端读取 `OPENROUTER_API_KEY`、`GEMINI_API_KEY` 和 `MIMO_API_KEY`，分别访问 `openrouter.ai`、`generativelanguage.googleapis.com` 和 `api.xiaomimimo.com`。也兼容已有云密钥绑定 `OPENROUTER_APIKEY` 和 `GEMINI_API_EKY`。本地可复制 `.env.example` 为 `.env`，填入所需密钥再重启服务。

填写分镜解说后，在「声音与输出」中选择音色，再点击「生成配音」。选择会随项目保存。工作台将解说按镜头发送给对应的配音服务，生成的 WAV 可直接试听和用于视频合成。没有解说的镜头保留静音，配音比镜头长时会延长该镜头。每镜最多 30 秒，超出时请缩短解说或拆成多个分镜。已有音轨会在生成成功后替换。修改解说、镜头顺序或时长后，请重新生成配音以对齐画面。

程序可通过 `GET /api/tts-options` 查询音色，通过 `POST /api/projects/<项目编号>/narration-voice` 保存选择，例如 `{ "voice": "Leda" }`。向 `POST /api/projects/<项目编号>/narration` 提交空 JSON 对象会使用项目保存的音色，也可以在请求中指定 `voice`。通过 `GET /api/projects` 查询生成进度和配音文件名。

### 从命令行生成配音

将实际口播稿保存为 UTF-8 文本。Fish Audio 使用 `fish-audio/s3-pro:free`，通过 `OPENROUTER_TTS_VOICE` 指定音色库 ID，留空时使用模型默认音色。命令行输出 MP3。 [模型页](https://openrouter.ai/fish-audio/s3-pro:free)

```bash
npm run voice:fish -- --text-file data/narration.txt --output data/narration-fish.mp3
```

Gemini 命令行输出 WAV。用 `--profile leda` 采用已归档试听的模型、音色和演绎提示。单独指定时可用 `--model`、`--voice` 或对应环境变量 `GEMINI_TTS_MODEL`、`GEMINI_TTS_VOICE`，默认使用 `gemini-3.8-flash-tts` 和 Achernar。 [Gemini 语音合成文档](https://ai.google.dev/gemini-api/docs/speech-generation)

```bash
npm run voice:gemini -- --profile leda --text-file data/narration.txt --output data/narration-gemini.wav
```

### 使用 OpenAI 编排运镜和转场

复制 `.env.example` 为项目根目录的 `.env`，填入 `OPENAI_API_KEY` 后启动或重启服务。也可以直接在服务进程的环境中设置该变量。运镜规划默认使用 [`gpt-6.3-astra`](https://developers.openai.com/api/docs/models/gpt-6.3-astra)，推理强度为 `max`。可通过 `OPENAI_CAMERA_MODEL` 选择支持图片输入和结构化输出的 Responses API 模型。密钥只在服务端读取。服务需能访问 `api.openai.com`。如需代理，请使用支持环境代理的 Node.js 24 并设置 `HTTPS_PROXY`。

在工作台确认分镜顺序、解说、时长及可选配音后，选择 **OpenAI 运镜合成**。服务分批发送分镜缩略图、解说文本和时长，请模型选择静止、缓推、缓拉、平移与转场。模型的计划经过校验，再由本地 FFmpeg 按已确认的镜序和时长输出 MP4 与 SRT。正式配音文件留在本地。OpenAI 按账户计费，使用同一模型重新导出相同分镜时会复用本地运镜计划。

直接点击 **合成视频** 仍使用本地合成。程序也可向 `/api/projects/<项目编号>/render` 提交 `{ "provider": "openai" }`，并从 `GET /api/projects` 查询合成状态。参见 [Responses API 文档](https://developers.openai.com/api/reference/resources/responses/methods/create)。

## 素材图片无损压缩

```bash
# 递归压缩 source，输出到 data/source-compressed（必须是尚不存在的目录）
npm run compress:images

# 试压缩并统计可节省空间，不保存结果
npm run compress:images -- source --dry-run

# 指定输入与新的输出目录，保留子目录结构及文件名
npm run compress:images -- source/chapter07/comics --output data/comics-compressed

# 原地替换：仅在结果更小时替换源图片
npm run compress:images -- source --in-place
```

PNG/APNG 使用 Node 自带 zlib 重压缩 IDAT 数据，校验 CRC 并核对解压后的数据逐字节一致；不缩放、不改色深、不修改透明像素、不删除元数据。APNG 的其他帧数据保持原样。已有较好压缩的图片可能无法继续缩小，脚本保留原文件。`--level 0–9` 控制 zlib 压缩级别，默认 9；这不会改变画质。为控制内存，单张 PNG 的 IDAT 解压数据上限为 512 MiB，超限计为失败。

JPEG 使用 [jpegtran](https://github.com/libjpeg-turbo/libjpeg-turbo/blob/main/doc/usage.txt) 的 `-copy all -optimize`，保留元数据并优化熵编码，不重新量化。只有处理 JPG/JPEG 时才需要额外安装该命令：macOS 可用 `brew install jpeg-turbo`，Debian/Ubuntu 可用 `sudo apt install libjpeg-turbo-progs`，安装后确保 `jpegtran` 在 PATH 中。

其他格式、文稿和符号链接会跳过，不复制到输出目录。默认保留源文件，输出目录不得已存在或位于输入目录内。原地替换先写临时文件，再原子替换；处理期间发现源文件变化会报错。单个文件失败会继续处理其他图片，最终以非零退出码报告失败；输出目录可能只包含部分成功文件。脚本逐张处理，打印进度及节省空间统计。测试使用临时目录，不改动 `source` 素材。

### 无损 WebP 转换

```bash
# 安装本地编码器和解码器（macOS）
brew install webp
# Debian/Ubuntu：sudo apt install webp

# 递归处理 source，输出到 data/source-webp，保留原图
npm run compress:webp

# 先试压缩，不保存输出
npm run compress:webp -- source/chapter07/comics/61 --dry-run

# 指定新的输出目录；调整并行数及压缩耗时
npm run compress:webp -- source --output data/webp-export --jobs 4 --effort 6
```

`npm run compress:webp` 等同于 `npm run compress:images -- --format webp`。输出目录必须不存在，且不能位于输入目录内；WebP 模式不支持 `--in-place`。

仅转换静态 PNG（包括扩展名为 `.apng` 的静态图片），使用 `cwebp -lossless -exact`，不缩放、不使用近无损预处理。每张图用 `dwebp` 解码后，与原 PNG 逐像素比较 RGBA，包括完全透明像素中的颜色值；只有校验通过且文件变小时才采用 WebP。输出保留输入目录的层级（包括空目录）和图片名称，只将扩展名替换为 `.webp`，例如 `source/61/page-001.png` → `data/source-webp/61/page-001.webp`。若 PNG/APNG 替换扩展名后重名，或与源目录名称冲突，脚本会在创建输出目录前报错，不自动改名或覆盖。

结果没有变小、16 位 PNG、动画 PNG、任一边超过 16,383 像素或总像素超过 4,000 万时，复制原文件并保留原名称。JPEG 也按原文件复制；已有 WebP 和其他文件会跳过。本模式不保证所有输出都是 WebP。损坏文件或像素校验失败会计为失败，继续处理其余图片，最终返回非零退出码。

默认同时处理 2 张，`--jobs 1–8` 控制并行数；`--effort 0–6` 控制编码耗时，默认 4，数值越大通常越慢，两者都不会降低画质。WebP 可以保留编码器支持的 EXIF、ICC、XMP 元数据，但不承载所有 PNG 专用数据块（例如文本注释）；原 PNG 始终保留，便于归档。无损指尺寸和 RGBA 像素一致，不代表两种文件格式的所有元数据完全相同。

图片压缩脚本测试：`npx vitest run tests/compress-images.test.ts`。其中 WebP 集成测试需要 `cwebp` 和 `dwebp` 在 PATH 中，使用临时素材验证透明像素、原图保护、动画和 16 位图片保留、并发、预览及错误处理。

## 验证

```bash
npm run typecheck
npm run build
npm test
npm run test:e2e
```

- Vitest + Supertest：真实 HTTP 素材上传、字幕与配音合成、横竖屏尺寸、时长、音轨、可解码性、范围下载、并发上传、媒体及路径校验、旧草稿和重启恢复。
- Playwright：在 Chromium 中创建作品、导入多张图片、编辑和排序分镜、保存重载、合成、预览、下载字幕和移动端布局检查。

浏览器测试自动启动服务，使用临时数据目录，不复用或覆盖用户数据。默认使用系统 `/usr/bin/chromium`；也可设置 `CHROMIUM_PATH`，或运行 `npx playwright install chromium` 使用 Playwright 浏览器。

## Re:0 第七章漫画视频技能

[re0-arc7-comic-video](.agents/skills/re0-arc7-comic-video/SKILL.md) 用于制作帝国篇解说视频。Agent 对照原著写稿，绘制彩色分镜，核对人物结构和连续性。成片按剧情安排运镜和动作，双语字幕固定在底部居中，片尾字标在右下角淡入。

送审稿包含编号彩图、逐镜台词、镜内动作或运镜说明、转场与预计时长。同版同范围沿用已有确认，图文有实质改动时重审受影响部分。完整分镜获批并进入视频制作后才正式录音，无需用户选声。

所有人声及补录一律用 Fish Audio。片头和旁白沿用第 88 节的[fish温柔女声](docs/voice-profiles/fish-audio-gentle-female-a.md)。同一角色的对白和心声沿用同一音色，跨镜、跨节保持一致。不同角色可以共用音色。新角色由 Agent 逐人试录，实听确认性别和年龄感符合角色设定后再登记采用。配乐、拟音和环境声用内置 Sound 分轨生成。[Fish 分角色配音](.agents/skills/re0-arc7-comic-video/references/production-pipeline.md#fish-分角色配音)

片头按[读法规则](.agents/skills/re0-arc7-comic-video/references/intro-contract.json)连读 R、E 两个字母名和中文「零」。合成或复用前用 `scripts/check-re0-intro.ts` 核计划、读音映射和缓存标识。实听源音频和成片开场，只有请求和音频都相同时才可沿用原核验记录。

每期完整制作默认交付视频和发布素材包。开始制作发布素材时，先给用户看文字版封面主标题，确认后再生成素材。本期已定题就直接沿用。素材包包含 `封面_4x3.png`、`封面_16x9.png`、`发布文案.txt` 和 `最终分镜稿.pdf`。两张封面共用获批主标题，分别适配构图。发布文案只提供一套 [B 站标题、简介和 tags](.agents/skills/re0-arc7-comic-video/references/production-defaults.md#b站发布文案)。标题突出系列标识和本节悬念，简介分段交代人物处境和看点，邀请观众讨论、支持系列。按最终混音核对配乐和音效，在简介末尾保留必要署名与许可。最终分镜稿使用成片采用并获批的完整图文版。其他制作资料按明确请求另附。 [默认规格](.agents/skills/re0-arc7-comic-video/references/production-defaults.md)

用户于2026年11月15日确认通过 Wormhole 上传视频、通过 Gmail 发送素材。视频在新匿名会话下载并核对解密后文件的 SHA-256，核验后在聊天中发完整分享链接（有 `#` 解密片段时一并发出）。素材 ZIP 发到会话中已授权的邮箱。同一素材已有发送接受回执时复用回执，规则更新本身无需重发。平台限制、保留期和预览能力以当次实测为准。 [Wormhole](https://wormhole.app/) · [交付参考](.agents/skills/re0-arc7-comic-video/references/delivery-and-publishing.md)

调用示例

```text
使用 $re0-arc7-comic-video 制作第七章第二节，先完成彩色分镜和解说稿。
使用 $re0-arc7-comic-video 检查本期图文与原著的对应关系。
使用 $re0-arc7-comic-video 把已确认的图稿和台词制作成视频并交付。
```

技能附有[单节任务模板](.agents/skills/re0-arc7-comic-video/templates/episode-brief.md)、[验收清单](.agents/skills/re0-arc7-comic-video/references/quality-checklist.md)和[脚本适用范围](.agents/skills/re0-arc7-comic-video/references/production-pipeline.md)。现有部分脚本仍专用于第一节，制作新节前需要适配；该技能提供 Agent 工作流程，不表示网页已有一键生成整章视频的功能。技能文件随仓库保存，无需额外安装。

[可复用的制作方法](.agents/skills/re0-arc7-comic-video/references/production-lessons.md)涵盖验收标准、共同参考、空间透视、返修防退化、语义配音、连续性、成片检查及交付安排，已接入阶段规则和任务模板。按当前阶段读取，旧样音、旧参数和单节经验不覆盖后续用户纠正。

## Humanizer-zh 文本润色

项目已内置 [Humanizer-zh](.agents/skills/humanizer-zh/SKILL.md)，来源为 [op7418/Humanizer-zh](https://github.com/op7418/Humanizer-zh)。2026-10-28 已核对本地技能文件与上游提交 `f4518a8eab97b8bfebc66a89d34320a89bef6930` 一致，技能、许可证及配套资料随项目保存，无需另装运行依赖。

[AGENTS.md](AGENTS.md) 要求后续生成的回复、解说稿、台词、字幕、页面文案和文档都先用该技能润色，再交付或写入文件。润色须保留事实、剧情、专名和原意。这是 Agent 的写作流程要求，网页端尚未接入自动润色服务。

## video-shotcraft 技能

项目级安装目录：`.agents/skills/video-shotcraft/`。固定上游提交：`43bd349a136651865ecfa6ea1cf012f6e957d304`。

```bash
bash scripts/install_skill.sh
```

此脚本恢复完整技能、镜头卡及素材，并安装其测试和 Remotion 模板依赖。上游资源、依赖和许可证保留在本地忽略目录，不加入业务仓库。现有安装不会被覆盖；`AGENTS.md` 提供后续任务的技能入口。

使用前阅读其 `SKILL.md`。该技能可辅助制作 Remotion 动效视频、查阅镜头配方和导出剪映工程；它主要面向产品宣传视频，不是漫画看图模型或 TTS API。当前业务合成器仍使用 FFmpeg，尚未集成技能的动效工作台。

## 目录

```text
src/client/     React 界面和 API 客户端
src/server/     Express API 与 FFmpeg 合成
src/shared/     共享 Zod 数据模型和 TypeScript 类型
tests/          后端集成测试和 Playwright 浏览器测试
scripts/        配音、技能安装与图片压缩脚本
```

## 后续扩展

AI 漫画理解与解说稿生成、按人声细分字幕时间、漫画分格、背景音乐混合、Remotion 镜头集成和任务取消尚未实现。导入素材和本地视频合成无需 API 密钥。
