// All times are epoch milliseconds. Never attach Health Connect samples to saved sessions.
const GymHeartRate = (() => {
  const tolerance = 15000;
  const timestamp = value => Number.isSafeInteger(+value) && +value > 0 ? +value : 0;

  function readings(samples) {
    // Two devices can export the same instant. Keep a single peak for that instant.
    const byTime = new Map();
    for (const {at, bpm} of samples) {
      if (timestamp(at) && Number.isFinite(+bpm) && +bpm > (byTime.get(+at) || 0)) byTime.set(+at, +bpm);
    }
    return Array.from(byTime, ([at, bpm]) => ({at, bpm})).sort((a,b) => a.at - b.at);
  }

  function atEffort(samples, effortAt) {
    const tap = timestamp(effortAt);
    if (!tap) return null;
    let best = null, distance = tolerance;
    for (const sample of samples) {
      if (sample.at > tap + tolerance) break;
      const delta = Math.abs(sample.at - tap);
      if (delta < distance || (delta === distance && (!best || sample.bpm > best.bpm))) {
        best = sample;
        distance = delta;
      }
    }
    return best && {...best, delta: distance};
  }

  // A superset has a single rating per column. The individual rep entries
  // still have separate completion times for their own exercise graphs.
  function workout(exercises, cardios, setSeconds) {
    const groups = new Map(), supersets = new Map(), events = [];
    function group(id, name, kind) {
      if (!groups.has(id)) groups.set(id, {id, name, kind, sets: []});
      return groups.get(id);
    }
    function interval(target, item, end, duration, effortAt, start = 0) {
      const from = start && start < end ? start : end - duration * 1000;
      const set = {from, to: end, effortAt, rating: item.e, index: target.sets.length+1};
      target.sets.push(set);
      if (end && from > 0 && from < end) events.push(set);
      return set;
    }
    for (const c of cardios) {
      const at = timestamp(c.effortAt);
      const end = at || timestamp(c.completedAt) || timestamp(c.loggedAt);
      const target = group('cardio:'+c.name, c.name, 'Cardio');
      interval(target, c, end, Number(c.min)*60 || setSeconds, at, timestamp(c.startedAt));
    }
    for (const ex of exercises) {
      const sets = (ex.sets || []).filter(s => s.ok !== false && (s.w || s.r));
      if (!sets.length) continue;
      const id = ex.supersetId;
      if (id && !supersets.has(id)) {
        const name = 'Superset '+(supersets.size+1);
        supersets.set(id, {target: group('superset:'+id, name, 'Superset'), rounds: new Map()});
      }
      const ss = supersets.get(id);
      const target = group(JSON.stringify([id || '', ex.name]), ex.name, ss ? ss.target.name : 'Weights');
      for (const [i, s] of sets.entries()) {
        const tap = timestamp(s.effortAt), complete = timestamp(s.completedAt);
        const end = ss ? complete : tap || complete;
        const duration = /\bplank\b/i.test(ex.name) && Number(s.r)>0 ? Number(s.r) : setSeconds;
        const entry = interval(target, s, end, duration, ss ? 0 : tap);
        if (!ss) continue;
        const round = s.supersetRound || i+1;
        if (!ss.rounds.has(round)) ss.rounds.set(round, []);
        ss.rounds.get(round).push({...entry, effortAt:tap});
      }
    }
    for (const {target, rounds} of supersets.values()) {
      for (const members of rounds.values()) {
        const timed = members.filter(s => s.to);
        const rated = members.find(s => s.effortAt);
        const tap = rated?.effortAt || 0;
        const end = Math.max(tap, ...timed.map(s => s.to));
        const start = timed.length ? Math.min(...timed.map(s => s.from)) : 0;
        interval(target, {e:rated?.rating}, end, setSeconds, tap, start);
      }
    }
    const from = events.length ? Math.min(...events.map(s => s.from)) : 0;
    const to = events.length ? Math.max(...events.map(s => s.to)) : 0;
    return {from, to, groups: Array.from(groups.values())};
  }

  function series(workout, group, samples) {
    const windows = group ? group.sets.filter(s => s.to && s.from > 0 && s.from < s.to)
      .sort((a,b) => a.from-b.from) : workout.from ? [workout] : [];
    if (!windows.length) return null;
    const from = windows[0].from, to = Math.max(...windows.map(s => s.to));
    // Leave rests between sets and long gaps in sensor coverage blank.
    const points = [];
    let cursor = 0, last = 0;
    for (const range of windows) {
      while (cursor < samples.length && samples[cursor].at < range.from) cursor++;
      while (cursor < samples.length && samples[cursor].at <= range.to) {
        const sample = samples[cursor++];
        points.push({...sample, elapsed: sample.at - from, move: last < range.from || sample.at-last > 90000});
        last = sample.at;
      }
    }
    return {from, to, points};
  }
  return {tolerance, readings, atEffort, workout, series};
})();
if (typeof module !== 'undefined') module.exports = GymHeartRate;
