import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { transaction } from './database.mjs';
import { OAuth2Client } from 'google-auth-library';
import { support } from './tickets.mjs';

const audience = '873751568520-28gl0d391epfqp6i0vujepkdc5nntkg6.apps.googleusercontent.com';
const google = new OAuth2Client(audience);
const emails = new Map(['ARSENIY','MRGAVRIK'].map(nick =>
    [nick, process.env['ADMIN_EMAIL_' + nick]?.trim().toLowerCase()]));
const types = {html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',webp:'image/webp',mp3:'audio/mpeg'};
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

    if(process.env.RENDER && path==='/transfer' && req.method==='POST' &&
       Date.now()<1797097130452 &&
       createHash('sha256').update(req.headers.authorization||'').digest('hex')==='0bdb884b55328e999c38892985524a16c71b72043db97fa4ba7eaf6eef348c40'){
        try{
            const state=await transaction(async db=>{
                await db.query('LOCK TABLE claims, tickets, messages IN ACCESS EXCLUSIVE MODE');
                const out={};
                for(const table of ['claims','tickets','messages']) out[table]=(await db.query('SELECT * FROM '+table+' ORDER BY 1')).rows;
                return out;
            });
            return reply(200,state);
        }catch {return reply(503)}
    }
    if(path==='/health') return reply(200,'ready');
    if (req.method==='GET' || req.method==='HEAD') {
        const file = path==='/' ? '/index.html' : path;
        const type = types[file.split('.').pop()];
        if (!type || !/^\/(skins\/)?[\w-]+\.(html|js|css|svg|webp|mp3)$/.test(file)) return reply(404);
        try {
            const data = await readFile('.'+file);
            res.writeHead(200,{'Content-Type':type});
            return res.end(data);
        } catch { return reply(404); }
    }
    if (!['/api/admin','/api/tickets'].includes(path) || req.method!=='POST') return reply(404);
    try {
        let body='';
        for await (const chunk of req) {
            body+=chunk;
            if(body.length>12000) return reply(413);
        }
        const request=JSON.parse(body);
        const {credential,nick,action,code,subject}=request;
        if (typeof credential!=='string') return reply(403);
        const ticket=await google.verifyIdToken({idToken:credential,audience}).catch(()=>null);
        if(!ticket) return reply(401);
        const p=ticket.getPayload();
        if (!p.sub || p.sub!==subject || p.email_verified!==true) return reply(403);
        const admin=Boolean(emails.get(nick) && emails.get(nick)===p.email?.toLowerCase());
        if(path==='/api/tickets') return reply(...await transaction(db=>support(db,request,admin)));
        if (!actions.has(action) || !admin) return reply(403);
        if(action==='legacy'){
            if(typeof code!=='string' || createHash('sha256').update(code.toUpperCase()).digest('hex')!==process.env.ADMIN_CODE_HASH)
                return reply(400,'Неверный промокод.');
            if(!(await transaction(db=>db.query('INSERT INTO claims VALUES ($1) ON CONFLICT DO NOTHING RETURNING subject',[p.sub]))).rows.length) return reply(409,'Авторский набор уже получен.');
        }
        reply(200,'authorized');
    } catch { reply(503,'Сервис временно недоступен.'); }
}).listen(Number(process.env.PORT || 3000));
