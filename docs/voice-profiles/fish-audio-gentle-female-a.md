# fish温柔女声

2026-12-11，用户将同稿对比中先播放的 A 命名为「fish温柔女声」，并保存为项目音色。试听方向偏雷姆的轻柔、沉静。提供试听前，先核对下方本地样音是否可用。 [Fish Audio 音色页](https://fish.audio/zh-CN/m/26c259f0f07247c98899ae4cfa1774be/)

## 合成参数

| 项目 | 本次试听设置 |
| --- | --- |
| 模型 | `fish-audio/s3-pro:free` |
| 接口 | OpenRouter `POST /api/v1/audio/speech`，路由限定 Fish Audio |
| `voice` | `26c259f0f07247c98899ae4cfa1774be` |
| 语速 | 服务默认语速 |
| 源音频 | MP3，44.1 kHz 单声道，128 kbps |
| 试听增益 | −3.5 dB，转成 16 位 PCM WAV |

实际 TTS 输入在原稿开头加了 `[用清澈柔和的年轻女声自然讲故事，语气亲切，略带笑意，用自然实声，吐字清楚，最后一句带一点好奇]`。这条提示对应本次样稿的演绎，新稿按当期语气和读音要求编排。

## 试听与原件

样音时长约 18.4 秒。文件保存在项目的 `data/voice-profiles/fish-audio-gentle-female-a/`，试听版取自用户收到的 A/B 对比的 A 段，原样 MP3 逐字节保留。归档保留在当前项目工作区的 Git 忽略目录。

| 文件 | 用途 | SHA-256 |
| --- | --- | --- |
| [a-audition.wav](../../data/voice-profiles/fish-audio-gentle-female-a/a-audition.wav) | A 段试听 | `c46809b3da6139cb80e1512de068b30be88148d426d63fd1136f895928743cba` |
| [a-original.mp3](../../data/voice-profiles/fish-audio-gentle-female-a/a-original.mp3) | 服务返回原件 | `e2006d45d34344b814cb9fa3ba9e928376f405c93e027e65953f1af3ec770d19` |
| [narration.txt](../../data/voice-profiles/fish-audio-gentle-female-a/narration.txt) | 原稿 | `21198bc9cf929a3bf491382d433213d0f8e89d425c66e8e9f4b9fdc79de707ce` |
| [tts-input.txt](../../data/voice-profiles/fish-audio-gentle-female-a/tts-input.txt) | 含演绎提示的输入文件 | `b6229da6027d8d0c632b0ecaaa970e258116f4a5dd15b2fc307a158c7f7dd3e8` |

## 使用

在工作台的「声音与输出」选择「fish温柔女声」，再生成配音。用命令行合成时，显式指定音色 ID 和本期的实际口播输入。

```bash
OPENROUTER_TTS_VOICE=26c259f0f07247c98899ae4cfa1774be \
  npm run voice:fish -- --text-file data/narration.txt --output data/narration-fish-a.mp3
```

完整分镜获批、进入配音阶段后，按[选声规则](../../.agents/skills/re0-arc7-comic-video/references/production-defaults.md#当前默认规格)核本期音色，记录模型、音色 ID 和选择依据。可以同时提供 [MiMo 冰糖](mimo-bingtang-default.md) 的存档试听。
