const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const test=require('node:test');
const vm=require('node:vm');
const FamilyLedger=require('../assets/family-ledger.js');
const source=fs.readFileSync(path.join(__dirname,'../assets/jeju-share-publish.js'),'utf8');
const from=source.indexOf('const arr =');
const to=source.indexOf('    return {projectSupplements,renderFlights,renderLedger};',from);
const {projectLedger,renderLedger}=vm.runInNewContext(source.slice(from,to)+'\n({projectLedger,renderLedger})',{FamilyLedger});
const groups=[{id:'household',name:'乙家',representative:'乙',members:['乙','丙']}];
const equal={version:1,mode:'equal',entries:[{key:'p:乙',weight:1},{key:'p:丁',weight:1}]};
const amount={version:1,mode:'amount',entries:[{key:'g:household',weight:2},{key:'p:丁',weight:1}]};
const expense=(item,extra={})=>({item,payer:'甲',splitType:'shared',originalCurrency:'TWD',originalAmount:995,allocation:equal,...extra});
const fixture={
    participants:['甲','乙','丙','丁','戊'],
    'settings/ledgerGroups':groups,
    'settings/ledgerPayments':[{from:'乙',to:'甲',amount:100,note:'私人還款備註'}],
    'settings/rate':0.024875,
    expenses:[
        expense('橘子農場入場費',{originalCurrency:'KRW',amount:40000,originalAmount:40000,note:'私人費用備註',receipts:['private-proof']}),
        expense('指定金額',{originalAmount:99,allocation:amount,expensePhase:'after'}),
        expense('全體均分',{allocation:null}),
        expense('已結清項目',{isSettled:true}),
        expense('已取消項目',{isCancelled:true}),
        expense('私人項目',{splitType:'personal'}),
        expense('待確認項目',{allocation:{...equal,entries:[{key:'p:已刪除',weight:1}]}}),
        expense('<script>危險標題</script>',{originalAmount:5,allocation:null})
    ],
};
const plain=value=>JSON.parse(JSON.stringify(value));
test('companion exposes editor shares, dates/estimates and only matching account indexes',()=>{
    const baseline=JSON.stringify(fixture);
    const ledger=projectLedger(fixture);
    assert.equal(JSON.stringify(fixture),baseline);
    const household=ledger.accounts.find(a=>a.name==='乙家');
    assert.deepEqual(plain(household.group),{representative:'乙',size:2});
    assert.equal(household.repaid,100);
    assert.equal(household.diff,household.paid-household.owed+100);
    const [two,weighted,all,settled,cancelled,invalid]=ledger.shared;
    assert.equal(two.krw,40000);
    assert.equal(two.estimate,true);
    assert.deepEqual(plain(two.shares),[{name:'乙',twd:498},{name:'丁',twd:497}]);
    const accountNames=r=>plain(r.related).map(index=>ledger.accounts.find(a=>a.index===index).name).sort();
    assert.deepEqual(accountNames(two),['丁','乙家','甲'].sort());
    assert.deepEqual(accountNames(weighted),accountNames(two));
    assert.equal(all.related.length,ledger.accounts.length);
    assert.deepEqual(plain(weighted.shares),[{name:'乙家',twd:66},{name:'丁',twd:33}]);
    assert.equal(settled.shares.length,2);
    assert.equal(cancelled.shares.length,0);
    assert.equal(invalid.shares.length,0);
    assert.equal(ledger.shared.length,7);
    assert.equal(ledger.needsReview,1);
});
test('companion markup renders expandable details and summaries, never personal expenses or receipts',()=>{
    const html=renderLedger(projectLedger(fixture));
    assert.match(html,/<details class="ledger-account"[^>]*>[\s\S]*?乙家[\s\S]*?已還／收款淨額 NT\$ 100/);
    assert.match(html,/<section class="info-card breakdown ledger-expenses" id="ledger-expenses">/);
    assert.match(html,/<summary class="ledger-expense-heading" aria-label="橘子農場入場費：分攤明細（乙、丁）">[\s\S]*?₩ 40,000[\s\S]*?ledger-expense-beneficiaries">乙、丁<\/strong>[\s\S]*?≈ NT\$ 995[\s\S]*?ledger-expense-toggle[\s\S]*?NT\$ 498[\s\S]*?NT\$ 497/);
    assert.match(html,/全體均分的尾差在總結算統一分配/);
    assert.match(html,/已取消・不列入分帳/);
    assert.match(html,/&lt;script&gt;危險標題&lt;\/script&gt;/);
    assert.doesNotMatch(html,/<script>|私人項目|私人費用備註|私人還款備註|private-proof|g:household|<input|contenteditable/);
});
