require('../assets/family-ledger.js');
require('../assets/map-links.js');
require('../assets/jeju-share-config.js');
require('../assets/jeju-share-crypto.js');
require('../assets/jeju-share-publish.js');
const path=require('node:path');
const fs=require('node:fs/promises');
const {checkViewer}=require('./check-jeju-viewer.cjs');
Promise.resolve().then(()=>{
    if(process.argv.includes('--mirror'))checkViewer();
    return globalThis.JejuCompanionPublish.publishLatest();
}).then(async()=>{
    if(process.argv.includes('--mirror')){
        const response=await fetch(globalThis.JejuShareConfig.endpoint,{cache:'no-store',signal:AbortSignal.timeout(12000)});
        if(!response.ok)throw new Error('Encrypted backup could not be read');
        const envelope=await response.json();
        if(envelope?.version!==1||!Number.isSafeInteger(envelope.updated)||!['x','y','nonce','sealed'].every(k=>typeof envelope[k]==='string'&&/^[\w-]+$/.test(envelope[k])))throw new Error('Invalid encrypted backup');
        const {version,updated,x,y,nonce,sealed}=envelope;
        const backup=JSON.stringify({version,updated,x,y,nonce,sealed});
        const page=path.join(__dirname,'../jeju.html');
        const html=await fs.readFile(page,'utf8');
        const marker=/<template id="share-envelope">[^<]*<\/template>/;
        if(!marker.test(html))throw new Error('Embedded share backup marker missing');
        const updatedHtml=html.replace(marker,()=>'<template id="share-envelope">'+backup+'</template>');
        if(updatedHtml!==html)await fs.writeFile(page,updatedHtml);
        await fs.writeFile(path.join(__dirname,'../jeju-companion-backup.json'),backup+'\n');
    }
    console.log('Encrypted Jeju companion snapshot is current.');
}).catch(error=>{
    console.error(error.message);
    process.exitCode=1;
});
