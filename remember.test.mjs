import {chromium} from 'playwright-core';
import {getPlatformProxy} from 'wrangler';
import {readFileSync} from 'node:fs';
import {issueSession,sha} from './sessions.mjs';
import worker from './worker.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('remember guest, restore Google admin and revoke on logout',async t=>{
    const mf=await getPlatformProxy({persist:false});
    t.after(()=>mf.dispose());
    const DB=mf.env.DB;
    const sql=readFileSync('schema.sql','utf8').replace(/^\uFEFF/,'').split(/;\r?\n/).filter(q=>q.trim());
    await DB.batch(sql.map(q=>DB.prepare(q)));
    const browser=await chromium.launch({channel:'chrome'});
    t.after(()=>browser.close());
    const context=await browser.newContext();
    const page=await context.newPage();
    const origin='https://mega-tapper-game.onrender.com';
    const api='https://tap-happens-support.nazimov-in.workers.dev';
    const env={DB,ADMIN_EMAIL_MRGAVRIK:'test@example.com'};
    await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin===origin){
            const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
            return route.fulfill({path:file});
        }
        if(url.origin!==api) return route.abort();
        const opts={method:req.method(),headers:await req.allHeaders(),body:req.postData()||undefined};
        let response;
        if(req.method()==='POST' && req.postDataJSON()?.credential==='test-only'){
            const {binding}=req.postDataJSON();
            const reply=(status,message)=>Response.json({message},{status,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'}});
            response=binding?await issueSession(DB,'123',await sha(env.ADMIN_EMAIL_MRGAVRIK),binding,reply):reply(200,'authorized');
        } else response=await worker.fetch(new Request(url,opts),env);
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    page.setDefaultTimeout(5000);
    await page.goto(origin+'/#tap');
    await page.evaluate(()=>{s.score=237;save()});
    await page.reload();
    assert.equal(await page.evaluate(()=>s.score),237);
    assert.equal(await page.isVisible('#tap'),true);
    await page.evaluate(async()=>{
        activateProfile('google:123','MRGAVRIK');
        s.score=765;save();
        await startAdmin('test-only',{sub:'123',exp:Date.now()/1000+3600});
        location.hash='tree-scene';
    });
    await page.waitForSelector('.tree-back');
    await page.reload();
    await page.waitForFunction(()=>isAdmin());
    assert.equal(await page.evaluate(()=>s.score),765);
    assert.equal(await page.isVisible('.tree-back'),true);
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('test-only')),false);
    await page.evaluate(()=>logoutProfile());
    await page.waitForResponse(r=>r.url().endsWith('/api/logout'),{timeout:1500}).catch(()=>{});
    await page.reload();
    assert.equal(await page.evaluate(()=>s.score),237);
    assert.equal(await page.evaluate(()=>identity),null);
    assert.equal((await DB.prepare('select count(*) n from sessions').first()).n,0);
});
