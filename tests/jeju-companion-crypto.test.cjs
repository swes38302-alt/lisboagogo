const assert=require('node:assert/strict');
const { generateKeyPairSync }=require('node:crypto');
const test=require('node:test');
const cipher=require('../assets/jeju-share-crypto.js');
require('../assets/jeju-share-compat.js');

test('read-only fallback opens a native envelope and enforces the same authentication',async()=>{
    const pair=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
    const {d:secret,...publicKey}=pair.privateKey.export({format:'jwk'});
    const other=generateKeyPairSync('ec',{namedCurve:'prime256v1'}).privateKey.export({format:'jwk'}).d;
    const config={channel:'test-channel',publicKey};
    const snapshot={routes:'濟州行程',flights:'航班',ledger:'分帳'};
    const sealed=await cipher.seal(snapshot,config,Date.UTC(2026,11,17));
    const desc=Object.getOwnPropertyDescriptor(globalThis,'crypto');
    Object.defineProperty(globalThis,'crypto',{configurable:true,value:undefined});
    try{
        assert.deepEqual(await cipher.open(sealed,config,secret),snapshot);
        await assert.rejects(cipher.open(sealed,config,other));
        await assert.rejects(cipher.open({...sealed,updated:sealed.updated+1},config,secret));
        const changed=Buffer.from(sealed.sealed,'base64url');
        changed[0]^=1;
        await assert.rejects(cipher.open({...sealed,sealed:changed.toString('base64url')},config,secret));
        await assert.rejects(cipher.open(sealed,{...config,channel:'other-channel'},secret));
    }finally{Object.defineProperty(globalThis,'crypto',desc);}
});
