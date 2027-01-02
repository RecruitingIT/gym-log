const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
test('home tiles use approved theme-aware SVGs with unchanged labels and routes',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const code=html.slice(html.indexOf('var HOME_NAV_ART='),html.indexOf('function homeNavIcon('));
  const art=vm.runInNewContext(code+'\nHOME_NAV_ART;');
  const home=html.slice(html.indexOf('function viewHome(){'),html.indexOf('/* ---------- muscle map ---------- */'));
  for(const [name,label,route] of [
    ['schedule','Schedule','plan'],['workout','Workout','log'],
    ['performance','Results','performance'],['gains','Gains','muscle']
  ]){
    assert.ok(home.includes(JSON.stringify([name,[label],route]).replaceAll('"',"'").slice(0,-1)));
    assert.ok(art[name].viewBox);
    assert.match(art[name].art,/class="nav-ink"/);
    assert.match(art[name].art,/class="nav-accent(?:-line)?"/);
    assert.doesNotMatch(art[name].art,/#(?:[0-9a-f]{3,8})\b/i);
  }
  assert.ok(home.includes('homeNavIcon(b[0])'));
  assert.ok(!html.includes('home-performance'));
  assert.ok(html.includes('.home-nav-icon .nav-ink{fill:var(--nav-ink-fill,var(--txt))}'));
  assert.ok(html.includes('.home-nav-icon .nav-accent{fill:var(--nav-accent-fill,var(--acc))}'));
  assert.match(html,/gradientUnits="userSpaceOnUse"/);
  assert.match(html,/nav-ink-bottom\{stop-color:var\(--txt\);stop-color:color-mix/);
  assert.match(html,/nav-accent-bottom\{stop-color:var\(--acc\);stop-color:color-mix/);
  assert.match(html,/filter:drop-shadow/);
  const chartStrokes=[...art.performance.art.matchAll(/class="nav-(?:ink|accent)-line"[^>]+stroke-width="(\d+)"/g)].map(m=>m[1]);
  assert.deepEqual(chartStrokes,['18','18']);
  // A 22-unit axis is heavier than both equal-width trend segments.
  assert.match(art.performance.art,/M149 750L171 728V1006H533L511 1028H149Z/);
  assert.ok(Number(chartStrokes[0])<22);
  const start=art.performance.art.match(/class="nav-ink-line" d="M(\d+) (\d+)/);
  assert.equal(Number(start[1]),(149+171)/2);
  assert.ok(Math.abs((1006-Number(start[2]))/(1006-728)-.2)<.005);
  // Gains is the reference silhouette; other home artwork becomes lighter without changing the viewboxes.
  assert.match(art.gains.art,/M813 805L919 703L1025 805L919 747Z/);
  assert.match(art.schedule.art,/V437L190 475H419L401 453H199L174 428/);
  assert.match(art.workout.art,/L862 263V295H840/);
  assert.match(art.workout.art,/translate\(1838 0\) scale\(-1 1\)/);
  assert.match(art.workout.art,/L682 384V344L673 325L682 306V264Z/);
  assert.ok(html.includes('.home-grid .home-nav-icon-workout{width:2.8em}'));
});
test('Performance menu uses four branded gradient vectors without changing routes or labels',()=>{
  const html=fs.readFileSync('index.html','utf8');
  const code=html.slice(html.indexOf('var HOME_NAV_ART='),html.indexOf('function homeNavIcon('));
  const art=vm.runInNewContext(code+'\nHOME_NAV_ART;');
  const menu=html.slice(html.indexOf('function viewPerformance(){'),html.indexOf('function workoutAchievements('));
  for(const [label,route,name] of [
    ['Activity History','hist','history'],['Weights Progression','weightsProgression','weights'],
    ['Heart Rate','fitness','heart'],['Achievements','achievements','achievement']
  ]){
    assert.ok(menu.includes("['"+label+"','"+route+"','"+name+"']"));
    assert.ok(art[name].viewBox);
    assert.match(art[name].art,/class="nav-ink"/);
    assert.match(art[name].art,/class="nav-accent(?:-line)?"/);
    assert.doesNotMatch(art[name].art,/#(?:[0-9a-f]{3,8})\b/i);
  }
  assert.ok(menu.includes('homeNavIcon(item[2])'));
  assert.ok(menu.includes("h('h1',{text:'Results'})"));
  assert.match(html,/\.performance-menu \.home-nav-icon\{[^}]*width:43.2px;height:43.2px/);
});

test('Performance menu centres its widest label and shares the icon and label columns',()=>{
  const html=fs.readFileSync('index.html','utf8');
  assert.match(html,/\.performance-menu\{grid-template-columns:minmax\(16px,1fr\) 43\.2px 16px minmax\(0,max-content\) minmax\(16px,1fr\);column-gap:0/);
  assert.match(html,/\.performance-menu>\.ab\{display:grid;grid-column:1\/-1;grid-template-columns:subgrid/);
  assert.match(html,/\.performance-menu>\.ab>\.home-nav-icon\{grid-column:2/);
  assert.match(html,/\.performance-menu>\.ab>\.alb\{grid-column:4/);
});
