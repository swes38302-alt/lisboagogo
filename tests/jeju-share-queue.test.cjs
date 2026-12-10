const assert=require('node:assert/strict');
const {test}=require('node:test');
const {create}=require('../assets/jeju-share-queue.js');

function harness(){
    let next=0,online=true;
    const scheduled=new Map(),states=[],markers=[],attempts=[];
    const queue=create({
        schedule:(fn,delay)=>{const id=++next;scheduled.set(id,{fn,delay});return id;},
        unschedule:id=>scheduled.delete(id),
        publish:()=>new Promise((resolve,reject)=>attempts.push({resolve,reject})),
        online:()=>online,status:x=>states.push(x),remember:x=>markers.push(x),
        retries:[100,200,300]
    });
    const fire=()=>{const [id,task]=[...scheduled][0];scheduled.delete(id);return task.fn();};
    return {queue,states,markers,attempts,fire,scheduled,setOnline:x=>{online=x;}};
}

test('A retained publication is retried automatically until storage acknowledges it',async()=>{
    const h=harness();
    h.queue.request();
    const first=h.fire();
    h.attempts[0].reject(new Error('offline on first write'));
    await first;
    assert.equal(h.queue.pending,true);
    assert.deepEqual(h.markers,[true]);
    assert.equal(h.states.at(-1),'retrying');
    assert.equal([...h.scheduled.values()][0].delay,100);
    const second=h.fire();
    h.attempts[1].reject(new Error('companion write conflict'));
    await second;
    assert.equal([...h.scheduled.values()][0].delay,200);
    const third=h.fire();
    h.attempts[2].resolve();
    await third;
    assert.deepEqual(h.markers,[true,false]);
    assert.equal(h.states.at(-1),'published');
    assert.equal(h.queue.pending,false);
});

test('An edit made during publication is never acknowledged by an older snapshot',async()=>{
    const h=harness();
    h.queue.request();
    const first=h.fire();
    h.queue.request();
    h.attempts[0].resolve();
    await first;
    assert.equal(h.queue.pending,true);
    assert.notEqual(h.states.at(-1),'published');
    assert.deepEqual(h.markers,[true,true]);
    const second=h.fire();
    h.attempts[1].resolve();
    await second;
    assert.equal(h.states.at(-1),'published');
    assert.deepEqual(h.markers,[true,true,false]);
});

test('Returning online wakes a pending publication without any user action',async()=>{
    const h=harness();
    h.setOnline(false);
    h.queue.request();
    assert.equal(h.states.at(-1),'offline');
    assert.equal(h.scheduled.size,0);
    h.setOnline(true);
    h.queue.wake();
    const first=h.fire();
    h.attempts[0].resolve();
    await first;
    assert.equal(h.states.at(-1),'published');
});
