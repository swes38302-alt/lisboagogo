const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const TripMapLinks=require('../assets/map-links.js');
const html=fs.readFileSync(path.join(__dirname,'../葡猪.html'),'utf8');
const slice=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));

function setup(item) {
  const alerts=[];
  const c={
    TripMapLinks, alert:message=>alerts.push(message), isReadOnly:{value:false}, showManualPinModal:{value:false},
    manualPinData:{},manualPinMode:{},manualPinTargetItem:{value:null},
    currentDay:{value:{fullDate:'2026-12-19',items:[item]}}, currentTripId:{value:'JEJU'}, activeBackupId:{value:''},
    viewMode:{value:'plan'},
  };
  const api=vm.runInNewContext(slice('const checkLocation =','const isConnectedToNext')+slice('const openManualPinForItem =','const getAutomaticTheme =')+
    '({checkLocation,openManualPinForItem,cancelManualPin,confirmManualPin,clearManualPin})',c);
  return {c,api,alerts};
}

test('Show manual positioning only on a failed lookup, or to edit an existing manual pin',()=>{
  const tools=slice('<div v-if="item.isManualPin || item.error" class="location-tools">','<div v-if="!isReadOnly || hasItineraryDetailValue(item.note)');
  assert.match(tools,/v-if="!isReadOnly && \(item.error \|\| item.isManualPin\)"[^>]*openManualPinForItem\(item\)/);
  assert.match(tools,/v-if="!isReadOnly && item.isManualPin"[^>]*clearManualPin\(item\)/);
  assert.match(html,/for="manual-pin-lat"/);
  assert.match(html,/for="manual-pin-lon"/);
});

test('Coordinates can be entered or edited without geocoding and preserve card identity and fields',async()=>{
  const item={id:1,location:'가문동상4길',activity:'原本的卡片',ticket:123,note:'原本的備註',error:false};
  const {c,api}=setup(item);
  api.openManualPinForItem(item);
  assert.equal(c.manualPinMode.value,'coord');
  assert.equal(c.manualPinData.name,item.location);
  Object.assign(c.manualPinData,{lat:'33.4838',lon:'126.3894'});
  await api.confirmManualPin();
  assert.deepEqual(item,{id:1,location:'가문동상4길',activity:'原本的卡片',ticket:123,note:'原本的備註',error:false,isManualPin:true,lat:33.4838,lon:126.3894});
  api.openManualPinForItem(item);
  assert.equal(c.manualPinData.lat,'33.4838');
  assert.equal(c.manualPinData.lon,'126.3894');
  assert.match(TripMapLinks.build(item,{mapProvider:'naver'}).href,/33\.4838%2C126\.3894$/);
  Object.assign(c.manualPinData,{lat:'90.1',lon:'0'});
  await api.confirmManualPin();
  assert.equal(item.lat,33.4838);
  Object.assign(c.manualPinData,{lat:'0',lon:'0',name:'修正地址'});
  await api.confirmManualPin();
  assert.deepEqual([item.lat,item.lon,item.location,item.ticket],[0,0,'修正地址',123]);
});

test('Reject a changed itinerary or read-only card, but resolve the right card after refresh',async()=>{
  const old={id:1,activity:'景點',location:'原地址'};
  const {c,api,alerts}=setup(old);
  api.openManualPinForItem(old);
  const current={...old,note:'遠端新增備註'};
  c.currentDay.value.items=[current];
  Object.assign(c.manualPinData,{lat:'33.4',lon:'126.3'});
  await api.confirmManualPin();
  assert.equal(old.lat,undefined);
  assert.equal(current.lat,33.4);
  assert.equal(current.note,'遠端新增備註');
  api.openManualPinForItem(current);
  c.activeBackupId.value='east';
  await api.confirmManualPin();
  assert.match(alerts[0],/未儲存/);
  c.isReadOnly.value=true;
  api.openManualPinForItem(current);
  assert.equal(c.showManualPinModal.value,false);
});

test('A delayed lookup cannot invalidate a hand-entered pin; direct NAVER links skip lookup',async()=>{
  const item={id:1,location:'搜尋不到的地址',error:false};
  const {c,api}=setup(item);
  let finish,calls=0;
  c.fetch=()=>{calls++;return new Promise(resolve=>{finish=resolve;});};
  const pending=api.checkLocation(item);
  api.openManualPinForItem(item);
  Object.assign(c.manualPinData,{lat:'33.4',lon:'126.3'});
  await api.confirmManualPin();
  finish({ok:true,json:async()=>[]});
  await pending;
  assert.equal(item.error,false);
  await api.checkLocation({location:'https://map.naver.com/p/entry/place/21697562'});
  assert.equal(calls,1);
});
