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

  function workout(exercises, cardios) {
    const groups=[], supersets=new Map();
    const validRest=v=>v!=null&&Number.isFinite(+v)&&+v>=0;
    const startAfter=(prev)=>prev&&prev.to&&validRest(prev.restAfterMs)?prev.to+Number(prev.restAfterMs):0;
    // Historical workouts predate START/rest capture. Restore their original
    // 45-second display estimate without changing new timestamp-based sets.
    const legacyStart=(end,seconds=45)=>end?end-seconds*1000:0;
    const orderTime=g=>Math.min(Infinity,...g.sets.filter(s=>s.to).map(s=>s.from||s.to));
    const makeSet=(target,item,end,start,effortAt,restAfterMs,estimated=false)=>{
      const entry={from:start>0&&start<end?start:0,to:end,effortAt,rating:item.e,index:target.sets.length+1,restAfterMs,estimated:estimated&&start>0&&start<end};
      target.sets.push(entry);return entry;
    };
    for(const [i,c] of cardios.entries()){
      const tap=timestamp(c.effortAt),end=tap||timestamp(c.completedAt)||timestamp(c.loggedAt);
      const target={id:'cardio:'+i,name:c.name,kind:'Cardio',sets:[]};
      makeSet(target,c,end,timestamp(c.startedAt)||(Number(c.min)>0?end-Number(c.min)*60000:0),tap,null);
      groups.push(target);
    }
    for(const [i,ex] of exercises.entries()){
      const sets=(ex.sets||[]).filter(s=>s.ok!==false&&(s.w||s.r));
      if(!sets.length)continue;
      if(ex.supersetId){
        let ss=supersets.get(ex.supersetId);
        if(!ss){
          const target={id:'superset:'+ex.supersetId,name:'Superset '+(supersets.size+1),kind:'Superset',members:[],sets:[]};
          ss={target,rounds:new Map(),start:timestamp(ex.startedAt)};
          supersets.set(ex.supersetId,ss);groups.push(target);
        }
        if(!ss.target.members.includes(ex.name))ss.target.members.push(ex.name);
        if(!ss.start)ss.start=timestamp(ex.startedAt);
        for(const [j,s] of sets.entries()){
          const round=s.supersetRound||j+1;
          if(!ss.rounds.has(round))ss.rounds.set(round,[]);
          ss.rounds.get(round).push(s);
        }
        continue;
      }
      const target={id:'weights:'+i,name:ex.name,kind:'Weights',round:ex.round||1,sets:[]};
      for(const s of sets){
        const tap=timestamp(s.effortAt),end=tap||timestamp(s.completedAt);
        const prev=target.sets.at(-1);
        const start=prev?startAfter(prev):timestamp(ex.startedAt);
        const legacy=(!prev?!timestamp(ex.startedAt)&&!validRest(s.restAfterMs):!validRest(prev.restAfterMs))&&!start;
        const duration=/\bplank\b/i.test(ex.name)&&Number(s.r)>0?Number(s.r):45;
        makeSet(target,s,end,legacy?legacyStart(end,duration):start,tap,s.restAfterMs,legacy);
      }
      groups.push(target);
    }
    for(const {target,rounds,start} of supersets.values()){
      for(const [,members] of [...rounds].sort((a,b)=>a[0]-b[0])){
        const times=[...new Set(members.map(s=>timestamp(s.effortAt)).filter(Boolean))];
        const lastTap=Math.max(0,...times),end=lastTap||Math.max(0,...members.map(s=>timestamp(s.completedAt)));
        const prev=target.sets.at(-1);
        const rest=members.find(s=>validRest(s.restAfterMs))?.restAfterMs;
        const actualStart=prev?startAfter(prev):start;
        const legacy=(!prev?!start&&!validRest(rest):!validRest(prev.restAfterMs))&&!actualStart;
        const recordedEnds=members.flatMap(s=>[timestamp(s.completedAt),timestamp(s.effortAt)]).filter(Boolean);
        const inferred=legacy&&recordedEnds.length?legacyStart(Math.min(...recordedEnds)):0;
        const row=makeSet(target,members[0],end,legacy?inferred:actualStart,lastTap,rest,legacy);
        row.effortTimes=times;
      }
    }
    const events=groups.flatMap(g=>g.sets).filter(s=>s.to);
    const from=events.length?Math.min(...events.map(s=>s.from||s.to)):0;
    const to=events.length?Math.max(...events.map(s=>s.to)):0;
    groups.sort((a,b)=>orderTime(a)-orderTime(b));
    let supersetNumber=0;
    for(const g of groups)if(g.kind==='Superset')g.name='Superset '+(++supersetNumber);
    return {from,to,groups};
  }

  function series(workout, group, samples) {
    const windows = group ? group.sets.filter(s=>s.to).map(s=>({...s,from:s.from||s.to})).sort((a,b)=>a.from-b.from) : workout.from ? [workout] : [];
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
    const bands = group&&group.kind!=='Cardio'?windows.filter(r=>r.to>r.from).map(r=>({from:r.from-from,to:r.to-from})): [];
    const estimated=!!group&&group.kind!=='Cardio'&&windows.some(r=>r.estimated);
    const exercises=group?undefined:workout.groups.flatMap(g=>{
      const timed=g.sets.filter(s=>s.from&&s.to>s.from);
      return timed.length?[{from:Math.min(...timed.map(s=>s.from))-from,to:Math.max(...g.sets.map(s=>s.to))-from,name:g.name+(g.kind==='Weights'?' - Round '+g.round:'')}]:[];
    }).sort((a,b)=>a.from-b.from);
    return {from, to, points, bands, exercises, estimated};
  }
  return {tolerance, readings, atEffort, peakAtEfforts, workout, series};
})();
if (typeof module !== 'undefined') module.exports = GymHeartRate;
