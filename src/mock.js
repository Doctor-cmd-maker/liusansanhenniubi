const BankMock = (() => {
  const sections = [
    {type:'term', title:'名词填答', count:10, points:20},
    {type:'single', title:'单选题', count:10, points:20},
    {type:'multi', title:'多选题', count:5, points:10},
    {type:'short', title:'简答题', count:5, points:20},
    {type:'calc', title:'计算题', points:30}
  ];
  const fixedSections = sections.slice(0, -1);
  const isManual = item => item.type === 'short' || item.type === 'calc';
  const weight = q => q.chapter >= 2 && q.chapter <= 5 ? 2 : 1;
  const sourcePoints = q => Number(q.promptHtml.match(/^<p>\s*(?:\d+\s*[.．、]\s*)?[（(]\s*(\d+)\s*分[）)]/)?.[1] ?? 0);
  let confirmation = null;
  let failedVersion = '';

  function takeWeighted(choices, score) {
    let draw = Math.random() * choices.reduce((sum, choice) => sum + score(choice), 0);
    const index = choices.findIndex(choice => (draw -= score(choice)) < 0);
    return choices.splice(index, 1)[0];
  }

  function calculationGroups(questions, size) {
    const groups = [];
    function collect(from, selected) {
      if (selected.length === size) {
        const marked = selected.reduce((total, q) => total + sourcePoints(q), 0);
        const unmarked = selected.filter(q => !sourcePoints(q)).length;
        if (unmarked ? marked + unmarked <= 30 : marked === 30) groups.push(selected);
        return;
      }
      for (let i = from; i <= questions.length - (size - selected.length); i++) {
        collect(i + 1, [...selected, questions[i]]);
      }
    }
    collect(0, []);
    return groups;
  }

  function calculationItems(questions) {
    const groupsBySize = [2, 3].map(size => calculationGroups(questions, size)).filter(groups => groups.length);
    if (!groupsBySize.length) return [];
    const candidates = groupsBySize[Math.floor(Math.random() * groupsBySize.length)];
    const selection = takeWeighted(candidates, group => group.reduce((value, q) => value * weight(q), 1));
    const remaining = 30 - selection.reduce((total, q) => total + sourcePoints(q), 0);
    const unmarked = selection.filter(q => !sourcePoints(q)).length;
    let remainder = remaining % (unmarked || 1);
    return selection.map(q => {
      const original = sourcePoints(q);
      if (original) return {id:q.id, type:q.type, points:original};
      const extra = remainder > 0 ? 1 : 0;
      remainder -= extra;
      return {id:q.id, type:q.type, points:Math.floor(remaining / unmarked) + extra};
    });
  }

  function makePaper() {
    const questions = [...new Map(pool().map(q => [q.id, q])).values()];
    const items = [];
    for (const section of fixedSections) {
      const candidates = questions.filter(q => q.type === section.type);
      if (candidates.length < section.count) return null;
      for (let i = 0; i < section.count; i++) {
        const q = takeWeighted(candidates, weight);
        items.push({id:q.id, type:q.type, points:section.points / section.count});
      }
    }
    const calculations = calculationItems(questions.filter(q => q.type === 'calc'));
    if (!calculations.length) return null;
    return {items:[...items, ...calculations], index:0, responses:{}, selfScores:{}, submitted:false};
  }

  function current() {
    const exam = saved.exams?.[saved.version];
    if (exam?.items?.length && byId.has(exam.items[exam.index]?.id)) return exam;
  }

  function action(text, name, style='outline', extras='') {
    return button(text, `data-exam-action="${name}" ${extras}`, style);
  }

  function answered(value) {
    return Array.isArray(value) ? value.length > 0 : Boolean(normal(value));
  }

  function countAnswered(exam) {
    return exam.items.filter(item => answered(exam.responses[item.id])).length;
  }

  function correct(item, response) {
    if (!answered(response)) return false;
    const q = byId.get(item.id);
    if (q.type === 'term') return [q.answer, ...(q.aliases ?? [])].some(value => normal(value) === normal(response));
    return Array.isArray(response) && q.answer.length === response.length && q.answer.every(key => response.includes(key));
  }

  function scores(exam) {
    const objectives = exam.items.filter(item => !isManual(item));
    const subjective = exam.items.filter(isManual);
    const objective = objectives.reduce((total, item) => total + (correct(item, exam.responses[item.id]) ? item.points : 0), 0);
    const manual = subjective.reduce((total, item) => total + (exam.selfScores[item.id] ?? 0), 0);
    const toGrade = subjective.filter(item => !Object.hasOwn(exam.selfScores, item.id)).length;
    return {objective, manual, total:objective + manual, toGrade};
  }

  function updateScores(exam) {
    const result = scores(exam);
    const total = document.querySelector('#mock-total-score');
    if (!total) return;
    total.textContent = result.total;
    document.querySelector('#mock-manual-score').textContent = result.manual;
    document.querySelector('#mock-total-label').textContent = result.toGrade ? '当前总分' : '模拟卷总分';
    document.querySelector('#mock-score-note').textContent = scoringNote(result);
  }

  function scoringNote(result) {
    return result.toGrade ? `还有 ${result.toGrade} 道主观题待自评。当前总分会随自评分更新。` : '本卷评分已完成。';
  }

  function displayScores(exam) {
    const result = scores(exam);
    return `<section class="mock-results" aria-label="模拟卷成绩">
      <div class="mock-score"><span id="mock-total-label">${result.toGrade ? '当前总分' : '模拟卷总分'}</span><div><strong id="mock-total-score">${result.total}</strong> / 100</div></div>
      <div class="mock-score"><span>自动判分</span><div><strong id="mock-objective-score">${result.objective}</strong> / 50</div></div>
      <div class="mock-score"><span>主观题自评</span><div><strong id="mock-manual-score">${result.manual}</strong> / 50</div></div>
      <p id="mock-score-note" role="status">${scoringNote(result)}</p>
    </section>`;
  }

  function statusText(exam) {
    return `已作答 ${countAnswered(exam)} / ${exam.items.length} 题`;
  }

  function updateProgress(exam, index) {
    const status = document.querySelector('#mock-progress');
    const jump = document.querySelector(`[data-exam-index="${index}"]`);
    if (!status || !jump) return;
    const isAnswered = answered(exam.responses[exam.items[index].id]);
    status.textContent = statusText(exam);
    jump.classList.toggle('is-answered', isAnswered);
    jump.setAttribute('aria-label', `第 ${index + 1} 题，${isAnswered ? '已作答' : '未作答'}`);
  }

  function indexPanel(exam) {
    let offset = 0;
    return `<aside class="panel mock-index" aria-label="答题卡">
      <div class="mock-index-head"><h2>答题卡</h2><small id="mock-progress" role="status">${statusText(exam)}</small></div>
      ${sections.map(section => {
        const count = exam.items.filter(item => item.type === section.type).length;
        const startAt = offset;
        offset += count;
        const buttons = Array.from({length:count}, (_, i) => {
          const index = startAt + i;
          const item = exam.items[index];
          const done = answered(exam.responses[item.id]);
          const active = exam.index === index ? 'aria-current="step"' : '';
          return `<button type="button" class="mock-jump${done ? ' is-answered' : ''}" data-exam-index="${index}" ${active}
            aria-label="第 ${index + 1} 题，${done ? '已作答' : '未作答'}">${index + 1}</button>`;
        }).join('');
        return `<div class="mock-index-section"><p>${section.title} <small>${section.points} 分</small></p><div class="mock-jumps">${buttons}</div></div>`;
      }).join('')}
    </aside>`;
  }

  function options(q, response, submitted) {
    const chosen = Array.isArray(response) ? response : [];
    return `<div class="options" role="group" aria-label="答题选项">${q.options.map(option => {
      const checked = chosen.includes(option.key);
      const color = submitted && q.answer.includes(option.key) ? 'correct' : submitted && checked ? 'incorrect' : '';
      return `<label class="opt ${color}">
        <input type="${q.type === 'multi' ? 'checkbox' : 'radio'}" name="mock-choice" value="${h(option.key)}"
          ${checked ? 'checked' : ''} ${submitted ? 'disabled' : ''}>
        <span class="key">${h(option.key)}</span><span>${h(option.text)}</span>
      </label>`;
    }).join('')}</div>`;
  }

  function promptFor(q, response, submitted) {
    const readonly = submitted ? 'readonly' : '';
    if (q.type === 'term') {
      return `<p class="term-def prose">（______）${h(q.prompt)}</p>
        <label for="mock-response">填写名词</label>
        <input type="text" class="writing" id="mock-response" autocomplete="off" spellcheck="false" value="${h(response)}" ${readonly}>`;
    }
    const stem = `<p class="stem prose">${h(q.prompt)}</p>`;
    if (q.options) return stem + options(q, response, submitted);
    return `${stem}${q.type === 'calc' ? `<div class="calc">${q.promptHtml}</div>` : ''}
      <label class="mock-draft-label" for="mock-response">我的作答</label>
      <textarea class="writing" id="mock-response" placeholder="也可先在草稿纸上作答" ${readonly}>${h(response)}</textarea>`;
  }

  function answerPanel(q, item, exam) {
    if (!exam.submitted) return '';
    const manual = isManual(item);
    const right = !manual && correct(item, exam.responses[item.id]);
    const classes = manual ? '' : right ? 'good' : 'bad';
    let selfGrade = '';
    if (manual) {
      const score = exam.selfScores[item.id];
      const options = Array.from({length:item.points + 1}, (_, value) => (
        `<option value="${value}" ${value === score ? 'selected' : ''}>${value} 分</option>`
      )).join('');
      selfGrade = `<div class="mock-grade"><label for="mock-self-score">本题自评</label>
        <select id="mock-self-score"><option value="">待自评</option>${options}</select><small>满分 ${item.points} 分</small></div>`;
    }
    return `<section class="answer ${classes}" aria-label="参考答案">
      <h3>${manual ? '参考答案' : `${right ? item.points : 0} / ${item.points} 分`}</h3>
      ${answerContents(q)}${selfGrade}
    </section>`;
  }

  function confirmationPanel(exam) {
    if (confirmation?.exam !== exam) return '';
    const submit = confirmation.kind === 'turn-in';
    const missing = exam.items.length - countAnswered(exam);
    const title = submit ? '确认交卷' : '确认重新组卷';
    const description = submit
      ? `${missing ? `还有 ${missing} 题未作答。` : '所有题目都已作答。'}交卷后查看答案和得分。`
      : '将用新卷替换本卷的题目和作答记录。';
    return `<section class="mock-confirm" id="mock-confirmation" tabindex="-1" aria-labelledby="mock-confirm-title">
      <h3 id="mock-confirm-title">${title}</h3><p>${description}</p>
      <div class="actions">${action(title, submit ? 'confirm-turn-in' : 'confirm-restart', 'primary')}${action('取消', 'cancel')}</div>
    </section>`;
  }

  function paperPanel(exam) {
    const item = exam.items[exam.index];
    const q = byId.get(item.id);
    const previous = action('上一题', 'previous', 'outline', exam.index === 0 ? 'disabled' : '');
    const next = action('下一题', 'next', 'outline', exam.index >= exam.items.length - 1 ? 'disabled' : '');
    return `<article class="panel question mock-paper" data-exam-question="${h(item.id)}">
      <div class="meta">${badge(label(q))}<small>第 ${q.chapter} 章 · ${h(chapterName(q.chapter))}</small></div>
      <div class="mock-question-head"><h2 id="mock-question-title" tabindex="-1">第 ${exam.index + 1} 题</h2><span>${item.points} 分</span></div>
      ${promptFor(q, exam.responses[item.id], exam.submitted)}
      ${answerPanel(q,item,exam)}
      <div class="mock-paper-footer">
        <div class="mock-step">${previous}${next}</div>
        ${exam.submitted ? '' : action('交卷', 'turn-in', 'primary')}
      </div>
      ${confirmationPanel(exam)}
    </article>`;
  }

  function landing() {
    return `<div class="mock-access">
      ${pageHead('100 分模拟卷', `${h(versions[saved.version])} · 第 2–5 章在模拟抽题中权重更高。`)}
      <section class="panel mock-preview" aria-label="试卷题型">
        <dl>${sections.map(section => `<div><dt>${section.title}</dt><dd>${section.count ? `${section.count} 题 · ` : '2–3 题 · '}${section.points} 分</dd></div>`).join('')}</dl>
        <p>交卷后自动判定名词和选择题，简答和计算题对照参考答案自评。计算题优先保留原题分值，其余分值在组卷时分配。</p>
        <div class="actions">${action('开始模拟', 'start', 'primary')}</div>
        ${failedVersion === saved.version ? '<p class="quiz-message" role="status">当前题库题目不足，无法组卷。</p>' : ''}
      </section>
    </div>`;
  }

  function render({top=true, focus=''}={}) {
    const exam = current();
    if (confirmation?.exam !== exam) confirmation = null;
    if (!exam) {
      show(landing(), {top, animate:top});
      return;
    }
    show(`<section class="mock-exam">
      <div class="mock-heading">
        ${pageHead('100 分模拟卷', `${h(versions[saved.version])} · ${exam.items.length} 题`)}
        ${action('重新组卷', 'restart', 'outline')}
      </div>
      ${exam.submitted ? displayScores(exam) : ''}
      <div class="mock-layout">${paperPanel(exam)}${indexPanel(exam)}</div>
    </section>`, {top, animate:top});
    if (focus) {
      const field = document.querySelector(focus);
      field?.focus({preventScroll:true});
      field?.scrollIntoView({block:'nearest'});
    }
  }

  function start() {
    const exam = makePaper();
    confirmation = null;
    failedVersion = exam ? '' : saved.version;
    if (exam) {
      saved.exams ??= {};
      saved.exams[saved.version] = exam;
      save();
    }
    render({focus:'#mock-question-title'});
  }

  function move(exam, index) {
    if (!exam.items[index]) return;
    exam.index = index;
    confirmation = null;
    save();
    render({focus:'#mock-question-title'});
  }

  document.addEventListener('click', event => {
    if (view !== 'mock') return;
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const {examAction, examIndex} = button.dataset;
    const exam = current();
    if (examAction === 'start' && !exam) start();
    if (!exam) return;
    if (examIndex !== undefined) move(exam, Number(examIndex));
    if (examAction === 'previous') move(exam, exam.index - 1);
    if (examAction === 'next') move(exam, exam.index + 1);
    if ((examAction === 'turn-in' && !exam.submitted) || examAction === 'restart') {
      confirmation = {exam, kind:examAction};
      render({top:false, focus:'#mock-confirmation'});
    }
    if (examAction === 'cancel' && confirmation?.exam === exam) {
      const kind = confirmation.kind;
      confirmation = null;
      render({top:false, focus:`[data-exam-action="${kind}"]`});
    }
    if (examAction === 'confirm-turn-in' && confirmation?.exam === exam && confirmation.kind === 'turn-in') {
      exam.submitted = true;
      exam.index = 0;
      confirmation = null;
      save();
      render();
    }
    if (examAction === 'confirm-restart' && confirmation?.exam === exam && confirmation.kind === 'restart') start();
  });

  document.addEventListener('input', event => {
    if (view !== 'mock' || event.target.id !== 'mock-response') return;
    const exam = current();
    if (!exam || exam.submitted) return;
    exam.responses[exam.items[exam.index].id] = event.target.value;
    save();
    updateProgress(exam, exam.index);
  });

  document.addEventListener('change', event => {
    if (view !== 'mock') return;
    const exam = current();
    if (!exam) return;
    const field = event.target;
    const item = exam.items[exam.index];
    if (field.name === 'mock-choice' && !exam.submitted) {
      exam.responses[item.id] = [...document.querySelectorAll('[name="mock-choice"]:checked')].map(input => input.value);
      save();
      updateProgress(exam, exam.index);
    }
    if (field.id === 'mock-self-score' && exam.submitted && isManual(item)) {
      if (field.value === '') delete exam.selfScores[item.id];
      else {
        const score = Number(field.value);
        if (!Number.isInteger(score) || score < 0 || score > item.points) return;
        exam.selfScores[item.id] = score;
      }
      save();
      updateScores(exam);
    }
  });

  return {render};
})();
