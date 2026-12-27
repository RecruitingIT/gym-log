const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const lines=html.split('\n');
function declaration(prefix){const line=lines.find(l=>l.startsWith(prefix));assert.ok(line,prefix);return line;}
function fn(name){const i=lines.findIndex(l=>l.startsWith('function '+name+'('));assert.ok(i>=0,name);if(lines[i].endsWith('}'))return lines[i];const end=lines.findIndex((l,j)=>j>i&&l==='}');assert.ok(end>i);return lines.slice(i,end+1).join('\n');}
test('all inline scripts parse',()=>{for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);});
test('date keys are stable and sortable regardless of locale',()=>{
 const c=vm.createContext({});vm.runInContext(fn('localDateKey'),c);
 assert.equal(vm.runInContext('localDateKey(new Date(2026,11,7,23,59))',c),'2026-12-07');
 assert.equal(vm.runInContext('localDateKey(new Date(2027,0,1))',c),'2027-01-01');
});
test('Christmas is inactive even with saved preference enabled',()=>{
 const c=vm.createContext({S:{settings:{seasonalFeatures:true}}});vm.runInContext(declaration('var SEASONAL_CAMPAIGNS=')+'\n'+fn('seasonalActive'),c);assert.equal(c.seasonalActive('christmas'),false);
});
test('calf extension has a separate machine identity and correct muscle mapping',()=>{
 const c=vm.createContext({});vm.runInContext(['var LIB=','var EXERCISE_MACHINES=','var LEGACY_EXERCISE_NAMES=','var EXERCISE_MUSCLE_ROLES='].map(declaration).join('\n'),c);
 assert.ok(c.LIB.Legs.includes('Calf extension')&&c.LIB.Legs.includes('Standing calf raise'));assert.ok(c.EXERCISE_MACHINES.has('Calf extension'));assert.equal(c.LEGACY_EXERCISE_NAMES['Calf extension'],undefined);assert.equal(c.EXERCISE_MUSCLE_ROLES['calf extension'].p.join(','),'gast,sol');
});
test('favourites check both equipment categories, without mixing calf variants',()=>{
 const c=vm.createContext({S:{settings:{exerciseFavourites:['Dumbbell curl','Machine shoulder press','Calf extension']}}});
 vm.runInContext(declaration('var LEGACY_EXERCISE_NAMES=')+'\n'+fn('favouriteIdentity')+'\n'+fn('isFavourite'),c);
 assert.equal(c.isFavourite('Dumbbell curl'),true);assert.equal(c.isFavourite('Machine shoulder press'),true);assert.equal(c.isFavourite('Standing calf raise'),false);
 assert.ok(html.includes("equipmentAction('Favourites',function(){showExercises('favourites');})"));assert.ok(html.includes('favourites?isFavourite(option.value):EXERCISE_MACHINES.has(option.value)===machine'));
});
function saveContext(failOn){
 const key='2026-12-27-adhoc',archiveKey='2026-12-27-completed-123',draft={exercises:[{name:'Calf extension',sets:[{w:50,r:10}]}]},archived={...draft,sessionSubmitted:true},fresh={exercises:[]};
 const data=new Map([['gl-s-'+key,JSON.stringify(draft)],['gl-pending','[]']]),writes=[];
 const localStorage={setItem(k,v){if(k===failOn)throw Error('quota');data.set(k,v);},removeItem(k){data.delete(k);}};
 const c=vm.createContext({localStorage,storageKey:k=>k,pendingGet:()=>JSON.parse(data.get('gl-pending')),S:{sessions:{[key]:draft}},cloud:{user:{id:'test'}},timers:{},clearTimeout(){},col:{doc(id){return {set(v){writes.push([id,v]);}}}}});
 vm.runInContext(fn('persistCompletedSession'),c);
 return {key,archiveKey,draft,archived,fresh,data,writes,c};
}
test('completed session and both pending writes are persisted before clearing active session',()=>{
 const {key,archiveKey,archived,fresh,data,writes,c}=saveContext();
 assert.equal(c.persistCompletedSession(key,archiveKey,archived,fresh),true);
 assert.equal(JSON.parse(data.get('gl-s-'+archiveKey)).sessionSubmitted,true);assert.deepEqual(JSON.parse(data.get('gl-s-'+key)),fresh);
 assert.deepEqual(JSON.parse(data.get('gl-pending')),['s-'+archiveKey,'s-'+key]);assert.equal(writes.length,2);
});
test('failed archive or reset never clears the active workout or claims success',()=>{
 for(const failure of ['gl-s-2026-12-27-completed-123','gl-pending','gl-s-2026-12-27-adhoc']){
  const {key,archiveKey,draft,archived,fresh,data,writes,c}=saveContext(failure);
  assert.equal(c.persistCompletedSession(key,archiveKey,archived,fresh),false);assert.deepEqual(JSON.parse(data.get('gl-s-'+key)),draft);assert.equal(c.S.sessions[key],draft);assert.equal(writes.length,0);
 }
});
test('history round numbering restarts and pending empty drafts are retried',()=>{
 assert.ok(html.includes('if(entry.roundStart)setNumber=0;'));assert.ok(html.includes('Array.from(new Set(localIds().concat(pend)))'));
});
