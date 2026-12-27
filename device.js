let deviceKeyPromise;
function deviceKeys(){
    if(!deviceKeyPromise) deviceKeyPromise=new Promise((resolve,reject)=>{
        const open=indexedDB.open('tap-device',1);
        open.onupgradeneeded=()=>open.result.createObjectStore('keys');
        open.onerror=()=>reject(open.error);
        open.onsuccess=()=>{
            const db=open.result;
            const get=db.transaction('keys').objectStore('keys').get('login');
            get.onerror=()=>reject(get.error);
            get.onsuccess=async()=>{
                if(get.result) return resolve(get.result);
                try{
                    const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
                    const publicKey=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.exportKey('raw',keys.publicKey))));
                    const item={privateKey:keys.privateKey,publicKey};
                    const tx=db.transaction('keys','readwrite');
                    tx.objectStore('keys').put(item,'login');
                    tx.oncomplete=()=>resolve(item);
                    tx.onabort=()=>reject(tx.error);
                }catch(error){reject(error)}
            };
        };
    });
    return deviceKeyPromise;
}
async function sessionRequest(path,current,fields={}){
    const payload={subject:current.subject,binding:current.binding,...fields};
    if(current.device){
        const {publicKey,privateKey}=await deviceKeys();
        payload.time=Date.now();
        const signed=new TextEncoder().encode(JSON.stringify([path,publicKey,payload]));
        const bytes=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,signed);
        payload.publicKey=publicKey;
        payload.signature=btoa(String.fromCharCode(...new Uint8Array(bytes)));
    }else if(current.credential) payload.credential=current.credential;
    return fetch(serviceOrigin+path,{method:'POST',credentials:'include',keepalive:path==='/api/logout',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(30000)});
}
const sessionKey='tap_session_v1';
function forgetSession(){
    const saved=localStorage.getItem(sessionKey);
    localStorage.removeItem(sessionKey);
    if(saved) sessionRequest('/api/logout',JSON.parse(saved)).catch(()=>{});
}
async function startAdmin(credential,claims){
    const current={credential,subject:claims.sub,exp:claims.exp*1000,binding:crypto.randomUUID()};
    identity=current;
    if(!serviceOrigin) return checkAdmin();
    await connectSession(current,true);
}
async function connectSession(current,fresh=false){
    try {
        const publicKey=fresh ? (await deviceKeys().catch(()=>null))?.publicKey : undefined;
        const response=await sessionRequest('/api/session',current,fresh?{publicKey}:{});
        if(identity!==current || s.user!=='google:'+current.subject) return;
        if(!response.ok){
            if(response.status===401 && !fresh){clearAdmin();return}
            throw Error('Session unavailable');
        }
        const {expires,nick,device}=(await response.json()).message;
        if(identity!==current || !Number.isFinite(expires)) return;
        if(fresh){
            current.device=!!device;
            current.exp=expires;
            localStorage.setItem(sessionKey,JSON.stringify({subject:current.subject,binding:current.binding,exp:expires,device:current.device}));
            if(current.device) delete current.credential;
        }
        if(['MRGAVRIK','ARSENIY'].includes(nick)){
            s.nick=nick;
            verifiedNick=nick;
            save();
        }else verifiedNick=null;
        ui();
        seasonConnect();
    } catch {
        if(identity!==current) return;
        await checkAdmin();
        if(!isAdmin() && identity===current && current.retries!==2){
            current.retries=(current.retries||0)+1;
            setTimeout(()=>{if(identity===current) connectSession(current,fresh)},3000*current.retries);
        }
    }
}
function restoreSession(){
    let saved;
    try {saved=JSON.parse(localStorage.getItem(sessionKey));} catch {return}
    if(!saved || s.user!=='google:'+saved.subject || !(saved.exp>Date.now())) return;
    identity={subject:saved.subject,binding:saved.binding,exp:saved.exp,device:saved.device===true};
    return connectSession(identity);
}
