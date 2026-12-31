import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { buildContext, buildLesson, buildRole, risks, routes, section, tableRows } from './read-stage.js';
test('every route resolves real headings and stays within a bounded context size', async () => {
  for (const stage of Object.keys(routes)) {
    const result = await buildContext(stage); assert.ok(result.bytes < 16000, `${stage}: ${result.bytes}`);
    assert.ok(result.sections.length); assert.equal(result.sections.some(s => /history|lessons|pipeline/.test(s.file)), false);
    assert.equal(result.sections.some(s => s.topic === 'B站发布文案'), stage === 'covers', stage);
  }
});
test('96 exposes checks at the first usable stage, even after earlier stages have been read', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /战场草图.*阵形、射向和城内外/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /additionalFrames.*sourceState.*visibleAt/);
  assert.match(boards.text, /transitionReview.*回切旧图/);
  assert.match((await buildRole('dialogue')).text, /「也」.*呼应/);
  const voice = await buildContext('voice', { after: ['storyboard'] });
  assert.match(voice.text, /speakerChecks.*--check.*幼年昴.*TDKpro/);
  assert.match(voice.text, /集体回应.*领喊.*应和/);
  const sound = await buildContext('sound', { after: ['voice', 'alignment'] });
  assert.match(sound.text, /首次铺声前.*左、右声道.*--band/);
  const visual = await buildContext('visuals', { after: ['storyboard', 'alignment'] });
  assert.match(visual.text, /step.maxStepPx.*--risk locked/);
  const action = await buildRole('motion', { risks: ['action', 'locked', 'effects'] });
  assert.match(action.text, /卷心.*末梢/);
  assert.match(action.text, /跑动试样.*支撑脚.*向前跳切/);
  assert.match(action.text, /displacement.peak.*ambiguousFrame/);
  assert.match(action.text, /光束和闪现.*声像/);
  const publish = await buildContext('package', { after: ['covers'] });
  for (const { text } of [publish, await buildRole('release')]) {
    assert.match(text, /check-still-order\.ts/);
    assert.match(text, /--estimate-mail-bytes/);
  }
});

test('92 checks the same action from storyboard to revised footage and distinguishes feedback and target timelines', async () => {
  const boards = await buildContext('storyboard', { after: ['plan'], risks: ['cast', 'continuity'] });
  assert.match(boards.text, /按动词拆拍.*旁白交代.*看不清先后再拆镜/);
  assert.match(boards.text, /发饰侧别.*补画/);
  assert.match(boards.text, /异形兵器.*刃尖.*握点.*关节/);
  assert.match((await buildRole('dialogue')).text, /乳姐妹.*同一个奶娘/);
  const visuals = await buildContext('visuals', { after: ['storyboard', 'alignment'] });
  assert.match(visuals.text, /隐藏武器.*掌根接袖.*露刃长度.*刚性握持.*双层轨迹.*check-grip/);
  assert.doesNotMatch(visuals.text, /连击[^。]*--risk hands/);
  assert.match(visuals.text, /推镜和震动.*指尖与发顶/);
  assert.match(visuals.text, /鼻尖和下巴.*嘴形/);
  for (const key of ['hands', 'action']) {
    const excerpt = await buildRole('motion', { risks: [key] });
    assert.match(excerpt.text, /连续换剑.*回弹.*袖口遮挡.*check-grip/);
  }
  const review = await buildContext('review', { after: ['render'], repair: true, risks: ['frames', 'cast'] });
  assert.match(review.text, /改画复查.*check-cast-review\.ts --manifest/);
  assert.match(review.text, /target\.matches.*镜号.*顶层.*反馈版/);
  assert.equal(review.text.match(/--target-version\b/g)?.length, 1);
  assert.match(review.text, /动作词.*画格.*旁白交代/);
});

test('92 separates pre-recording decisions and post-mix listening on the routed checklists', async () => {
  const voice = await buildContext('voice', { repair: true });
  const soundRole = await buildRole('sound', { repair: true });
  const policy = tableRows(voice.text, ['定音']);
  assert.equal(tableRows(soundRole.text, ['定音']), policy);
  assert.match(policy, /cast-initial\.json.*候选.*新角色.*换声.*check-voice-cast\.ts.*--trial.*全员沿用.*实听.*全部录音/);
  for (const page of [voice, soundRole]) {
    assert.equal(page.text.match(/--trial\b/g)?.length, 1);
    assert.doesNotMatch(page.text, /--with-cast|改表前存/);
  }
  assert.match(voice.text, /迎战和打趣女儿/);
  assert.match(voice.text, /读音别名后额外加的逗号/);
  const sound = await buildContext('sound', { after: ['voice', 'alignment'] });
  assert.match(sound.text, /--quiet-below.*留白.*人群/);
  assert.doesNotMatch(sound.text, /--trial|cast-initial\.json/);
  assert.match((await buildLesson('sound')).text, /quietRanges.*quietWindows.*silentWindows/);
});

test('95 catches changes in the grip, support and weapon before drawing a sequence', async () => {
  const plan = await buildContext('plan', { risks: ['scene'] });
  assert.match(plan.text, /握法和形制分列/);
  assert.match(plan.text, /跨镜持物.*无特效草图.*起势、接触和收势/);
  assert.match(plan.text, /脚底与墙顶.*城塔间距/);
  assert.match((await buildRole('dialogue')).text, /出图前遮图.*先答上一问/);
  const next = await buildContext('storyboard', { after: ['plan'], risks: ['action', 'image-quality'] });
  assert.match(next.text, /先试整组草图.*握法/);
  assert.match(next.text, /肩胸带肘.*下一击/);
  assert.match(next.text, /前齿抵刃.*剑身中线/);
  assert.match(next.text, /单幅试画.*nativeCrop.*risks/);
  for (const ctx of [await buildContext('storyboard', { repair: true, after: ['plan'] }),
    await buildRole('boards', { repair: true }), await buildRole('hands-props', { repair: true })]) {
    assert.match(ctx.text, /只改什么、保留什么.*采用姿势.*--preserve 握法.*preservationReview/);
  }
  assert.match((await buildRole('hands-props', { risks: ['hands'] })).text, /先画全貌再合手.*掌后的直柄.*小指靠柄尾/);
});

test('95 rehearses contrasting lines, effects, encoding and packaging in the stages that need them', async () => {
  for (const ctx of [await buildContext('voice', { after: ['storyboard'] }), await buildRole('sound')]) {
    assert.match(ctx.text, /上次采用记录.*实发请求/s);
    assert.match(ctx.text, /首批实听.*长句与短答.*情绪反差.*首批合格录音直接沿用/);
    assert.match(ctx.text, /日额度.*不擅自切付费端点/);
  }
  for (const ctx of [await buildContext('visuals', { after: ['alignment'], risks: ['effects'] }),
    await buildRole('motion', { risks: ['effects'] })]) {
    assert.match(ctx.text, /前后切镜/);
    assert.match(ctx.text, /接触帧才出火星.*喷焰.*沿墙线/);
  }
  assert.match((await buildContext('render', { after: ['visuals', 'sound'] })).text, /试编码.*短样.*字幕边缘.*估算体积/);
  assert.match((await buildContext('review', { risks: ['frames'] })).text, /frame,count.*videoSource.*只定位到镜/);
  assert.match((await buildContext('covers')).text, /草图.*握点和武器轮廓.*精修/);
  assert.match((await buildContext('package', { after: ['covers'] })).text, /导出前.*最密的一页.*目录缩图/);
});

test('88 raises costume, dialogue and held poses before drawing, including incremental handoffs', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /前次返修.*当期采用图.*实际请求/);
  assert.match(plan.text, /鞠躬.*保持到哪句.*正反打/);
  assert.match(plan.text, /continuityTracks.*expectedValue/);
  assert.match(plan.text, /笑点.*原话.*输赢.*目标/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /出图前.*check-image-references/);
  assert.match(boards.text, /草图.*末镜.*悬念/);
  assert.match(boards.text, /transitionReview.*反打.*起身.*松手/);
  assert.match((await buildRole('boards')).text, /鞠躬.*保持到哪句/);
});

test('88 rehearses recording, timing and occlusion before reuse and checks delivery constraints early', async () => {
  for (const step of [await buildContext('voice'), await buildRole('sound')])
    assert.match(step.text, /首批实听.*接话.*吞字.*多读.*音色漂移.*长录/);
  for (const step of [await buildContext('alignment', { after: ['voice'] }), await buildRole('timing')]) {
    assert.match(step.text, /check-cue-timing\.ts/);
    assert.match(step.text, /起身.*松手.*答话/);
  }
  const trial = await buildContext('visuals', { after: ['alignment'] });
  assert.match(trial.text, /批量套用前.*隐藏活动层.*收手后.*断线/);
  assert.match(trial.text, /静止邻人、背景和动作区/);
  assert.match(trial.text, /眨眼.*眼睑序列帧/);
  const details = await buildContext('visuals', { risks: ['action', 'locked'] });
  assert.match(details.text, /手掠过脸.*指缝/);
  assert.match(details.text, /只有邻人跟动.*重分人物层/);
  assert.match((await buildContext('covers')).text, /草图.*256 px.*最低笔锋/);
  assert.match((await buildContext('package', { after: ['covers'] })).text, /导出前.*估算.*邮件编码开销.*高清原包/);
});

test('voice preflight precedes recording and distinguishes reuse', async () => {
  const voice = section((await buildContext('voice', { after: ['storyboard'] })).text, '配音');
  assert.match(voice, /check-re0-intro\.ts[\s\S]*首批实听/);
  assert.match(voice, /复用.*听原录音/);
});

test('incremental stages distinguish subtitle timing, rendered holds and published speech times', async () => {
  const alignment = await buildContext('alignment', { after: ['voice'] });
  assert.match(alignment.text, /alignment\.outputs.*各有且仅有一份.*timeline\.json.*cues\.tsv.*自动核对/);
  assert.doesNotMatch(alignment.text, /--clean-holds/);
  const render = await buildContext('render', { after: ['alignment'] });
  assert.match(render.text, /恒定整数帧率.*百分秒.*--clean-holds/);
  const pack = await buildContext('package', { after: ['covers'] });
  assert.match(pack.text, /check-speech-timing\.ts speech-timing\.json shots\.json/);
  assert.match(pack.text, /段内秒数.*at = frame \/ fps \+ start/);
});

test('continuity checks follow the current outfit, distant props and visible support points across handoffs', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /设定集版本和前节采用图.*同期服装优先于通用立绘/);
  assert.match(plan.text, /排除猜想.*反例/);
  const boards = await buildContext('storyboard', { after: ['plan'], risks: ['references', 'cast'] });
  assert.match(boards.text, /--forbid.*conflicts/);
  assert.match(boards.text, /局部返修.*底图.*--require.*初绘.*--require.*返修请求/);
  assert.match(boards.text, /幼年昴.*头肩比例.*肩宽/);
  assert.match(boards.text, /排除.*反例/);
  assert.match(boards.text, /跪卧.*接触阴影/);
  assert.match(boards.text, /托腮.*粘连/);
  assert.match((await buildRole('boards')).text, /拖步.*字幕.*脚底/);
  assert.match((await buildRole('hands-props')).text, /首末次入画.*道具.*空鞘/);
  const revision = await buildContext('storyboard', { after: ['plan', 'storyboard'], repair: true });
  assert.match(revision.text, /同一道具.*首次、末次.*转手/);
});

test('review a moving split, dialogue timing, background continuity and the final cut before handoff', async () => {
  const visual = await buildContext('visuals', { after: ['plan', 'storyboard'], risks: ['motion'] });
  assert.match(visual.text, /斜分屏.*逐行.*最右一列/);
  assert.match(visual.text, /清晰层和模糊层共用裁区.*右界填画幅宽度/);
  const edit = await buildContext('visuals', { after: ['plan', 'storyboard', 'alignment'] });
  assert.match(section(edit.text, '对照时间线试渲'), /片尾回切.*保留首次反应.*试删/);
  assert.match((await buildContext('alignment')).text, /前句末字.*换字帧.*后句起音/);
  const sound = await buildContext('sound', { after: ['voice'] });
  assert.match(sound.text, /--ambience.*ambience\.byMaterial.*ambience\.overall\.percent.*ambience\.overall\.longestRun/);
  assert.match((await buildRole('sound')).text, /有环境声加.*--ambience[\s\S]*ambience\.overall\.longestRun/);
  assert.match(sound.text, /脚步.*撞击.*低频层/);
  const render = await buildContext('render', { after: ['sound', 'visuals'] });
  assert.match(render.text, /AAC.*跳样.*末包.*duration_ts/);
  const review = await buildContext('review', { after: ['sound', 'render'] });
  assert.match(review.text, /片尾回切.*定剪.*闪白.*拟音/);
  assert.match((await buildRole('motion')).text, /斜分屏.*最右一列.*回切/);
  const pack = await buildContext('package', { after: ['alignment', 'review', 'covers'] });
  assert.match(pack.text, /check-speech-timing\.ts.*chars\[\]\.at.*release.*spoken/);
  assert.match((await buildRole('release')).text, /单字.*末字起音.*收音/);
  const delivery = await buildContext('delivery', { channel: 'wormhole', after: ['package'] });
  assert.match(delivery.text, /实际选中值.*匿名取件页/);
});

test('section 82 readback catches missing context before art and keeps the mystery in the answer', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /生成前.*read-narration\.ts.*追问指哪件事.*核.*check-storyboard-sources\.ts/);
  assert.match(plan.text, /原文锚点逐字照录.*改编对白.*转述/);
  assert.match(plan.text, /比喻.*实际行动.*想要什么/);
  const board = await buildContext('storyboard', { after: ['plan'] });
  assert.match(board.text, /dialogueReview.*nextSpoken.*镜尾问句/);
  assert.match(section(board.text, '分镜', false), /为何这样答.*靠备注.*改完再读/);
  const role = await buildRole('dialogue', { repair: true, risks: ['seams'] });
  const instructions = section(role.text, '口播改写');
  assert.match(instructions, /read-narration\.ts.*正常语速.*回避/);
  assert.match(instructions, /听不懂.*--shot.*上下文/);
  assert.match(instructions, /逐字引文照录.*改编对白.*转述/);
  const cases = section(role.text, '镜头接缝与旁白衔接');
  assert.match(cases, /08 .*家人.*求婚.*猜测/);
  assert.match(cases, /09 .*出兵.*找昴和雷姆.*入伙/);
  assert.match(cases, /14 .*行刺失败.*消息来源/);
  assert.match(cases, /--from 12 --to 14.*知情.*第 12 镜/);
  assert.match(cases, /化名.*求救.*孤立无援/);
});

test('the dialogue role reads each rewrite example once and leaves cut checks to the full seams guide', async () => {
  const role = await buildRole('dialogue', { risks: ['seams'] });
  const full = await buildContext('storyboard', { after: ['plan'], risks: ['seams'] });
  const topic = risks.seams![1];
  assert.equal(section(role.text, topic), section(full.text, topic, false));
  assert.equal(role.text.match(/飞龙起飞/g)?.length, 1);
  assert.doesNotMatch(role.text, /切点与画面反应|从实际切镜表扣掉/);
  assert.match(section(full.text, '切点与画面反应'), /同镜多人.*求婚.*回头/);
});

test('section 82 separates hand direction, listener reactions and the final visible logo position', async () => {
  const hands = await buildRole('hands-props', { risks: ['hands'] });
  assert.match(hands.text, /合掌图.*起手.*左掌.*右手/);
  const timing = await buildContext('alignment', { risks: ['seams'] });
  assert.match(timing.text, /求婚.*回头.*合掌.*反叛军.*睁大眼睛/);
  assert.match(timing.text, /转写.*短音.*干声/);
  const render = await buildContext('render', { after: ['visuals', 'sound'] });
  assert.match(render.text, /check-title-layers\.ts.*--expected-margin.*合成偏移/);
  const titles = await buildContext('visuals', { risks: ['titles'] });
  assert.match(titles.text, /--expected-margin 54 --offset-y 186.*只适用于这次合成/);
  assert.match(titles.text, /movie.*不能直接套用命令.*compareOutro.*另核.*哈希/);
  for (const stage of [render, await buildContext('review')]) {
    assert.match(section(stage.text, '成片终检'), /字幕已退净.*显全后.*右侧与底部/);
  }
});

test('plain spoken narration and dialogue are checked before storyboard handoff and on revision', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /整场讲顺.*常用词/);
  assert.match(plan.text, /长句.*拆开.*短句.*连起来讲/);
  const dialogue = await buildRole('dialogue', { repair: true });
  assert.match(dialogue.text, /称呼、口气.*逐字引文照录/);
  assert.match(dialogue.text, /说话人标签.*正常语速.*悬念.*回查上句.*前后句再读/);
  for (const options of [{ after: ['plan'] }, { repair: true }]) {
    const review = section((await buildContext('storyboard', options)).text, '分镜', false);
    assert.match(review, /遮图.*正常语速.*听一遍.*谁做了什么.*改完再读/);
  }
});

test('trial crops, dialogue readback and visual continuity survive stage handoff and role-only reads', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /反问或笑话.*亲耳听到/);
  for (const step of [plan, await buildRole('boards'), await buildContext('storyboard', { after: ['plan'] })]) {
    assert.match(step.text, /screen-camera-crops\.ts --storyboard --preflight/);
  }
  const board = await buildContext('storyboard', { after: ['plan'] });
  const trial = /npx tsx \S+\/screen-camera-crops\.ts --storyboard --preflight 样图\.json 1920x1080/g;
  for (const text of [plan.text + board.text, (await buildContext('storyboard')).text, (await buildRole('boards')).text]) {
    assert.equal(text.match(trial)?.length, 1);
  }
  assert.match(board.text, /原图分镜\.json.*试裁命令.*复跑/);
  assert.match(board.text, /改口播或出图后.*--previous/);
  assert.match(board.text, /narrationReview.*前后各一镜口播/);
  assert.match(board.text, /跨场.*眼形、瞳仁、发束和领扣/);
  assert.match(board.text, /空景.*把手形状与挂点/);
  assert.match(board.text, /后排人物.*眼白和视线/);
  assert.match(board.text, /双手同框.*拇指.*柄鞘逐把配对/);
  assert.match(board.text, /接物帧.*最长双语字幕/);
  assert.match((await buildRole('dialogue')).text, /听者实际听见.*矛盾/);
  assert.match((await buildRole('continuity')).text, /空景.*把手形状、挂点和合页/);
  assert.match((await buildRole('hands-props')).text, /一抬一放.*柄鞘配对/);
  assert.match((await buildRole('boards')).text, /后排.*眼白.*视线/);
  const quality = await buildLesson('image-quality');
  assert.match(quality.text, /fullFrameOnly.*scaleAtLeast2x.*实看依据/);
});

test('sound, handling, concat and lettering checks reach the stage that can still correct them', async () => {
  for (const stage of [await buildContext('voice'), await buildRole('sound')]) {
    assert.match(stage.text, /施瓦茨.*cí.*宁愿.*nìng yuàn/);
  }
  assert.match((await buildContext('sound')).text, /步数.*滚动、呼气/);
  assert.match((await buildContext('visuals')).text, /握稳.*离开支撑面.*跨镜/);
  const render = await buildContext('render', { after: ['visuals', 'sound'] });
  const phases = render.sections.map(item => item.topic);
  assert.deepEqual(phases.slice(phases.indexOf('渲染前核对'), phases.indexOf('成片终检') + 1),
    ['渲染前核对', '分段编码后、合片前', '成片终检']);
  assert.doesNotMatch(section(render.text, '渲染前核对'), /build-ffconcat/);
  assert.match(render.text, /累计帧数.*duration.*build-ffconcat\.ts/);
  assert.match((await buildContext('review')).text, /expectedVideo.*--check 成片\.mp4/);
  assert.match((await buildContext('covers')).text, /遮掉附加装饰.*手腕/);
  assert.match((await buildRole('cover-review')).text, /遮掉装饰.*手腕/);
});

test('incremental reads distinguish pronunciation, title review and actual mail attachment scope', async () => {
  const alignment = await buildContext('alignment', { after: ['voice'] });
  assert.match(alignment.text, /儿化合读.*缺独立字尾.*回听整句.*跳过/);
  assert.match((await buildRole('sound')).text, /补录或裁接.*--lesson pronunciation/);
  const covers = await buildContext('covers', { repair: true, risks: ['cover'], after: ['package'] });
  assert.doesNotMatch(covers.text, /按上表/);
  assert.equal(covers.text.match(/遮掉附加装饰/g)?.length, 1);
  assert.match((await buildRole('cover-review')).text, /标出.*交绘制者/);
  const gmail = await buildContext('delivery', { channel: 'gmail', after: ['package'] });
  assert.match(gmail.text, /重新验包并按新哈希查重/);
  assert.match(gmail.text, /仅对四文件整包运行.*--expected-sha256/);
});

test('planning, drawing and storyboard review use one trial-crop rule and distinct artwork inputs', async () => {
  const defaults = await readFile(new URL('../references/production-defaults.md', import.meta.url), 'utf8');
  const trial = tableRows(defaults, ['出图前']).split('\n').at(-1)!;
  const plan = await buildContext('plan', { risks: ['image-quality'] });
  const artist = await buildRole('boards', { risks: ['image-quality'] });
  for (const view of [plan, artist, await buildContext('storyboard', { risks: ['image-quality'] })]) {
    assert.ok(view.text.includes(trial));
    assert.equal(view.text.match(/批量(?:绘制|出图)前/g)?.length, 1);
    assert.equal(view.text.match(/推近和增强前至少 1672×941/g)?.length, 1);
    assert.match(view.text, /--sample 试裁单幅/);
    assert.doesNotMatch(view.text, /--cuts 切镜|visual\/manifest\.json/);
  }
  assert.doesNotMatch(plan.text, /--storyboard 原图分镜/);
  assert.match(plan.text, /生成前.*check-storyboard-sources\.ts/);
  assert.match(artist.text, /--storyboard 原图分镜/);
  const next = await buildContext('storyboard', { after: ['plan'], risks: ['cast', 'image-quality'] });
  assert.ok(!next.text.includes(trial));
  assert.match(next.text, /check-cast-review\.ts 采用分镜\.json/);
  assert.match(next.text, /--storyboard 原图分镜\.json/);
  assert.doesNotMatch(next.text, /--storyboard 采用分镜\.json/);
  const full = await buildLesson('image-quality');
  for (const topic of ['单幅试裁', '分镜原图验收']) {
    assert.equal(section(next.text, topic), section(full.text, topic));
  }
  assert.match(full.text, /--cuts 切镜[\s\S]*visual\/manifest\.json/);
  assert.doesNotMatch(artist.text, /按触发词拆画/);
});

test('cast review loads only the relevant subsection and never duplicates continuity guidance', async () => {
  const read = (risks: string[]) => buildRole('continuity', { risks, repair: true });
  const cast = await read(['cast']), full = await read(['continuity']);
  const topic = risks.cast![1];
  assert.equal(section(cast.text, topic), section(full.text, topic));
  assert.ok(cast.bytes < full.bytes);
  assert.doesNotMatch(cast.text, /废墟外景|跨门或换向/);
  for (const keys of [['cast', 'continuity'], ['continuity', 'cast', 'cast']]) {
    assert.deepEqual(await read(keys), full);
  }
});

test('section 62 screens a trial crop before batch drawing and follows a character beyond named shots', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /批量绘制前.*近景和多人远景.*眼睑和手指/);
  assert.match(plan.text, /同一个体.*原文出处.*项目取舍.*不提前/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /全节出场图.*补画和局部/);
  assert.match(boards.text, /增强前的单幅 PNG/);
  assert.match(boards.text, /谁受影响.*谁做什么/);
  assert.match(boards.text, /反应早于关键词.*切点.*换图词/);
  assert.match((await buildContext('alignment')).text, /触发词的实音.*切点前一帧/);
  const repair = await buildContext('storyboard', { after: ['plan', 'storyboard'], repair: true });
  assert.match(repair.text, /即使设定未换.*全节出场图.*超分或转码/);
  const details = await buildRole('continuity', { risks: ['continuity'] });
  assert.match(details.text, /跨场查全部主镜、补画和局部/);
  assert.match(details.text, /check-cast-review\.ts .*出场已核\.json/);
  assert.match(details.text, /partial.*absent.*revise/);
  assert.match((await buildRole('boards')).text, /出图前.*试裁.*image-quality/);
  assert.match((await buildRole('hands-props')).text, /多臂.*出画边界/);
  assert.match((await buildContext('visuals')).text, /多臂人物.*逐臂.*复用人物层/);
  assert.match((await buildRole('cut-review')).text, /误遮瞳孔.*逐臂核数量/);
  assert.match((await buildContext('review', { after: ['render'] })).text, /复用同一姿势.*两处意图/);
});

test('section 62 distinguishes repeat pronunciation, thin music, and residual noise after a music stop', async () => {
  for (const read of [await buildRole('sound'), await buildContext('voice'), await buildLesson('pronunciation')]) {
    assert.match(read.text, /角斗场.*jué.*嘴角.*jiǎo.*逐处听/);
  }
  assert.match((await buildContext('voice')).text, /句首辅音.*别名只改误读处/);
  const mix = await buildContext('sound', { after: ['voice'] });
  assert.match(mix.text, /单薄.*乐句.*材质.*停乐/);
  assert.match(mix.text, /停乐后的首次换气.*合成呼吸.*旁白原气口/);
  assert.match((await buildLesson('sound')).text, /measure-audio-window\.ts .*成片V2.*成片V3/);
  assert.match((await buildContext('review')).text, /整片响度相同.*最终 AAC.*measure-audio-window/);
  assert.match((await buildContext('render')).text, /拼检查图前.*缺代表帧先补抽/);
});

test('section 63 checks the current loop, consecutive contacts, hand orientation and reused drawings at the relevant stages', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /按场次核用途、陈设和在场者/);
  assert.match(plan.text, /回放按原轮次.*切回本轮.*伤势、鞋袜、持物/);
  assert.match(plan.text, /哪一轮报过名.*听者的反应/);
  const board = await buildContext('storyboard', { after: ['plan'] });
  assert.match(board.text, /多臂角色逐对核姿势/);
  assert.match(board.text, /支撑脚.*落地.*再次发力/);
  assert.match(board.text, /主画、裁格和补画.*最大裁切.*指尖/);
  assert.match(board.text, /剑尖、护手中心和柄尾同轴/);
  const action = await buildRole('boards', { risks: ['action'] });
  assert.match(action.text, /扫踝、落地、收膝.*承重/);
  assert.match((await buildRole('boards')).text, /批量绘制前.*最紧取景/);
  assert.match((await buildRole('continuity')).text, /同地不同场次.*本轮.*回放/);
  assert.match((await buildRole('hands-props')).text, /掌心朝向.*空中接住与落地后捡起/);
  assert.match((await buildRole('cut-review')).text, /回闪和复用段.*重绘过的同一手势/);
  const hands = await buildRole('hands-props', { risks: ['hands'] });
  assert.match(hands.text, /双手握剑.*虎口.*掌心/);
  assert.match(hands.text, /抛接.*松手.*落点/);
  const visuals = await buildContext('visuals', { risks: ['image-quality'] });
  assert.match(visuals.text, /scenes.*--cuts.*--root.*keys/);
  const review = await buildContext('review', { repair: true, risks: ['frames'] });
  assert.match(review.text, /--cuts-sha256.*--video-sha256/);
  assert.match(review.text, /visualId.*sameArt.*回放/);
  assert.match(review.text, /喊人.*视线转向.*听者反应/);
});

test('section 66 separates missing causes, reaction shots and early reveals before changing the edit', async () => {
  const { text } = await buildContext('storyboard', { after: ['plan'], risks: ['seams'] });
  assert.match(section(text, '分镜', false), /去掉比喻.*动机/);
  assert.match(section(text, '连看同组无字原画'), /静音看追问.*听者.*反应早于关键词.*切点.*补画/);
  const seams = section(text, '镜头接缝与旁白衔接');
  assert.match(seams, /调切点.*破水.*合拢/);
  assert.match(seams, /补触发动作或反应.*浅笑.*大笑/);
  assert.match(seams, /补前因.*忘字.*拉姆.*雷姆/);
  assert.match((await buildRole('dialogue')).text, /近音人名.*关系和行为/);
  assert.match((await buildContext('covers')).text, /先后顺序.*发生地点/);
});

test('section 66 exposes trial, retake and original frame checks only where they are used', async () => {
  const pilot = await buildRole('boards', { risks: ['image-quality'] });
  assert.match(pilot.text, /--sample 试裁单幅\.png 1920x1080 --zoom 1\.08/);
  assert.match((await buildContext('voice')).text, /同组同字.*děi.*识别成英文近音/);
  for (const stage of ['alignment', 'package']) {
    const base = await buildContext(stage);
    assert.doesNotMatch(base.text, /expectedMs/);
    const details = await buildContext(stage, { risks: ['retakes'] });
    assert.match(details.text, /句首只重算起音.*句尾只重算收音.*expectedMs/);
  }
  const review = await buildContext('review', { risks: ['frames'] });
  assert.match(review.text, /拼图另存.*--verify.*PNG.*字形相关性/);
  assert.match(review.text, /extract-review-frames\.ts --verify/);
});

test('render checks the subtitle inputs actually used and delegates the same review scope', async () => {
  const { text } = await buildContext('render', { after: ['visuals', 'sound'] });
  const input = section(text, '渲染前核对');
  assert.match(input, /实际送入滤镜的 ASS 文件.*check-caption-layout.*--clean-holds/);
  assert.match(input, /PNG 等字幕图层.*渲染清单.*坐标.*显示帧区间/);
  const assigned = await buildRole('cut-review', { repair: true, risks: ['frames'] });
  assert.match(assigned.text, /#成片终检.*每镜首中末.*每条字幕中点.*缺查帧号/);
});

test('voice plan, cache proof and retake endpoints have distinct verification scopes', async () => {
  const voice = await buildContext('voice');
  assert.match(voice.text, /复用 Fish 缓存.*实际请求.*独立内容证据/);
  assert.match(voice.text, /429.*credit_balance_exhausted.*停止重试.*短期限流/);
  const { text } = await buildContext('package', { risks: ['retakes'] });
  const audit = section(text, '补录后的口播时码');
  assert.match(audit, /保留端沿用输入值.*subtitleMs.*只列显示时间/);
  assert.doesNotMatch(audit, /裁头或变速|\$video\/cues\.json/);
  assert.match(section(text, '打包与交付'), /返修页.*镜号和台词.*下一页/);
});

test('native resolution is planned, checked on individual drawings and verified before sending', async () => {
  for (const context of [await buildContext('plan'), await buildContext('storyboard'), await buildRole('boards')]) {
    assert.match(context.text, /ImageGen.*单幅原图.*推近和增强前至少 1672×941.*无需另问尺寸/);
  }
  const boards = await buildContext('storyboard', { after: ['plan'], risks: ['image-quality'] });
  assert.match(boards.text, /主画、裁格和补画.*禁止送审/);
  assert.match(boards.text, /插值和超分.*原生尺寸/);
  assert.match(boards.text, /resolution\.failures.*resolution\.passed/);
  const rules = section(boards.text, '分镜原图验收');
  assert.match(rules, /用户另定分镜尺寸.*保留默认报告.*storyboardSHA256.*补边不算原生像素/);
  assert.match(rules, /只改 PDF 版面.*默认原图标准/);
  assert.match(rules, /送审判定.*输入错误.*推近倍数.*实看/);
  const upload = await buildContext('delivery', { channel: 'wormhole' });
  assert.match(upload.text, /分镜送审.*默认或用户另定尺寸.*storyboardSHA256.*resolution\.passed.*不上传/);
  assert.match(upload.text, /storyboardSHA256.*--storyboard.*原图 JSON.*待审稿用图/);
  assert.match(upload.text, /旧报告缺 .*resolution\.minimumNative.*重新检查/);
});

test('combined image reviews use one source size rule and separate scaling from approval', async () => {
  const options = { risks: ['image-quality'] };
  for (const view of [await buildContext('plan', options), await buildContext('storyboard', options),
    await buildRole('boards', options)]) {
    assert.equal(view.text.match(/无需另问尺寸/g)?.length, 1);
    assert.doesNotMatch(view.text, /反算单幅像素|最大推近后保留至少|优先用 2560×1440/);
  }
  const lesson = await buildLesson('image-quality');
  assert.match(lesson.text, /运镜前.*1672.*941.*1920×1080.*不提高原图下限/);
  assert.match(lesson.text, /needsUpscale.*只提示.*实看/);
  assert.match(lesson.text, /缺推近倍数.*来源不明.*实看未通过.*不送审/);
});

test('the render and review stages keep 1080p distinct from the drawing resolution', async () => {
  for (const view of [await buildContext('visuals'), await buildContext('render'), await buildRole('cut-review')]) {
    assert.match(view.text, /横屏 1080p（1920×1080）.*24 fps/);
  }
  const probe = /ffprobe.*-show_streams.*1920×1080 逐行扫描/;
  assert.match((await buildContext('review')).text, probe);
  assert.match((await buildContext('render', { after: ['visuals'] })).text, probe);
  assert.doesNotMatch((await buildContext('review', { after: ['render'] })).text, probe);
});

test('combined crop and feedback guidance distinguishes identifiers, camera keys and verification steps', async () => {
  const { text } = await buildContext('review', { repair: true, risks: ['frames', 'image-quality'] });
  const crops = section(text, '画面模糊与压缩块');
  const frames = section(text, '成片抽帧');
  assert.match(crops, /普通切镜表.*须配 `--sources`/);
  assert.match(crops, /`scenes` 成片计划.*三元组.*倍率,水平百分比,垂直百分比/);
  assert.match(crops, /visual\/manifest\.json.*四元组.*进度,缩放倍数/);
  assert.match(frames, /\| `scenes` \|.*原图路径 `art`.*原图哈希/);
  assert.match(frames, /\| `segments`.*画号 `art`/);
  assert.match(frames, /定位时.*--cuts-sha256.*抽帧时.*--video-sha256/);
  assert.match(frames, /可变帧率.*timeMs.*省略 `expectedVideo`/);
  assert.equal(text.match(/--version V2 .*--cuts-sha256/g)?.length, 1);
  assert.match(section(text, '成片终检'), /首次终检.*返修时.*变更和缺项/);
});

test('68 keeps speaker changes, profile comparisons and subtitle reveals visible across handoffs', async () => {
  assert.match((await buildContext('plan')).text, /遮图连读.*惹恼.*规则.*目的/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  for (const step of [boards, await buildRole('dialogue')]) assert.match(step.text, /dialogueReview/);
  for (const step of [boards, await buildRole('boards')]) {
    assert.match(step.text, /同镜.*逐句核谁说、拍谁.*听者/);
    assert.match(step.text, /转角.*鼻梁.*远侧眼睛/);
  }
  for (const step of [await buildContext('alignment', { after: ['voice'] }), await buildRole('timing')]) {
    assert.match(step.text, /visualId.*holdThrough/);
    assert.match(step.text, /笑点.*身份.*中英字幕.*拆句/);
  }
  for (const step of [await buildContext('review', { after: ['render'] }), await buildRole('cut-review')]) {
    assert.match(step.text, /切前帧.*答话切入帧.*句中.*关键词.*听者.*双语字幕首显/);
  }
  for (const step of [await buildContext('covers'), await buildRole('cover-review')]) {
    assert.match(step.text, /画幅底边.*256 px/);
  }
});

test('section 61 review starts with dialogue and native drawing checks before recording and rendering', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /我、您、他.*人名.*双方各说的时间/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /追问前.*表情或动作.*比喻.*过渡/);
  assert.match(boards.text, /主画、裁格和补画.*--storyboard/);
  assert.match(boards.text, /指腹和指甲.*握点.*头手间距/);
  assert.match((await buildContext('voice')).text, /转写相同.*多音字.*děi/);
  const art = await buildContext('visuals', { risks: ['image-quality'] });
  assert.match(art.text, /鼻梁遮挡逐眼查瞳孔/);
  assert.match(art.text, /--cuts .*--sources/);
  assert.match(art.text, /scaleAtLeast2x.*37a/);
  const hands = await buildRole('hands-props', { risks: ['hands'] });
  assert.match(hands.text, /掌纹.*指腹.*指甲.*39a/);
  assert.match(hands.text, /固定握点.*两手之间.*下巴/);
  assert.match((await buildContext('render', { after: ['visuals'] })).text, /补画和裁切.*--cuts/);
});

test('feedback requests stay tied to the reviewed edit through extraction and packaging', async () => {
  const review = await buildContext('review', { repair: true, risks: ['frames', 'seams'] });
  assert.match(review.text, /抽屉.*6\.75 秒[\s\S]*开心.*张手[\s\S]*毛毯.*硬床/);
  const locate = review.text.split('\n').filter(line => line.includes('locate-feedback.ts') && line.includes('--version'));
  assert.equal(locate.length, 1, '返修和抽帧说明只保留一条定位命令');
  assert.match(locate[0], /--video-sha256.*定位-V2\.json/);
  assert.match(review.text, /expectedVideo.*PTS.*DTS.*sha256/);
  assert.match(review.text, /重编区间.*复用包.*起始跳样.*末包/);
  const pack = await buildContext('package');
  assert.match(section(pack.text, '打包'), /按成片采用清单取主画和补画.*原图像素尺寸.*无字片段取关键帧/);
  assert.match(section(pack.text, '打包与交付'), /返修页.*ZIP.*最终字幕与采用画格.*同镜补画.*transitionReview/);
});

test('crop estimates, frame requests and dialogue repairs stay in their own scopes', async () => {
  const visual = await buildContext('visuals', { risks: ['image-quality', 'frames'] });
  const preview = section(visual.text, '对照时间线试渲');
  assert.equal(preview.match(/^- \*\*清晰度/gm)?.length, 1);
  assert.match(preview, /--cuts.*主画、补画和沿用图.*实测最紧裁切帧/);
  assert.match(section(visual.text, '成片抽帧'), /--cuts.*画段.*帧号/);
  const dialogue = await buildRole('dialogue', { repair: true, risks: ['seams'] });
  assert.match(dialogue.text, /改词.*重审范围.*配音、对齐岗/);
  assert.doesNotMatch(dialogue.text, /^## 声音与时序返修$|窗外 PCM/m);
  const timing = await buildContext('alignment', { repair: true });
  assert.match(timing.text, /只改画面铺垫.*台词、时序与接触帧未变.*保留原接触声.*补词或改时序.*声音与时序返修/);
});

test('64 checks representative panels before batch drawing and carries the checks into art review', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /批量绘制前.*本节.*试画.*同一幅可兼查多项/);
  assert.match(plan.text, /接续同一动作.*转场或换装只沿用仍有效的状态/);
  assert.match(plan.text, /按剧情时点核年龄、衣装和伤势.*近景母图.*正脸、侧脸/);
  assert.match(plan.text, /席位相对门的位置.*旗纹/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /抬担架.*握点.*步向/);
  assert.match(boards.text, /同景深道具校比例.*护手中心和柄尾同轴/);
  assert.match(boards.text, /试画.*全稿.*单幅 PNG.*priorityReview.*最大裁切.*送审前.*PDF/);
  const artist = await buildRole('boards', { risks: ['image-quality'] });
  assert.doesNotMatch(plan.text + artist.text, /各试一幅|按年龄区分回忆/);
  assert.match(artist.text, /priorityReview.*720 像素.*2 倍.*shotCounts/);
  const hands = await buildRole('hands-props', { risks: ['hands'] });
  assert.match(hands.text, /虎口扣柄.*掌心与剑刃/);
});

test('64 separates throwing beats and checks the whole reply and the first frame of the recollection', async () => {
  for (const text of [(await buildContext('alignment')).text, (await buildRole('timing')).text]) {
    assert.match(text, /挥臂、松手.*接触或落地.*接稳较晚时另记.*expectedFrames.*reviewAllFrames/);
    assert.equal(text.match(/\bfollowThrough\b/g)?.length, 1);
    assert.doesNotMatch(text, /离手算到接稳|拟音对准接触或分离帧/);
  }
  const visuals = await buildContext('visuals', { after: ['alignment'] });
  const still = section(visuals.text, '固定机位检查动作');
  assert.match(still, /握实剑柄.*逐帧.*穿掌.*落地再拾.*凌空接住/);
  assert.doesNotMatch(still, /原速带声|连听到喊话结束/);
  assert.match(section(visuals.text, '恢复运镜、字幕和实音后连播'), /收势.*最后一句.*说话对象/);
  assert.match(still, /同景深.*别提前露脸/);
  assert.match(visuals.text, /角根.*角尖.*下镜借用/);
  assert.match((await buildContext('render')).text, /followThroughIntervals/);
  const review = await buildContext('review', { after: ['render'] });
  assert.match(review.text, /握柄.*原速.*最后一句.*视线/);
  assert.match(review.text, /段首和回切.*抢先露出/);
});

test('64 keeps full publishing materials distinct from a covers-only task across stage handoffs', async () => {
  const covers = await buildContext('covers');
  const release = await buildRole('release');
  const scope = (text: string) => text.split('\n').filter(line => line.startsWith('| 素材范围 |'));
  const [rule] = scope(covers.text);
  assert.match(rule, /封面素材.*发布素材.*完整发布包.*只要视频.*当轮.*只要封面图.*外发授权/);
  assert.deepEqual(rule.match(/[^\s`]+\.(?:png|txt|pdf)/g),
    ['封面_4x3.png', '封面_16x9.png', '发布文案.txt', '最终分镜稿.pdf']);
  for (const context of [covers, release, await buildContext('package'), await buildContext('delivery'),
    await buildContext('delivery', { channel: 'gmail' }), await buildContext('delivery', { channel: 'wormhole' })]) {
    assert.deepEqual(scope(context.text), [rule]);
  }
  assert.match(covers.text, /需要整包时.*验收后进入 `package`/);
  assert.match(covers.text, /扩图后.*角根.*角尖.*分叉/);
  const packet = await buildContext('package', { after: ['covers'] });
  assert.deepEqual(scope(packet.text), []);
  assert.match(packet.text, /--preflight-dir.*preflightComplete[\s\S]*--strict-bilibili/);
  assert.match(release.text, /单发只核授权范围.*--preflight-dir.*--expected-dir/);
  const mail = await buildContext('delivery', { after: ['package'], channel: 'gmail' });
  assert.deepEqual(scope(mail.text), []);
  assert.match(mail.text, /只获单项授权.*应交清单和实际附件.*分记回执/);
  assert.match(mail.text, /发送前核发件账户.*已指定地址.*先核实当前邮箱属于用户.*无法核实时只补问收件地址/);
  assert.doesNotMatch(mail.text, /发后核实际账户/);
  assert.match(mail.text, /--strict-bilibili --expected-sha256/);
});

test('voice repair checks the retry budget before recording and distinguishes plan and cache checks', async () => {
  const voice = await buildContext('voice', { repair: true });
  assert.match(voice.text, /无安全接点.*核余量.*补录/);
  assert.match(voice.text, /实质读音疑点.*unresolvedIssues.*暂不冻结/);
  for (const context of [voice, await buildRole('sound')]) {
    assert.match(context.text, /check-re0-intro\.ts.*缓存.*身份.*音频.*独立内容证据/);
  }
});

test('the storyboard and its delivery do not prompt for narration before video production', async () => {
  for (const stage of ['plan', 'storyboard']) {
    const { text } = await buildContext(stage);
    assert.match(text, /说话人.*换人拆组.*Fish.*不问音色/);
    assert.match(text, /完整分镜获批.*进入视频制作后才正式录音.*冻结人声后对齐/);
    assert.doesNotMatch(text, /fish温柔女声|Gemini Leda|MiMo 冰糖/);
  }
  const delivery = await buildContext('delivery', { channel: 'wormhole', after: ['storyboard'] });
  assert.match(delivery.text, /分镜送审.*只请用户审稿.*不附带选声问题/);
  for (const path of ['../../../../AGENTS.md', '../SKILL.md']) {
    const guide = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.match(guide, /不问音色.*完整分镜获批.*(?:视频制作|制作视频)/);
  }
});

test('Fish casting is automatic across episodes, including separate roles and resuming from boards', async () => {
  const r = await buildContext('voice');
  for (const view of [r, await buildContext('voice', { after: ['storyboard'] }), await buildRole('sound')]) {
    assert.match(view.text, /完整分镜获批.*进入视频制作后.*Fish Audio.*自动分角.*不问用户选声/);
    assert.match(view.text, /fish温柔女声.*对白.*心声.*补录.*arc7-fish-cast\.json.*同一角色跨镜跨节.*不同角色可共用.*性别.*年龄感/);
    assert.doesNotMatch(view.text, /独用一个 Fish 音色|未占用的 (?:Fish )?音色|未占用的 Fish 候选/);
    assert.match(view.text, /换人拆组.*新角色.*实听/);
    assert.doesNotMatch(view.text, /Gemini|MiMo|冰糖|--check-body|再问本期音色|未选定不正式配音/);
  }
  assert.match(r.text, /正式录音前.*voice-plan\.json.*speaker.*voice.*同一人/);
  assert.match(r.text, /首批实听.*每个说话人.*遮图辨人/);
  assert.match((await buildRole('dialogue')).text, /逐句标.*speaker.*角色原话/);
  assert.match((await buildContext('voice', { repair: true })).text, /补录沿用该说话人的 Fish 音色/);
  assert.match(r.text, /最多两次额外/);
  assert.doesNotMatch(r.text, /原著对应与校对|素材邮件|封面与标题：|v5全28镜|^## 家具/m);
  assert.equal(r.sections.some(s => s.topic === '封面与标题：人物冲突与悬念'), false);
});
function assertDistinctInstructions(context: Awaited<ReturnType<typeof buildContext>>) {
  const ids = context.sections.map(s => s.file + '#' + s.topic);
  assert.equal(ids.length, new Set(ids).size, context.stage);
  // A command in prose and another in a fenced example can overwrite the same report.
  const reports = new Set<string>();
  for (const [, file] of context.text.matchAll(/\bnpx tsx [^\n`]*?\s>\s+["']?([^\s"'`]+\.json)\b/g)) {
    assert.ok(!reports.has(file), context.stage + ' 重复写入报告 ' + file);
    reports.add(file);
  }
  // Compare actual excerpts, including table cells. Ignore Markdown decoration and fenced examples.
  const prose = context.text.replace(/```[\s\S]*?```/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const headings = [...prose.matchAll(/^#{2,6} (.+)$/gm)].map(match => match[1]);
  assert.equal(headings.length, new Set(headings).size, context.stage + ' 重复小节');
  const seen = new Set<string>();
  const labels = new Set<string>();
  for (const line of prose.split('\n')) {
    if (/^(#|摘自 )/.test(line)) {
      labels.clear();
      continue;
    }
    const label = /^(?:-|\d+\.)\s+\*\*([^*]+)\*\*/.exec(line)?.[1];
    if (label) {
      assert.ok(!labels.has(label), context.stage + ' 同一小节重复检查项 ' + label);
      labels.add(label);
    }
    const body = line.replace(/^\|[^|]+\|/, '').replace(/^\s*(?:-|\d+\.)\s+/, '').replace(/^\*\*[^*]+\*\*\s*/, '');
    for (const sentence of body.split(/[。！？；]/)) {
      const instruction = sentence.replace(/[^\p{L}\p{N}]/gu, '');
      if (instruction.length < 12 || !/\p{Script=Han}/u.test(instruction)) continue;
      assert.ok(!seen.has(instruction), context.stage + ' 重复指令 ' + sentence.trim());
      seen.add(instruction);
    }
  }
}

test('combined stage and repair guidance does not repeat full instructions from different sections', async () => {
  for (const stage of Object.keys(routes)) {
    assertDistinctInstructions(await buildContext(stage, { repair: true, risks: Object.keys(risks) }));
  }
});

test('the reading guide covers all risks and names only available roles, lessons and channels', async () => {
  const guide = await readFile(new URL('../references/reading-guide.md', import.meta.url), 'utf8');
  const entries = (flag: string) => new Set([...guide.matchAll(new RegExp('--' + flag + ' ([a-z-]+)', 'g'))].map(m => m[1]!));
  assert.deepEqual(entries('risk'), new Set(Object.keys(risks)));
  for (const role of entries('role')) await buildRole(role);
  for (const topic of entries('lesson')) assertDistinctInstructions(await buildLesson(topic));
  for (const channel of entries('channel')) {
    assertDistinctInstructions(await buildContext('delivery', { channel, repair: true, after: ['package'] }));
  }
});

test('successive stage reads do not repeat previously delivered instructions under different headings', async () => {
  const after: string[] = [], excerpts: string[] = [];
  for (const stage of Object.keys(routes)) {
    const result = await buildContext(stage, { repair: true, after });
    // Exclude the reader's shared preamble and skip notice, but keep each selected table row.
    const body = result.text.indexOf('摘自 references/');
    assert.ok(body >= 0, stage);
    excerpts.push(result.text.slice(body));
    assertDistinctInstructions({ ...result, text: excerpts.join('\n') });
    after.push(stage + '+repair');
  }
});

test('the duplicate check catches the same instruction in tables and prose with different markup', async () => {
  const context = await buildContext('sound');
  const text = '| 选声 | 按[动作表](plan.md)核对每次关键接触的起声 |\n- **复听** 按动作表，核对每次关键接触的起声。';
  assert.throws(() => assertDistinctInstructions({ ...context, text }), /重复指令/);
});
test('examples cannot overwrite the same report across feedback versions', async () => {
  const context = await buildContext('review');
  const text = ['执行 `npx tsx locate-feedback.ts --version V1 > 定位.json`。', '```bash',
    'npx tsx locate-feedback.ts --version V2 > "定位.json"', '```'].join('\n');
  assert.throws(() => assertDistinctInstructions({ ...context, text }), /重复写入报告 定位.json/);
  assertDistinctInstructions({ ...context, text: text.replace('V1 > 定位.json', 'V1 > 定位-V1.json') });
});
test('checklist labels cannot repeat within a section even when the instructions are reworded', async () => {
  const context = await buildContext('voice');
  const text = '- **限流续录** 留下已完成的段落。\n- **限流续录** 只补缺段。';
  assert.throws(() => assertDistinctInstructions({ ...context, text }), /重复检查项 限流续录/);
  assertDistinctInstructions({ ...context, text: text.replace('\n', '\n### 返修\n') });
});

test('audition instructions are available before asking for voice or sound feedback', async () => {
  for (const stage of ['voice', 'sound', 'delivery']) {
    const r = await buildContext(stage);
    assert.match(r.text, /先提供真实可访问的试听入口/, stage);
    assert.match(r.text, /可用档案样音.*制作对比短样时.*相同文字和配乐/, stage);
    assert.match(r.text, /排除旧目标音效/, stage);
    if (stage !== 'delivery') assert.doesNotMatch(r.text, /^## 仅素材邮件/m, stage);
  }
});
test('Sound covers scoring and effects across planning, handoff and repair separately from Fish voices', async () => {
  const plan = await buildContext('plan');
  const role = await buildRole('sound');
  for (const { text } of [plan, role]) {
    assert.match(text, /配乐和音效.*内置 Sound.*audiogen:generate-audio.*分轨生成.*人声用 Fish/);
  }
  assert.match(plan.text, /角色高光.*配乐转折.*动作声/);
  assert.match(role.text, /剧情转折.*接触帧.*反差/);
  assert.doesNotMatch((await buildContext('voice')).text, /audiogen:generate-audio/);

  for (const options of [{}, { after: ['plan', 'voice', 'alignment'] }, { repair: true }]) {
    const timeline = section((await buildContext('sound', options)).text, '声音时间线');
    assert.match(timeline, /audiogen:generate-audio.*generate_audio.*原创.*拟音.*环境声/);
    assert.match(timeline, /力度.*材质.*距离.*起势.*接触.*余响/);
    assert.match(timeline, /批量生成前.*高光.*人声.*原速.*冲击不足/);
  }
});

test('highlights stay in the final listening pass even after the mixing guide is skipped', async () => {
  const handoff = await buildContext('review', { after: ['sound', 'render'] });
  assert.match(handoff.text, /高光镜号.*漏听/);
  assert.match((await buildRole('cut-review')).text, /高光.*配乐转折.*动作落点.*冲击力/);
  for (const stage of ['render', 'review']) {
    const all = await buildContext(stage);
    assert.match(section(all.text, '分轨与成片听审'), /高光.*反差.*冲击力.*对白清楚/);
    const next = await buildContext(stage, { after: ['sound'] });
    assert.match(next.text, /最终 AAC.*覆盖全部高光段/);
  }
});

test('sound and final review include listening checks without pulling them into visual work', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /每集正式成片默认包含按剧情编排的配乐/);
  for (const stage of ['sound', 'render', 'review']) {
    const r = await buildContext(stage);
    assert.match(r.text, /怪物声核物种感、体量和情绪/, stage);
    assert.match(r.text, /分别记录源音、带旁白短混音与最终编码的检查范围/, stage);
    assert.match(r.text, /循环环境声.*短时峰值/, stage);
    assert.match(r.text, /计划配乐段已混入最终 AAC/, stage);
    if (stage === 'sound') assert.match(r.text, /^## 场景配乐$/m);
  }
  const visuals = await buildContext('visuals');
  assert.match(visuals.text, /箭尖、剑轴、手指与接触点/);
  assert.doesNotMatch(visuals.text, /^## 音效选材与混音/m);
});
test('export checks keep the listening handoff without reloading sound selection or mixing', async () => {
  const sound = await buildContext('sound');
  assert.match(sound.text, /混音阶段听分轨.*终检.*最终 AAC/);
  for (const stage of ['render', 'review']) {
    const full = await buildContext(stage);
    assert.match(full.text, /^## 分轨与成片听审$/m, stage);
    assert.doesNotMatch(full.text, /^## 音效选材与混音$|--list-reuse/m, stage);
    const resumed = await buildContext(stage, { after: ['sound'] });
    assert.doesNotMatch(resumed.text, /^## 分轨与成片听审$/m, stage);
    assert.match(resumed.text, /最终 AAC 复听混音选段/, stage);
    if (stage === 'render') assert.match(resumed.text, /--sound-plan.*foleyChecks.*unboundFoley/);
  }
  const resumed = await buildContext('sound', { after: ['render'] });
  assert.match(resumed.text, /--list-reuse/);
  assert.doesNotMatch(resumed.text, /^## 分轨与成片听审$/m);
});

test('later stages preserve frozen plans and reuse only verified playback coverage', async () => {
  const alignment = await buildContext('alignment', { after: ['voice'] });
  assert.match(alignment.text, /实测.*另存.*勿回写冻结文件/);
  const sound = await buildContext('sound', { after: ['alignment'] });
  assert.match(sound.text, /事件编号.*新证据另存.*冻结报告只读/);
  const render = await buildContext('render', { after: ['alignment', 'sound'] });
  assert.match(render.text, /最终 AAC.*另存.*成片听审记录/);
  assert.match(render.text, /-show_frames.*时间戳.*ebur128=peak=true.*真峰/);
  const review = await buildContext('review', { after: ['sound', 'render'] });
  assert.match(review.text, /MP4 哈希.*同版只补未核项.*换版.*复验/);
  assert.doesNotMatch(review.text, /^## (?:成片终检|分轨与成片听审)$/m);
});

test('render and final review check the input sequence and the encoded hold', async () => {
  const render = await buildContext('render');
  assert.match(render.text, /编码器实际读取的帧、顺序和版本.*当前清单/);
  for (const stage of ['render', 'review']) {
    const result = await buildContext(stage);
    assert.match(result.text, /最终编码查看动作末帧、停留首末帧和下一镜首帧/, stage);
  }
});
test('stage-specific production rules stay at their entry points', async () => {
  const stageByTopic = new Map([
    ['场景设计', 'plan'],
    ['生成提示词', 'storyboard'],
    ['画面与动效', 'visuals'],
    ['声音时间线', 'sound'],
    ['渲染前核对', 'render'],
  ]);

  for (const stage of Object.keys(routes)) {
    const context = await buildContext(stage);
    for (const [topic, owner] of stageByTopic) {
      const count = context.sections.filter(section => section.topic === topic).length;
      assert.equal(count, stage === owner ? 1 : 0, `${stage}: ${topic}`);
    }
    for (const item of ['封面', 'B站文案']) {
      assert.equal(context.text.includes('| ' + item + ' |'), ['covers', 'package'].includes(stage), stage);
    }
    assert.equal(context.text.includes('| 封面节号 |'), ['covers', 'package'].includes(stage), stage);
    if (stage === 'covers') assert.match(context.text, /两种比例的封面都在右上角醒目显示原著节号数字/);
  }
});
test('risk lookup and repair are opt-in and deduplicated', async () => {
  const base = await buildContext('storyboard'); assert.doesNotMatch(base.text, /v4虽露出背板/);
  const r = await buildContext('storyboard', { risks: ['space', 'continuity', 'space', 'continuity'], repair: true });
  assert.match(r.text, /柜体靠墙原位/); assert.equal(r.sections.filter(s => s.topic === '家具背后与观察视线').length, 1);
  assert.equal(r.sections.some(s => s.topic === '刀、鞭与佩戴状态'), false);
  assert.equal(r.sections.filter(s => s.topic === '版本与依据').length, 1);
  assert.equal(r.sections.filter(s => s.topic === '跨镜道具与场景连续性').length, 1);
  assert.equal(r.sections.filter(s => s.topic === '变更影响').length, 1);
  assert.match(r.text, /持续受力.*落定/);
  assert.match(r.text, /状态结束或转入下一状态/);
});
test('visual repair can load the image-quality lesson as a risk', async () => {
  const topic = '画面模糊与压缩块';
  const lesson = await buildLesson('image-quality');
  const repair = await buildContext('visuals', { risks: ['continuity', 'image-quality', 'image-quality'], repair: true });
  const fromLesson = lesson.sections.find(item => item.topic === topic);
  assert.ok(fromLesson);
  assert.deepEqual(repair.sections.filter(item => item.topic === topic), [fromLesson]);
});
test('motion repair loads the camera pipeline only when the motion risk is selected', async () => {
  const topic = '单镜运镜试渲';
  const base = await buildContext('visuals', { repair: true });
  assert.equal(base.sections.some(item => item.topic === topic), false);
  const selected = await buildContext('visuals', { risks: ['motion', 'motion'], repair: true });
  assert.deepEqual(selected.sections.filter(item => item.topic === topic).map(item => item.file), ['production-pipeline.md']);
});
test('the cadence example fits inside the moving part of the documented preview', async () => {
  const { text } = await buildContext('visuals', { risks: ['motion'] });
  const motion = section(text, '单镜运镜试渲');
  const [preview, request] = [...motion.matchAll(/```json\n([\s\S]*?)\n```/g)].map(m => JSON.parse(m[1]!));
  const { startFrame, endFrame, crop } = request.frames[0];
  const [from, to] = preview.camera.motionWindow;
  assert.ok(startFrame >= from * (preview.frames - 1));
  assert.ok(endFrame - 1 <= to * (preview.frames - 1));
  assert.ok(endFrame - startFrame >= 9);
  assert.equal(crop.cadence, true);
  assert.equal(crop.points.length, 1);
  const [frame, left, top] = crop.points[0];
  assert.equal(frame, startFrame);
  assert.ok(left >= 0 && left + crop.width <= preview.width);
  assert.ok(top >= 0 && top + crop.height <= preview.height);
});
test('scene construction guidance loads only when the scene risk is selected', async () => {
  const topic = '按需场景构建';
  for (const stage of ['plan', 'storyboard']) {
    const base = await buildContext(stage);
    assert.match(base.text, /策划先定各场的\[场景设计\]/, stage);
    if (stage === 'plan') {
      assert.match(base.text, /参考齐全就沿用/);
      assert.match(base.text, /派工前定下该场的共用参考、路径和版本/);
    }
    assert.match(base.text, /启用\[按需场景构建\]/, stage);
    assert.equal(base.sections.some(s => s.topic === topic), false, stage);

    const selected = await buildContext(stage, { risks: ['scene', 'scene'] });
    assert.equal(selected.sections.filter(s => s.topic === topic).length, 1, stage);
    assert.match(selected.text, /场景 Agent 交付共用参考/, stage);
    assert.match(selected.text, /--role continuity --risk scene/, stage);
  }

  const parallel = await buildContext('storyboard', { risks: ['parallel'] });
  assert.equal(parallel.sections.some(s => s.topic === topic), false);
  const combined = await buildContext('storyboard', { risks: ['parallel', 'scene'] });
  assert.deepEqual(combined.sections.slice(-2).map(s => s.topic), ['长分镜的分段制作', topic]);
});
test('planning and storyboard call out character highlights and load details on request', async () => {
  for (const stage of ['plan', 'storyboard']) {
    const base = await buildContext(stage);
    assert.match(base.text, /策划选出\[角色高光\]/, stage);
    assert.equal(base.sections.some(s => s.topic === '角色高光'), false, stage);

    const selected = await buildContext(stage, { risks: ['highlight', 'highlight'] });
    assert.equal(selected.sections.filter(s => s.topic === '角色高光').length, 1, stage);
    assert.match(selected.text, /铺垫镜、关键触发、画面焦点及何时离开/, stage);
  }
  assert.match((await buildContext('storyboard')).text, /连看高光前后镜/);
  assert.match((await buildContext('review')).text, /按正常速度连看获批分镜标出的角色高光/);
});
test('routes the section 13 checks to the stages that can act on them', async () => {
  const cases = {
    storyboard: [/\| 字幕 \|/, /\| 运镜与视频 \|/, /助词是否自然/],
    voice: [/节号、节名和片尾字标只上屏/, /每一处/],
    alignment: [/宾语“雷姆”应随“拉了拉”收句/],
    visuals: [/营火先在本期实际镜头做连播短样/],
    sound: [/从片头到正文的短样/],
    review: [/连续播放最终编码中新增或改过的代表镜头/, /片尾入场至结束/],
    covers: [/出图前实际查看用户提供或本项目已采用/, /两种比例共用主标题和故事重心/, /单字返修/],
    package: [/check-release-package\.ts/, /current-materials\.json/],
  };
  for (const [stage, checks] of Object.entries(cases)) {
    const { text } = await buildContext(stage);
    for (const check of checks) assert.match(text, check, stage);
  }
});
test('recent production regressions are addressed before delivery in the default stage context', async () => {
  const checks = {
    plan: [
      /尾帧、本节首帧和动作完成帧/, /俯视图.*正反打/, /尚未到场.*定妆插画.*切回现场/,
      /查前节其他采用图/, /正式参考后，回查.*补定内容/,
      /有动作时.*起势、触发、可见变化和收势/, /无镜内动作时写运镜的起始构图.*方向、焦点、到位构图和停留/,
    ],
    storyboard: [
      /跨环境缺图时登记缺项/, /正反打各一张/, /近景母图.*侧身、背影和远景/,
      /全程固定在画面底部正中/, /首版预览就叠本镜中英台词/, /后排人物逐人核手脚/, /原图透明通道/,
      /逐镜写 `frameDescription`，在交审的分镜稿里与同镜彩图、解说并列展示/,
      /逐镜核彩图旁的「镜内动作」或「运镜」说明完整可见/,
      /原座、墙边或落点仍在画内/, /随裁切出画/,
    ],
    voice: [/以批准文稿列出每一处/, /自然连读/, /九神将.*jiàng/, /叠词逐个核音节/, /和前一句连听/],
    alignment: [/全程固定在画面底部正中/, /允许字形与人物或道具适当重叠/],
    visuals: [/同机位子分镜只替换变化区域/, /所有子分镜切换/, /虚化补边/, /烟雾单独/, /全程固定在画面底部正中/],
    sound: [/燃料和声音任务明确/, /关键命中前后与切黑接点/],
    render: [/每条中英文字幕的实际对齐方式和横坐标/, /实际送入滤镜的 ASS 文件/, /check-caption-layout\.ts/, /时间线实际读取的图源与获批清单/],
    review: [
      /对照全片固定的底部行位/, /台词和动作都看得清即可通过/,
      /最终采用版记录镜号或时间点/, /回查全部相关位置/, /可见图形核右侧与底部的留边/,
      /最终 AAC 连听前一句和目标句/,
    ],
    package: [/实际出现的曲目和音效.*ZIP 内文案/, /最终分镜稿\.pdf.*逐镜图文、动作或运镜说明/, /核页眉页脚的采用版本/, /核嵌入彩图的像素尺寸/],
    covers: [/封面都标明「原著解说」/, /题字从本节角色或场景取色/, /字形与底图的明暗对比/],
    delivery: [/打开 ZIP 内的发布文案，用最终混音清单核必要署名/],
  };
  for (const [stage, patterns] of Object.entries(checks)) {
    const { text } = await buildContext(stage);
    for (const pattern of patterns) assert.match(text, pattern, stage);
  }
});
test('each production risk adds only the requested lesson to the stage context', async () => {
  const topics = [
    ['storyboard', 'continuity', '跨镜道具与场景连续性'],
    ['visuals', 'action', '连续动作与人物轮廓'],
    ['visuals', 'effects', '局部动效短样'],
    ['review', 'seams', '镜头接缝与旁白衔接'],
    ['covers', 'cover', '封面悬念与整套题字'],
  ];
  for (const [stage, risk, topic] of topics) {
    const result = await buildContext(stage, { risks: [risk] });
    const lessons = result.sections.filter(s => s.file === 'production-lessons.md');
    assert.deepEqual(lessons.map(s => s.topic), [topic]);
    assert.ok(result.text.includes(`## ${topic}\n`), risk);
    assert.ok(!result.sections.some(s => s.file === 'confirmed-cases.md'), risk);
  }
});
test('67 routes eye and head work to a focused section, already included in action', async () => {
  const read = (risks: string[]) => buildRole('motion', { risks, repair: true });
  const face = await read(['face']), all = await read(['action']);
  const topic = risks.face![1];
  assert.equal(section(face.text, topic), section(all.text, topic));
  assert.match(face.text, /转眼.*眼角.*虹膜.*高光/);
  assert.match(face.text, /换眼睑.*旧睫毛.*上睑线/);
  assert.match(face.text, /点头.*颈根.*角叉/);
  assert.doesNotMatch(face.text, /^### (手势与持物画法|落脚与连续接触)$/m);
  for (const keys of [['hands', 'face', 'action'], ['action', 'face', 'face', 'hands']]) {
    assert.deepEqual(await read(keys), all);
  }
  const hands = await buildRole('hands-props', { risks: ['hands'] });
  assert.match(hands.text, /肩袖和手腕.*中间姿势.*掌根与前臂/);
  assert.match(hands.text, /拍背.*收腕.*半握/);
});

test('67 connects motion rehearsal, continuous frames and background verification to their stages', async () => {
  const visuals = await buildContext('visuals', { after: ['alignment'] });
  assert.match(visuals.text, /批量套用前.*动作中途/);
  assert.match(visuals.text, /起手与接触.*--risk timing/);
  assert.match(visuals.text, /转眼.*点头.*--risk face/);
  const alignment = await buildContext('alignment', { risks: ['timing'] });
  assert.match(alignment.text, /按句尾定起手.*接触/);
  assert.match(alignment.text, /独立画面段.*visualId.*firstFrame.*跨配音段才加.*firstFrameShotId/);
  assert.doesNotMatch(alignment.text, /^## 动作首帧与长镜头$/m);
  const review = await buildContext('review', { after: ['render'], risks: ['frames', 'locked'] });
  assert.match(review.text, /挥手.*点头.*缺项.*unresolvedIssues.*补齐复核.*再冻结/);
  assert.match(review.text, /minEdgeRatio.*weakestFrame.*strongestFrame/);
  assert.match(review.text, /短动作漏检.*第 0、47 帧之间/);
  assert.match((await buildContext('render')).text, /短促转眼.*起势前一帧.*pointSamples/);
  assert.match((await buildRole('cut-review')).text, /双层眼皮.*衣褶断口.*腕掌夹角/);
});

test('67 keeps recurring creatures, spoken guesses, field recordings and cover hooks in scope', async () => {
  assert.match((await buildContext('plan')).text, /魔兽.*伤损和遮挡/);
  const board = await buildContext('storyboard', { after: ['plan'], risks: ['cast'] });
  assert.match(board.text, /换人推测.*人名和依据/);
  assert.match(board.text, /魔兽缺采用图.*前文形态.*伤势/);
  assert.match((await buildContext('sound')).text, /实录切片.*谈话.*带旁白复听/);
  assert.match((await buildContext('covers')).text, /转折.*追问.*开场就揭底/);
});

test('handoffs keep the same bounds when only the role or remaining stage is read', async () => {
  for (const view of [await buildContext('render'), await buildRole('cut-review')]) {
    assert.match(view.text, /起势前一帧.*收稳后一帧.*片头片尾.*可用帧/);
  }
  for (const view of [await buildContext('voice'), await buildRole('sound')]) {
    assert.match(view.text, /OpenRouter.*明确渠道授权.*不能由指定 Fish 推定/);
  }
  for (const after of [[], ['package']]) {
    const mail = await buildContext('delivery', { channel: 'gmail', after });
    assert.match(mail.text, /单发只核约定附件，跳过整包命令.*仅对四文件整包运行.*check-release-package/);
  }
});

test('focused hand guidance reuses the action subsection once, independent of risk order', async () => {
  const hands = await buildRole('hands-props', { risks: ['hands'], repair: true });
  const action = await buildRole('hands-props', { risks: ['action'], repair: true });
  const topic = risks.hands![1];
  const excerpt = section(action.text, topic);
  assert.ok(hands.text.includes(excerpt));
  assert.equal(hands.sections.find(s => s.topic === topic)?.bytes, Buffer.byteLength(excerpt));
  assert.match(hands.text, /抓衣和换握[\s\S]*双手展开[\s\S]*递物/);
  assert.doesNotMatch(hands.text, /同机位的人物反应|落脚与连续接触|连续瞬移/);
  assert.ok(hands.bytes < action.bytes / 2);
  for (const keys of [['hands', 'action'], ['action', 'hands', 'hands']]) {
    assert.deepEqual(await buildRole('hands-props', { risks: keys, repair: true }), action);
  }
  const board = await buildContext('storyboard', { after: ['plan'], risks: ['hands', 'hands'] });
  assert.equal(section(board.text, topic), excerpt);
  assert.equal(board.sections.filter(s => s.topic === topic).length, 1);
});

test('the action lesson combines character poses with effects and keeps both risk lookups independent', async () => {
  const combined = await buildLesson('action');
  const selected = await buildContext('visuals', { risks: ['action', 'effects'] });
  const topics = (result: typeof combined) => result.sections.filter(item => item.file === 'production-lessons.md');
  assert.deepEqual(topics(combined), topics(selected));
  assert.match(combined.text, /动作间隔.*followThrough/);
  assert.match(combined.text, /^### 手势与持物画法$/m);
  assert.match(combined.text, /同机位的人物反应/);
  assert.match(combined.text, /落脚与连续接触/);
  assert.match(combined.text, /位移和转角.*短残影.*清晰本体/);
  assert.match(combined.text, /换景首帧为零/);
  assert.match((await buildContext('storyboard', { risks: ['action'] })).text, /脚尖为支点/);
  assert.match((await buildLesson('effects')).text, /逐次重算接点/);
  assert.match((await buildContext('visuals')).text, /下一次触发.*先落稳/);
  assert.match((await buildContext('review')).text, /已停稳的手脚/);
});
test('title review loads the layer checks on demand and keeps the original artwork in scope', async () => {
  const visuals = await buildContext('visuals');
  assert.match(visuals.text, /intro-title\.png.*opening-preview\.jpg.*片尾双语原图/);
  assert.match(visuals.text, /保留已符合设定的图层/);
  assert.match((await buildContext('render')).text, /check-title-layers\.ts/);
  const selected = await buildContext('visuals', { risks: ['titles', 'titles'], repair: true });
  assert.deepEqual(selected.sections.filter(s => s.file === 'production-pipeline.md').map(s => s.topic),
    ['片头片尾图层核对']);
  const requestedAgain = await buildContext('render', { after: ['visuals+repair'], risks: ['titles'] });
  assert.equal(requestedAgain.sections.filter(s => s.topic === '片头片尾图层核对').length, 1);
  const standalone = cli('--risk', 'titles');
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.match(standalone.stdout, /check-title-layers\.ts/);
  assert.match(standalone.stdout, /英文小字/);
});
test('section 54-A checks reach the right stages, optional examples and production roles', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /提议和拒绝理由/);
  assert.match(plan.text, /同机位事前图.*保留地标/);
  const storyboard = await buildContext('storyboard', { after: ['plan'] });
  assert.match(storyboard.text, /原问题.*谁提了什么办法/);
  assert.match((await buildContext('alignment')).text, /儿化合读.*字幕保留原词/);
  assert.match((await buildContext('visuals')).text, /动作词.*停止位置.*远景/);
  assert.match((await buildContext('review')).text, /timeMs.*相邻帧/);
  const covers = await buildContext('covers');
  assert.match(covers.text, /特殊题字各看 320 和 256 px/);
  assert.match(covers.text, /从第 30 节起.*右上角.*原著节号/);
  assert.match(covers.text, /带节号时.*顺读主标题、节号和「原著解说」/);
  for (const [stage, risk, detail] of [
    ['storyboard', 'seams', /点名坦萨/],
    ['visuals', 'effects', /同机位事前图.*石桥/],
    ['covers', 'cover', /红心.*黑浪/],
  ] as const) {
    assert.match((await buildContext(stage, { risks: [risk] })).text, detail, stage);
  }
  for (const [role, detail] of Object.entries({
    dialogue: /代词指谁/, boards: /同机位事前图/, timing: /timeMs/, motion: /归档原图/,
    'cut-review': /当帧及前后帧/, cover: /指定字的笔画/, 'cover-review': /暗边和背景/,
  })) assert.match((await buildRole(role)).text, detail, role);
});
test('crop and reveal checks reach the working stages without loading full lessons by default', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /初见、辨出轮廓和看清细节/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /起幅和最宽取景.*补未接触的姿势/);
  assert.match(boards.text, /预计.*最大裁切/);
  const visuals = await buildContext('visuals', { after: ['storyboard', 'alignment'] });
  assert.match(visuals.text, /screen-camera-crops\.ts/);
  assert.match(visuals.text, /移开最远和回摆/);
  assert.match(visuals.text, /最初几帧.*投影/);
  assert.doesNotMatch(visuals.text, /nativeScaleX|progressIntervals/);
  const review = await buildContext('review', { after: ['render'] });
  assert.match(review.text, /最紧裁切/);
  assert.match(review.text, /遮字幕原速回看.*突然换位/);
  const motion = await buildContext('visuals', { risks: ['motion'] });
  assert.match(motion.text, /tightestInputCrop.*inputScaleX/);
  const quality = await buildLesson('image-quality');
  assert.match(quality.text, /screen-camera-crops\.ts.*1920x1080/);
  assert.match(quality.text, /nativeScaleX.*nativeCrop.*sampledCrop/);
  assert.match((await buildLesson('action')).text, /沿原轨迹接近/);
  assert.match((await buildRole('motion')).text, /最紧裁切/);
  assert.match((await buildContext('covers')).text, /节号.*遮住角尖/);
  assert.match((await buildContext('delivery', { channel: 'gmail', after: ['package'] })).text, /ZIP 文件名逐包匹配/);
  for (const context of [await buildContext('alignment'), await buildRole('timing')]) {
    assert.match(context.text, /progress/);
  }
});
test('section 46 checks reach the people making and reviewing the affected material', async () => {
  const storyboard = await buildContext('storyboard');
  assert.match(storyboard.text, /指定部位.*全节出场图/);
  assert.match(storyboard.text, /藏身处.*最宽构图/);

  const visuals = await buildContext('visuals', { risks: ['effects'] });
  assert.match(visuals.text, /独立绘制的火形.*宽高比/);
  assert.match(visuals.text, /掌缘.*焰根/);

  const voice = await buildContext('voice');
  assert.match(voice.text, /上一句收声.*下一句起音/);
  const release = await buildContext('package');
  assert.match(release.text, /末帧.*PDF 首末镜.*转场/);

  const continuity = await buildRole('continuity');
  assert.match(continuity.text, /造型参考.*出场镜号/);
});
test('routes flashback sources, handoff poses and recurring name repairs to their working contexts', async () => {
  const continuity = await buildContext('storyboard', { risks: ['continuity'] });
  assert.match(continuity.text, /从对应的最终发布分镜提取内嵌图/);
  const action = await buildContext('storyboard', { risks: ['action'] });
  assert.match(action.text, /两人共担重量和接方托稳/);
  const seams = await buildContext('review', { risks: ['seams'] });
  assert.match(seams.text, /首帧与实音、字幕/);

  for (const context of [await buildContext('voice', { repair: true }), await buildLesson('pronunciation')]) {
    assert.match(context.text, /拟保留原音的位置/);
    assert.match(context.text, /波形相关.*预期位置/);
    assert.match(context.text, /实际听辨分别记录/);
  }
});
test('section 51 keeps offscreen positions and scene damage in the handoff after planning', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /逐镜登记所有在场者及其移动原因/);
  assert.match(plan.text, /变化范围和未动的边界/);
  assert.match(plan.text, /continuityTracks/);
  for (const options of [{}, { after: ['plan'] }, { after: ['plan'], repair: true }]) {
    const { text } = await buildContext('storyboard', options);
    assert.match(text, /主镜和子镜.*移动原因.*再次入画.*损毁.*复原/);
    assert.match(text, /additionalFrames.*sourceState/);
    assert.match(text, /逐镜状态检查/);
    assert.match(text, /抬袖.*袖口.*持物手.*全身与近景/);
  }
  assert.match((await buildRole('continuity')).text, /暂时出画.*损毁和复原/);
  assert.match((await buildRole('boards')).text, /画外人.*重返位置/);
  assert.match((await buildLesson('continuity')).text, /地标.*保留结构.*出画/);
});

test('section 51 keeps acting and pose checks visible outside the optional action lesson', async () => {
  const visuals = await buildContext('visuals', { after: ['plan', 'storyboard', 'alignment'], repair: true });
  assert.match(visuals.text, /固定机位.*短促碰撞.*中间落点.*逐次核接触/);
  assert.match(visuals.text, /全身和前后近景.*衣襟.*袖口.*复用原帧/);
  assert.match((await buildRole('hands-props', { risks: ['props'] })).text, /完整姿势.*换手.*断袖/);
  assert.match((await buildRole('motion')).text, /静音试播.*落点与变向/);
  assert.match((await buildLesson('action')).text, /复用原帧也要查/);
  const review = await buildContext('review', { after: ['render'] });
  assert.match(review.text, /再次入画.*袖口/);
  assert.match(review.text, /触发字.*前一帧/);
  assert.match(review.text, /最终 AAC 连听专名接后词/);
  assert.match((await buildRole('cut-review')).text, /抢先露出结果.*再次入画/);
});

test('section 51 routes the phrase, trigger and visual cut to their respective owners', async () => {
  for (const context of [await buildContext('voice'), await buildLesson('pronunciation'), await buildRole('sound')]) {
    assert.match(context.text, /check-phrase-gaps\.ts/);
  }
  const alignment = await buildContext('alignment', { after: ['voice', 'storyboard'] });
  assert.match(alignment.text, /总长不变.*更新字级时码/);
  for (const context of [alignment, await buildContext('visuals'), await buildRole('timing')]) {
    assert.match(context.text, /配音段.*visualId/);
    assert.match(context.text, /check-action-timing\.ts/);
  }
});

test('section 51 covers separate title selection from inspection of both compositions', async () => {
  const { text } = await buildContext('covers', { after: ['storyboard'] });
  assert.match(text, /对照现有镜头.*候选标题.*用文字发给用户/);
  assert.match(text, /明确选定.*保留原字和标点/);
  assert.match(text, /4:3 和 16:9.*遮住题字.*恢复题字/);
  assert.match((await buildRole('cover')).text, /原字和标点.*各自构图/);
  assert.match((await buildRole('cover-review')).text, /遮住题字.*同一冲突.*恢复题字/);
});

test('episode 52 checks reach the default stages and the roles that deliver the evidence', async () => {
  const checks = {
    storyboard: [/遮住文字连看前中后三镜/, /受力方向/, /视角翻转沿同一地标/, /感官变化/, /--previous/, /transitionReview/],
    voice: [/转写差异只记疑点/, /复核所有使用处/],
    alignment: [/动作词、出现次数/, /check-action-timing\.ts/],
    visuals: [/check-action-timing\.ts/, /screen-long-shots\.ts/, /超过 10 秒/, /有意静止/, /同宽小图/],
    render: [/check-action-timing\.ts/, /采用时间线、画面清单/],
    review: [/铺垫中段/, /check-audio-offset\.ts/, /screen-long-shots\.ts/, /检查范围/, /待听审/],
    package: [/transitionReview/, /前镜转场、本镜动作和后镜起幅/],
  };
  for (const [stage, patterns] of Object.entries(checks)) {
    const result = await buildContext(stage);
    for (const pattern of patterns) assert.match(result.text, pattern, stage);
  }
  assert.match((await buildContext('storyboard', { after: ['plan'] })).text, /遮住文字连看/);
  assert.match((await buildRole('boards')).text, /受力方向和落点/);
  assert.match((await buildRole('timing')).text, /check-action-timing\.ts/);
  assert.match((await buildRole('motion')).text, /screen-long-shots\.ts/);
  assert.match((await buildRole('release')).text, /transitionReview/);
});

test('boarding catches missing limbs and changed scenery even after planning, before optional repairs', async () => {
  const board = await buildContext('storyboard', { after: ['plan'] });
  assert.match(board.text, /同组无字原画/);
  assert.match(board.text, /两侧髋部.*膝踝.*遮挡、出画和缺画/);
  assert.match(board.text, /起跳、腾空、落脚.*悬空腿/);
  assert.match(board.text, /翼、角、尾.*根部/);
  assert.match(board.text, /残件材质、门内视野与远景/);
  assert.match(board.text, /邻镜同物.*校尺寸/);

  const artist = await buildRole('boards', { risks: ['action'] });
  assert.match(artist.text, /逐人核双腿、遮挡与支点/);
  assert.match(artist.text, /合理遮住就保留/);
  const scene = await buildRole('continuity', { risks: ['scene', 'continuity'] });
  assert.match(scene.text, /同一地点在片头、正文和末镜/);
  assert.match(scene.text, /追击源头.*指尖/);
  assert.match(scene.text, /区分相似的门洞/);
});
test('cut checks separate the source image, camera, transition and caption timing', async () => {
  const visual = await buildContext('visuals', { repair: true, risks: ['action'] });
  assert.match(visual.text, /无字原画、实际取景、局部合成和叠字幕帧/);
  assert.match(visual.text, /眼角.*不压缩整眼/);
  assert.match((await buildContext('render')).text, /--clean-holds/);
  const review = await buildContext('review', { risks: ['seams'] });
  assert.match(review.text, /叠化结束、字幕退净、动作到位/);
  assert.match(review.text, /从实际切镜表扣掉两端转场/);
  assert.match((await buildRole('cut-review')).text, /无字停顿.*叠化/);
  assert.match((await buildContext('voice')).text, /前后鼻音.*整句复听/);
  assert.match((await buildContext('covers')).text, /指尖或视线.*手势/);
  assert.match((await buildContext('package')).text, /分列画面和口播起止/);
});

test('motion review keeps the continuous frame recipe available after render and to the reviewer', async () => {
  const visuals = await buildContext('visuals', { repair: true, risks: ['action', 'effects'] });
  assert.match(visuals.text, /腾空、缓冲和站定/);
  assert.match(visuals.text, /反差.*发缝.*指缝/);
  assert.match(visuals.text, /草皮.*土块.*石屋/);
  assert.match((await buildContext('review')).text, /连续帧局部.*实看范围/);
  for (const result of [
    await buildContext('review', { after: ['render'], risks: ['frames', 'frames'] }),
    await buildRole('cut-review', { risks: ['frames'] }),
  ]) {
    assert.deepEqual(result.sections.filter(s => s.file === 'production-pipeline.md').map(s => s.topic), ['成片抽帧']);
    assert.match(result.text, /pointSamples/);
    assert.match(result.text, /裁图.*主体是否出框/);
  }
});

test('storyboard and packaging stages retain preconditions, attribution and approved-file comparisons', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /shots\[\]\.sourceReview.*必填数组.*knowledge.*forbiddenAdditions/);
  assert.match(plan.text, /visualRequirements.*每项为对象.*explicit.*sourceRefs.*decisionReference/);
  assert.match(plan.text, /sourceReview\.eventIds.*非空数组.*主镜双向对应/);
  const boards = await buildContext('storyboard', { after: ['plan'], repair: true });
  assert.match(boards.text, /起幅或子镜.*倒影特写/);
  assert.match(boards.text, /误会.*听成/);
  assert.match((await buildContext('covers')).text, /完整节号.*轮廓/);
  assert.match((await buildContext('package')).text, /--expected-dir.*定稿目录/);
});

test('a changed contact must be retimed in both the visual and sound handoff', async () => {
  const visual = await buildContext('visuals', { repair: true, risks: ['action', 'frames'] });
  assert.match(visual.text, /接触帧变动.*重对拟音/);
  assert.doesNotMatch(visual.text, /保留落脚声与对手接话的时点|用 `--risk frames` 的区间请求/);
  for (const ctx of [visual, await buildRole('sound', { repair: true })]) {
    assert.match(ctx.text, /接触帧未变.*保留原接触声.*提前或延后.*重新对齐拟音/);
  }
  assert.match((await buildContext('alignment')).text, /API 原音、冻结采用音和实际对齐输入/);
  assert.match((await buildRole('sound')).text, /合成或复用前.*check-re0-intro\.ts/);
});

test('each run of excerpts cites its source once and keeps all section headings', async () => {
  for (const stage of Object.keys(routes)) {
    const result = await buildContext(stage);
    const sources = result.sections.map(s => s.file).filter((file, i) => file !== result.sections[i - 1]?.file);
    assert.deepEqual([...result.text.matchAll(/^摘自 references\/(.+)$/gm)].map(m => m[1]), sources);
    for (const item of result.sections) {
      if (item.topic === '本阶段规格' || item.topic === '参考来源与确认边界') continue;
      assert.ok(result.text.includes('## ' + item.topic + '\n'), item.topic);
    }
  }
});

test('review drafts use estimates and release drafts use actual timing', async () => {
  assert.match((await buildContext('storyboard')).text, /转场和估时/);
  const release = await buildContext('package');
  assert.match(release.text, /最终 MP4 的画面和实际时码/);
  assert.match(section(release.text, '打包'), /试排台词最多[\s\S]*验包/);
  assert.doesNotMatch(section(release.text, '打包与交付'), /试排/);
  assert.doesNotMatch(release.text, /转场和估时/);
});

test('section boundaries exclude later topics; missing routing keys fail loudly', async () => {
  assert.equal(section('## A\na\n## B\nb\n', 'A'), '## A\na');
  assert.equal(section('## A\na\n### Detail\nd\n## B\nb', 'A', false), '## A\na');
  const sample = '## A\n### Grip\n```bash\n# comment\n```\n#### Palm\nx';
  assert.equal(section(sample + '\n## B\nb', 'Grip'), sample.slice(5));
  assert.equal(section(sample + '\n### Other\ny', 'Grip', false), '### Grip\n```bash\n# comment\n```');
  assert.throws(() => section('## A\na', 'B'));
  await assert.rejects(buildContext('unknown')); await assert.rejects(buildContext('plan', { risks: ['unknown'] }));
});

test('repeated requests load once and duplicate source definitions fail', () => {
  const row = '| B站文案 | A |';
  assert.equal(tableRows(row, ['B站文案', 'B站文案']), tableRows(row, ['B站文案']));
  assert.throws(() => tableRows(row + '\n| B站文案 | B |', ['B站文案']), /Duplicate table row: B站文案/);
  for (const prefix of ['# ', '## ', '### ']) {
    assert.throws(() => section(`${prefix}A\nfirst\n${prefix}A\nsecond`, 'A'), /Duplicate section: A/);
  }
});

test('opening and closing lettering share the original story style through final review', async () => {
  for (const stage of ['visuals', 'render', 'review']) {
    const { text } = await buildContext(stage);
    assert.match(text, /片头标题.*片尾.*原著的幻想气质.*展示节名，节号稍小/, stage);
    assert.match(text, /节号、节名和片尾字标只上屏/, stage);
  }
});

test('lesson lookup reads only selected guidance and any applicable defaults', async () => {
  const cases = {
    continuity: ['跨镜道具与场景连续性', /沿出场镜号复查/],
    motion: ['运镜与表情', /起点和落点/],
    'image-quality': ['画面模糊与压缩块', /最大裁切.*最终\s*MP4/],
    effects: ['局部动效短样', /帧清单提供独立目录或显式文件列表/],
    pronunciation: ['有限语音返修', /调整口播标点时核实际停顿/],
    sound: ['环境声与关键动作的瞬态', /同一时间窗对照最终混音和各单独声部/],
    outro: ['片尾放置与抽查', /右下角淡入/],
    covers: ['封面悬念与整套题字', /题字.*为封面指定的服务商或模型.*未指定时默认用 ImageGen/],
  } as const;
  for (const [topic, [heading, check]] of Object.entries(cases)) {
    const result = await buildLesson(topic);
    assert.match(result.text, check, topic);
    assert.equal(result.sections.filter(s => s.file !== 'production-defaults.md').length, 1, topic);
    assert.ok(result.sections.some(s => s.topic.includes(heading)), topic);
  }
  await assert.rejects(buildLesson('toString'), /Unknown lesson/);
});

test('each role loads its own guidance, applicable defaults, and the shared handoff', async () => {
  const roles = {
    source: '原著核对',
    continuity: '人物与场景',
    dialogue: '口播改写',
    boards: '分镜绘制',
    'hands-props': '手势与持物',
    timing: '动作与实音',
    motion: '运镜',
    sound: '配音与混音',
    'cut-review': '成片复核',
    cover: '封面制作',
    'cover-review': '封面复核',
    release: '发布素材核对',
  };
  for (const [role, heading] of Object.entries(roles)) {
    const result = await buildRole(role);
    assert.ok(result.text.startsWith(`# 制作分工：${role}\n`), role);
    assert.deepEqual(result.text.split('\n').filter(line => line.startsWith('## ')), ['## 任务交接', `## ${heading}`], role);
    assert.deepEqual(result.sections.map(({ file, topic }) => [file, topic]), [
      ['production-defaults.md', '本岗规格'],
      ['agent-work.md', '任务交接'],
      ['agent-work.md', heading],
    ], role);
    assert.equal(result.bytes, Buffer.byteLength(result.text), role);
    assert.ok(result.bytes < 6500, `${role}: ${result.bytes} bytes`);
    assertDistinctInstructions(await buildRole(role, { repair: true, risks: Object.keys(risks) }));
  }
  const soundRole = await buildRole('sound');
  assert.match(soundRole.text, /voice:fish.*--plan.*--check.*speaker.*voice/);
  assert.match(soundRole.text, /18 LUFS/);

  const boardsWithRisk = await buildRole('boards', { risks: ['bandage'], repair: true });
  assert.match(boardsWithRisk.text, /中指、无名指、小指/);
  assert.match(boardsWithRisk.text, /^## 变更影响$/m);

  await assert.rejects(buildRole('toString'), /Unknown role: toString/);
});

test('each repair entry keeps common checks and loads only the relevant repair instructions', async () => {
  const cases = [
    [await buildRole('hands-props', { repair: true }), ['画面返修']],
    [await buildRole('cover-review', { repair: true }), ['发布与重传']],
    [await buildRole('sound', { repair: true }), ['声音与时序返修']],
    [await buildContext('voice', { repair: true }), ['有限语音返修', '声音与时序返修']],
    [await buildContext('review', { repair: true, after: ['render'] }), ['画面返修', '声音与时序返修']],
    [await buildContext('delivery', { channel: 'gmail', repair: true }), ['发布与重传']],
  ] as const;
  for (const [context, expected] of cases) {
    const topics = context.sections.map(s => s.topic);
    assert.deepEqual(topics.filter(t => ['有限语音返修', '画面返修', '声音与时序返修', '发布与重传'].includes(t)), expected);
    for (const topic of ['变更影响', '证据复用与交接']) assert.equal(topics.filter(t => t === topic).length, 1);
    assert.doesNotMatch(context.text, /^## 中断与迁移$/m);
  }
});

test('repair routes keep still artwork, timeline edits and package-only tasks separate', async () => {
  for (const context of [
    await buildContext('storyboard', { after: ['plan'], repair: true }),
    await buildRole('boards', { repair: true }),
    await buildContext('covers', { repair: true, risks: ['cover'] }),
    await buildContext('package', { repair: true }),
    await buildContext('delivery', { repair: true, channel: 'gmail' }),
  ]) {
    assert.doesNotMatch(context.text, /^## (声画接点返修|成片画面返修)$|重新对齐拟音|字幕缓存/m);
  }
  const sound = await buildContext('sound', { repair: true });
  const visuals = await buildContext('visuals', { repair: true, after: ['sound+repair'] });
  const render = await buildContext('render', { repair: true, after: ['sound+repair', 'visuals+repair'] });
  assert.match(sound.text, /^## 声画接点返修$/m);
  assert.doesNotMatch(sound.text, /^## 成片画面返修$/m);
  assert.match(visuals.text, /^## 成片画面返修$/m);
  for (const topic of ['声画接点返修', '成片画面返修']) {
    assert.equal([sound, visuals, render].flatMap(r => r.sections).filter(s => s.topic === topic).length, 1, topic);
  }
});

test('the material workflow asks for a text-only cover title decision before making artwork or copy', async () => {
  for (const view of [await buildContext('covers'), await buildContext('covers', { after: ['review'], repair: true, risks: ['cover'] })]) {
    assert.match(view.text, /先只把封面主标题用文字发给用户.*等明确答复.*不生成底图、题字、预览、发布文案或发布包/);
    assert.match(view.text, /用户直接指定或已明确选定.*确认依据.*直接沿用/);
    assert.match(view.text, /开始制作素材.*没指定标题/);
  }
  const repair = await buildContext('covers', { repair: true });
  assert.match(repair.text, /沿用已定标题不重问.*换题先确认/);
  assert.match((await buildRole('cover')).text, /缺确认先回报.*暂不出图/);
  assert.doesNotMatch((await buildContext('delivery', { channel: 'gmail' })).text, /先提标题|等明确答复/);
});

test('art roles read only the cover requirements while writers and package reviewers get the copy format', async () => {
  for (const role of ['cover', 'cover-review']) {
    const { text } = await buildRole(role);
    assert.match(text, /用户明确选定封面主标题后.*生成题字、两版封面和发布文案/);
    assert.match(text, /题字.*为封面指定的服务商或模型.*未指定时默认用 ImageGen/);
    assert.doesNotMatch(text, /遮住简介|候选标题/);
    assert.match(text, /1280×960.*1280×720/);
    assert.match(text, /只要一种画幅.*制作和验收仅限该版/);
    assert.doesNotMatch(text, /交两张导出图/);
    assert.match(text, /右上角.*节号/);
    assert.doesNotMatch(text, /\| B站文案 \||tags|英文逗号/);
  }
  for (const context of [await buildContext('covers'), await buildContext('package'), await buildRole('release')]) {
    assert.match(context.text, /节号至少两位.*英文逗号.*第七章/);
  }
  const sample = section((await buildContext('covers')).text, 'B站发布文案');
  assert.deepEqual(sample.match(/^B站.*$/gm), ['B站视频标题', 'B站简介', 'B站 tags']);
  assert.match(sample, /B站视频标题\nRe0帝国篇解说 第\d{2}节｜.+？【.+】/);
  assert.match(sample, /B站简介\n本期为 《Re:0》 原著第七章[\s\S]+？[\s\S]+评论区[\s\S]+投币/);
  assert.doesNotMatch((await buildContext('covers')).text, /对照最终成片核实/);
  const after = await buildContext('package', { after: ['covers'] });
  assert.doesNotMatch(after.text, /\| B站文案 \|/);
  assert.match(after.text, /对照最终成片核实/);
  assert.match(after.text, /--strict-bilibili/);
});

test('incremental --after deduplicates sections already loaded in prior stages and voice repair loads only on demand', async () => {
  const fullStoryboard = await buildContext('storyboard');
  const incrementalStoryboard = await buildContext('storyboard', { after: ['plan'] });
  assert.ok(incrementalStoryboard.bytes < fullStoryboard.bytes * 0.7, `${incrementalStoryboard.bytes} vs ${fullStoryboard.bytes}`);
  assert.ok(incrementalStoryboard.skipped.includes('source-fidelity.md#共享素材与逐镜状态'));
  assert.ok(incrementalStoryboard.skipped.includes('production-defaults.md · 表格行「图稿与故事」'));
  assert.match(incrementalStoryboard.text, /已跳过前序阶段（plan）的基础规格行或章节/);
  assert.match(incrementalStoryboard.text, /来源路径相对于本技能目录，摘录内的链接和锚点以对应源文件为准/);

  const fullReview = await buildContext('review');
  const incrementalReview = await buildContext('review', { after: ['render'] });
  assert.ok(incrementalReview.bytes < fullReview.bytes * 0.45, `${incrementalReview.bytes} vs ${fullReview.bytes}`);

  const baseVoice = await buildContext('voice');
  assert.equal(baseVoice.sections.some(s => s.topic === '有限语音返修'), false);
  const repairVoice = await buildContext('voice', { repair: true });
  assert.equal(repairVoice.sections.some(s => s.topic === '有限语音返修'), true);
  const incrementalSound = await buildContext('sound', { after: ['voice'] });
  assert.ok(incrementalSound.skipped.includes('style-reference.md · 表格行「角色声线」'));
  const rereadReview = await buildContext('review', { after: ['review', 'review'], repair: true });
  assert.equal(rereadReview.skipped.filter(item => item === 'execution.md#证据复用与交接').length, 1);
  assert.match(rereadReview.text, /前序阶段（review）/);
});

test('56-A staging, silhouette and effects checks reach their own stages and specialist routes', async () => {
  assert.match((await buildContext('plan')).text, /画残骸先查建筑原貌与损毁顺序/);
  const board = await buildContext('storyboard', { after: ['plan'], risks: ['continuity'] });
  assert.match(board.text, /残骸.*缺口.*承重面/);
  assert.match(board.text, /脚底、投影和承重面/);
  const visuals = await buildContext('visuals', { after: ['storyboard', 'alignment'] });
  assert.match(visuals.text, /先关闪光.*followThrough.*脚底.*门高.*跑姿.*连续跑动/);
  assert.match(visuals.text, /单眼序列帧.*焰根.*避免拉伸.*循环接缝/);
  const action = await buildContext('visuals', { after: ['visuals'], risks: ['action'] });
  assert.match(action.text, /左右翼根分别数到翼尖/);
  assert.match(action.text, /肩、肘、腕追到指尖/);
  assert.match(action.text, /转身离场/);
  assert.match(action.text, /连续瞬移.*连续跑动/);
  const effects = await buildContext('visuals', { after: ['visuals'], risks: ['effects'] });
  assert.match(effects.text, /先关闪光.*落脚处.*终点/);
  assert.match(effects.text, /单眼起火.*序列帧.*焰根.*循环接缝/);
  assert.match((await buildRole('motion')).text, /脚底.*跑姿.*序列帧/);
});

test('56-A links measured effects to the action table and retains listening checks across incremental stages', async () => {
  assert.match((await buildContext('voice')).text, /笑声.*逐字念.*中英字幕/);
  const alignment = await buildContext('alignment');
  assert.match(alignment.text, /铺垫切入.*实际落地/);
  assert.match(alignment.text, /同一触发词.*落点.*followThrough/);
  const sound = await buildContext('sound', { after: ['voice'] });
  assert.match(sound.text, /--list-reuse.*沙沙声.*一口气/);
  assert.match(sound.text, /--sound-plan.*实测起声.*first/);
  assert.match((await buildLesson('sound')).text, /同一口气逐渐减弱/);
  assert.match((await buildContext('render', { after: ['sound', 'visuals'] })).text, /foleyChecks.*漏绑.*接触帧/);
  const review = await buildContext('review', { after: ['render'] });
  assert.match(review.text, /逐次核落点.*每次起声/);
  assert.match(review.text, /脚本测量、模型抽查和人工听看范围/);
  const timing = await buildRole('timing');
  assert.match(timing.text, /动作表.*混音岗.*foley/);
  assert.equal(timing.text.split('\n').find(line => line.startsWith('| 动作间隔 |')),
    alignment.text.split('\n').find(line => line.startsWith('| 动作间隔 |')));
  assert.match((await buildRole('sound')).text, /--list-reuse.*--sound-plan/);
});

test('57-A checks reach the people drawing, timing and reviewing the scene after preceding stages', async () => {
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match((await buildContext('plan', { risks: ['highlight'] })).text, /眼神和发力分给两拍/);
  assert.match(boards.text, /拉远后逐一指认被救者/);
  assert.match(boards.text, /肩扛.*腰背是否反折.*两臂.*髋到膝/);
  assert.match(boards.text, /近景交代眼神.*全景交代支点和接触/);
  assert.match((await buildRole('boards')).text, /肩扛.*托点.*髋膝/);
  assert.match((await buildRole('boards', { risks: ['body'] })).text, /双靴都在画内.*腹部.*支撑腿/);
  for (const result of [await buildContext('alignment'), await buildRole('timing')]) {
    assert.match(result.text, /同框两人先后反应.*拉远后才见来物.*无声/);
    assert.equal(result.text.match(/按触发词分行/g)?.length, 1);
  }
  assert.match((await buildRole('timing')).text, /无声.*heldCuts/);
  const visuals = await buildContext('visuals', { after: ['alignment', 'storyboard'] });
  assert.match(visuals.text, /heldCuts.*首次换图/);
  assert.match(visuals.text, /人物反应.*同框两拍之间/);
  assert.match((await buildRole('motion')).text, /同框.*触点、支点.*碎片/);
  const render = await buildContext('render', { after: ['visuals', 'sound'] });
  assert.match(render.text, /cutConflicts.*heldCuts.*未登记的换图/);
  assert.match((await buildRole('cut-review')).text, /首次换图.*拉远.*两拍之间/);
  assert.match((await buildContext('package')).text, /新构图首帧.*字幕时码.*编码段起点/);
  assert.match((await buildRole('release')).text, /新构图首帧、口播和字幕起点/);
});

test('58-A checks who is speaking and what the reference files cover before recording', async () => {
  assert.match((await buildContext('plan')).text, /本轮原话.*型号和适用范围/);
  const board = await buildContext('storyboard', { after: ['plan'] });
  assert.match(board.text, /代词指谁[\s\S]*对话.*反驳.*点头/);
  assert.match(board.text, /同角度.*视线落点/);
  assert.match(board.text, /check-image-references\.ts.*P02/);
  assert.doesNotMatch(board.text, /--require /);
  const props = await buildRole('hands-props', { risks: ['props', 'references'] });
  assert.match(props.text, /掌心或手背.*拇指根/);
  assert.match(props.text, /P02.*原著|P02.*只出场一把/);
  assert.match(props.text, /--candidate 29 --candidate 30/);
  assert.match(props.text, /referenceImages.*refs/);
  assert.match((await buildRole('dialogue')).text, /原主张.*决定/);
  assert.match((await buildContext('voice', { after: ['storyboard'] })).text, /连读问答.*商用授权/);
});

test('58-A routes fixed-camera measurements separately from animation and optical effects', async () => {
  const visuals = await buildContext('visuals', { after: ['plan', 'storyboard', 'alignment'] });
  assert.match(visuals.text, /扑空.*距离最近/);
  assert.match(visuals.text, /check-locked-shot\.ts/);
  assert.doesNotMatch(visuals.text, /maxMae|peakFrame/);
  const motion = await buildRole('motion', { risks: ['action', 'effects'] });
  assert.match(motion.text, /不拉伸图片模拟动作/);
  assert.match(motion.text, /蹬离.*收膝.*缓冲/);
  assert.match(motion.text, /黑潮与黑手.*掌腕/);
  assert.match(motion.text, /藤蔓.*分枝|藤蔓.*尖梢/);
  assert.match(motion.text, /篝火.*木柴.*火星/);
  const render = await buildContext('render', { after: ['visuals', 'sound'] });
  assert.match(render.text, /渲染代码或遮罩.*另起进程/);
  const review = await buildContext('review', { after: ['render'], risks: ['locked', 'frames', 'locked'] });
  assert.equal(review.sections.filter(s => s.topic === '固定机位的局部动作').length, 1);
  assert.match(review.text, /背景是否跟动.*脸部/);
  assert.match(review.text, /maxMae.*minMae/);
  assert.match(review.text, /peakMae.*peakFrame/);
  assert.match(review.text, /extract-review-frames\.ts/);
});

test('58-A keeps listening, cover and final manuscript checks at their own stages', async () => {
  const sound = await buildContext('sound', { after: ['voice'] });
  assert.match(sound.text, /持续沙声.*环境轨.*频谱.*最终 AAC/);
  assert.match((await buildLesson('sound')).text, /频段和阈值随样本定/);
  assert.match((await buildContext('covers')).text, /瞳色、发色/);
  assert.match((await buildRole('cover-review')).text, /小字暗衬.*主标题/);
  assert.match((await buildContext('package', { after: ['covers'] })).text, /补录和局部重绘.*最终字幕与采用画格/);
});

test('57-B keeps the shared action and the change of places readable across planning and drawing', async () => {
  const plan = await buildContext('plan', { risks: ['highlight', 'continuity'] });
  assert.match(plan.text, /同一拍.*两人各自做了什么.*对手/);
  assert.match(plan.text, /固定地标.*伤处、衣料破口、血迹.*神情/);
  assert.match(plan.text, /原站位.*被推开的人/);
  assert.match(plan.text, /新配饰或阶段造型.*入库/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /遮住特效.*每人.*换焦点.*中英台词.*数量和先后/);
  const artist = await buildRole('boards', { risks: ['highlight'] });
  assert.match(artist.text, /两人联手.*对手反应.*轮廓稿/);
  assert.match(artist.text, /^### 两人联手$/m);
});

test('57-B separates the spoken cue from the visible action and the reported playback time', async () => {
  const timing = await buildContext('alignment', { after: ['voice'] });
  assert.match(timing.text, /听懂、回应、开始动作/);
  assert.match(timing.text, /事后补述.*入画、接触和完全离画/);
  assert.match(timing.text, /计划帧.*配音段.*visualId.*实测帧/);
  const visuals = await buildContext('visuals', { after: ['alignment'], repair: true, risks: ['action', 'effects'] });
  assert.match(visuals.text, /反馈时间与实际动作区间/);
  assert.match(visuals.text, /剧情中的起因.*旁白追述.*离画/);
  assert.match((await buildRole('cut-review')).text, /入画.*旋转.*离画/);
  const repair = await buildRole('cut-review', { repair: true });
  assert.equal(repair.text.match(/反馈时码.*回看起势/g)?.length, 1);
  assert.match(visuals.text, /白气早于张口.*底图.*复用处/);
  assert.match(visuals.text, /逐层展开.*第一层、中间态和完全展开/);
  assert.match(visuals.text, /碰撞前后.*旋转.*第二条路线/);
  assert.match((await buildContext('review', { after: ['render'] })).text, /入画前.*离画后.*静音.*原速带声/);
});

test('57-B distinguishes Foley binding coverage from audition coverage in stage and role handoffs', async () => {
  const sound = await buildContext('sound', { after: ['voice'] });
  assert.match(sound.text, /unboundFoley.*本轮/);
  assert.match(sound.text, /最终 AAC/);
  assert.match(sound.text, /动作轨.*混音.*撞击次数/);
  assert.match(sound.text, /实听、沿用和待听.*单声道.*立体声/);
  assert.match((await buildRole('sound')).text, /unboundFoley.*事件编号/);
  assert.match((await buildContext('render', { after: ['sound'] })).text, /foleyChecks.*unboundFoley.*漏绑/);
});

test('59-A checks the current outfit, architecture, repeated beats and single-panel resolution before review', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /最近一次换装.*武器.*建筑结构.*受损/);
  assert.match(plan.text, /单幅原图.*试裁.*最大推近处.*按播放尺寸辨眼睑和手指/);
  assert.match(plan.text, /同一人连续发力.*每次发力落在哪一拍/);
  const boards = await buildContext('storyboard', { after: ['plan'] });
  assert.match(boards.text, /按原文数清每次发力/);
  assert.match(boards.text, /共用提示.*受影响镜头/);
  assert.match(boards.text, /position.*before.*主镜前.*after/);
  assert.match(boards.text, /screen-camera-crops\.ts --storyboard.*单幅 PNG.*PDF/);
  const detail = await buildRole('boards', { risks: ['references', 'highlight', 'image-quality'] });
  assert.match(detail.text, /共用提示.*改源头/);
  assert.match(detail.text, /referenced_image_paths/);
  assert.match(detail.text, /同一次动作换机位重放/);
  assert.match(detail.text, /maxZoom.*--zoom.*nativeCrop.*needsUpscale/);
  assert.match((await buildRole('continuity')).text, /鞋袜和武器数量.*共用提示/);
});

test('59-A separates action geometry from optical effects and follows both through final review', async () => {
  const base = await buildContext('visuals', { after: ['storyboard', 'alignment'] });
  assert.match(base.text, /底图与变化.*门框和铰链/);
  assert.match(base.text, /视线.*眼眶/);
  assert.match(base.text, /近浪和远烟.*遮住手脸/);
  assert.match(base.text, /星点.*可见.*底图残光/);
  const action = await buildRole('motion', { risks: ['action'] });
  assert.match(action.text, /门扇数量.*门框.*铰链.*把手/);
  assert.match(action.text, /面具.*瞳孔.*全幅/);
  const fx = await buildContext('visuals', { after: ['visuals'], risks: ['effects'] });
  assert.match(fx.text, /街面.*断口.*土层.*屋檐/);
  assert.match(fx.text, /黑潮与黑手.*浪头.*远烟.*掌腕/);
  assert.match(fx.text, /星光.*星点.*亮度/);
  assert.match(fx.text, /侧脸和背影.*发梢/);
  const review = await buildContext('review', { after: ['render'] });
  assert.match(review.text, /换姿.*瞳孔.*眼火.*门轴/);
  assert.match(review.text, /接触前一帧.*遮住手脸/);
});

test('59-A keeps actual audio, publication rights and mail-variant checks at the correct stages', async () => {
  assert.match((await buildContext('voice')).text, /识别副本.*回听原音.*补录/);
  assert.match((await buildContext('sound', { after: ['voice'] })).text, /局部增益.*剧情要求静默.*恢复/);
  assert.match((await buildContext('covers')).text, /256 px.*分隔线.*手指/);
  const pack = await buildContext('package', { after: ['covers'] });
  assert.match(pack.text, /heldCuts.*firstChangeFrame.*跨镜字幕/);
  assert.match(pack.text, /扉页.*约定/);
  assert.match(pack.text, /混音署名.*公开投稿与商用.*缺依据标待核/);
  assert.equal(pack.text.match(/改动页和下一页/g)?.length, 1);
  const mail = await buildContext('delivery', { channel: 'gmail', after: ['package'] });
  assert.match(mail.text, /邮件版.*目录跳转/);
  assert.match(mail.text, /接口超时或报错.*已发送.*收件箱.*SHA-256/);
  assert.doesNotMatch((await buildContext('delivery', { channel: 'wormhole' })).text, /邮件版.*目录跳转/);
});

test('standalone illustration guidance stays separate from Bilibili cover production', async () => {
  const standalone = cli('--risk', 'illustration');
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.match(standalone.stdout, /逐步确认.*等回复.*自行分步检查/);
  assert.match(standalone.stdout, /同一构图.*重心、支点/);
  assert.match(standalone.stdout, /同镜脸部.*眉眼/);
  assert.match(standalone.stdout, /原图尺寸.*放大方式和导出尺寸/);
  assert.doesNotMatch(standalone.stdout, /B站发布文案|原著解说|封面|两种画幅/);
  const covers = await buildContext('covers', { risks: ['illustration', 'illustration'], repair: true });
  assert.equal(covers.sections.filter(s => s.topic === '宣传海报与分镜插画').length, 1);
  assert.match(covers.text, /认可构图、选用插画、评价成品封面分别记录/);
  assert.match(covers.text, /两种比例的封面/);
  assert.doesNotMatch((await buildContext('covers')).text, /^## 宣传海报与分镜插画$/m);
});

test('reusing a selected image, packaging new covers and retransmitting an old ZIP have distinct instructions', async () => {
  const covers = await buildContext('covers', { repair: true });
  assert.match(covers.text, /只要求换成封面.*保留人物和动作/);
  assert.doesNotMatch(covers.text, /^## 宣传海报与分镜插画$/m);
  const packet = await buildContext('package');
  assert.match(packet.text, /封面节号.*右上角.*保留完整后缀/);
  assert.match(packet.text, /核实两版封面和文案的节号/);
  const incremental = await buildContext('package', { after: ['covers'] });
  assert.doesNotMatch(incremental.text, /\| 封面节号 \|/);
  assert.match(incremental.text, /重传旧包时不换入后来单发的封面/);
});

test('timing guidance distinguishes independent triggers from later landings under one trigger', async () => {
  const options = { risks: ['action'] };
  for (const result of [await buildContext('alignment', options), await buildRole('timing', options), await buildLesson('action')]) {
    assert.equal(result.text.match(/\bfollowThrough\b/g)?.length, 1);
    assert.match(result.text, /独立动作按触发词分行/);
    assert.match(result.text, /同一触发词.*落点.*followThrough/);
    assert.doesNotMatch(result.text, /每次接触记一行|拟音对准到位帧/);
  }
});

test('58-B ties replay beats and reused art to planning, revision and the continuity handoff', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /回忆按事件.*起势、命中和结果/);
  assert.match(plan.text, /visualDesign\.settingsRevision/);
  const board = await buildContext('storyboard', { after: ['plan'], repair: true, risks: ['continuity'] });
  assert.match(board.text, /本版校对.*compareVisible.*无需上版/);
  assert.match(board.text, /出图后.*--previous/);
  assert.match(board.text, /--previous.*settingsRevision.*reusedArtReview/);
  assert.match(board.text, /reusedArtReview\.matches.*previousIds.*unverified/);
  assert.match((await buildRole('continuity')).text, /前节对应镜号.*reusedArtReview/);
});

test('59-B keeps the bargain, change of address and previous prop close-up at their handoffs', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /双方原话.*前节.*各自答应.*两个称呼/);
  assert.match(plan.text, /此前采用的清晰特写.*当前状态.*同一状态共用参考/);
  assert.match(plan.text, /第 59-B 节龙牙.*第 58-B 节.*本色与血迹/);
  const board = await buildContext('storyboard', { after: ['plan'] });
  assert.match(board.text, /谁猜.*改称呼.*原著时点/);
  assert.match(board.text, /对话.*谈条件.*对方要什么/);
  assert.match((await buildRole('dialogue')).text, /双方各自的要求和答复.*原著时点.*两个称呼/);
  assert.match((await buildRole('continuity')).text, /此前采用的清晰特写.*本色.*挂法/);
});

test('59-B includes resting poses and the full gesture in short and incremental reviews', async () => {
  for (const risk of ['hands', 'action']) {
    const hands = await buildRole('hands-props', { risks: [risk] });
    assert.match(hands.text, /拍肩.*悬空.*第 59-B 节.*起手前的垂袖.*背身.*肩胸.*掌背和拇指.*收势/);
  }
  const visual = await buildContext('visuals', { after: ['plan', 'storyboard', 'alignment'] });
  assert.match(visual.text, /辫子和指缝.*原背景的人脸.*树枝/);
  assert.match(visual.text, /起手前.*遮挡变化.*动作最大处.*收势.*被挡的手掌/);
  assert.match(visual.text, /按原著.*听声.*认出身份.*前一句.*眼神和嘴形/);
  assert.match(visual.text, /全图、前后台词.*连续局部.*固定背景/);
  assert.match((await buildRole('motion')).text, /肩胸朝向.*收力/);
  const review = await buildContext('review', { after: ['visuals+repair', 'render'], risks: ['frames'] });
  assert.match(review.text, /手势检查.*全景.*表情/);
  assert.match(review.text, /crop\.context.*before.*after.*不跨空档插值.*相邻帧差/);
  const reviewer = await buildRole('cut-review', { repair: true });
  assert.match(reviewer.text, /crop\.context/);
  assert.match(reviewer.text, /反馈帧.*动作前后.*全身动作是否自然.*局部是否完整/);
  assert.match(reviewer.text, /关运镜和光效.*背景地标/);
});

test('59-B distinguishes transcription errors and quiet sounds masked by narration', async () => {
  const voice = await buildContext('voice');
  assert.match(voice.text, /读音相近.*声调/);
  assert.match(voice.text, /429.*保留同版成功段.*原线路续录缺段/);
  assert.match((await buildContext('alignment', { after: ['voice'] })).text, /转写漏的音节只补词位/);
  assert.match((await buildContext('sound')).text, /重响后的轻声.*单独调这一声/);
  assert.match((await buildRole('sound')).text, /轻响和重响.*旁白复听/);
});

test('58-B checks occlusion by viewpoint and the return cut before a change of grip', async () => {
  const board = await buildContext('storyboard', { after: ['plan'] });
  assert.match(board.text, /compareVisible/);
  assert.match(board.text, /衣褶.*指节.*拇指/);
  const hands = await buildRole('hands-props', { risks: ['action'] });
  assert.match(hands.text, /跨镜.*掌心朝向、可见指节、遮挡物.*衣褶受力点/);
  assert.match(hands.text, /合成.*试渲后.*旧接触末帧和新接触首帧/);
  assert.match(hands.text, /只在该角度.*拇指.*重新判断/);
  assert.match(hands.text, /两侧肩膀.*两侧拇指/);
  const review = await buildContext('review', { after: ['render'] });
  assert.match(review.text, /切回.*原抓点.*换握时机/);
  assert.match((await buildContext('covers')).text, /多种手势.*指定动作.*具体帧/);
  assert.match((await buildRole('cover')).text, /改握.*动作.*具体帧/);
});

test('60 checks the purpose of repeated lines, visible reactions and the same prop across poses', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /重复台词逐次核缘由.*先谢救命.*再谢安慰/);
  assert.match(plan.text, /耳根、角与发束.*播放尺寸/);
  assert.match(plan.text, /近处断面、远山和天光.*转场/);
  const boards = await buildContext('storyboard', { after: ['plan'], risks: ['props'] });
  const readAloud = section(boards.text, '分镜', false);
  assert.match(readAloud, /遮图.*请求和应答.*代价.*缘由/);
  assert.doesNotMatch(readAloud, /眼神|嘴角/);
  const artwork = section(boards.text, '连看同组无字原画');
  assert.match(artwork, /重复台词.*眼神和嘴角/);
  assert.match(artwork, /帝国初期.*左手伤未愈.*软绷带/);
  assert.match(boards.text, /第 3 节昴的短刀和盘鞭[\s\S]*本段腰间/);
  assert.match(plan.text, /再谢安慰。分镜 V3 .*抬眼/);
  assert.doesNotMatch((await buildRole('boards')).text, /听懂安慰|保留尚未退去的悲伤/);
  assert.match(boards.text, /背刀.*侧身、弯腰.*窄边.*弓把/);
  assert.match((await buildRole('dialogue')).text, /请求和代价.*听者怎样回应/);
  assert.match((await buildRole('hands-props', { risks: ['hands'] })).text, /握弓.*遮眼.*掌心/);
  assert.match((await buildContext('visuals', { repair: true })).text, /播放尺寸.*近景.*全景/);
});

test('60 routes cadence, dialogue timing and effect cutoffs through incremental production and review', async () => {
  const visuals = await buildContext('visuals', { after: ['storyboard'], risks: ['motion', 'effects'] });
  assert.match(visuals.text, /crop\.cadence.*固定裁框/);
  assert.match(visuals.text, /焰根跟住瞳孔.*火尾随风/);
  assert.match(visuals.text, /爆心.*气浪推尘.*碎片飞散/);
  const sound = await buildContext('sound', { after: ['voice', 'visuals'] });
  assert.match(sound.text, /stopBeforeVisualId.*last.*环境声/);
  assert.match((await buildContext('render', { after: ['sound'] })).text, /foleyChecks\[\]\.stop/);
  const review = await buildContext('review', { after: ['visuals', 'render'], risks: ['frames', 'seams'] });
  assert.match(review.text, /答话镜头.*提问者开口/);
  assert.match(review.text, /crop\.cadence.*奇偶帧/);
  assert.match(review.text, /随切镜结束.*底声/);
  assert.match((await buildRole('sound')).text, /stopBeforeVisualId/);
  assert.match((await buildRole('cut-review')).text, /crop\.cadence/);
});

test('60 separates the title gesture, selected cover pair and original attachment from failed-send notices', async () => {
  assert.match((await buildContext('covers')).text, /哪个字的哪一笔.*握腕/);
  assert.match((await buildRole('cover-review')).text, /单看题字辨动作.*缩图/);
  assert.match((await buildContext('package', { after: ['covers'] })).text, /选定稿和包内封面的哈希/);
  const gmail = await buildContext('delivery', { channel: 'gmail', after: ['package'] });
  assert.match(gmail.text, /未发送通知.*原邮件.*收件箱.*SHA-256/);
  assert.match((await buildContext('visuals')).text, /短时限流.*credit_balance_exhausted.*切换渠道/);
});

test('58-B separates purposeful movement, layer trajectory and fixed-window change measurements', async () => {
  const visuals = await buildContext('visuals', { risks: ['effects'], after: ['storyboard'] });
  assert.match(visuals.text, /草根贴地.*发根.*落地道具/);
  assert.match(visuals.text, /关运镜.*谁回应.*有意静止/);
  assert.match(visuals.text, /入射点、出射方向和下一层受击点.*偏转.*最终交点/);
  assert.match((await buildRole('motion')).text, /回摆.*补景.*出射方向/);
  const review = await buildContext('review', { risks: ['frames'], after: ['render'] });
  assert.match(review.text, /crop\.deltaThreshold.*ranges\[\].delta.pairs.*只用于定位/);
  assert.match(review.text, /峰值前后.*旧版异常位置.*整次回摆/);
  assert.match((await buildRole('cut-review')).text, /固定裁框.*deltaThreshold.*旧版问题帧/);
});

test('58-B keeps terminology, noise and voice licensing checks available at their actual handoffs', async () => {
  assert.match((await buildContext('plan')).text, /术语.*前文.*云龙.*两种可能/);
  assert.match((await buildRole('dialogue')).text, /首听.*术语.*角色的猜测/);
  assert.match((await buildContext('sound', { after: ['voice'] })).text, /重击尾音.*环境声和拟音.*单听配乐[\s\S]*分轨与成片听审[\s\S]*复听同一时窗.*最终 AAC/);
  assert.match((await buildContext('review', { after: ['render'] })).text, /尾段静音只说明该段/);
  assert.match((await buildContext('voice')).text, /实际合成渠道和套餐.*许可依据/);
  assert.match((await buildContext('package', { after: ['covers'] })).text, /旁白.*实际合成渠道和套餐.*许可范围.*待核.*商用授权/);
  assert.match((await buildRole('release')).text, /旁白.*许可范围/);
});

test('previews, final recording and retransmission stay within their respective approval scopes', async () => {
  const voice = await buildContext('voice', { after: ['storyboard'] });
  assert.match(voice.text, /正式录音前.*获批完整稿.*说话人.*用户要求试听时才.*短样交付/);
  assert.match(voice.text, /冻结前.*原音和制作副本.*哈希/);
  const delivery = await buildContext('delivery', { after: ['package'], channel: 'gmail' });
  assert.match(delivery.text, /新包超限.*无损优化或重导.*指定原件重传.*保留原包.*另存新版.*重新验包.*哈希/);
  for (const channel of ['gmail', 'wormhole']) {
    const { text } = await buildContext('delivery', { channel, after: ['package'] });
    assert.match(text, /重传或追加渠道.*指定版.*当前采用指针/);
    assert.match(text, /重传旧版不覆盖现行末镜/);
  }
});

test('57-A hearing checks distinguish steady ambience, repeated layers and an impact sequence', async () => {
  const sound = await buildContext('sound', { after: ['voice'], repair: true });
  assert.match(sound.text, /--layers.*--aliases/);
  assert.match(sound.text, /missingDetails.*layerCounts.*主撞击.*碎片/);
  assert.match(sound.text, /--ambience.*淡入淡出.*环境声和拟音/);
  assert.match((await buildRole('sound')).text, /--layers.*--aliases.*--ambience.*主撞击/);
  assert.match((await buildLesson('sound')).text, /木屐触墙.*梁断瓦落.*巨臂反折/);
  assert.match((await buildContext('review', { after: ['render'] })).text, /对白空隙.*片尾.*重复刮擦/);
});

test('a single-file handoff and a resend of a specific ZIP keep their original scope', async () => {
  const single = await buildRole('release', { repair: true });
  assert.match(single.text, /单发只核授权范围.*跳过整包检查/);
  assert.match(single.text, /单项交付保留旧包指针/);
  const gmail = await buildContext('delivery', { channel: 'gmail', repair: true, after: ['package'] });
  assert.match(gmail.text, /单发只核约定附件.*首次交付或换版取本轮已验清单.*旧版重寄取指定版记录/);
  assert.match(gmail.text, /原件重寄.*原验收记录.*--strict-bilibili.*指定哈希/);
  assert.match(gmail.text, /整包改动后.*重新验包/);
  assert.match(gmail.text, /分镜送审只记待审和回执.*用户确认后更新采用版/);
  assert.match(gmail.text, /校验失败.*指定版重传.*核实原件/);
  assert.match(gmail.text, /超限.*指定原件重传.*保留原包.*获准更新.*另存新版/);
  assert.doesNotMatch(gmail.text, /^## 打包$/m);
});

test('56-A keeps the full materials handoff and the explicit single-item exception through Gmail attachment checks', async () => {
  const covers = await buildContext('covers');
  assert.match(covers.text, /遮住简介.*候选标题/);
  assert.match(covers.text, /成片和封面均通过验收后进入 `package`/);
  assert.doesNotMatch((await buildContext('package')).text, /遮住简介|候选标题/);
  const delivery = await buildContext('delivery', { after: ['package'], channel: 'gmail' });
  assert.equal((delivery.text.match(/消息和线程 ID/g) ?? []).length, 1);
  assert.match(delivery.text, /只获单项授权就只交该项.*未获外发授权只在本地准备/);
  assert.match(delivery.text, /从本期采用记录取 ZIP 哈希.*--strict-bilibili --expected-sha256.*双图 ZIP 和旧封面回执/);
  assert.match(delivery.text, /已有接受回执就复用[\s\S]*核待发附件/);
  assert.match((await buildContext('delivery', { repair: true })).text, /单项交付保留旧包指针/);
  assert.match((await buildContext('package')).text, /包内版本与采用的成片、封面一致/);
  assert.match((await buildRole('release')).text, /--expected-sha256/);
});

const cliScript = fileURLToPath(new URL('./read-stage.ts', import.meta.url));
const cli = (...args: string[]) => spawnSync(process.execPath, ['--import', 'tsx', cliScript, ...args], { encoding: 'utf8' });

test('CLI statistics distinguish roles, lessons and stages sharing the same name', async () => {
  const help = cli('--help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /--role ROLE \[--risk TOPIC\]\.\.\. \[--repair\] \[--stats\]/);
  assert.match(help.stdout, /^Roles: .*hands-props.*cover-review.*release$/m);

  const role = cli('--role', 'sound');
  assert.equal(role.status, 0, role.stderr);
  const expected = await buildRole('sound');
  assert.equal(role.stdout.trimEnd(), expected.text);

  const stats = cli('--role', 'sound', '--stats');
  assert.equal(stats.status, 0, stats.stderr);
  assert.deepEqual(JSON.parse(stats.stdout), { role: 'sound', bytes: expected.bytes, sections: expected.sections });

  for (const args of [['sound', '--stats'], ['--lesson', 'sound', '--stats']]) {
    const result = cli(...args);
    assert.equal(result.status, 0, result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(output.stage, 'sound');
    assert.equal(output.lesson, args[0] === '--lesson' ? 'sound' : undefined);
    assert.ok(!output.sections.some(({ file }: { file: string }) => file === 'agent-work.md'));
  }
});

test('the role CLI accepts --risk and --repair while rejecting unknown roles and incompatible flags', () => {
  const withRisk = cli('--role', 'source', '--risk', 'scene', '--repair');
  assert.equal(withRisk.status, 0, withRisk.stderr);
  assert.match(withRisk.stdout, /按需场景构建/);
  assert.match(withRisk.stdout, /变更影响/);

  const invalid = [
    { args: ['--role'], error: /Use --role ROLE/ },
    { args: ['--role', 'unknown', '--stats'], error: /Unknown role: unknown/ },
    { args: ['--role', 'source', '--after', 'plan'], error: /Use --role ROLE/ },
    { args: ['--role', 'source', '--lesson', 'sound'], error: /Use --role ROLE/ },
  ];
  for (const { args, error } of invalid) {
    const result = cli(...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, error);
  }
});

test('storyboard review and revisions keep the Wormhole handoff after planning', async () => {
  for (const options of [{}, { after: ['plan'] }, { after: ['plan'], repair: true }]) {
    const { text } = await buildContext('storyboard', options);
    assert.match(text, /初审和重审.*Wormhole.*匿名下载.*SHA-256.*版本号.*完整取件链接.*用户明确确认后再冻结/);
    assert.match(text, /初审发完整稿.*重审按用户要求可只发修订页.*原批准版.*受影响镜号/);
  }
  const upload = await buildContext('delivery', { channel: 'wormhole' });
  assert.match(upload.text, /分镜送审 \| .*取当前待审版/);
});

test('Wormhole recovery steps load once on demand and stay out of routine delivery', async () => {
  const upload = await buildContext('delivery', { channel: 'wormhole' });
  assert.match(upload.text, /上传完成.*直传.*发送端在线/);
  assert.match(upload.text, /匿名浏览器会话.*SHA-256.*--risk transfer/);
  assert.doesNotMatch(upload.text, /Content-Length|route\.fulfill/);
  const standalone = cli('--risk', 'transfer');
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.match(standalone.stdout, /取件失败时[\s\S]*Content-Length/);
  assert.doesNotMatch(standalone.stdout, /^## (上传与核验|完成交付|仅素材邮件)$/m);
  const recovery = await buildContext('delivery', { channel: 'wormhole', after: ['package'], risks: ['transfer', 'transfer'] });
  assert.equal(recovery.sections.filter(s => s.topic === '取件失败时').length, 1);
  assert.match(recovery.text, /查加密和上传进度/);
  assert.match(recovery.text, /Content-Length.*实际字节数/);
  assert.doesNotMatch((await buildContext('delivery', { channel: 'gmail' })).text, /--risk transfer|Content-Length/);
});

test('delivery can read one channel plus common completion rules while the default stays broad', async () => {
  const base = await buildContext('delivery');
  assert.deepEqual(base.sections.map(section => section.topic), [
    '本阶段规格', '交付范围与取件', '短样交付', '上传与核验', '仅素材邮件', '完成交付',
  ]);
  assert.match(base.text, /^### B站公开稿件检索复查$/m);
  for (const [channel, procedure] of [['wormhole', '上传与核验'], ['gmail', '仅素材邮件']]) {
    const result = await buildContext('delivery', { channel });
    assert.ok(result.bytes < base.bytes, channel);
    assert.deepEqual(result.sections.map(section => section.topic), ['本阶段规格', '交付范围与取件', procedure, '完成交付']);
    assert.match(result.text, new RegExp(`^# 当前阶段：delivery / ${channel}\\n`));
    assert.match(result.text, /current-video\.json.*current-materials\.json/);
    assert.doesNotMatch(result.text, /\| (?:封面|B站文案) \|/);
    assert.doesNotMatch(result.text, /^### (页面更新|B站公开稿件检索复查)$/m);
  }
  const stats = cli('delivery', '--channel', 'gmail', '--after', 'package', '--stats');
  assert.equal(stats.status, 0, stats.stderr);
  const expected = await buildContext('delivery', { channel: 'gmail', after: ['package'] });
  assert.deepEqual(JSON.parse(stats.stdout), {
    stage: 'delivery', channel: 'gmail', bytes: expected.bytes, sections: expected.sections, skipped: expected.skipped,
  });
  assert.deepEqual(expected.sections.map(section => section.topic), ['仅素材邮件', '完成交付']);
});
test('a preview handoff cannot count as adoption when the channel is read by itself or after packaging', async () => {
  const packet = await buildContext('package');
  assert.match(packet.text, /单发双图 ZIP 时，只有采用版才更新封面指针/);
  assert.match(packet.text, /--strict-bilibili.*恰有一行.*标题前缀/);
  assert.match(packet.text, /对照最终成片核实.*节号.*多余标题/);
  for (const channel of ['wormhole', 'gmail']) {
    for (const after of [[], ['package'], ['delivery']]) {
      const { text } = await buildContext('delivery', { channel, after });
      assert.match(text, /封面候选和试听只记版本、范围与回执，保留采用指针/);
      assert.doesNotMatch(text, /成片和素材取验收通过的采用版/);
    }
  }
});

test('an explicit channel survives --after delivery when the previous read covered only the other channel', async () => {
  for (const [channel, procedure] of [['gmail', '仅素材邮件'], ['wormhole', '上传与核验']]) {
    const selected = await buildContext('delivery', { channel, after: ['delivery'] });
    assert.deepEqual(selected.sections.map(s => s.topic), [procedure, '完成交付']);
    const next = await buildContext('delivery', { channel, after: ['package', 'delivery'] });
    assert.deepEqual(next.sections.map(s => s.topic), [procedure, '完成交付']);
    assert.doesNotMatch(next.text, /^### 页面更新$/m);
    if (channel === 'gmail') assert.match(next.text, /只发指定文件时/);
    else assert.match(next.text, /匿名浏览器会话/);
  }
});

test('reading one channel never hides the next channel or its evidence requirements', async () => {
  const gmail = await buildContext('delivery', { channel: 'gmail', after: ['delivery'] });
  assert.deepEqual(gmail.sections.map(s => s.topic), ['仅素材邮件', '完成交付']);
  assert.match(gmail.text, /已授权收件人.*同一收件人、授权范围和 ZIP 哈希.*重寄.*单发沿用相同条件.*附件哈希/);
  assert.match(gmail.text, /仅封面时.*只附约定文件/);
  assert.match(gmail.text, /接口接受、已发送读回和收件箱确认/);
  assert.match(gmail.text, /接受回执可防重复发送.*收件端证据才能证明已收到/);
  assert.doesNotMatch(gmail.text, /凭接受回执记已发送/);
  const wormhole = await buildContext('delivery', { channel: 'wormhole', after: ['delivery'] });
  assert.deepEqual(wormhole.sections.map(s => s.topic), ['上传与核验', '完成交付']);
  assert.match(wormhole.text, /匿名浏览器会话.*解密整份文件.*SHA-256/);
  assert.doesNotMatch(wormhole.text, /已发送读回|收件箱确认/);
  const full = await buildContext('delivery', { after: ['delivery'] });
  assert.match(full.text, /^## 仅素材邮件$/m);
  assert.match(full.text, /^## 上传与核验$/m);
  assert.match(full.text, /^### B站公开稿件检索复查$/m);
  assert.equal(full.skipped.includes('delivery-and-publishing.md#交付范围与取件'), true);
});

test('the documented title repair visits each topic once and keeps newly needed audio checks', async () => {
  const first = await buildContext('visuals', { repair: true, risks: ['titles'] });
  for (const repair of [false, true]) {
    const render = await buildContext('render', { repair, after: ['visuals+repair'] });
    const review = await buildContext('review', {
      repair, after: ['visuals+repair', repair ? 'render+repair' : 'render'],
    });
    const docs = [first, render, review].flatMap(r => r.sections)
      .filter(s => s.file !== 'production-defaults.md').map(s => s.topic);
    assert.equal(new Set(docs).size, docs.length);
    assert.equal(docs.includes('画面返修'), true);
    assert.equal(docs.includes('声音与时序返修'), repair);
    assert.deepEqual(review.sections.map(s => s.topic), ['交片前连看']);
  }
  // Old syntax does not prove which stage was read in repair mode.
  const mixed = await buildContext('render', { repair: true, after: ['visuals', 'repair'] });
  assert.match(mixed.text, /^## 画面返修$/m);
  assert.doesNotMatch(mixed.text, /^## 变更影响$/m);
  const added = await buildContext('voice', { repair: true, after: ['sound+repair'] });
  assert.match(added.text, /^## 有限语音返修$/m);
  assert.doesNotMatch(added.text, /每组最多两次额外合成|^## 声音与时序返修$/m);
  await assert.rejects(buildContext('review', { after: ['missing+repair'] }), /Unknown previous stage/);
  const switched = cli('delivery', '--channel', 'gmail', '--repair', '--after', 'delivery+repair');
  assert.equal(switched.status, 0, switched.stderr);
  assert.match(switched.stdout, /^## 仅素材邮件$/m);
  assert.match(switched.stdout, /^## 完成交付$/m);
  assert.doesNotMatch(switched.stdout, /^## 发布与重传$/m);
});

test('combined guidance distinguishes camera models, measured results and timing-only checks', async () => {
  const { text } = await buildContext('visuals', { risks: ['motion', 'image-quality', 'action', 'effects'] });
  assert.match(text, /单图起止运镜.*`zoom` 做 smoothstep/);
  assert.match(text, /整幅 PNG.*`1\/zoom` 做 smoothstep/);
  assert.match(text, /多关键帧或分层合成用各自的正式相机/);
  assert.match(text, /无渐显要求时.*切近景/);
  assert.match(text, /同时间线的恒定帧率视频.*低变化段/);
  assert.match(text, /同图内变化.*firstFrame.*basis.*逐渐显形要看完整过程.*可用 .*progress/);
  assert.match((await buildContext('alignment')).text, /共用一张.*动作表.*导出.*只取支持的字段/);
  assert.match((await buildContext('voice')).text, /check-re0-intro\.ts.*--plan voice-plan\.json.*--direction/);
  assert.match((await buildRole('motion')).text, /逐渐显形.*#连续动作与人物轮廓/);
});

test('repair guidance is skipped only when read, with fresh role and voice constraints preserved', async () => {
  const first = await buildContext('visuals', { repair: true, risks: ['titles'] });
  const next = await buildContext('render', { after: ['visuals', 'repair'], repair: true });
  const last = await buildContext('review', { after: ['visuals', 'render', 'repair'] });
  const topics = [first, next, last].flatMap(r => r.sections.map(s => s.topic));
  for (const topic of ['变更影响', '证据复用与交接', '片头片尾图层核对', '渲染前核对', '成片终检']) {
    assert.equal(topics.filter(t => t === topic).length, 1, topic);
  }
  assert.deepEqual(last.sections.map(s => s.topic), ['交片前连看']);
  const reread = await buildContext('review', { after: ['review'] });
  assert.match(reread.text, /阅读记录不代表验收通过/);
  const voice = await buildContext('voice', { after: ['visuals', 'repair'], repair: true });
  assert.match(voice.text, /^## 有限语音返修$/m);
  assert.match(voice.text, /^## 声音与时序返修$/m);
  assert.doesNotMatch(voice.text, /^## 变更影响$/m);
  const sound = await buildContext('sound', { after: ['visuals'], repair: true });
  for (const result of [sound, voice, await buildContext('voice', { repair: true }),
    await buildRole('sound', { repair: true }), await buildLesson('pronunciation')]) {
    assert.equal(result.text.match(/每组最多两次额外合成/g)?.length, 1);
    assert.match(result.text, /到上限停止自动付费重试.*execution\.md#有限语音返修/);
    assert.doesNotMatch(result.text, /\bvoice --repair\b/);
    assert.equal(result.text.match(/改写不重置次数/g)?.length, 1);
    assert.equal(result.text.match(/实质改词/g)?.length, 1);
    assert.match(result.text, /实质改词先重审/);
    assert.doesNotMatch(result.text, /上述上限/);
  }
  const channel = cli('delivery', '--channel', 'gmail', '--after', 'delivery,repair');
  assert.equal(channel.status, 0, channel.stderr);
  assert.match(channel.stdout, /^## 仅素材邮件$/m);
});

test('the CLI permits delivery channel selection only on the delivery stage', () => {
  const help = cli('--help');
  assert.equal(help.status, 0, help.stderr);
  assert.match(help.stdout, /delivery --channel wormhole\|gmail.*--repair/);
  assert.match(help.stdout, /\.agents\/skills\/re0-arc7-comic-video\/scripts\/read-stage\.ts/);
  for (const [args, error] of [
    [['storyboard', '--after', ','], /Empty stage in --after/],
    [['storyboard', '--after', 'plan,,voice'], /Empty stage in --after/],
    [['delivery', '--channel'], /Invalid argument: --channel/],
    [['delivery', '--channel', 'toString'], /Unknown delivery channel: toString/],
    [['delivery', '--channel', 'gmail', '--channel', 'wormhole'], /Invalid argument: --channel/],
    [['voice', '--channel', 'gmail'], /--channel is only available for the delivery stage/],
    [['--role', 'release', '--channel', 'gmail'], /Use --role ROLE/],
    [['--lesson', 'sound', '--channel', 'gmail'], /Use --lesson TOPIC/],
  ] as const) {
    const result = cli(...args);
    assert.equal(result.status, 1, args.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, error);
  }
});

test('standalone risks load only selected guidance and deduplicate shared context', () => {
  const help = cli('--help');
  assert.match(help.stdout, /--risk TOPIC \[--risk TOPIC\]\.\.\. \[--stats\]/);
  const selection = ['--risk', 'props', '--risk', 'space', '--risk', 'props', '--risk', 'motion'];
  const output = cli(...selection);
  assert.equal(output.status, 0, output.stderr);
  assert.match(output.stdout, /^# 风险说明：props, space, motion/m);
  const stats = cli(...selection, '--stats');
  assert.equal(stats.status, 0, stats.stderr);
  const data = JSON.parse(stats.stdout);
  assert.equal(data.risk, 'props, space, motion');
  assert.match(help.stdout, /--risk action includes --risk hands and --risk face/);
  assert.match(help.stdout, /--risk continuity includes --risk cast/);
  const nested = cli('--risk', 'face', '--risk', 'hands', '--risk', 'action', '--stats');
  assert.equal(nested.status, 0, nested.stderr);
  const resolved = JSON.parse(nested.stdout);
  assert.equal(resolved.risk, 'action');
  assert.equal(resolved.sections.length, 1);
  assert.equal(data.bytes, Buffer.byteLength(output.stdout.trimEnd()));
  assert.deepEqual(data.sections.map(({ file, topic }: { file: string; topic: string }) => [file, topic]), [
    ['confirmed-cases.md', '版本与依据'], ['confirmed-cases.md', '刀、鞭与佩戴状态'],
    ['confirmed-cases.md', '家具背后与观察视线'], ['production-pipeline.md', '单镜运镜试渲'],
  ]);
  for (const args of [['--risk'], ['--risk', 'unknown'], ['--risk', 'motion', '--after', 'visuals'], ['--risk', 'motion', '--repair']]) {
    const invalid = cli(...args);
    assert.equal(invalid.status, 1, args.join(' '));
    assert.equal(invalid.stdout, '');
    assert.match(invalid.stderr, /Use --risk TOPIC|Unknown risk/);
  }
});

test('routes anti-stiffness dialogue, 2D hand chirality, 3-beat highlights and S/A/B motion budgets to working stages and roles', async () => {
  const plan = await buildContext('plan');
  assert.match(plan.text, /不复述画面已见的站位.*书面翻译腔.*梗概拼盘/);
  assert.match(plan.text, /visualDesign\.highlights.*蓄势镜.*破局极点镜.*48 字/);

  const highlightDetail = await buildContext('plan', { risks: ['highlight'] });
  assert.match(highlightDetail.text, /蓄势压迫 → 破局极点 → 余波反应.*景别跳反/);

  const board = await buildContext('storyboard', { after: ['plan'] });
  assert.match(board.text, /read-narration\.ts 分镜\.json --lint/);
  assert.match(board.text, /掌心指腹还是手背指甲.*拇指朝向/);
  assert.match(board.text, /check-hand-poses\.ts --out-dir.*1:1 局部裁切/);
  assert.match(board.text, /check-storyboard-sources\.ts 分镜\.json --strict-craft/);

  const visuals = await buildContext('visuals', { after: ['storyboard', 'alignment'] });
  assert.match(visuals.text, /check-motion-budget\.ts.*S\/A\/B.*蜡像长镜/);
  assert.match((await buildContext('visuals')).text, /motion-budget\.json.*40%.*连续不超过 2 镜/);

  assert.match((await buildRole('dialogue')).text, /--lint.*四连句号流水账和翻译腔/);
  assert.match((await buildRole('hands-props', { risks: ['hands'] })).text, /check-hand-poses\.ts[\s\S]*左手必露掌心指腹、右手必露手背指甲/);
  assert.match((await buildRole('motion', { risks: ['effects'] })).text, /check-motion-budget\.ts[\s\S]*蓄势前摇→接触顿帧与闪光→碎屑受光余波/);
});
