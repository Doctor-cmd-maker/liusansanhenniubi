const BankReview = (() => {
  const shanghaiDate = new Intl.DateTimeFormat('en-CA', {
    timeZone:'Asia/Shanghai', calendar:'gregory', numberingSystem:'latn',
    year:'numeric', month:'2-digit', day:'2-digit'
  });

  function today(now = Date.now()) {
    const parts = Object.fromEntries(shanghaiDate.formatToParts(now).map(({type,value}) => [type,value]));
    return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`;
  }

  function phase(entry, now = Date.now()) {
    if (!entry?.wrong) return 'clear';
    if (!entry.reviewDue) return 'correct';
    return entry.reviewDue > today(now) ? 'waiting' : 'due';
  }

  function nextDay(day) {
    // Advance a calendar date in UTC so the host timezone cannot change it.
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + 1);
    return date.toISOString().slice(0,10);
  }

  function update(before, correct, now = Date.now()) {
    const entry = {
      tries:(before?.tries ?? 0) + 1,
      misses:(before?.misses ?? 0) + (correct ? 0 : 1),
      wrong:!correct,
      last:now
    };
    if (!correct || !before?.wrong) return entry;

    const previousPhase = phase(before, now);
    if (previousPhase === 'due') return entry;
    const reviewDue = previousPhase === 'waiting' ? before.reviewDue : nextDay(today(now));
    return {...entry, wrong:true, reviewDue};
  }

  return {update, phase, today};
})();
