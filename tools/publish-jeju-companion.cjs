require('../assets/family-ledger.js');
require('../assets/map-links.js');
require('../assets/jeju-share-config.js');
require('../assets/jeju-share-crypto.js');
require('../assets/jeju-share-publish.js');
globalThis.JejuCompanionPublish.publishLatest().then(()=>{
    console.log('Encrypted Jeju companion snapshot is current.');
}).catch(error=>{
    console.error(error.message);
    process.exitCode=1;
});
