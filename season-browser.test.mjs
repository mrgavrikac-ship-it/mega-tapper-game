import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {advance} from './season.mjs';
process.env.PORT='0';
process.env.ADMIN_DB=':memory:';
const {server}=await import('./server.mjs');
test('Первый сезон на телефоне и компьютере',async t=>{
    t.after(()=>server.close());
    const browser=await chromium.launch({channel:'chrome'});
    t.after(()=>browser.close());
    const page=await browser.newPage({viewport:{width:360,height:660}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const now=seasonData.start+3600000;
    let progress;
    await page.clock.setFixedTime(now);
    await page.route('https://**',route=>route.abort());
    await page.route('**/api/season',async route=>{
        const data=advance(progress,route.request().postDataJSON(),now);
        progress=data.p;
        await route.fulfill({json:{message:{...data,now}}});
    });
    await page.goto('http://localhost:'+server.address().port);
    await page.evaluate(()=>{
        activateProfile('google:123','Тест');
        identity={subject:'123',credential:'test',binding:crypto.randomUUID(),exp:Date.now()+3600000};
        seasonConnect();
        location.hash='tap';
    });
    page.setDefaultTimeout(5000);
    await page.click('.season-entry');
    await page.click('.season-calendar button:not(:disabled)');
    await page.waitForFunction(()=>s.score===300);
    await page.click('nav [data-page=tasks]');
    await page.click('.season-row button:not(:disabled)');
    await page.waitForFunction(()=>s.score===550);
    await page.click('#season-close');
    await page.click('.tap');
    await page.click('.season-wallet[data-season]');
    await page.waitForFunction(()=>s.seasonOne.today.taps===1);
    await page.click('nav [data-page=shop]');
    await page.click('.season-row button');
    await page.waitForSelector('#season-content>.season-art');
    await page.click('#season-close');
    await page.click('.event-link');
    await page.waitForSelector('.season-tree');
    await page.click('.tree-gift[data-day="1"]');
    await page.waitForSelector('#season-content h3');
    assert.equal(await page.isDisabled('#season-content button:first-of-type'),true);
    await page.click('#season-close');
    await page.setViewportSize({width:1280,height:800});
    await page.click('.season-tree');
    await page.waitForSelector('.season-pass');
    for(const width of [1280,360,320]){
        await page.setViewportSize({width,height:660});
        assert.ok(await page.evaluate(()=>Array.from(document.querySelectorAll('#season-dialog,#season-content,.season-pass')).every(el=>el.scrollWidth<=el.clientWidth+1)));
    }
    await page.reload();
    await page.evaluate(()=>{
        identity={subject:'123',credential:'test',binding:crypto.randomUUID(),exp:Date.now()+3600000};
        seasonConnect();
    });
    await page.waitForFunction(()=>s.seasonOne?.claimed.gift0);
    assert.equal(await page.evaluate(()=>s.score),551);
    assert.deepEqual(errors,[]);
});
