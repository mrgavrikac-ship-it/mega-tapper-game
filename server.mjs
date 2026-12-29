import {seasonDb,seasonRequest,gameBackup} from './season.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const upstream=process.env.RENDER ? 'https://tap-happens-support.nazimov-in.workers.dev' : null;
const transaction=upstream ? null : (await import('./database.mjs')).transaction;
import { OAuth2Client } from 'google-auth-library';
import { support } from './tickets.mjs';

const audience = '873751568520-28gl0d391epfqp6i0vujepkdc5nntkg6.apps.googleusercontent.com';
const google = new OAuth2Client(audience);
const emails = new Map(['ARSENIY','MRGAVRIK'].map(nick =>
    [nick, process.env['ADMIN_EMAIL_' + nick]?.trim().toLowerCase()]));
const types = {html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',png:'image/png',webp:'image/webp',mp3:'audio/mpeg'};
const actions = new Set(['check','legacy','date','reset','mega','plus','bag','demo','small','big','zero','spin','energy']);

export const server=createServer(async (req,res) => {
    if(req.headers.origin==='https://mega-tapper-game.onrender.com'){
        res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
        res.setHeader('Access-Control-Allow-Headers','Content-Type');
        res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    }
    if(req.method==='OPTIONS') return res.writeHead(204).end();
    function reply(status, message='') {
        res.writeHead(status, {'Cache-Control':'no-store','Content-Type':'application/json'});
        res.end(JSON.stringify({message}));
    }
    const path = req.url.split('?')[0];

    if(path==='/health') return reply(200,upstream?'cloudflare':'ready');
    if (req.method==='GET' || req.method==='HEAD') {
        const file = path==='/' ? '/index.html' : path;
        const type = types[file.split('.').pop()];
        if (!type || !/^\/(skins\/)?[\w-]+\.(html|js|css|svg|png|webp|mp3)$/.test(file)) return reply(404);
        try {
            const data = await readFile('.'+file);
            res.writeHead(200,{'Content-Type':type});
            return res.end(data);
        } catch { return reply(404); }
    }
    if (!['/api/season','/api/admin','/api/tickets'].includes(path) || req.method!=='POST') return reply(404);
    try {
        let body='';
        for await (const chunk of req) {
            body+=chunk;
            if(body.length>12000) return reply(413);
        }
        if(upstream){
            const result=await fetch(upstream+path,{method:'POST',headers:{'Content-Type':'application/json'},body,redirect:'error'});
            return reply(result.status,(await result.json()).message);
        }
        const request=JSON.parse(body);
        const {credential,nick,action,code,subject}=request;
        if (typeof credential!=='string') return reply(403);
        const ticket=await google.verifyIdToken({idToken:credential,audience}).catch(()=>null);
        if(!ticket) return reply(401);
        const p=ticket.getPayload();
        if (!p.sub || p.sub!==subject || p.email_verified!==true) return reply(403);
        const admin=Boolean(emails.get(nick) && emails.get(nick)===p.email?.toLowerCase());
        if(path==='/api/season'&&action==='gameBackup')return reply(200,await gameBackup(seasonDb(process.env.TIDB_URL),subject,request));
        if(path==='/api/season') return reply(200,await seasonRequest(seasonDb(process.env.TIDB_URL),subject,request,Date.now(),admin));
        if(path==='/api/tickets') return reply(...await transaction(db=>support(db,request,admin)));
        if (!actions.has(action) || !admin) return reply(403);
        if(action==='legacy'){
            if(typeof code!=='string' || createHash('sha256').update(code.toUpperCase()).digest('hex')!==process.env.ADMIN_CODE_HASH)
                return reply(400,'Неверный промокод.');
            await transaction(db=>db.query('INSERT INTO claims VALUES ($1) ON CONFLICT DO NOTHING',[p.sub]));
        }
        reply(200,'authorized');
    } catch { reply(503,'Сервис временно недоступен.'); }
}).listen(Number(process.env.PORT || 3000));
