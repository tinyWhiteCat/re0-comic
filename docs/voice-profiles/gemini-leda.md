# Gemini · Leda（清透亲切）

2026-12-11，用户认为对比试听最后播放的一段音色相对不错，要求加入备选。它在合辑约 13.5 秒处开始，试的是清透、亲切的普通话声线，演绎方向参考艾米莉亚。通用工作台保留这款音色。帝国篇制作技能统一用 [Fish 分角色配音](../../.agents/skills/re0-arc7-comic-video/references/production-pipeline.md#fish-分角色配音)。

## 合成参数

| 项目 | 试听设置 |
| --- | --- |
| 服务与模型 | Google Gemini API，`gemini-3.8-flash-tts` |
| 音色 | `Leda` |
| 演绎提示 | 清透柔和，语气亲近，像和朋友聊天。轻快带一点笑意，句子连贯，句尾放柔。 |
| 提示字段 | `speech_metadata.style` |
| 音频 | 24 kHz、16 位单声道 PCM WAV |
| 试听增益 | −8.5 dB |

正文与演绎提示分开传入，工作台和命令行的 Leda 备选都沿用上表模型、音色和演绎提示。 [Gemini 音色与演绎文档](https://ai.google.dev/gemini-api/docs/speech-generation)

## 试听归档

样音时长 5.92 秒。试听 WAV 与合辑中的 Leda 段逐样本一致。文件保存在项目工作区的 Git 忽略目录 `data/voice-profiles/gemini-leda/`。

| 文件 | 用途 | SHA-256 |
| --- | --- | --- |
| [leda-audition.wav](../../data/voice-profiles/gemini-leda/leda-audition.wav) | 同音量试听 | `3f56b1fd41afa4f48b75e97cbc4e16a615e1104a97f052a68819465f45d04e5c` |
| [leda-original.wav](../../data/voice-profiles/gemini-leda/leda-original.wav) | API 原音 | `131f8f2ad2c5c5e61c9e5f5e37299f1563b74ff8efaac404d2f67d35215befac` |
| [narration.txt](../../data/voice-profiles/gemini-leda/narration.txt) | 试听稿 | `3baae3a70680fd66256ae5c5541a706f584e3c0ae57ec8145d8f22daf7495f70` |

## 使用

可在通用工作台「声音与输出」选择「Gemini · Leda（清透亲切）」，也可在命令行指定试听稿。

```bash
npm run voice:gemini -- --profile leda --text-file data/narration.txt --output data/narration-gemini-leda.wav
```
