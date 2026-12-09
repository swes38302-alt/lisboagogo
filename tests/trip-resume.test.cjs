const test=require('node:test');
const assert=require('node:assert/strict');
const {openTrip,openView,tripToday}=require('../assets/trip-sync.js');

const itinerary=(location,roomCode,dates,timeZone)=>({settings:{location,roomCode,timeZone},days:dates.map(fullDate=>({fullDate}))});
const dates=['2026-12-17','2026-12-18','2026-12-19','2026-12-20'];
const trips={osaka:itinerary('大阪','OSAKA',['2026-11-01','2026-11-05']),jeju:itinerary('濟州','JEJU',dates,'Asia/Seoul')};
const before=new Date('2026-12-09T12:00:00Z'), crossing=new Date('2026-12-18T15:15:00Z');

test('a stale Osaka room query does not override the last visited trip',()=>{
  assert.equal(openTrip({trips,savedId:'jeju',room:'osaka',now:before}),'jeju');
  assert.equal(openTrip({trips,room:'osaka',now:before}),'osaka');
  assert.equal(openTrip({trips,savedId:'jeju',room:'osaka',pinned:true,now:before}),'osaka');
});

test('during travel today wins on startup, using destination rather than Taiwan time',()=>{
  assert.equal(tripToday(trips.jeju.settings,crossing),'2026-12-19');
  assert.equal(tripToday({location:'台灣'},crossing),'2026-12-18');
  assert.equal(tripToday({location:'大阪',timeZone:'bogus'},crossing),'2026-12-19');
  assert.equal(openTrip({trips,savedId:'osaka',room:'osaka',now:crossing}),'jeju');
  assert.equal(openTrip({trips,now:before}),'jeju');
});

test('last subpage and backup resume outside travel; startup today, manual selection and sync stay separate',()=>{
  const shared={days:trips.jeju.days,backups:[{id:'rain'}],saved:{date:dates[1],view:'map',backup:'rain'}};
  assert.deepEqual(openView({...shared,today:'2026-12-09',preferToday:true}),{date:dates[1],view:'map',backup:'rain'});
  assert.deepEqual(openView({...shared,today:dates[2],preferToday:true}),{date:dates[2],view:'plan',backup:''});
  assert.deepEqual(openView({...shared,today:dates[2],preferToday:true,keep:{date:dates[3],view:'map',backup:'rain'}}),{date:dates[3],view:'map',backup:'rain'});
  assert.deepEqual(openView({...shared,today:'2026-12-09',backups:[]}),{date:dates[1],view:'map',backup:''});
});
