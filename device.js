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
    return fetch(serviceOrigin+path,{method:'POST',credentials:'include',keepalive:path==='/api/logout'||payload.action==='gameBackup',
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
        await connectBackup(current);
        if(current===identity) seasonConnect();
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

let backupSession;
function backupStatus(text){
    document.getElementById('save-info').textContent=tr(text);
}
function gameSnapshot(){
    const copy={...s};
    for(const key of ['user','seasonOne','lostWorld','seasonPending','seasonSending','seasonWear','cloudRevision','cloudDirty']) delete copy[key];
    return copy;
}
async function backupCall(current,fields){
    const response=await sessionRequest('/api/season',current,{action:'gameBackup',...fields});
    if(!response.ok)throw Error();
    const data=(await response.json()).message;
    if(!data?.conflict&&!Number.isSafeInteger(data?.revision))throw Error();
    return data;
}
async function connectBackup(current){
    const link=backupSession={current,ready:false};
    try{
        const data=await backupCall(current,{});
        if(current!==identity||link!==backupSession||s.user!=='google:'+current.subject)return;
        if(data.snapshot && data.revision!==s.cloudRevision){
            const prior=gameSnapshot();
            const conflict=s.cloudDirty||(!s.cloudRevision&&(s.score>100||s.mine.some(m=>m.lvl)));
            if(conflict&&!confirm('Баланс в облаке: '+data.snapshot.score+' $. Здесь: '+s.score+' $. Загрузить облачную игру? Отмена оставит местную игру без синхронизации.')){
                backupStatus('Синхронизация приостановлена. Перезагрузите страницу для выбора сохранения.');return;
            }
            localStorage.setItem(progressKey(s.user)+'_previous',JSON.stringify(prior));
            restoreProgress({...data.snapshot,seasonOne:s.seasonOne,lostWorld:s.lostWorld},s.user);
            if(verifiedNick)s.nick=verifiedNick;
            s.cloudDirty=false;
            ui();
        }
        s.cloudRevision=data.revision;
        link.revision=data.revision;
        link.ready=true;
        save(false,undefined,false,true);
        backupStatus('Google · синхронизация включена');
        if(!data.revision||s.cloudDirty)await flushBackup();
    }catch{
        if(current===identity&&link===backupSession){
            backupStatus('Сохранено на устройстве. Ожидаем соединения с облаком.');
            setTimeout(()=>{if(current===identity&&link===backupSession)connectBackup(current)},30000);
        }
    }
}
async function flushBackup(){
    const link=backupSession;
    if(!link?.ready||link.busy||link.current!==identity||s.user!=='google:'+identity?.subject)return;
    link.busy=true;
    try{
        const snapshot=gameSnapshot();
        const data=await backupCall(identity,{snapshot,revision:link.revision});
        if(link.current!==identity||link!==backupSession)return;
        if(data.conflict){
            link.ready=false;
            backupStatus('Игра изменена на другом устройстве. Перезагрузите страницу.');
            return;
        }
        link.revision=s.cloudRevision=data.revision;
        s.cloudDirty=JSON.stringify(snapshot)!==JSON.stringify(gameSnapshot());
        save(false,undefined,false,true);
        backupStatus('Google · прогресс сохранён');
    }catch{
        if(link.current===identity)backupStatus('Сохранено на устройстве. Ожидаем соединения с облаком.');
    }finally{link.busy=false}
}
setInterval(()=>{if(s.cloudDirty)flushBackup()},15000);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&s.cloudDirty)flushBackup()});
window.addEventListener('pagehide',()=>{if(s.cloudDirty)flushBackup()});
