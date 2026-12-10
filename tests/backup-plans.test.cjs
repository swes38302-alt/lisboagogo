const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Sync = require('../assets/trip-sync.js');
const html = fs.readFileSync(path.join(__dirname, '../葡猪.html'), 'utf8');
const context = {
    ref: value => ({ value }), computed: getter => ({ get value() { return getter(); } }),
    settings: { backupPlans: [{ id:'flowers', title:'賞花', fullDate:'', items:[] }, { id:'east', title:'東線', fullDate:'', items:[] }] },
    currentDayIdx:{ value:0 }, isReadOnly:{ value:false },
    days:{ value:[{ fullDate:'2026-12-17', title:'正式行程', items:[{ id:'meal', ticket:500, isPaid:true }] }] },
    cancelItineraryDrag(){}, crypto:{ randomUUID:()=>'new-id' }
};
const selection = html.slice(html.indexOf("const activeBackupId = ref('');"), html.indexOf("const todayDateKey=ref('');"));
const currentDay = html.slice(html.indexOf('const currentDay = computed('), html.indexOf('const currentDay = computed(') + 600).match(/const currentDay = computed\([\s\S]*?\}\);/)[0];
const api = vm.runInNewContext(selection + currentDay + '\n({ activeBackupId, activeBackupNumber, backupPlans, selectDateDay, selectBackupPlan, addBackupPlan, currentDay })', context);
const original = JSON.stringify(context.days.value);
api.selectBackupPlan('flowers');
assert.equal(api.currentDay.value.title, '賞花');
assert.equal(api.activeBackupNumber.value, 1);
api.currentDay.value.title = '我自己修改的賞花備案';
assert.equal(JSON.stringify(context.days.value), original);
api.selectBackupPlan('missing');
assert.equal(api.activeBackupId.value, 'flowers');
api.selectDateDay(0);
assert.equal(api.activeBackupId.value, '');
assert.equal(api.currentDay.value.title, '正式行程');
context.isReadOnly.value = true;
api.addBackupPlan();
assert.equal(api.backupPlans.value.length, 2);
api.selectBackupPlan('east'); // Browsing is allowed while locked.
assert.equal(api.currentDay.value.title, '東線');
context.isReadOnly.value = false;
api.addBackupPlan();
assert.equal(api.backupPlans.value.length, 3);
assert.equal(api.currentDay.value.fullDate, '');
assert.equal(api.currentDay.value.id, 'backup-new-id');
assert.equal(JSON.stringify(context.days.value), original);

const base = Sync.editable({ settings:context.settings, days:context.days.value, expenses:[{ id:'expense', amount:50 }] });
const local = Sync.clone(base), remote = Sync.clone(base);
local.settings.backupPlans[0].title = '本機賞花';
remote.settings.backupPlans[1].title = '遠端東線';
const merged = Sync.merge(base, local, remote);
assert.deepEqual(merged.conflicts, []);
assert.equal(merged.value.settings.backupPlans[0].title, '本機賞花');
assert.equal(merged.value.settings.backupPlans[1].title, '遠端東線');
assert.deepEqual(merged.value.days, base.days);
assert.deepEqual(merged.value.expenses, base.expenses);
assert(html.includes("backupId ? 'before-delete-backup-plan' : 'before-delete-day'"));
assert(html.includes('currentTripId.value !== tripId) return;'));
assert(html.includes('if(backupId) { settings.backupPlans = backupPlans.value.filter'));
assert(html.includes('備案獨立保存，不會改動正式日期，也不計入分帳。'));
assert(html.includes('v-if="item.optional"'));
const accessNotice = html.match(/<nav v-if="item\.accessNotice === 'seogwipo-yongmeori'"[\s\S]*?<\/nav>/)?.[0];
assert(accessNotice, 'The selected coast card must show its notice in both display modes');
assert.match(accessNotice, /href="https:\/\/www\.instagram\.com\/6sot_official\/"[^>]+>查今日開放時間/);
assert.match(accessNotice, /href="https:\/\/eticket\.seogwipo\.go\.kr\/contents\?bmcode=dragon"/);
assert.equal((accessNotice.match(/target="_blank" rel="noopener noreferrer"/g)||[]).length, 2);
assert(html.includes('version !== mapDrawVersion'));
assert(html.includes('createPopupContent(pt.item, dayIndex, backupNumber)'));
console.log('PASS backup selection, lock-safe browsing, independent editing, merge preservation, guarded deletion and map plan labels.');
