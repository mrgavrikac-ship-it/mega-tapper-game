import {chromium} from 'playwright-core';
import {getPlatformProxy} from 'wrangler';
import {readFileSync} from 'node:fs';
import {issueSession,sha} from './sessions.mjs';
import worker,{assignedNick} from './worker.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('persist guest progress, restore Google admin and revoke on logout',async t=>{
    const mf=await getPlatformProxy({persist:false});
    t.after(()=>mf.dispose());
    const DB=mf.env.DB;
    const sql=readFileSync('schema.sql','utf8').replace(/^\uFEFF/,'').split(/;\r?\n/).filter(q=>q.trim());
    await DB.batch(sql.map(q=>DB.prepare(q)));
    const backups=new Map();
    let loseReply=false;
    const browser=await chromium.launch({channel:'chrome'});
    t.after(()=>browser.close());
    const context=await browser.newContext();
    const page=await context.newPage();
    const origin='https://mega-tapper-game.onrender.com';
    const api='https://tap-happens-support.nazimov-in.workers.dev';
    const env={DB,ADMIN_EMAIL_MRGAVRIK:'test@example.com',ADMIN_EMAIL_ARSENIY:'other@example.com'};
    assert.equal(await assignedNick(env,await sha('other@example.com')),'ARSENIY');
    assert.equal(await assignedNick(env,await sha('player@example.com')),null);
    await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin===origin){
            const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
            return route.fulfill({path:file});
        }
        if(url.origin!==api) return route.abort();
        const opts={method:req.method(),headers:await req.allHeaders(),body:req.postData()||undefined};
        if(req.method()==='POST'&&req.postDataJSON()?.action==='gameBackup'){
            const {subject,revision,snapshot}=req.postDataJSON();
            const previous=backups.get(subject)||{revision:0};
            if(snapshot&&revision===previous.revision)backups.set(subject,{revision:revision+1,snapshot});
            if(snapshot&&loseReply){loseReply=false;return route.abort();}
            const message=snapshot&&revision!==previous.revision?{conflict:true}:backups.get(subject)||previous;
            return route.fulfill({json:{message},headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'}});
        }
        let response;
        if(req.method()==='POST' && ['test-only','second-test'].includes(req.postDataJSON()?.credential)){
            const {binding,publicKey,credential,subject}=req.postDataJSON();
            const reply=(status,message)=>Response.json({message},{status,headers:{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true'}});
            const emailHash=await sha(credential==='test-only'?env.ADMIN_EMAIL_MRGAVRIK:env.ADMIN_EMAIL_ARSENIY);
            response=await issueSession(DB,subject,emailHash,binding,reply,publicKey,await assignedNick(env,emailHash));
        } else response=await worker.fetch(new Request(url,opts),env);
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    });
    page.setDefaultTimeout(5000);
    await page.goto(origin+'/#tap');
    await page.evaluate(()=>{
        s.score=237;
        s.pendingWheelPrize=15;
        settleWheel();
        save();
    });
    assert.equal(await page.evaluate(()=>s.score),252);
    assert.equal(await page.evaluate(()=>localStorage.getItem('tap_s_guest')),null);
    await page.evaluate(()=>localStorage.setItem('tap_s_guest','{"score":237}'));
    await page.reload();
    assert.equal(await page.evaluate(()=>s.score),252);
    assert.equal(await page.isVisible('#lobby-auth'),true);
    await page.click('#lobby-auth a');
    await page.waitForSelector('#appearance[open]');
    assert.match(await page.innerText('#avatar-player'),/Гость/);
    assert.equal(await page.isVisible('#tap'),false);
    await page.click('[data-avatar=polar]');
    await page.click('#avatar-done');
    await page.waitForSelector('#tap:not([hidden])');
    assert.equal(await page.getAttribute('#abtn img','alt'),'Полярный лис');
    await page.click('.lesson-actions button');
    await page.click('.game-home');
    await page.waitForSelector('#lobby-auth');
    await page.evaluate(async()=>{
        activateProfile('google:123','Old Name');
        s.seasonDevice='00000000-0000-4000-8000-000000000001';
        s.seasonSeq=24;
        s.score=765;save();
        await startAdmin('test-only',{sub:'123',exp:Date.now()/1000+3600});
        location.hash='tree-scene';
    });
    await page.waitForSelector('.tree-back');
    assert.equal(await page.evaluate(()=>s.nick),'MRGAVRIK');
    assert.equal(await page.evaluate(()=>identity.device),true);
    assert.equal(backups.get('123').snapshot.score,765);
    assert.equal(backups.get('123').snapshot.seasonDevice,undefined);
    assert.equal(backups.get('123').snapshot.seasonSeq,undefined);
    await page.evaluate(()=>localStorage.removeItem(progressKey(s.user)));
    await context.clearCookies();
    await page.reload();
    await page.waitForFunction(()=>isAdmin());
    await page.waitForFunction(()=>s.score===765);
    assert.notEqual(await page.evaluate(()=>s.seasonDevice),'00000000-0000-4000-8000-000000000001');
    assert.notEqual(await page.evaluate(()=>s.seasonSeq),24);
    const other=await context.newPage();
    await other.goto(origin+'/#tap');
    await other.waitForFunction(()=>s.score===765&&identity?.device&&backupSession?.ready&&!backupSession.busy);
    await page.evaluate(()=>{s.score+=1;save()});
    await other.waitForFunction(()=>s.score===766);
    await other.evaluate(()=>{s.score-=1;save()});
    await page.waitForFunction(()=>s.score===765);
    await other.close();
    await page.waitForFunction(()=>backupSession?.ready && !backupSession.busy);
    loseReply=true;
    await page.evaluate(async()=>{s.score=775;save();await flushBackup()});
    assert.equal(backups.get('123').snapshot.score,775);
    await page.evaluate(async()=>{s.score=765;save();await flushBackup();await flushBackup()});
    assert.equal(backups.get('123').snapshot.score,765);
    assert.equal(await page.evaluate(()=>s.cloudDirty),false);
    await page.evaluate(()=>authorizeAdmin('check'));
    await page.evaluate(async()=>{
        for(let i=0;i<2;i++){
            document.getElementById('p-in').value='PROMO-COIN87';
            await usePromo();
        }
    });
    assert.equal(await page.evaluate(()=>s.score),2000765);
    assert.equal(await page.evaluate(async()=>(await (await sessionRequest('/api/tickets',identity,{nick:s.nick,action:'list'})).json()).message.admin),true);
    assert.equal(await page.evaluate(()=>s.score),2000765);
    assert.equal(await page.isVisible('#lobby-play'),true);
    await page.click('#lobby-play a');
    await page.waitForSelector('#admin-open');
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('test-only')),false);
    await page.evaluate(()=>logoutProfile());
    await page.waitForResponse(r=>r.url().endsWith('/api/logout'),{timeout:1500}).catch(()=>{});
    await page.reload();
    assert.equal(await page.evaluate(()=>s.score),252);
    assert.equal(await page.evaluate(()=>identity),null);
    assert.equal((await DB.prepare('select count(*) n from sessions').first()).n,0);
    await page.evaluate(async()=>{
        activateProfile('google:456','Ars');
        await startAdmin('second-test',{sub:'456',exp:Date.now()/1000+3600});
    });
    await page.reload();
    await page.waitForFunction(()=>isAdmin());
    assert.equal(await page.evaluate(()=>s.nick),'ARSENIY');
    assert.equal(await page.evaluate(()=>s.score),0);
    assert.equal(await page.evaluate(()=>readProgress(progressKey('google:123')).score),2000765);
    await page.evaluate(async()=>{
        for(let i=0;i<2;i++){
            document.getElementById('p-in').value='PROMO-COIN87';
            await usePromo();
        }
    });
    assert.equal(await page.evaluate(()=>s.score),2000000);
});
