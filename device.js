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
    if(!saved || s.user!=='google:'+saved.subject || !(saved.exp>Date.now())){
        if(s.user?.startsWith('google:'))backupStatus('Войдите через Google повторно для синхронизации.');
        return;
    }
    identity={subject:saved.subject,binding:saved.binding,exp:saved.exp,device:saved.device===true};
    return connectSession(identity);
}

let backupSession;
const localFields = [
    'user','seasonOne','lostWorld','seasonWear','seasonDevice','seasonSeq','lostSeq',
    'seasonPending','seasonSending','lostPending','lostSending','cloudRevision',
    'cloudDirty','cloudWrite','pendingWheelPrize','writeId'
];
function backupStatus(text){
    document.getElementById('save-info').textContent=tr(text);
}
function gameSnapshot(source=s){
    const copy={...source};
    for(const key of localFields) delete copy[key];
    return copy;
}
function hasGameChanges(previous){
    const next=gameSnapshot();
    const before=gameSnapshot(previous);
    for(const key of ['lastFarmAt','energySeconds']){
        delete next[key];
        delete before[key];
    }
    return JSON.stringify(before)!==JSON.stringify(next);
}
async function backupCall(current,fields){
    const response=await sessionRequest('/api/season',current,{action:'gameBackup',...fields});
    if(response.status===401||response.status===403){
        if(current===identity){
            clearAdmin();
            backupStatus('Сессия истекла. Войдите через Google повторно.');
        }
        throw Error();
    }
    if(!response.ok)throw Error();
    const data=(await response.json()).message;
    if(!data?.conflict&&!Number.isSafeInteger(data?.revision))throw Error();
    return data;
}
function activeBackup(link){
    return link===backupSession && link.current===identity && s.user==='google:'+identity?.subject;
}
function applyBackup(data){
    const snapshot=data.snapshot;
    const local={};
    for(const key of localFields)if(Object.hasOwn(s,key))local[key]=s[key];
    const prior=gameSnapshot();
    const conflict=s.cloudDirty||(!s.cloudRevision&&(s.score>100||s.mine.some(m=>m.lvl)||s.chr.some((c,i)=>i&&c.own)));
    if(conflict&&!confirm('Баланс в облаке: '+snapshot.score+' $. Здесь: '+s.score+' $. Загрузить облачную игру? Отмена оставит местную игру без синхронизации.')){
        backupStatus('Синхронизация приостановлена. Перезагрузите страницу для выбора сохранения.');
        return false;
    }
    localStorage.setItem(progressKey(s.user)+'_previous',JSON.stringify(prior));
    restoreProgress({...gameSnapshot(snapshot),...local},s.user);
    if(verifiedNick)s.nick=verifiedNick;
    s.cloudDirty=false;
    s.cloudWrite=null;
    accrueProgress();
    ui();
    if(shopModal.style.display==='flex')shop();
    return true;
}
async function connectBackup(current){
    const link=backupSession={current,ready:false};
    try{
        const data=await backupCall(current,{});
        if(!activeBackup(link))return;
        receiveProgress();
        if(data.snapshot && data.revision!==s.cloudRevision){
            if(data.snapshot.writeId && data.snapshot.writeId===s.cloudWrite){
                s.cloudWrite=null;
            }else if(!applyBackup(data)){link.conflict=true;return;}
        }
        s.cloudRevision=data.revision;
        link.revision=data.revision;
        link.ready=true;
        save(false,undefined,false,true);
        backupStatus('Google · синхронизация включена');
        if(!data.revision||s.cloudDirty)await flushBackup();
    }catch{
        if(activeBackup(link)){
            backupStatus('Сохранено на устройстве. Ожидаем соединения с облаком.');
            setTimeout(()=>{if(activeBackup(link))connectBackup(current)},30000);
        }
    }
}
async function flushBackup(){
    const link=backupSession;
    if(!link?.ready||link.busy||!activeBackup(link))return;
    receiveProgress();
    if(link.revision!==s.cloudRevision){
        link.revision=s.cloudRevision;
        if(!s.cloudDirty)return;
    }
    link.busy=true;
    try{
        const snapshot=gameSnapshot();
        const writeId=s.cloudWrite??=crypto.randomUUID();
        save(false,undefined,false,true);
        const data=await backupCall(link.current,{snapshot:{...snapshot,writeId},revision:link.revision});
        if(!activeBackup(link))return;
        receiveProgress();
        if(data.conflict){
            const remote=await backupCall(link.current,{});
            if(!activeBackup(link))return;
            if(remote.snapshot?.writeId!==writeId){
                link.ready=false;
                link.conflict=true;
                backupStatus('Игра изменена на другом устройстве. Перезагрузите страницу.');
                return;
            }
            data.revision=remote.revision;
            data.replayed=true;
        }
        link.revision=s.cloudRevision=data.revision;
        s.cloudWrite=null;
        s.cloudDirty=!!data.replayed||JSON.stringify(snapshot)!==JSON.stringify(gameSnapshot());
        save(false,undefined,false,true);
        backupStatus(s.cloudDirty?'Google · синхронизация включена':'Google · прогресс сохранён');
    }catch{
        if(activeBackup(link))backupStatus('Сохранено на устройстве. Ожидаем соединения с облаком.');
    }finally{link.busy=false}
}
setInterval(()=>{if(s.cloudDirty)flushBackup()},15000);
document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&s.cloudDirty)flushBackup();
    else if(!document.hidden&&backupSession?.ready&&activeBackup(backupSession)&&!backupSession.busy){
        if(s.cloudDirty)flushBackup();
        else connectBackup(identity).then(()=>{if(identity)seasonConnect()});
    }
});
window.addEventListener('online',()=>{
    const link=backupSession;
    if(!link||!activeBackup(link)||link.busy)return;
    if(link.ready&&s.cloudDirty)flushBackup();
    else if(!link.ready&&!link.conflict)connectBackup(identity);
    seasonConnect();
});
window.addEventListener('pagehide',()=>{if(s.cloudDirty)flushBackup()});
