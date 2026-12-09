'use strict';

const bank = JSON.parse(document.querySelector('#bank-data').textContent);
const main = document.querySelector('#main');
const versions = {full:'完整版', brief:'精简版', calc:'计算题题库'};
const typeLabels = {all:'全部', mix:'选择题混合', term:'名词填答', single:'单选题', multi:'多选题', short:'简答题', calc:'计算题'};
const nav = [
  ['home','⌂','复习首页'], ['chapters','▤','章节题库'], ['practice','▷','综合练习'], ['mock','▣','模拟卷'], ['wrong','↻','错题本']
];
const modes = [
  ['mix','跨章混合抽取单选和多选'], ['single','四选一，提交后显示解析'],
  ['multi','选出所有正确选项'], ['term','看释义，在句首填入名词'],
  ['short','先作答，再核对参考要点'], ['calc','含原题表格、公式和解题步骤']
];
const storageKey = 'banking-exam-review-2026.v1';
const byId = new Map(bank.questions.map(q => [q.id, q]));
const chapterById = new Map(bank.chapters.map(ch => [ch.id, ch]));
let canSave = true;
let saved = {version:'full', history:{}, sessions:{}, practiceSessions:{}, latestSessions:{}, onlyUnseen:false};

try {
  const stored = JSON.parse(localStorage.getItem(storageKey) || 'null');
  if (stored) saved = {...saved, ...stored};
} catch {
  canSave = false;
}
if (!['full','brief'].includes(saved.version)) saved.version = 'full';
saved.practiceSettings = {size:'10', scope:'all', chapters:[], ...saved.practiceSettings};
let view = 'home';
let quizKey = '';
let chapter = 0;
let chapterType = 'all';
let chapterSearch = '';
let practiceMessage = '';

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(saved));
  } catch {
    canSave = false;
    const warning = document.querySelector('#storage-warning');
    if (warning) warning.hidden = false;
  }
}

const h = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const normal = value => String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\u200b]+/g,'');
const label = q => q.type === 'term' ? '名词解释' : typeLabels[q.type];
const chapterName = number => chapterById.get(number).title;
const sessionsFor = (version=saved.version) => saved.practiceSessions[version] ??= {};
const currentSession = () => sessionsFor()[quizKey || saved.latestSessions[saved.version]];
const pending = (session=currentSession()) => Boolean(session && session.position < session.ids.length);
const pausedSessions = () => Object.entries(sessionsFor()).filter(([,s])=>pending(s)).sort(([,a],[,b])=>(b.updated || 0)-(a.updated || 0));
const pool = () => bank.questions.filter(q => q.type === 'calc' || Object.hasOwn(q.sources, saved.version));
const completed = q => Boolean(saved.history[q.id]);
const isWrong = q => saved.history[q.id]?.wrong === true;
const phase = q => BankReview.phase(saved.history[q.id]);
const isTyped = q => q.type === 'term' || q.type === 'short' || q.type === 'calc';
const matchedType = (q, mode) => mode === 'all' || (mode === 'mix' ? ['single','multi'].includes(q.type) : q.type === mode);
const button = (title, attrs, style='outline') => `<button type="button" class="btn ${style}" ${attrs}>${title}</button>`;
const badge = (title, style='') => `<span class="badge ${style}">${title}</span>`;

function migratePractice() {
  for (const [version,s] of Object.entries(saved.sessions ?? {})) {
    if (!s || !['full','brief'].includes(version) || !s.ids?.length) continue;
    if (Object.keys(sessionsFor(version)).length) continue;
    const chapterName = /^第 (\d+) 章 · (.+)$/.exec(s.name);
    const mode = modes.find(([key])=>typeLabels[key]===s.name)?.[0];
    const chapterMode = chapterName && Object.keys(typeLabels).find(key=>typeLabels[key]===chapterName[2]);
    const key = mode || (chapterMode && `chapter-${chapterName[1]}-${chapterMode}`) || (s.name === '错题重练' ? 'wrong' : 'previous');
    sessionsFor(version)[key] = s;
    saved.latestSessions[version] = key;
  }
}

migratePractice();

function pageHead(title, subtitle='') {
  return `<div class="page-head"><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>`;
}

function updateNav() {
  const active = ({chapter:'chapters',quiz:'practice',spot:'practice'})[view] ?? view;
  const count = pool().filter(isWrong).length;
  const buttons = nav.map(([key, icon, text]) => {
    const status = key === active ? ' aria-current="page"' : '';
    const counter = key === 'wrong' && count ? `<b>${count}</b>` : '';
    return `<button class="nav-btn" data-go="${key}"${status}><span class="nav-icon" aria-hidden="true">${icon}</span><span>${text}</span>${counter}</button>`;
  }).join('');
  for (const id of ['desktop-nav','mobile-nav']) document.querySelector('#'+id).innerHTML = buttons;
  const title = view === 'spot' ? '易错抽查' : nav.find(row => row[0] === active)?.[2];
  document.querySelector('#breadcrumb').textContent = active === 'home' ? '复习概览' : title;
  document.querySelector('#version').value = saved.version;
}

function show(content, {animate=true, top=true}={}) {
  updateNav();
  main.innerHTML = `<div id="storage-warning" class="storage-warning" role="status" ${canSave ? 'hidden' : ''}>此浏览器当前无法保存进度。可换用常规浏览窗口继续。</div><div ${animate ? 'class="page-enter"' : ''}>${content}</div>`;
  if (top) window.scrollTo(0,0);
}

function stat(title, number, suffix='题') {
  return `<article><span>${title}</span><strong>${number}</strong><small>${suffix}</small></article>`;
}

function modeTiles(eligible) {
  const size = saved.practiceSettings.size;
  return `<div class="tiles">${modes.map(([key,description]) => {
    const count = eligible.filter(q => matchedType(q, key)).length;
    const round = size === 'all' ? count : Math.min(count, Number(size));
    const roundLabel = count ? `本轮 ${round} 题 · ${count} 题可练` : '当前范围无题可练';
    return `<button class="tile" data-start="${key}" title="${description}" ${count ? '' : 'disabled'}>
      <strong>${typeLabels[key]}</strong><small>${roundLabel}</small><span class="arrow" aria-hidden="true">↗</span>
    </button>`;
  }).join('')}</div>`;
}

function chapterGrid(questions, chapters=bank.chapters) {
  return `<div class="chapter-grid">${chapters.map(ch => {
    const items = questions.filter(q => q.chapter === ch.id);
    const attended = items.filter(completed).length;
    return `<button class="course ${ch.id >= 2 && ch.id <= 5 ? 'featured' : ''}" data-chapter="${ch.id}">
      <span class="num">${String(ch.id).padStart(2,'0')}</span>
      <span><strong class="course-title">${h(ch.title)}</strong><small>已练 ${attended} / ${items.length} 题</small></span>
      <span class="arrow" aria-hidden="true">›</span>
    </button>`;
  }).join('')}</div>`;
}

function home() {
  const questions = pool();
  const seen = questions.filter(completed).length;
  const due = questions.filter(q=>phase(q)==='due').length;
  const latest = pausedSessions()[0];
  const mainAction = latest
    ? button('继续上次练习', `data-resume="${h(latest[0])}" data-action="resume"`, 'lime')
    : button('开始综合练习', 'data-go="practice"', 'lime');
  show(`
    <section class="hero"><div><h1>商业银行经营学</h1>
      <p>期末复习 · ${versions[saved.version]} · ${questions.length} 道题</p>
      <div class="hero-actions">${mainAction}${button('易错抽查', 'data-go="spot"', 'inverse')}${button('综合 20 题', 'data-action="draw-comprehensive" data-size="20"', 'inverse')}${button('模拟卷', 'data-go="mock"', 'inverse')}</div>
    </div></section>
    <section class="status" aria-label="我的复习进度">
      ${stat('已做题目', seen)}${stat('未做题目', questions.length - seen)}${stat('今日待复测', due)}
    </section>
    <section class="section">
      <div class="section-head"><div><h2>题型专项</h2></div>${button('只刷未做题 ›', 'data-action="unseen"', 'ghost')}</div>
      ${modeTiles(practicePool())}
    </section>
    <section class="section">
      <div class="section-head"><div><h2>重点章节</h2><p>课程说明中，第 2–5 章考试权重略高。</p></div>${button('全部 14 章 ›', 'data-go="chapters"', 'ghost')}</div>
      ${chapterGrid(questions, bank.chapters.filter(ch => ch.id >= 2 && ch.id <= 5))}
    </section>`);
}

function practicePool() {
  const {scope, chapters} = saved.practiceSettings;
  return pool().filter(q => {
    const inScope = scope === 'all' || (scope === 'focus' ? q.chapter >= 2 && q.chapter <= 5 : chapters.includes(q.chapter));
    return inScope && (!saved.onlyUnseen || !completed(q));
  });
}

function practice() {
  const {size, scope, chapters} = saved.practiceSettings;
  const paused = pausedSessions();
  const banner = paused.length ? `<section class="panel paused-panel"><div class="section-head"><h2>继续练习</h2></div><div class="paused-list">${paused.map(([key,s])=>`
    <div class="resume"><div><h3>${h(s.name)}</h3><small>第 ${s.position+1} / ${s.ids.length} 题</small></div>${button('继续', `data-resume="${h(key)}" aria-label="继续${h(s.name)}"`)}</div>`).join('')}</div></section>` : '';
  const chapterChoices = bank.chapters.map(ch=>`<label class="switch"><input name="practice-chapter" type="checkbox" value="${ch.id}" ${chapters.includes(ch.id) ? 'checked' : ''}>第 ${ch.id} 章　${h(ch.title)}</label>`).join('');
  show(`${pageHead('综合练习','每种题型的练习进度会分别保存。')}
    ${banner}
    <section class="panel comprehensive-panel">
      <div><h2>易错抽查</h2><p>选择题和名词填空可分开测或混合测，交卷后统一判分。</p></div>
      ${button('开始抽查', 'data-go="spot"', 'primary')}
    </section>
    <section class="panel comprehensive-panel">
      <div><h2>综合抽题</h2><p>每套覆盖 14 章和 5 种题型，第 2–5 章多抽。</p></div>
      <div class="review-actions">${button('抽 20 题', 'data-action="draw-comprehensive" data-size="20"', 'primary')}${button('抽 30 题', 'data-action="draw-comprehensive" data-size="30"')}</div>
    </section>
    <section class="panel">
      <div class="section-head"><h2>开始新一轮</h2></div>
      <div class="practice-settings">
        <label for="round-size">每轮题数<select id="round-size">
          <option value="10" ${size==='10'?'selected':''}>10 题</option><option value="20" ${size==='20'?'selected':''}>20 题</option><option value="all" ${size==='all'?'selected':''}>全部</option>
        </select></label>
        <label for="chapter-scope">章节范围<select id="chapter-scope">
          <option value="all" ${scope==='all'?'selected':''}>全部章节</option><option value="focus" ${scope==='focus'?'selected':''}>第 2–5 章</option><option value="custom" ${scope==='custom'?'selected':''}>自选章节</option>
        </select></label>
        <label class="switch"><input type="checkbox" id="unseen-flag" ${saved.onlyUnseen ? 'checked' : ''}>只刷未做题</label>
      </div>
      <fieldset class="practice-chapters" id="custom-chapters" ${scope==='custom'?'':'hidden'}><legend>选择章节</legend><div>${chapterChoices}</div></fieldset>
      <p class="quiz-message practice-message" id="practice-message" role="status"></p>
      <div id="practice-modes"></div>
    </section>`);
  refreshPracticeModes();
}

function refreshPracticeModes() {
  const eligible = practicePool();
  const helper = document.querySelector('#practice-message');
  helper.textContent = practiceMessage || (!eligible.length ? '当前范围内没有可练的题目，请调整筛选。' : '点选题型后开始抽题。该题型上一轮未完成时，可从上方继续。');
  document.querySelector('#practice-modes').innerHTML = modeTiles(eligible);
}

function chapters() {
  show(`${pageHead('章节题库','按 14 章查看题目和参考答案。绿色标记为第 2–5 章。')}${chapterGrid(pool())}`);
}

function sources(q) {
  return Object.entries(q.sources).map(([version,n]) => `${versions[version]}第 ${n} 题`).join(' · ');
}

function answerContents(q) {
  if (q.type === 'calc') {
    return `<div class="calc">${q.answerHtml}</div>${q.note ? `<p class="note">${h(q.note)}</p>` : ''}`;
  }
  if (q.type === 'short') {
    const points = q.points.length ? `<ul>${q.points.map(p=>`<li>${h(p)}</li>`).join('')}</ul>` : '';
    return `${points}<details class="more"><summary>查看题库原答案</summary><div class="prose">${h(q.answer)}</div></details>`;
  }
  if (q.type === 'term') return `<p><strong>${h(q.answer)}</strong></p>`;
  const detail = q.detail ? `<div class="prose">${h(q.detail)}</div>` : '';
  return `<p><strong>${h(q.answer.join('、'))}</strong></p>${detail}`;
}

function questionRow(q, inWrong=false) {
  const title = q.type === 'term' ? q.answer : q.prompt;
  const details = q.type === 'term' ? `<div class="prose">${h(q.prompt)}</div>`
    : q.type === 'calc' ? `<div class="calc">${q.promptHtml}</div>`
    : q.options ? `<div class="prose">${q.options.map(o=>h(o.key+'. '+o.text)).join('<br>')}</div>` : '';
  const due = saved.history[q.id]?.reviewDue;
  const wrongNote = inWrong ? `<span>错过 ${saved.history[q.id].misses} 次${due ? ` · 复测日期 ${h(due)}` : ''} · </span>` : '';
  return `<details class="item" data-question="${q.id}">
    <summary>${badge(label(q), inWrong ? 'wrong' : '')}<span>${h(title)}</span><span class="caret" aria-hidden="true"></span></summary>
    <div class="inside">${details}${q.type === 'term' ? '' : `<div class="answer"><h3>${q.type==='short' ? '参考要点' : '参考答案'}</h3>${answerContents(q)}</div>`}
    <p class="source">${wrongNote}第 ${q.chapter} 章 · ${h(sources(q))}${q.reference ? `<br>${h(q.reference)}` : ''}${q.sourceNote ? `<br>${h(q.sourceNote)}` : ''}</p>
    </div></details>`;
}

function chapterItems() {
  const search = normal(chapterSearch);
  return pool().filter(q => q.chapter === chapter && matchedType(q, chapterType) && (!search
    || normal(q.prompt).includes(search)
    || (typeof q.answer === 'string' && normal(q.answer).includes(search))));
}

function updateChapterRows() {
  const items = chapterItems();
  document.querySelector('#chapter-count').textContent = `${items.length} 道题`;
  document.querySelector('#chapter-rows').innerHTML = items.length ? items.map(q=>questionRow(q)).join('') : `<div class="panel empty"><p>没有匹配的题目。</p></div>`;
  document.querySelector('[data-action="chapter-start"]').disabled = !items.length;
}

function showChapter() {
  const focus = chapter >= 2 && chapter <= 5 ? ' · 考试权重略高' : '';
  const filters = ['all','term','single','multi','short','calc'].map(type => {
    const title = type === 'term' ? '名词解释' : typeLabels[type];
    return `<button class="pill" data-filter="${type}" aria-pressed="${type === chapterType}">${title}</button>`;
  }).join('');
  show(`${button('‹ 全部章节', 'data-go="chapters"', 'ghost')}
    ${pageHead(h(chapterName(chapter)), `第 ${chapter} 章${focus}`)}
    <div class="filters">${filters}</div>
    <div class="toolbar">
      <input type="search" id="chapter-search" class="search" placeholder="搜索本章题目" aria-label="搜索本章题目" value="${h(chapterSearch)}">
      ${button('练习当前题目', 'data-action="chapter-start"', 'primary')}
    </div>
    <p class="muted" id="chapter-count"></p>
    <div class="rows" id="chapter-rows"></div>`);
  updateChapterRows();
}

function wrong() {
  const questions = pool().filter(isWrong).sort((a,b) => saved.history[b.id].last - saved.history[a.id].last);
  const due = questions.filter(q=>phase(q)==='due');
  const corrections = questions.filter(q=>phase(q)==='correct');
  const waiting = questions.filter(q=>phase(q)==='waiting').sort((a,b)=>saved.history[a.id].reviewDue.localeCompare(saved.history[b.id].reviewDue));
  const group = (title,items) => items.length ? `<section class="section"><div class="section-head"><h2>${title}</h2><small>${items.length} 题</small></div><div class="rows">${items.map(q=>questionRow(q,true)).join('')}</div></section>` : '';
  const content = questions.length ? `<div class="toolbar"><span class="muted">${questions.length} 道错题 · ${due.length} 道已到复测日期</span><div class="review-actions">
    ${due.length ? button('开始今日复测', 'data-action="due-start"', 'primary') : ''}
    ${due.length || corrections.length ? button('随机重练错题', 'data-action="wrong-start"', due.length ? 'outline' : 'primary') : ''}
    </div></div>${group('今天可以复测',due)}${group('等待首次订正',corrections)}${group('已安排复测',waiting)}`
    : `<section class="panel empty"><h2>目前没有待复练的题</h2><p>答错的选择题和名词会自动收录。简答题和计算题可以对照答案后加入。</p>${button('去练习', 'data-go="practice"', 'primary')}</section>`;
  show(`${pageHead('错题本','首次答对后安排次日复测。到期再答对，题目才会移出错题本。')}${content}`);
}

function shuffle(ids) {
  for (let i=ids.length-1; i>0; i--) {
    const j = Math.floor(Math.random()*(i+1));
    [ids[i],ids[j]] = [ids[j],ids[i]];
  }
  return ids;
}

function start(questions, name, key, limit=saved.practiceSettings.size) {
  if (!questions.length) {
    practiceMessage = '当前范围没有可练的题目。';
    return go('practice', false);
  }
  const ids = shuffle(questions.map(q=>q.id));
  sessionsFor()[key] = {
    ids:limit === 'all' ? ids : ids.slice(0, Number(limit)), position:0, draft:'', revealed:false,
    result:'', right:0, missed:0, skipped:0, name, updated:Date.now()
  };
  resume(key);
}

function resume(key) {
  if (!key || !sessionsFor()[key]) return;
  quizKey = key;
  saved.latestSessions[saved.version] = key;
  sessionsFor()[key].updated = Date.now();
  save();
  go('quiz');
}

function record(q, session, correct) {
  if (session.result) return;
  const before = saved.history[q.id] ?? null;
  session.historyBefore = before;
  saved.history[q.id] = BankReview.update(before, correct);
  session.result = correct ? 'good' : 'bad';
  session.revealed = true;
  session[correct ? 'right' : 'missed']++;
  session.updated = Date.now();
  save();
}

function optionsFor(q, s) {
  const chosen = Array.isArray(s.draft) ? s.draft : [];
  return `<div class="options" role="group" aria-label="答题选项">${q.options.map(o => {
    const checked = chosen.includes(o.key);
    const state = s.revealed ? q.answer.includes(o.key) ? 'correct' : checked ? 'incorrect' : '' : '';
    return `<label class="opt ${state}">
      <input type="${q.type === 'multi' ? 'checkbox' : 'radio'}" name="choice" value="${o.key}" ${checked ? 'checked' : ''} ${s.revealed ? 'disabled' : ''}>
      <span class="key">${o.key}</span><span>${h(o.text)}</span>
    </label>`;
  }).join('')}</div>`;
}

function quizControls(q,s) {
  if (q.type === 'term') {
    return `<p class="term-def prose">（______）${h(q.prompt)}</p><label for="draft">填写名词</label>
      <input type="text" class="writing" id="draft" autocomplete="off" placeholder="输入与释义对应的名词" value="${h(s.draft)}" ${s.revealed ? 'readonly' : ''}>`;
  }
  const prompt = q.type === 'calc' ? `<div class="calc">${q.promptHtml}</div>` : '';
  const question = `<h2 class="stem">${h(q.prompt)}</h2>${prompt}`;
  if (!isTyped(q)) return question + optionsFor(q,s);
  return `${question}<label for="draft">我的作答</label>
    <textarea class="writing" id="draft" placeholder="也可以先在草稿纸上完成" ${s.revealed ? 'readonly' : ''}>${h(s.draft)}</textarea>`;
}

function quizAnswer(q,s) {
  if (!s.revealed) return '';
  const caption = s.result === 'good' ? '回答正确' : s.result === 'bad' ? '已收入错题本'
    : q.type === 'short' ? '参考要点' : '解题步骤';
  const humanCheck = q.type === 'term' && s.result === 'bad'
    ? button('我的写法正确', 'data-action="accept-term"', 'outline') : '';
  const selfCheck = !s.result ? `<div class="actions">
    ${button('已掌握', 'data-action="mark-good"', 'primary')}
    ${button('加入错题', 'data-action="mark-bad"')}
  </div>` : '';
  const scheduled = s.result === 'good' && phase(q) === 'waiting' ? `<p class="source">下一次复测 ${h(saved.history[q.id].reviewDue)}</p>` : '';
  return `<div class="answer ${s.result}" id="feedback" tabindex="-1">
    <h3>${caption}</h3>${answerContents(q)}
    ${scheduled}${humanCheck ? `<div class="actions">${humanCheck}</div>` : ''}${selfCheck}
  </div>`;
}

function renderQuiz({top=true, feedback=false}={}) {
  const s = currentSession();
  if (!s) { go('practice'); return; }
  const drawAgain = `data-action="draw-comprehensive" data-size="${s.ids.length}"`;
  if (s.position >= s.ids.length) {
    show(`<section class="panel empty practice">
      <h1>本轮已完成</h1><p>${h(s.name)} · 共 ${s.ids.length} 题</p>
      <div class="status">${stat('正确 / 已掌握',s.right)}${stat('需复练',s.missed)}${stat('跳过',s.skipped)}</div>
      <div class="actions" style="justify-content:center">${quizKey==='comprehensive' ? button(`再抽 ${s.ids.length} 题`,drawAgain,'primary') : button('再选一轮','data-go="practice"','primary')}${button('查看错题本','data-go="wrong"')}</div>
    </section>`);
    return;
  }
  const q = byId.get(s.ids[s.position]);
  const manual = ['short','calc'].includes(q.type);
  const canSubmit = manual || (isTyped(q) ? normal(s.draft) : Array.isArray(s.draft) && s.draft.length);
  const checking = s.result ? button(s.position + 1 === s.ids.length ? '查看本轮结果' : '下一题 ›','data-action="next"','primary')
    : !s.revealed ? button(manual ? '查看参考答案' : '提交答案', `data-action="submit" ${canSubmit ? '' : 'disabled'}`,'primary') + button('跳过本题','data-action="skip"','ghost')
    : '';
  show(`<section class="practice">
    <div class="practice-bar">${button('‹ 练习设置','data-go="practice"','ghost')}<strong>${s.position+1} / ${s.ids.length}</strong>${quizKey==='comprehensive' ? button('重新抽一套',drawAgain,'outline') : ''}</div>
    <div class="progress" role="progressbar" aria-label="练习进度" aria-valuemin="0" aria-valuemax="${s.ids.length}" aria-valuenow="${s.position}"><span style="width:${s.position/s.ids.length*100}%"></span></div>
    <div class="panel question" data-question="${q.id}">
      <div class="meta">${badge(label(q))}<small>第 ${q.chapter} 章 · ${h(chapterName(q.chapter))}</small></div>
      <form id="answer-form">${quizControls(q,s)}${quizAnswer(q,s)}
      <div class="actions">${checking}</div></form>
      ${s.revealed ? `<p class="source">${h(sources(q))}${q.reference ? `<br>${h(q.reference)}` : ''}</p>` : ''}
    </div>
  </section>`,{top,animate:top});
  if (feedback) {
    const target = document.querySelector('#feedback');
    target?.focus({preventScroll:true});
    target?.scrollIntoView({block:'nearest'});
  }
}

function go(target, resetMessage=true) {
  if (resetMessage) practiceMessage = '';
  view = target;
  if (view === 'home') home();
  else if (view === 'practice') practice();
  else if (view === 'mock' || view === 'spot') BankMock.render();
  else if (view === 'chapters') chapters();
  else if (view === 'chapter') showChapter();
  else if (view === 'quiz') renderQuiz();
  else if (view === 'wrong') wrong();
}

function submit() {
  const s = currentSession();
  if (!s || s.revealed) return;
  const q = byId.get(s.ids[s.position]);
  if (['short','calc'].includes(q.type)) {
    s.revealed = true;
    s.updated = Date.now();
    save();
  } else if (q.type === 'term') {
    const response = normal(s.draft);
    if (!response) return;
    record(q,s,[q.answer,...q.aliases].some(value=>normal(value)===response));
  } else {
    if (!Array.isArray(s.draft) || !s.draft.length) return;
    record(q,s,q.answer.length === s.draft.length && q.answer.every(key=>s.draft.includes(key)));
  }
  renderQuiz({top:false,feedback:true});
}

function acceptTerm(q,s) {
  const entry = saved.history[q.id];
  if (q.type === 'term' && s.result === 'bad' && entry?.wrong) {
    const before = Object.hasOwn(s,'historyBefore') ? s.historyBefore : {tries:Math.max(0,entry.tries-1),misses:Math.max(0,entry.misses-1),wrong:false};
    saved.history[q.id] = BankReview.update(before, true);
    s.missed--;
    s.right++;
    s.result = 'good';
    s.updated = Date.now();
    save();
    renderQuiz({top:false,feedback:true});
  }
}

function advance(s, skipped=false) {
  if (skipped) s.skipped++;
  s.position++;
  s.draft = '';
  s.revealed = false;
  s.result = '';
  delete s.historyBefore;
  s.updated = Date.now();
  save();
  renderQuiz();
}

document.addEventListener('click', event => {
  const b = event.target.closest('button');
  if (!b || b.disabled) return;
  const data = b.dataset;
  if (data.go) { go(data.go); return; }
  if (data.resume) { resume(data.resume); return; }
  if (data.chapter) {
    chapter = Number(data.chapter);
    chapterSearch = '';
    chapterType = 'all';
    go('chapter');
    return;
  }
  if (data.filter) {
    chapterType = data.filter;
    for (const control of document.querySelectorAll('[data-filter]')) control.setAttribute('aria-pressed', String(control === b));
    updateChapterRows();
    return;
  }
  if (data.start) {
    start(practicePool().filter(q=>matchedType(q,data.start)), typeLabels[data.start], data.start);
    return;
  }
  if (data.action === 'unseen') { saved.onlyUnseen = true; save(); go('practice'); return; }
  if (data.action === 'draw-comprehensive') {
    const size = Number(data.size);
    start(BankComprehensive.draw(pool(),size),`综合 ${size} 题`,'comprehensive','all');
    return;
  }
  if (data.action === 'chapter-start') { start(chapterItems(), `第 ${chapter} 章 · ${typeLabels[chapterType]}`, `chapter-${chapter}-${chapterType}`); return; }
  if (data.action === 'wrong-start') { start(pool().filter(q=>['correct','due'].includes(phase(q))),'错题重练','wrong'); return; }
  if (data.action === 'due-start') { start(pool().filter(q=>phase(q)==='due'),'今日复测','due'); return; }
  if (data.action === 'submit') { submit(); return; }
  const s = currentSession();
  if (view !== 'quiz' || !s) return;
  const q = byId.get(s.ids[s.position]);
  if (data.action === 'next' && s.result) advance(s);
  if (data.action === 'skip' && !s.revealed) advance(s,true);
  if (['mark-good','mark-bad'].includes(data.action) && s.revealed && !s.result) {
    record(q,s,data.action === 'mark-good');
    renderQuiz({top:false,feedback:true});
  }
  if (data.action === 'accept-term') acceptTerm(q,s);
});

document.addEventListener('submit', event => {
  if (event.target.id !== 'answer-form') return;
  event.preventDefault();
  submit();
});

document.addEventListener('input', event => {
  const field = event.target;
  if (field.id === 'chapter-search') {
    chapterSearch = field.value;
    updateChapterRows();
  } else if (field.id === 'draft') {
    const s = currentSession();
    if (!s || s.revealed) return;
    s.draft = field.value;
    s.updated = Date.now();
    const q = byId.get(s.ids[s.position]);
    if (q.type === 'term') document.querySelector('[data-action="submit"]').disabled = !normal(s.draft);
    save();
  }
});

document.addEventListener('change', event => {
  const field = event.target;
  if (field.id === 'version') {
    saved.version = field.value;
    quizKey = '';
    save();
    go(view === 'quiz' ? 'practice' : view);
  } else if (['unseen-flag','round-size','chapter-scope'].includes(field.id) || field.name === 'practice-chapter') {
    if (field.id === 'unseen-flag') saved.onlyUnseen = field.checked;
    else if (field.id === 'round-size') saved.practiceSettings.size = field.value;
    else if (field.id === 'chapter-scope') {
      saved.practiceSettings.scope = field.value;
      document.querySelector('#custom-chapters').hidden = field.value !== 'custom';
    } else saved.practiceSettings.chapters = Array.from(document.querySelectorAll('[name="practice-chapter"]:checked'), input=>Number(input.value));
    save();
    practiceMessage = '';
    refreshPracticeModes();
  } else if (field.name === 'choice') {
    const s = currentSession();
    if (!s || s.revealed) return;
    s.draft = Array.from(document.querySelectorAll('[name="choice"]:checked'), input=>input.value);
    s.updated = Date.now();
    document.querySelector('[data-action="submit"]').disabled = !s.draft.length;
    save();
  }
});

go('home');
