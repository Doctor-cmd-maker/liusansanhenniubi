const BankComprehensive = (() => {
  const chapters = Array.from({length:14}, (_,i) => i+1);
  const focus = [2,3,4,5];
  const other = chapters.filter(chapter => !focus.includes(chapter));
  const configurations = new Map([
    [20,{focusSeats:2, extras:combinations(focus,2), quotas:[['calc',1],['short',3],['multi',4],['term',4],['single',8]]}],
    [30,{focusSeats:4, extras:combinations(other,4), quotas:[['calc',2],['short',5],['multi',6],['term',6],['single',11]]}]
  ]);

  function combinations(items, count) {
    if (count === 0) return [[]];
    return items.slice(0,items.length-count+1).flatMap((item,i) =>
      combinations(items.slice(i+1),count-1).map(rest => [item,...rest])
    );
  }

  function shuffled(items, random) {
    const copy = [...items];
    for (let i = copy.length-1; i > 0; i--) {
      const j = Math.floor(random() * (i+1));
      [copy[i],copy[j]] = [copy[j],copy[i]];
    }
    return copy;
  }

  function allocate(groups, seats, quotas) {
    const slots = quotas.flatMap(([type,count]) => Array(count).fill(type));
    const picked = [];

    function hasEnoughChapterStock(nextType) {
      const available = quotas.slice(quotas.findIndex(([type]) => type === nextType));
      return [...seats].every(([chapter,needed]) => needed === 0 || available.reduce((stock,[type,count]) => {
        const group = groups.get(type).find(item => item.chapter === chapter);
        return stock + Math.min(count,group?.questions.length ?? 0);
      },0) >= needed);
    }

    function place(index, firstGroup = 0) {
      if (index === slots.length) return true;
      const type = slots[index];
      if (slots[index-1] !== type && !hasEnoughChapterStock(type)) return false;
      const options = groups.get(type);
      // For the same type, keep chapter order to avoid equivalent permutations.
      for (let i = firstGroup; i < options.length; i++) {
        const {chapter,questions} = options[i];
        const left = seats.get(chapter);
        if (!left || questions.length === 0) continue;
        seats.set(chapter,left-1);
        picked.push(questions.pop());
        if (place(index+1, slots[index+1] === type ? i : 0)) return true;
        questions.push(picked.pop());
        seats.set(chapter,left);
      }
      return false;
    }

    return place(0) ? picked : null;
  }

  function draw(questions, size = 20, random = Math.random) {
    const configuration = configurations.get(size);
    if (!configuration) throw new Error('综合练习支持 20 题或 30 题。');
    const {focusSeats,extras,quotas} = configuration;
    const unique = [...new Map(questions.map(q => [q.id,q])).values()];
    const groups = new Map(quotas.map(([type]) => {
      const byChapter = chapters.map(chapter => ({
        chapter,
        questions:shuffled(unique.filter(q => q.chapter === chapter && q.type === type),random)
      })).filter(group => group.questions.length > 0);
      return [type,shuffled(byChapter,random)];
    }));

    for (const extraChapters of shuffled(extras,random)) {
      const seats = new Map(chapters.map(chapter => {
        const base = focus.includes(chapter) ? focusSeats : 1;
        return [chapter,base + Number(extraChapters.includes(chapter))];
      }));
      const enoughByType = quotas.every(([type,count]) => groups.get(type).reduce(
        (stock,group) => stock + Math.min(seats.get(group.chapter),group.questions.length),0
      ) >= count);
      if (!enoughByType) continue;
      const picked = allocate(groups,seats,quotas);
      if (picked) return shuffled(picked,random);
    }

    throw new Error(`当前题库无法同时满足 ${size} 题、章节覆盖和题型配比。`);
  }

  return {draw};
})();
