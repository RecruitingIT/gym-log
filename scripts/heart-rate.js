// All times are epoch milliseconds. Health Connect samples stay on the device.
const GymHeartRate = (() => {
  const timestamp = value => Number.isSafeInteger(+value) && +value > 0 ? +value : 0;

  function readings(samples) {
    const byTime = new Map();
    for (const {at, bpm} of samples) {
      if (timestamp(at) && Number.isFinite(+bpm) && +bpm > (byTime.get(+at) || 0)) byTime.set(+at, +bpm);
    }
    return Array.from(byTime, ([at, bpm]) => ({at, bpm})).sort((a,b) => a.at - b.at);
  }

  function interval(start, end) {
    const from=timestamp(start), to=timestamp(end);
    return from && to>from ? {from,to} : null;
  }

  function cardioWindow(cardio) {
    // The effort rating marks the end of cardio; the entered duration defines the start.
    const end=timestamp(cardio.effortAt), minutes=Number(cardio.min);
    if(!end||!Number.isFinite(minutes)||minutes<=0)return null;
    return interval(end-Math.round(minutes*60000),end);
  }

  function weightsWindow(exercise) {
    return interval(exercise.startedAt, timestamp(exercise.submittedAt));
  }

  function workout(exercises, cardios) {
    const groups=[], supersets=new Map();
    for(const [i,c] of cardios.entries()){
      groups.push({id:'cardio:'+i,name:c.name,kind:'Cardio',window:cardioWindow(c)});
    }
    for(const [i,ex] of exercises.entries()){
      const count=(ex.sets||[]).filter(s=>s.ok!==false&&(s.w||s.r)).length;
      if(!count)continue;
      const window=weightsWindow(ex);
      if(ex.supersetId){
        let group=supersets.get(ex.supersetId);
        if(!group){
          group={id:'superset:'+ex.supersetId,kind:'Superset',members:[],count:0,window};
          supersets.set(ex.supersetId,group);groups.push(group);
        }
        if(!group.members.includes(ex.name))group.members.push(ex.name);
        group.count=Math.max(group.count,count);
        if(!group.window)group.window=window;
      }else{
        groups.push({id:'weights:'+i,name:ex.name,kind:'Weights',round:ex.round||1,count,window});
      }
    }
    groups.sort((a,b)=>(a.window?.from??Infinity)-(b.window?.from??Infinity));
    let supersetNumber=0;
    for(const g of groups)if(g.kind==='Superset')g.name='Superset '+(++supersetNumber);
    const windows=groups.map(g=>g.window).filter(Boolean);
    return {from:windows.length?Math.min(...windows.map(w=>w.from)):0,to:Math.max(0,...windows.map(w=>w.to)),groups};
  }

  function summary(samples, windows) {
    let total=0, max=0, count=0;
    for(const {at,bpm} of samples){
      if(!windows.some(w=>at>=w.from&&at<=w.to))continue;
      total+=bpm;max=Math.max(max,bpm);count++;
    }
    return count?{average:Math.round(total/count),max}:null;
  }

  function series(workout, group, samples) {
    const window=group?group.window:workout;
    if(!window?.from)return null;
    const {from,to}=window;
    const points=[];
    let last=0;
    for(const sample of samples){
      if(sample.at<from)continue;
      if(sample.at>to)break;
      points.push({...sample,elapsed:sample.at-from,move:!last||sample.at-last>90000});
      last=sample.at;
    }
    return {from,to,points};
  }
  return {readings,cardioWindow,weightsWindow,workout,summary,series};
})();
if (typeof module !== 'undefined') module.exports = GymHeartRate;
