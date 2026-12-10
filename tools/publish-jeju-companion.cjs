require('../assets/family-ledger.js');
require('../assets/map-links.js');
require('../assets/jeju-share-config.js');
require('../assets/jeju-share-crypto.js');
require('../assets/jeju-share-publish.js');
const path=require('node:path');
const fs=require('node:fs/promises');
globalThis.JejuCompanionPublish.publishLatest().then(async()=>{
    if(process.argv.includes('--mirror')){
        const response=await fetch(globalThis.JejuShareConfig.endpoint,{cache:'no-store',signal:AbortSignal.timeout(12000)});
        if(!response.ok)throw new Error('Encrypted backup could not be read');
        const envelope=await response.json();
        if(envelope?.version!==1||!Number.isSafeInteger(envelope.updated)||!['x','y','nonce','sealed'].every(k=>typeof envelope[k]==='string'&&/^[\w-]+$/.test(envelope[k])))throw new Error('Invalid encrypted backup');
        const {version,updated,x,y,nonce,sealed}=envelope;
        await fs.writeFile(path.join(__dirname,'../jeju-companion-backup.json'),JSON.stringify({version,updated,x,y,nonce,sealed})+'\n');
    }
    console.log('Encrypted Jeju companion snapshot is current.');
}).catch(error=>{
    console.error(error.message);
    process.exitCode=1;
});
