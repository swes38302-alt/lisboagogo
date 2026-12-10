/* The companion page only requests an encrypted projection, never reads the trip or writes data. */
(() => {
    const config=globalThis.JejuShareConfig;
    const values=()=>new URLSearchParams(location.hash.slice(1));
    const key=()=>values().get('k')||'';
    const validKey=value=>/^[A-Za-z0-9_-]{43}$/.test(value);
    const parser=new DOMParser();
    const elements=new Set('section header div small span h2 h3 article aside a p svg path nav strong b sup details summary'.split(' '));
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
    const fragment=markup=>{
        if(typeof markup!=='string'||markup.length>450000)throw new Error('Invalid snapshot');
        const parsed=parser.parseFromString(markup,'text/html');
        if(parsed.head.children.length)throw new Error('Unexpected head elements');
        const copy=node=>{
            if(node.nodeType===Node.TEXT_NODE)return document.createTextNode(node.textContent);
            if(node.nodeType!==Node.ELEMENT_NODE||!elements.has(node.localName))throw new Error('Unexpected element');
            const result=document.createElementNS(node.namespaceURI,node.localName);
            for(const attribute of node.attributes){
                if(!attrs.has(attribute.name) || (attribute.name==='href'&&!safeLink(attribute.value)))throw new Error('Unexpected attribute');
                result.setAttribute(attribute.name,attribute.value);
            }
            for(const child of node.childNodes) result.append(copy(child));
            return result;
        };
        const out=document.createDocumentFragment();
        for(const child of parsed.body.childNodes) out.append(copy(child));
        return out;
    };
    let lastEnvelope='',lastKey='',latest;
    const cacheName='jeju-companion-encrypted:v2:'+config.channel;
    const staleMessage='即時連線暫不可用，以下是最近備份，會繼續嘗試更新。';
    const requestError=(code)=>Object.assign(new Error(code),{code});
    async function fetchEnvelope(url,limit){
        const controller=typeof AbortController==='function'?new AbortController():null;
        let timer;
        try{
            return await Promise.race([
                (async()=>{
                    const r=await fetch(url,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',...(controller?{signal:controller.signal}:{})});
                    if(!r.ok)throw requestError('network');
                    const envelope=await r.json();
                    if(!envelope?.sealed)throw requestError('network');
                    return envelope;
                })(),
                new Promise((_,reject)=>{timer=setTimeout(()=>{controller?.abort();reject(requestError('network'));},limit);})
            ]);
        }finally{clearTimeout(timer);}
    }
    async function validate(envelope,secret){
        if(latest && secret===lastKey && envelope.sealed===lastEnvelope)return {snapshot:latest,envelope};
        let snapshot;
        try{snapshot=await JejuShareCrypto.open(envelope,config,secret);}
        catch{throw requestError('key-or-data');}
        try{for(const name of ['routes','flights','ledger'])fragment(snapshot[name]);}
        catch{throw requestError('invalid-snapshot');}
        return {snapshot:{...snapshot,updated:envelope.updated},envelope};
    }
    const get=(url,secret,limit)=>fetchEnvelope(url,limit).then(e=>validate(e,secret));
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const networkFast=(secret)=>Promise.any([get(config.endpoint,secret,6500),...(config.alternate?[delay(450).then(()=>get(config.alternate,secret,6000))]:[])]);
    const writeCache=envelope=>{try{localStorage.setItem(cacheName,JSON.stringify(envelope));}catch{}};
    function cachedCandidates(secret){
        const candidates=[];
        const read=reader=>{try{const envelope=JSON.parse(reader()||'null');if(envelope)candidates.push(validate(envelope,secret));}catch{}};
        read(()=>document.getElementById('share-envelope')?.content.textContent);
        read(()=>localStorage.getItem(cacheName));
        return candidates;
    }
    async function newest(candidates){
        const results=(await Promise.allSettled(candidates)).filter(x=>x.status==='fulfilled').map(x=>x.value);
        return results.sort((a,b)=>b.envelope.updated-a.envelope.updated)[0]||null;
    }
    async function fromBackup(secret){
        const candidates=[config.backup,config.remoteBackup].filter(Boolean).map(url=>get(url,secret,4300));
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
        if(!globalThis.crypto?.subtle)throw requestError('browser');
        try{return use(await networkFast(secret),secret,true);}
        catch(error){
            const fallback=await fromBackup(secret);
            if(fallback)return use(fallback,secret,false);
            if(error.errors?.some(e=>e.code==='key-or-data'))throw requestError('key-or-data');
            throw requestError('network');
        }
    }
    async function bootstrap(){
        const secret=key();
        if(!validKey(secret)||!globalThis.crypto?.subtle)return null;
        const value=await newest(cachedCandidates(secret));
        return value?{...use(value,secret,false),message:'先顯示最近備份，正在確認有沒有更新。'}:null;
    }
    function subscribe(refresh){
        if(!validKey(key()) || !('EventSource' in window))return ()=>{};
        const stream=new EventSource(config.endpoint);
        const changed=()=>refresh();
        stream.addEventListener('put',changed);
        stream.addEventListener('patch',changed);
        return ()=>stream.close();
    }
    globalThis.JejuShareAccess={
        load,bootstrap,fragment,subscribe,get hasKey(){return validKey(key());},
        activePage:()=>values().get('page')||'',
        hashFor:page=>{const p=new URLSearchParams(),secret=key();if(validKey(secret))p.set('k',secret);if(page)p.set('page',page);return '#'+p.toString();}
    };
})();
