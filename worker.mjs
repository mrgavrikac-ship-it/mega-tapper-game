import {seasonDb,seasonRequest,gameBackup} from './season.mjs';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {support} from './tickets.mjs';

import {sha,issueSession,resume} from './sessions.mjs';
const keys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const origin='https://mega-tapper-game.onrender.com';
const headers={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true','Access-Control-Allow-Headers':'Content-Type',
    'Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
const reply=(status,message='')=>Response.json({message},{status,headers});
export async function assignedNick(env,emailHash){
    for(const nick of ['MRGAVRIK','ARSENIY']){
        const address=env['ADMIN_EMAIL_'+nick];
        if(address && await sha(address.trim().toLowerCase())===emailHash) return nick;
    }
    return null;
}

export function d1Adapter(db){
    return {
        async query(sql,args){
            const statement=sql.replace(/\$\d+/g,'?').replace(' FOR UPDATE','');
            const {results}=await db.prepare(statement).bind(...args).all();
            return {rows:results};
        },
        async post(id,subject,player,title,staff,text,now){
            if(id===null){
                const [ticket]=await db.batch([
                    db.prepare('INSERT INTO tickets(owner,player,title,updated) VALUES(?,?,?,?) RETURNING id').bind(subject,player,title,now),
                    db.prepare('INSERT INTO messages(ticket,author,staff,body,sent) VALUES(last_insert_rowid(),?,?,?,?)').bind(subject,staff,text,now)
                ]);
                return ticket.results[0].id;
            }
            await db.prepare('INSERT INTO messages(ticket,author,staff,body,sent) VALUES(?,?,?,?,?)').bind(id,subject,staff,text,now).run();
            return id;
        }
    };
}

export default {
    async fetch(request,env){
        const path=new URL(request.url).pathname;
        if(request.method==='OPTIONS') return new Response(null,{status:204,headers});
        try {
            if(path==='/season-health'){
                await seasonDb(env.TIDB_URL).execute('SELECT revision FROM season_one LIMIT 1');
                return reply(200,'ready');
            }
            if(path==='/health'){
                await env.DB.prepare('SELECT id FROM tickets LIMIT 1').first();
                return reply(200,'ready');
            }
            if(request.method!=='POST'||!['/api/season','/api/tickets','/api/admin','/api/session','/api/logout'].includes(path)) return reply(404);
            if(Number(request.headers.get('content-length'))>12000) return reply(413);
            const raw=await request.text();
            if(raw.length>12000) return reply(413);
            const data=JSON.parse(raw);
            const {credential,subject,nick,action,code}=data;
            const {binding}=data;
            const sessionAllowed=request.headers.get('Origin')===origin && typeof binding==='string' && /^[a-f0-9-]{36}$/.test(binding);
            let emailHash;
            if(typeof credential==='string'){
                const token=await jwtVerify(credential,keys,{
                    algorithms:['RS256'],issuer:['https://accounts.google.com','accounts.google.com'],
                    audience:'873751568520-28gl0d391epfqp6i0vujepkdc5nntkg6.apps.googleusercontent.com',
                    requiredClaims:['sub','exp','iat','email']
                }).catch(()=>null);
                if(!token) return reply(401);
                const p=token.payload;
                if(p.sub!==subject || p.email_verified!==true) return reply(403);
                emailHash=await sha(p.email.toLowerCase());
                if(path==='/api/session' && sessionAllowed)
                    return await issueSession(env.DB,subject,emailHash,binding,reply,data.publicKey,await assignedNick(env,emailHash));
            }else{
                if(!sessionAllowed) return reply(401);
                emailHash=await resume(env.DB,request,path,subject,binding,reply,data);
                if(emailHash instanceof Response) return emailHash;
                if(path==='/api/session') return reply(200,{expires:emailHash.expires,nick:await assignedNick(env,emailHash.email_hash)});
            }
            if(path==='/api/season'){
                if(!sessionAllowed) return reply(403);
                if(action==='gameBackup') return reply(200,await gameBackup(seasonDb(env.TIDB_URL),subject,data));
                const grant=action==='adminFlakes';
                if(grant && (!nick || nick!==await assignedNick(env,emailHash))) return reply(403);
                return reply(200,await seasonRequest(seasonDb(env.TIDB_URL),subject,data,Date.now(),grant));
            }
            if(path!=='/api/admin' && path!=='/api/tickets') return reply(403);
            const admin=!!nick && nick===await assignedNick(env,emailHash);
            if(path==='/api/tickets') return reply(...await support(d1Adapter(env.DB),data,admin));
            if(!admin || !['check','legacy','date','reset','mega','plus','bag','demo','small','big','zero','spin','energy'].includes(action)) return reply(403);
            if(action==='legacy'){
                const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(code).toUpperCase()));
                const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
                if(hash!==env.ADMIN_CODE_HASH) return reply(400,'Неверный промокод.');
                await env.DB.prepare('INSERT OR IGNORE INTO claims VALUES (?)').bind(subject).run();
            }
            return reply(200,'authorized');
        }catch(error){
            if(String(error).includes('ticket closed')) return reply(409,'Обращение закрыто.');
            return reply(503,'Сервис временно недоступен.');
        }
    }
};
