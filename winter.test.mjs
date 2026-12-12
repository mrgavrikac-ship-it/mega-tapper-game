import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { OAuth2Client } from 'google-auth-library';
import { createHash } from 'node:crypto';
Object.assign(process.env,{PORT:'0',ADMIN_DB:':memory:',ADMIN_EMAIL_MRGAVRIK:'test@gmail.com',ADMIN_EMAIL_ARSENIY:'second@gmail.com',ADMIN_CODE_HASH:createHash('sha256').update('ADMIN_TEST').digest('hex')});
OAuth2Client.prototype.verifyIdToken=async ({idToken})=>({getPayload:()=>({sub:idToken.startsWith('player')?idToken:'123',email:idToken,email_verified:true})});
const {server}=await import('./server.mjs');
test('winter 2027',async t=>{
    t.after(()=>server.close());
    const browser=await chromium.launch({channel:'chrome',headless:true});
    t.after(()=>browser.close());
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
    await page.route('https://**',r=>r.abort());
    await page.goto('http://localhost:'+server.address().port);
    const result=await page.evaluate(async()=>{
        function verify(ok,msg){if(!ok) throw Error(msg);}
        async function promo(code){
            document.getElementById('p-in').value=code;
            await usePromo();
        }
        document.getElementById('open-settings').click();
        const support=document.getElementById('support-email');
        verify(gameSettings.open && support.getClientRects().length && support.href.startsWith('mailto:taphappensinc@gmail.com?'),'support email');
        gameSettings.close();
        activateProfile('google:123','ARSENIY');
        openAuth();
        document.getElementById('profile-nickname').value='MRGAVRIK';
        document.getElementById('save-nickname').click();
        verify(readProgress(progressKey(s.user)).nick==='MRGAVRIK' && document.getElementById('amodal').style.display==='none','saved nickname');
        const claims={sub:'123',exp:Date.now()/1000+3600};
        await startAdmin('other@gmail.com',claims);
        verify(!isAdmin(),'wrong email');
        await promo('ADMIN_TEST');
        verify(!s.adminPromoUsed,'unauthorized code');
        await startAdmin('test@gmail.com',claims);
        verify(isAdmin() && !adminButton.hidden,'authorized');
        await promo('ADMIN_TEST');
        verify(s.score===100000 && s.adminPromoUsed,'legacy');
        await promo('ADMIN_TEST');
        verify(s.score===100000,'duplicate');
        openShop('promo');
        await promo('PROMO-COIN87');
        const feedback=document.getElementById('promo-feedback');
        verify(feedback.innerText.includes('Промокод сработан!') && feedback.innerText.includes('1 000 000'),'reward notice');
        await new Promise(resolve=>setTimeout(resolve,5500));
        verify(shopModal.style.display==='flex','still visible');
        await new Promise(resolve=>setTimeout(resolve,800));
        verify(shopModal.style.display==='none' && !feedback.textContent,'auto close');
        verify(s.score===1100000,'coins');
        await promo('ARS2027PROMO');
        verify(infTime===30,'energy');
        infTime=0;
        await promo('ARSPROMO2027');
        verify(infTime===0,'alias');
        const power=getPow();
        await promo('MRGAVRIK_PROMO2027');
        verify(getPow()===power*300 && s.tapBoostUntil-Date.now()<=7000,'tap');
        verify(document.querySelectorAll('.tree-gift').length===10,'boxes');
        for(let track=0;track<3;track++){
            if(track){
                verify(!winterGiftAvailable(track,0,WINTER_START),'locked pass');
                const score=s.score;
                await promo(track===1?'MEGASNOW2027':'SNOWPLUS2027');
                verify(s.winterAccess===track && score===s.score,'pass '+track);
                changeWinterTrack(1);
            }
            for(let i=0;i<10;i++){
                const release=WINTER_START+i*WINTER_DAY;
                verify(!winterGiftAvailable(track,i,release-1) && winterGiftAvailable(track,i,release),'release');
                await adminAction('date','2026-12-'+(15+i));
                openAdventDoor(i+1,'left');
                verify(!adventBuy.disabled,'unlocked '+track+' '+i);
                adventBuy.click();
                verify(s.winterGifts[track+'-'+i],'claim '+track+' '+i);
                if(santaDialog.open) santaDialog.close();
                openAdventDoor(i+1,'left');
                verify(adventBuy.disabled,'repeat');
            }
        }
        const count=Object.keys(readProgress(progressKey(s.user)).winterGifts).length;
        verify(count===30,'saved');
        await adminAction('reset');
        syncCooldowns();
        verify(!Object.keys(s.winterGifts).length,'reset');
        await adminAction('date','2027-01-03');
        verify(!winterGiftAvailable(0,0,winterNow()),'end');
        await adminAction('zero');
        await adminAction('small');
        await adminAction('big');
        const spins=s.freeSpins;
        await adminAction('spin');
        await adminAction('energy');
        verify(s.score===110000 && s.freeSpins===spins+5 && s.energy===500,'controls');
        await adminAction('demo');
        verify(demoRound.shown===1 && !s.santaRound,'demo');
        santaDialog.close();
        await adminAction('bag');
        verify(s.santaRound.shown===1,'bag');
        s.nick='ARSENIY';
        await checkAdmin();
        verify(!isAdmin(),'mismatched account');
        await startAdmin('second@gmail.com',claims);
        verify(isAdmin(),'second nickname');
        s.nick='other';
        ui();
        verify(adminButton.hidden,'nick');
        return count;
    });
    assert.equal(result,30);
    await page.reload();
    const login=async (token,nick)=>page.evaluate(async ([token,nick])=>{
        const sub=token.startsWith('player')?token:'123';
        activateProfile('google:'+sub,nick);
        await startAdmin(token,{sub,exp:Date.now()/1000+3600});
        document.getElementById('open-settings').click();
        document.getElementById('support-open').click();
    },[token,nick]);
    page.setDefaultTimeout(3500);
    await login('player1','Tester');
    await page.click('#new-ticket');
    await page.fill('#compose input','Ёлка');
    await page.fill('#compose textarea','Где подарок?');
    await page.click('#compose button');
    await page.waitForSelector('#tickets article');
    assert.equal(await page.isVisible('#resolve'),false);
    for(const action of ['read','send','close','reopen']){
        const response=await page.request.post(new URL('/api/tickets',page.url()).href,{data:{credential:'player2',subject:'player2',nick:'ARSENIY',action,id:1,text:'test'}});
        assert.equal(response.status(),404);
    }
    await page.reload();
    await login('test@gmail.com','MRGAVRIK');
    await page.click('#tickets section button');
    await page.fill('#compose textarea','Откройте ёлку');
    await page.click('#compose button');
    await page.waitForSelector('#tickets article.staff');
    await page.click('#resolve');
    await page.waitForSelector('#resolve:has-text("Открыть повторно")');
    await page.reload();
    await login('second@gmail.com','ARSENIY');
    await page.click('#tickets section button');
    await page.click('#resolve');
    await page.waitForSelector('#compose textarea');
    await page.reload();
    await login('player1','Tester');
    await page.click('#tickets section button');
    await page.fill('#compose textarea','Спасибо!');
    await page.click('#compose button');
    await page.waitForSelector('#tickets article:has-text("Спасибо!")');
    assert.deepEqual(errors,[]);
});

