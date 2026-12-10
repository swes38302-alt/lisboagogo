/* The companion page only requests an encrypted projection, never reads the trip or writes data. */
(() => {
    const config=globalThis.JejuShareConfig;
    const values=()=>new URLSearchParams(location.hash.slice(1));
    const key=()=>values().get('k')||'';
    const validKey=value=>/^[A-Za-z0-9_-]{43}$/.test(value);
    const htmlNamespace='http://www.w3.org/1999/xhtml';
    const svgNamespace='http://www.w3.org/2000/svg';
    const htmlElements=new Set('section header div small span h2 h3 article aside a p nav strong b sup details summary'.split(' '));
    const svgElements=new Set(['svg','path']);
    const attrs=new Set('id class data-index data-day aria-labelledby aria-label aria-hidden href target rel width height viewBox fill stroke stroke-width d'.split(' '));
    const mapHosts=new Set(['map.naver.com','m.map.naver.com','naver.me']);
    const allowedOfficial=new Set([
        'https://www.jeju.go.kr/tool/halla/cctv_05.html',
        'https://www.jjpolice.go.kr/jjpolice/notice/traffic.htm',
        'https://www.instagram.com/6sot_official/',
        'https://eticket.seogwipo.go.kr/contents?bmcode=dragon'
    ]);
    const safeLink=href=>{
        if(href==='#city')return true;
        try{
            const u=new URL(href);
            return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(mapHosts.has(u.hostname)||allowedOfficial.has(u.href));
        }catch{return false;}
    };
    const badMarkup=reason=>Object.assign(new Error('Invalid share markup'),{reason});
    const fragment=markup=>{
        if(typeof markup!=='string'||markup.length>450000)throw badMarkup('payload');
        // Inert fragments do not run iOS's full-document telephone detection.
        // Do not insert/adopt the template nodes: reconstruct allowlisted markup.
        const template=document.createElement('template');
        template.innerHTML=markup;
        const copy=node=>{
            if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.textContent);
            if(node.nodeType!==Node.ELEMENT_NODE)throw badMarkup('node');
            const {namespaceURI,localName}=node;
            if(!(namespaceURI===htmlNamespace&&htmlElements.has(localName))&&
                !(namespaceURI===svgNamespace&&svgElements.has(localName)))throw badMarkup('element');
            const result=document.createElementNS(namespaceURI,localName);
            const attributes=node.attributes;
            for(let i=0;i<attributes.length;i++){
                const attribute=attributes.item(i);
                if(attribute.namespaceURI||!attrs.has(attribute.name))throw badMarkup('attribute');
                if(attribute.name==='href'&&(namespaceURI!==htmlNamespace||localName!=='a'||!safeLink(attribute.value)))throw badMarkup('link');
                result.setAttribute(attribute.name,attribute.value);
            }
            for(let child=node.firstChild;child;child=child.nextSibling)result.appendChild(copy(child));
            return result;
        };
        const out=document.createDocumentFragment();
        for(let child=template.content.firstChild;child;child=child.nextSibling)out.appendChild(copy(child));
        return out;
    };
    let lastEnvelope='',lastKey='',latest;
    const cacheName='jeju-companion-encrypted:v2:'+config.channel;
    const staleMessage='即時連線暫不可用，以下是最近備份，會繼續嘗試更新。';
    const requestError=(code)=>Object.assign(new Error(code),{code});
    const canDecrypt=()=>!!(globalThis.crypto?.subtle || globalThis.JejuShareCompat);
    const diagnostic={};
    const allowedErrors=new Set(['key-or-data','invalid-snapshot','timeout','blocked','redirect','invalid-json','empty']);
    const markupReasons=new Set(['payload','node','element','attribute','link']);
    const diagnosticCode=error=>{
        if(error?.code==='invalid-snapshot'&&/^(routes|flights|ledger)\/(payload|node|element|attribute|link|dom)$/.test(error.detail||''))
            return error.code+'/'+error.detail;
        return allowedErrors.has(error?.code)||/^http-[1-5][0-9]{2}$/.test(error?.code||'')?error.code:'unknown';
    };
    const track=(source,promise)=>promise.then(value=>{diagnostic[source]='ok';return value;},error=>{
        diagnostic[source]=diagnosticCode(error);
        throw error;
    });
    async function fetchEnvelope(url,limit){
        const controller=typeof AbortController==='function'?new AbortController():null;
        let timer;
        try{
            return await Promise.race([
                (async()=>{
                    let r;
                    try{r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'manual',...(controller?{signal:controller.signal}:{})});}
                    catch{throw requestError('blocked');}
                    if(r.type==='opaqueredirect'||(r.status>=300&&r.status<400))throw requestError('redirect');
                    if(!r.ok)throw requestError('http-'+r.status);
                    let envelope;
                    try{envelope=await r.json();}catch{throw requestError('invalid-json');}
                    if(!envelope?.sealed)throw requestError('empty');
                    return envelope;
                })(),
                new Promise((_,reject)=>{timer=setTimeout(()=>{reject(requestError('timeout'));controller?.abort();},limit);})
            ]);
        }finally{clearTimeout(timer);}
    }
    async function validate(envelope,secret){
        if(latest && secret===lastKey && envelope.sealed===lastEnvelope)return {snapshot:latest,envelope};
        let snapshot;
        try{snapshot=await JejuShareCrypto.open(envelope,config,secret);}
        catch{throw requestError('key-or-data');}
        for(const name of ['routes','flights','ledger']){
            try{fragment(snapshot[name]);}
            catch(error){
                const reason=markupReasons.has(error?.reason)?error.reason:'dom';
                throw Object.assign(requestError('invalid-snapshot'),{detail:name+'/'+reason});
            }
        }
        return {snapshot:{...snapshot,updated:envelope.updated},envelope};
    }
    const get=(source,url,secret,limit)=>track(source,fetchEnvelope(url,limit).then(e=>validate(e,secret)));
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    // Do not require newer Safari's Promise.any or AggregateError to use a mirror.
    const firstSuccess=jobs=>new Promise((resolve,reject)=>{
        const errors=[];let pending=jobs.length;
        for(const job of jobs)job.then(resolve,error=>{
            errors.push(error);
            if(--pending===0)reject(Object.assign(requestError('network'),{errors}));
        });
    });
    const networkFast=secret=>firstSuccess([get('LIVE',config.endpoint,secret,6500),...(config.alternate?[delay(450).then(()=>get('MIRROR',config.alternate,secret,6000))]:[])]);
    const writeCache=envelope=>{try{localStorage.setItem(cacheName,JSON.stringify(envelope));}catch{}};
    function cachedCandidates(secret){
        const candidates=[];
        const read=(source,reader)=>{try{
            const envelope=JSON.parse(reader()||'null');
            if(envelope)candidates.push(track(source,validate(envelope,secret)));
            else diagnostic[source]='empty';
        }catch{diagnostic[source]='blocked';}};
        read('HTML',()=>document.getElementById('share-envelope')?.content.textContent);
        read('STORAGE',()=>localStorage.getItem(cacheName));
        return candidates;
    }
    async function newest(candidates){
        const results=(await Promise.all(candidates.map(p=>p.catch(()=>null)))).filter(Boolean);
        return results.sort((a,b)=>b.envelope.updated-a.envelope.updated)[0]||null;
    }
    async function fromBackup(secret){
        const candidates=[['BACKUP',config.backup],['RAW',config.remoteBackup]].filter(([,url])=>url).map(([source,url])=>get(source,url,secret,4300));
        return newest([...candidates,...cachedCandidates(secret)]);
    }
    function use({snapshot,envelope},secret,live){
        if(!latest || secret!==lastKey || snapshot.updated>=latest.updated){
            latest=snapshot;lastKey=secret;lastEnvelope=envelope.sealed;
            writeCache(envelope);
        }
        return {...latest,backup:!live,message:live?'':staleMessage};
    }
    async function load(){
        const secret=key();
        if(!validKey(secret))throw requestError('missing-share-key');
        if(!canDecrypt())throw requestError('browser');
        try{return use(await networkFast(secret),secret,true);}
        catch(error){
            const fallback=await fromBackup(secret);
            if(fallback)return use(fallback,secret,false);
            const codes=Object.values(diagnostic);
            if(codes.includes('key-or-data'))throw requestError('key-or-data');
            if(codes.some(code=>code.startsWith('invalid-snapshot')))throw requestError('invalid-snapshot');
            throw requestError('network');
        }
    }
    async function bootstrap(){
        const secret=key();
        if(!validKey(secret)||!canDecrypt())return null;
        const value=await newest(cachedCandidates(secret));
        return value?{...use(value,secret,false),message:'先顯示最近備份，正在確認有沒有更新。'}:null;
    }
    function subscribe(refresh){
        if(!validKey(key()) || !('EventSource' in window))return ()=>{};
        let stream;
        try{stream=new EventSource(config.endpoint);}catch{return ()=>{};}
        const changed=()=>refresh();
        stream.addEventListener('put',changed);
        stream.addEventListener('patch',changed);
        return ()=>stream.close();
    }
    globalThis.JejuShareAccess={
        load,bootstrap,fragment,subscribe,get hasKey(){return validKey(key());},
        diagnostics:()=>['JEJU-S7',...Object.keys(diagnostic).sort().map(key=>key+':'+diagnostic[key])].join(' · '),
        activePage:()=>values().get('page')||'',
        hashFor:page=>{const p=new URLSearchParams(),secret=key();if(validKey(secret))p.set('k',secret);if(page)p.set('page',page);return '#'+p.toString();}
    };
})();
