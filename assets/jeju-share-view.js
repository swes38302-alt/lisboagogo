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
    async function load(){
        const secret=key();
        if(!validKey(secret))throw new Error('missing-share-key');
        const r=await fetch(config.endpoint,{cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
        if(!r.ok)throw new Error('snapshot unavailable');
        const envelope=await r.json();
        if(!envelope)throw new Error('snapshot missing');
        if(latest && secret===lastKey && envelope.sealed===lastEnvelope)return latest;
        const snapshot=await JejuShareCrypto.open(envelope,config,secret);
        for(const name of ['routes','flights','ledger'])fragment(snapshot[name]);
        lastEnvelope=envelope.sealed;
        lastKey=secret;
        latest={...snapshot,updated:envelope.updated};
        return latest;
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
        load,fragment,subscribe,get hasKey(){return validKey(key());},
        activePage:()=>values().get('page')||'',
        hashFor:page=>{const p=new URLSearchParams(),secret=key();if(validKey(secret))p.set('k',secret);if(page)p.set('page',page);return '#'+p.toString();}
    };
})();
