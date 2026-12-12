export async function sha(value){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
const lifetime=30*86400;
function cookie(value,seconds){
    return '__Host-tap='+value+'; Path=/; Secure; HttpOnly; SameSite=None; Partitioned; Max-Age='+seconds;
}
export async function issueSession(db,subject,emailHash,binding,reply,publicKey,nick){
    if(publicKey && !/^[A-Za-z0-9+/]{87}=$/.test(publicKey)) return reply(400);
    const secret=crypto.randomUUID()+crypto.randomUUID();
    const expires=Date.now()+lifetime*1000;
    const digest=await sha((publicKey?'device:'+publicKey:secret)+':'+binding);
    await db.batch([
        db.prepare('DELETE FROM sessions WHERE expires<=?').bind(Date.now()),
        db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').bind(digest,subject,emailHash,expires)
    ]);
    const response=reply(200,{expires,nick,device:!!publicKey});
    if(!publicKey) response.headers.set('Set-Cookie',cookie(secret,lifetime));
    return response;
}
export async function resume(db,request,path,subject,binding,reply,data){
    const secret=request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-tap=([^;]+)/)?.[1];
    if(!subject) return reply(401);
    const {publicKey,signature,...payload}=data;
    if(publicKey){
        try{
            if(!Number.isFinite(payload.time)||Math.abs(Date.now()-payload.time)>300000) return reply(401);
            const bytes=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
            const key=await crypto.subtle.importKey('raw',bytes(publicKey),{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
            const signed=new TextEncoder().encode(JSON.stringify([path,publicKey,payload]));
            if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},key,bytes(signature),signed)) return reply(401);
        }catch{return reply(401)}
    }else if(!secret) return reply(401);
    const digest=await sha((publicKey?'device:'+publicKey:secret)+':'+binding);
    const session=await db.prepare('SELECT * FROM sessions WHERE digest=? AND expires>?').bind(digest,Date.now()).first();
    if(!session || session.subject!==subject) return reply(401);
    if(path==='/api/logout'){
        await db.prepare('DELETE FROM sessions WHERE digest=?').bind(digest).run();
        const response=reply(200,'signed out');
        if(!publicKey) response.headers.set('Set-Cookie',cookie('',0));
        return response;
    }
    if(path==='/api/session') return session;
    return session.email_hash;
}
