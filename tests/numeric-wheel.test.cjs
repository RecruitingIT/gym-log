// Run with: node --test tests/numeric-wheel.test.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const helper = source.match(/^function numericWheelMotion\([\s\S]*?^\}/m)[0];

function simulate(boosted, moves, pause, cancelGesture=false) {
  let time=100, seq=0, queue=new Map(), scroll=100, selected=-1, vibrations=[], events={};
  const count=100, step=20;
  const wheel={
    children:Array.from({length:count+1},(_,i)=>({classList:{
      add(){selected=i;}, remove(){if(selected===i)selected=-1;}
    }})),
    querySelector(){return selected<0?null:this.children[selected];},
    addEventListener(n,fn){events[n]=fn;},
    setPointerCapture(){}
  };
  Object.defineProperty(wheel,'scrollTop',{
    get(){return scroll;},
    set(v){scroll=Math.max(0,Math.min(count*step,v));}
  });
  const ctx={wheel,step,count,boosted,performance:{now:()=>time},
    navigator:{vibrate:n=>vibrations.push(n)},
    requestAnimationFrame:fn=>{queue.set(++seq,fn);return seq;},
    cancelAnimationFrame:id=>queue.delete(id)};
  const motion=vm.runInNewContext(helper+'\nvar motion=numericWheelMotion(wheel,step,count,boosted,true);motion.bind();motion;',ctx);
  const evt=y=>({clientY:y,pointerId:1,preventDefault(){}});
  motion.paint();events.pointerdown(evt(100));
  for(const [dt,y] of moves){time+=dt;events.pointermove(evt(y));events.scroll();}
  time+=pause;
  events[cancelGesture?'pointercancel':'pointerup'](evt(0));
  for(let n=0;queue.size&&n<500;n++){
    time+=16;const jobs=[...queue.values()];queue.clear();
    jobs.forEach(f=>f(time));events.scroll();
  }
  assert.equal(queue.size,0,'animation must settle');
  assert.equal(scroll, motion.index()*step,'scroll must snap to a row');
  assert.equal(selected,motion.index(),'selected row must match index');
  return {scroll,index:motion.index(),vibrations};
}

test('fast weight flick travels further than ordinary repetition flick',()=>{
  const moves=[[16,80],[16,40]];
  assert.ok(simulate(true,moves,10).scroll>simulate(false,moves,10).scroll);
});

test('slow, reverse, cancelled and edge gestures settle correctly',()=>{
  for(const boosted of [false,true]){
    assert.equal(simulate(boosted,[[15,98]],0).scroll,100);
    assert.equal(simulate(boosted,[[30,80]],100).scroll,140);
    assert.equal(simulate(boosted,[[16,75]],0,true).scroll,160);
    assert.equal(simulate(boosted,[[16,-1000]],0).scroll,2000);
    assert.equal(simulate(boosted,[[16,130],[16,170]],10).scroll,0);
  }
});

test('all three numeric selectors use the shared motion helper',()=>{
  assert.equal((source.match(/var motion=numericWheelMotion\(/g)||[]).length,3);
});
