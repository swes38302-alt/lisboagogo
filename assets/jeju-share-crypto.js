/* Encrypt the Jeju-only projection; the recipient key lives in the URL fragment. */
(function (root) {
    const format = /^[\w-]+$/;
    const encode = bytes => {
        let raw = '';
        for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
        return btoa(raw).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    };
    const decode = value => {
        if(typeof value !== 'string' || !format.test(value)) throw new Error('Invalid encoded data');
        return Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')), ch=>ch.charCodeAt(0));
    };
    const algorithm = {name:'ECDH',namedCurve:'P-256'};
    const ecdh = async (peer, local, usage) => {
        const publicKey = await crypto.subtle.importKey('jwk',peer,algorithm,false,[]);
        const params={name:'ECDH',public:publicKey};
        try{return await crypto.subtle.deriveKey(params,local,{name:'AES-GCM',length:256},false,[usage]);}
        catch {
            const bits=await crypto.subtle.deriveBits(params,local,256);
            return crypto.subtle.importKey('raw',bits,{name:'AES-GCM'},false,[usage]);
        }
    };
    const aad = (channel,updated) => new TextEncoder().encode('jeju-companion-v1:'+channel+':'+updated);
    const seal = async (snapshot, config, updated = Date.now()) => {
        const ephemeral = await crypto.subtle.generateKey(algorithm,true,['deriveKey','deriveBits']);
        const {x,y} = await crypto.subtle.exportKey('jwk',ephemeral.publicKey);
        const nonce = crypto.getRandomValues(new Uint8Array(12));
        const key = await ecdh(config.publicKey,ephemeral.privateKey,'encrypt');
        const plain = new TextEncoder().encode(JSON.stringify(snapshot));
        const sealed = await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,additionalData:aad(config.channel,updated)},key,plain);
        return {version:1,updated,x,y,nonce:encode(nonce),sealed:encode(new Uint8Array(sealed))};
    };
    const open = async (envelope, config, secret) => {
        if(!envelope || envelope.version!==1 || !Number.isSafeInteger(envelope.updated) || envelope.updated<0 ||
            ![envelope.x,envelope.y,secret].every(s=>typeof s==='string'&&s.length===43&&format.test(s)) ||
            typeof envelope.sealed!=='string' || envelope.sealed.length>2000000 || typeof envelope.nonce!=='string' || envelope.nonce.length!==16) throw new Error('Invalid share');
        const iv=decode(envelope.nonce), additionalData=aad(config.channel,envelope.updated), ciphertext=decode(envelope.sealed);
        let plain;
        try {
            const local=await crypto.subtle.importKey('jwk',{...config.publicKey,d:secret},algorithm,false,['deriveKey','deriveBits']);
            const key=await ecdh({kty:'EC',crv:'P-256',x:envelope.x,y:envelope.y},local,'decrypt');
            plain=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData},key,ciphertext);
        } catch(error) {
            if(!root.JejuShareCompat)throw error;
            plain=root.JejuShareCompat.decrypt(decode(secret),decode(envelope.x),decode(envelope.y),iv,additionalData,ciphertext);
        }
        return JSON.parse(new TextDecoder().decode(plain));
    };
    root.JejuShareCrypto={seal,open};
    if(typeof module!=='undefined' && module.exports)module.exports=root.JejuShareCrypto;
})(globalThis);
