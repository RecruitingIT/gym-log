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

  // The heart row uses the highest of the readings matched to the actual taps.
  function peakAtEfforts(samples, times) {
    let peak = null;
    for (const effortAt of new Set(times)) {
      const match = atEffort(samples, effortAt);
      if (match && (!peak || match.bpm > peak.bpm || (match.bpm === peak.bpm && match.delta < peak.delta))) {
        peak = {...match, effortAt};
      }
    }
    return peak;
  }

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
        const end = ss ? complete || tap : tap || complete;
        const duration = /\bplank\b/i.test(ex.name) && Number(s.r)>0 ? Number(s.r) : setSeconds;
        const entry = interval(target, s, end, duration, ss ? 0 : tap);
        if (!ss) continue;
        const round = s.supersetRound || i+1;
        if (!ss.rounds.has(round)) ss.rounds.set(round, []);
        ss.rounds.get(round).push({entry, tap, duration});
      }
    }
    for (const {target, rounds} of supersets.values()) {
      for (const members of rounds.values()) {
        const timed = members.map(m=>m.entry).filter(s=>s.to);
        const times = [...new Set(members.map(m=>m.tap).filter(Boolean))];
        const lastTap = Math.max(0, ...times);
        const end = Math.max(lastTap, ...timed.map(s => s.to));
        const start = timed.length ? Math.min(...timed.map(s => s.from)) : 0;
        // Earlier versions assigned a shared tap to every row. For those sets,
        // preserve the original rep times on individual exercise graphs.
        const shared = times.length===1 && members.every(m=>m.tap===lastTap);
        if (!shared) {
          for (const {entry,tap,duration} of members) {
            if (!tap) continue;
            entry.effortAt=tap;
            entry.from=tap-duration*1000;
            entry.to=tap;
          }
        }
        const whole = interval(target, {e:shared?members[0].entry.rating:0}, end, setSeconds, lastTap, start);
        whole.effortTimes = times;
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
    // Include every reading from the first set start to the final set end.
    // Keep genuine gaps in sensor coverage; use bands rather than breaks for rests.
    const points = [];
    let last = 0;
    for (const sample of samples) {
      if (sample.at < from) continue;
      if (sample.at > to) break;
      points.push({...sample, elapsed: sample.at - from, move: !last || sample.at-last > 90000});
      last = sample.at;
    }
    const bands = group ? windows.map(range=>({from:range.from-from,to:range.to-from})) : [];
    return {from, to, points, bands};
  }
  return {tolerance, readings, atEffort, peakAtEfforts, workout, series};
})();
if (typeof module !== 'undefined') module.exports = GymHeartRate;
