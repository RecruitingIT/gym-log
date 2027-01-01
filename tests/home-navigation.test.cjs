const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('index.html','utf8');
const code=html.slice(html.indexOf('function androidPageHistory(){'),html.indexOf('function render(){',html.indexOf('function androidPageHistory(){')));
function context(platform='android'){
  const entries=[],events={};let at=-1;let renders=0;
  const history={get state(){return entries[at]},replaceState(s){if(at<0)at=0;entries[at]=s},pushState(s){entries.splice(at+1);entries.push(s);at++},back(){if(at>0){at--;events.popstate({state:entries[at]})}}};
  const c=vm.createContext({tab:'home',ready:true,splashRunning:false,closePageHelp:null,history,
    window:{Capacitor:{getPlatform:()=>platform},addEventListener:(e,f)=>events[e]=f,scrollTo(){}},
    document:{querySelectorAll:()=>[]},backTab:()=> 'home',navigateForActivity:n=>{c.tab=n},
    render(){renders++;c.syncAndroidPageHistory()},setTimeout(){}});
  vm.runInContext(code,c);
  return {c,history,entries,render:()=>c.render(),get renders(){return renders}};
}
test('Android Back walks actual previous screens, leaving only at Home',()=>{
 const x=context(),{c}=x;x.render();c.navigateForActivity('performance');x.render();c.navigateForActivity('hist');x.render();
 assert.equal(c.window.gymLogAndroidBack(),true);assert.equal(c.tab,'performance');
 assert.equal(c.window.gymLogAndroidBack(),true);assert.equal(c.tab,'home');
 assert.equal(c.window.gymLogAndroidBack(),false);assert.equal(x.entries.length,3);
});
test('Android Back dismisses a modal or wheel without navigating or accepting a value',()=>{
 const {c,render}=context();render();c.navigateForActivity('log');render();
 let dismissed=0;c.document.querySelectorAll=()=>[{gymBackDismiss(){dismissed++},click(){assert.fail('must not commit wheel choice')}}];
 assert.equal(c.window.gymLogAndroidBack(),true);assert.equal(dismissed,1);assert.equal(c.tab,'log');
 c.document.querySelectorAll=()=>[];assert.equal(c.window.gymLogAndroidBack(),true);assert.equal(c.tab,'home');
});
test('Android Back ignores startup and non-Android, falls back safely on an orphan screen',()=>{
 const {c,render}=context();c.ready=false;assert.equal(c.window.gymLogAndroidBack(),true);c.ready=true;c.splashRunning=true;assert.equal(c.window.gymLogAndroidBack(),true);c.splashRunning=false;
 c.tab='today';render();assert.equal(c.window.gymLogAndroidBack(),true);assert.equal(c.tab,'plan');
 const web=context('web');web.render();assert.equal(web.c.window.gymLogAndroidBack(),true);assert.equal(web.entries.length,0);
});
test('Button face is inset, responsive, depressed rather than scaled, and respects motion settings',()=>{
 assert.match(html,/#app :is\(\.home-grid,\.performance-menu\) \.ab:not\(\.wide\)::before\{\s*content:"";position:absolute;inset:2\.5%/);
 assert.ok(html.includes('wireHomePress(button,stack,function()'));
 assert.ok(html.includes('>.alb{color:var(--appearance-text,var(--txt))}'));
 assert.match(html,/transform:translateY\(var\(--home-press-depth\)\)/);
 assert.match(html,/setTimeout\(openPage,hold\+releaseDuration\)/);
 assert.match(html,/var minimumPress=42,releaseDuration=72/);
 assert.match(html,/button.addEventListener\('pointerdown'/);
 assert.match(html,/home-press-down/);
 assert.doesNotMatch(html,/home-touch-ripple/);
 assert.match(html,/prefers-reduced-motion:reduce/);
 const java=fs.readFileSync('scripts/GymNavigationPlugin.java','utf8');
 assert.match(java,/getOnBackPressedDispatcher\(\).addCallback/);
 assert.match(java,/if \("false"\.equals\(result\)\) getActivity\(\).moveTaskToBack\(true\)/);
 assert.match(java,/performHapticFeedback\(HapticFeedbackConstants\.VIRTUAL_KEY\)/);
 assert.match(fs.readFileSync('scripts/build-native.mjs','utf8'),/registerPlugin\(GymNavigationPlugin.class\)/);
});
