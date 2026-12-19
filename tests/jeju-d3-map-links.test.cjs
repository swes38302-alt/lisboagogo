const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { checkViewer } = require('../tools/check-jeju-viewer.cjs');

const html = fs.readFileSync(path.join(__dirname, '../jeju.html'), 'utf8');
checkViewer(html);
assert.throws(() => checkViewer(html.replace('const formatMapActions=', 'const formatMapActions =')), /CSP is out of date/);
const start = html.indexOf('  const d3NaverPins=');
const end = html.indexOf('  const formatLunchChoice=', start);
assert.ok(start >= 0 && end > start);
const format = vm.runInNewContext(html.slice(start, end) + '\nformatMapActions', {Node: {TEXT_NODE: 3}});
const branch = '은희네해장국 외도점';
const old = 'https://map.naver.com/p/search/33.4881642%2C126.4333527';
const direct = 'https://map.naver.com/p/entry/place/1231313602';
const card = (href, label, day = '#d3') => ({
  href,
  closest: selector => selector === day,
  previousElementSibling: {matches: selector => selector === '.location', textContent: label},
  getAttribute(name) { return name === 'href' ? this.href : null; },
  target: '_blank',
  removeAttribute(name) { if (name === 'target') this.target = ''; },
  lastChild: {nodeType: 3, textContent: ' NAVER Map'},
});
const breakfast = card(old, branch);
const movedPin = card('https://map.naver.com/p/search/33.49%2C126.43', branch);
const renamed = card(old, '另一間店');
const otherDay = card(old, branch, '#d2');
const parking = card(direct, '');
const coast = card('https://map.naver.com/p/search/33.2334272%2C126.313741', '용머리해안 제주 서귀포시 안덕면 사계리 112-3');
const cafe = card('https://map.naver.com/p/search/33.23923%2C126.3192943', '원앤온리 제주 서귀포시 안덕면 산방로 141');
const dinner = card('https://map.naver.com/p/search/33.491524%2C126.52702', '대원가');
const roadAddress = '제주 제주시 애월읍 가문동상4길';
const returning = card('https://map.naver.com/p/search/' + encodeURIComponent(roadAddress + ', 63050'), roadAddress + ', 63050');
format({querySelectorAll: () => [breakfast, movedPin, renamed, otherDay, parking, coast, cafe, dinner, returning]});
assert.equal(breakfast.href, 'https://map.naver.com/p/search/' + encodeURIComponent(branch));
assert.equal(breakfast.lastChild.textContent.trim(), '地圖導航');
assert.equal(movedPin.href, 'https://map.naver.com/p/search/33.49%2C126.43');
assert.equal(renamed.href, old);
assert.equal(otherDay.href, old);
assert.equal(parking.href, direct);
assert.equal(coast.href, 'https://map.naver.com/p/search/' + encodeURIComponent('용머리해안'));
assert.equal(cafe.href, 'https://map.naver.com/p/search/' + encodeURIComponent('원앤온리'));
assert.equal(dinner.href, 'https://map.naver.com/p/entry/place/19863472');
assert.equal(returning.href, 'https://map.naver.com/p/search/' + encodeURIComponent(roadAddress));
assert.equal(otherDay.target, '_blank');
assert.ok([breakfast, parking, coast, cafe, dinner, returning].every(button => button.target === ''));
console.log('Jeju D3 NAVER link regression checks passed');
