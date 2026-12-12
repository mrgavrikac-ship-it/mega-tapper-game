export async function sha(value){
    const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
const lifetime=30*86400;
function cookie(value,seconds){
    return '__Host-tap='+value+'; Path=/; Secure; HttpOnly; SameSite=None; Partitioned; Max-Age='+seconds;
}
export async function issueSession(db,subject,emailHash,binding,reply){
    const secret=crypto.randomUUID()+crypto.randomUUID();
    const expires=Date.now()+lifetime*1000;
    const digest=await sha(secret+':'+binding);
    await db.batch([
        db.prepare('DELETE FROM sessions WHERE expires<=?').bind(Date.now()),
        db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').bind(digest,subject,emailHash,expires)
    ]);
    const response=reply(200,{expires});
    response.headers.set('Set-Cookie',cookie(secret,lifetime));
    return response;
}
export async function resume(db,request,path,subject,binding,reply){
    const secret=request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-tap=([^;]+)/)?.[1];
    if(!secret || !subject) return reply(401);
    const digest=await sha(secret+':'+binding);
    const session=await db.prepare('SELECT * FROM sessions WHERE digest=? AND expires>?').bind(digest,Date.now()).first();
    if(!session || session.subject!==subject) return reply(401);
    if(path==='/api/logout'){
        await db.prepare('DELETE FROM sessions WHERE digest=?').bind(digest).run();
        const response=reply(200,'signed out');
        response.headers.set('Set-Cookie',cookie('',0));
        return response;
    }
    if(path==='/api/session') return reply(200,{expires:session.expires});
    return session.email_hash;
}
