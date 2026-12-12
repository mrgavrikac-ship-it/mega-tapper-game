import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { OAuth2Client } from 'google-auth-library';
import { support } from './tickets.mjs';

const audience = '873751568520-28gl0d391epfqp6i0vujepkdc5nntkg6.apps.googleusercontent.com';
const google = new OAuth2Client(audience);
const db = new DatabaseSync(process.env.ADMIN_DB || 'admin.sqlite');
db.exec('CREATE TABLE IF NOT EXISTS claims (subject TEXT PRIMARY KEY)');
const claim = db.prepare('INSERT OR IGNORE INTO claims VALUES (?)');
const emails = new Map(['ARSENIY','MRGAVRIK'].map(nick =>
    [nick, process.env['ADMIN_EMAIL_' + nick]?.trim().toLowerCase()]));
const types = {html:'text/html',js:'text/javascript',css:'text/css',svg:'image/svg+xml',webp:'image/webp',mp3:'audio/mpeg'};
const actions = new Set(['check','legacy','date','reset','mega','plus','bag','demo','small','big','zero','spin','energy']);

export const server=createServer(async (req,res) => {
    function reply(status, message='') {
        res.writeHead(status, {'Cache-Control':'no-store','Content-Type':'application/json'});
        res.end(JSON.stringify({message}));
    }
    const path = req.url.split('?')[0];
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
        const ticket=await google.verifyIdToken({idToken:credential,audience});
        const p=ticket.getPayload();
        if (!p.sub || p.sub!==subject || p.email_verified!==true) return reply(403);
        const admin=Boolean(emails.get(nick) && emails.get(nick)===p.email?.toLowerCase());
        if(path==='/api/tickets') return support(db,request,admin,reply);
        if (!actions.has(action) || !admin) return reply(403);
        if(action==='legacy'){
            if(typeof code!=='string' || createHash('sha256').update(code.toUpperCase()).digest('hex')!==process.env.ADMIN_CODE_HASH)
                return reply(400,'Неверный промокод.');
            if(!claim.run(p.sub).changes) return reply(409,'Авторский набор уже получен.');
        }
        reply(200,'authorized');
    } catch { reply(401); }
}).listen(Number(process.env.PORT || 3000));
