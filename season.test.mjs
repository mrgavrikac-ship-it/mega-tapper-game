import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,seasonRequest,gameBackup} from './season.mjs';
import {DatabaseSync} from 'node:sqlite';
const {start,day}=globalThis.seasonData;
const batch=(d,seq=d+1)=>({action:'activity',device:'00000000-0000-4000-8000-000000000001',
    seq,day:d,taps:180,coins:5000,level:Math.min(15,d+1),mine:1,games:3,best:5000});
test('18 дней, обе линии, достижения и архив',()=>{
    let p;
    const act=(d,action,id)=>{
        const result=advance(p,typeof action==='object'?action:{action,id},start+d*day+(typeof action==='object'?30000:0));
        assert.ok(!result.error,JSON.stringify([d,action,id]));
        p=result.p;
    };
    assert.ok(advance(null,{action:'calendar'},seasonData.opens-1).error);
    for(let d=0;d<18;d++){
        act(d,'visit');
        if(d<=5) act(d,'calendar');
        assert.ok(advance(p,{action:'calendar'},start+d*day).error);
        act(d,batch(d));
        const taps=p.totals.taps;
        act(d,batch(d));
        assert.equal(p.totals.taps,taps);
        for(let i=0;i<9;i++){
            if(!advance(p,{action:'task',id:i},start+d*day).error) act(d,'task',i);
        }
        if(!p.access&&p.flakes>=450) act(d,'buy','plus');
        if(d>=12 && p.access && !p.claimed.pass0){
            for(let id=0;id<18;id++) act(d,'pass',id);
        }
    }
    assert.equal(p.streak,6);
    assert.equal(p.week,2);
    assert.equal(p.access,2);


    for(let i=0;i<5;i++) act(17,'achievement',i);
    assert.ok(p.owned.includes('crown'));
    for(const action of ['calendar','buy','tree','task','achievement','promo','activity']){
        assert.ok(advance(p,{action,id:'bag'},start+18*day).error);
    }
    const total=p.flakes;
    act(18,'pass',18);
    assert.equal(p.flakes,total);
    assert.ok(advance(p,{action:'pass',id:18},start+18*day).error);
    assert.ok(advance(p,{action:'pass',id:19},start+25*day).error);
    act(24,'pass',19);
    assert.equal(p.owned.includes('sun'),true);
    act(25,'wear','sun');
    assert.equal(p.wear.Скин,'sun');
});
test('проверка условий, промокоды, обрыв серии, подмена награды',()=>{
    const {p}=advance(null,{action:'sync'},start);
    for(const [action,id] of [['pass',0],['tree',1],['buy','mega'],['task',1],['achievement',1],['wear','sun'],['promo','__proto__']]){
        assert.ok(advance(p,{action,id,coins:1e9},start).error,action+' '+id);
    }
    assert.ok(advance(p,{...batch(0),taps:100000},start).error);
    assert.ok(advance(p,batch(0),start).error);
    assert.ok(advance(p,{...batch(0),day:10},start).error);
    const first=advance(p,{action:'calendar',id:1},start).p;
    assert.equal(first.flakes,1);
    const afterBreak=advance(first,{action:'calendar',id:6},start+2*day);
    assert.equal(afterBreak.p.streak,1);
    assert.deepEqual(afterBreak.reward,{flakes:3});
    const mega=advance(p,{action:'promo',id:'MEGASNOW2027'},start).p;
    assert.equal(mega.access,1);
    assert.equal(advance(mega,{action:'promo',id:'SNOWPLUS2027'},start).p.access,2);
});
test('параллельные запросы, повторная загрузка и изоляция аккаунтов',async()=>{
    const db=new DatabaseSync(':memory:');
    db.exec('CREATE TABLE season_one(subject TEXT PRIMARY KEY, revision INTEGER, progress TEXT)');
    const adapter={async execute(sql,args){
        const stmt=db.prepare(sql.replace('INSERT IGNORE','INSERT OR IGNORE'));
        return sql.startsWith('SELECT')?{rows:stmt.all(...args)}:{rowsAffected:stmt.run(...args).changes};
    }};
    const snapshot={score:123,chr:[],upg:[],mine:[]};
    assert.equal((await gameBackup(adapter,'a',{revision:0,snapshot})).revision,1);
    assert.equal((await gameBackup(adapter,'a',{revision:0,snapshot})).conflict,true);
    assert.equal((await gameBackup(adapter,'b',{})).revision,0);
    assert.deepEqual((await gameBackup(adapter,'a',{})).snapshot,snapshot);
    const write={revision:1,snapshot:{...snapshot,writeId:'retry-1',score:789}};
    assert.deepEqual(await gameBackup(adapter,'a',write),{revision:2});
    assert.deepEqual(await gameBackup(adapter,'a',write),{revision:2,replayed:true});
    assert.deepEqual(await gameBackup(adapter,'a',{...write,snapshot:{...snapshot,writeId:'other'}}),{conflict:true});
    const oldClient=await seasonRequest(adapter,'a',{action:'buy',id:'iceFrame'},start);
    assert.match(oldClient.error,/Обновите страницу/);
    const call=(subject,action)=>seasonRequest(adapter,subject,{action},start);
    const results=await Promise.all([call('a','calendar'),call('a','calendar')]);
    assert.equal(results.filter(x=>x.reward).length,1);
    assert.equal((await call('a','sync')).p.grants.coins,500);
    assert.equal((await call('b','sync')).p.grants.coins,0);
    db.close();
});

test('LOST WORLD: граница сезона, покупки, сундуки и повторная выдача',()=>{
    const t=lostData.start;
    let p;
    function go(action,id,now=t){
        const result=advance(p,{season:2,action,id},now);
        assert.ok(!result.error,action);
        p=result.p;
    }
    assert.ok(advance(null,{season:2,action:'calendar'},t-1).error);
    go('calendar');
    assert.ok(advance(p,{season:2,action:'calendar'},t).error);
    assert.ok(advance(p,{season:2,action:'buy',id:'plus'},t).error);
    for(let i=0;i<10;i++){
        const now=t+i*day;
        if(i) go('calendar',null,now);
        const data={...batch(i),taps:320,season:2};
        p=advance(p,{season:2,action:'sync'},now).p;
        p=advance(p,data,now+30000).p;
        if(!i) go('event',null,now+30000);
        for(let id=0;id<5;id++) go('task',id,now+30000);
    }
    go('buy','plus',t+9*day);
    assert.ok(advance(p,{season:2,action:'buy',id:'plus'},t+9*day).error);
    for(let i=0;i<20;i++) go('pass',i,t+9*day);
    go('chest',0,t+9*day);
    assert.ok(advance(p,{season:2,action:'chest',id:0},t+9*day).error);
    assert.ok(p.flakes>0);
    assert.ok(p.owned.includes('relic'));
    assert.ok(advance(p,{season:2,action:'calendar'},t+10*day).error);
});

test('Снежинки администратора: права, повтор и завершение сезона',()=>{
    const req={action:'adminFlakes',id:1000,sequence:1};
    assert.ok(advance(null,{...req,admin:true},start).error);
    for(const id of [0,-5,1.1,1000001]) assert.ok(advance(null,{...req,id},start,true).error);
    const {p}=advance(null,req,start-1,true);
    assert.equal(p.flakes,1000);
    assert.equal(p.earned,0);
    assert.ok(advance(p,req,start,true).error);
    assert.ok(advance(p,{...req,sequence:2},lostData.start,true).error);
    assert.equal(advance(p,{...req,sequence:2},start,true).p.flakes,2000);
});

test('Mega и Plus: цена, сохранение и защита от повторного списания',()=>{
    const now=start-1000;
    assert.equal(advance(null,{action:'promo',id:'MEGASNOW2027'},now).p.access,1);
    assert.equal(advance(null,{action:'promo',id:'SNOWPLUS2027'},now).p.access,2);
    let p=advance(null,{action:'adminFlakes',sequence:1,id:750},now,true).p;
    for(const [id,balance] of [['mega',450],['plus',0]]){
        const request={action:'buy',id};
        p=advance(p,request,now).p;
        assert.equal(p.flakes,balance);
        assert.ok(advance(p,request,now).error);
    }
    assert.equal(advance(p,{action:'sync',promo:'MEGASNOW2027'},start).p.access,2);
    assert.ok(advance(null,{action:'buy',id:'plus'},start).error);
});

test('Поезд с 30 декабря, рулетка со 2 января',async()=>{
    const {roulettePrize}=await import('./season.mjs');
    const results=Array.from({length:200},(_,i)=>JSON.stringify(roulettePrize(i)));
    assert.deepEqual(seasonData.roulette.map(([, ,r])=>results.filter(x=>x===JSON.stringify(r)).length),[44,36,2,30,4,24,28,28,3,1]);
    const req={action:'roulette'}, t=start+3*day;
    assert.ok(advance(null,req,t-1).error);
    const {p}=advance(null,req,t);
    assert.ok(advance(p,req,t+3*day-1).error);
    assert.ok(advance(p,req,t+3*day).reward);
    assert.ok(advance(null,req,start+18*day).error);
    const first=seasonData.opens;
    assert.ok(advance(null,{action:'calendar'},first-1).error);
    assert.ok(advance(null,{action:'calendar'},start+6*day).error);
    assert.deepEqual(seasonData.calendar[0],{coins:500});
    for(let i=0;i<15;i++){
        const time=start+seasonData.station[i]*day;
        const {reward}=advance(null,{action:'calendar',id:i},time);
        assert.deepEqual(reward,seasonData.calendar[i]);
        if(reward.item){
            const {p}=advance(null,{action:'calendar',id:i},time);
            const worn=advance(p,{action:'wear',id:reward.item},time);
            assert.equal(worn.p.wear[i===14?'Статус':'Аватар'],reward.item);
        }
    }
});

test('09:00 МСК, отключение украшений, граница второго сезона',()=>{
    const t=Date.parse('2027-01-02T09:00:00+03:00');
    const p=advance(null,{action:'sync'},t).p;
    p.xp=100;
    for(const access of [0,1,2]){
        p.access=access;
        const req={action:'tree',id:1};
        assert.ok(advance(p,req,t-1).error);
        assert.ok(advance(p,req,t).error);
        assert.ok(advance(p,{action:'adminTree',testDay:9,id:1},t,true).error);
    }
    assert.equal(seasonData.dayAt(seasonData.end-1),17);
    assert.equal(seasonData.dayAt(seasonData.end),18);
    assert.equal(seasonData.dayAt(lostData.start),18);
});

test('Снежинки в магазине: цены, повтор, лимит и срок',()=>{
    const prices={upg:[4,14,48,200],mine:[5,30,140],chr:[0,10,40,120,340]};
    let p=advance(null,{action:'adminFlakes',id:10000,sequence:1},start,true).p;
    for(const [group,list] of Object.entries(prices)){
        for(const [index,price] of list.entries()){
            const req={action:'shopFlakes',id:group+':'+index,price:0};
            if(price) for(let i=0;i<(group==='mine'?15:1);i++){
                const result=advance(p,{...req,previous:i},start);
                assert.equal(result.p.flakes,p.flakes-price);
                p=result.p;
                assert.ok(advance(p,{...req,previous:i},start).error);
            }
            assert.ok(advance(p,{...req,previous:p.purchases?.[req.id]||0},start).error);
        }
    }
    const req={action:'shopFlakes',id:'mine:0'};
    assert.ok(advance(null,req,start).error);
    assert.ok(advance({...p,purchases:{}},req,seasonData.end).error);
    assert.ok(advance(p,{...req,id:'mine:3'},start).error);
});

test('Snow Pass — с 31 декабря по 9 января в 09:00, независимо от очков',()=>{
    const p=advance(null,{action:'promo',id:'MEGASNOW2027'},start).p;
    for(let id=0;id<20;id++){
        const release=start+(1+Math.floor(id/2))*day;
        const req={action:'pass',id};
        assert.ok(advance({...p,xp:5000},req,release-1).error);
        const result=advance(p,req,release);
        assert.ok(result.reward);
        assert.ok(advance(result.p,req,release).error);
    }
});

test('Аватары: два бесплатных, покупки и защита короля',()=>{
    let p=advance(null,{action:'sync'},start-1).p;
    p.prestige=160;
    for(const id of ['smile','polar','moon','pine']){
        if(['moon','pine'].includes(id)) p=advance(p,{action:'buy',id},start-1).p;
        p=advance(p,{action:'wear',id},start-1).p;
        assert.equal(p.wear.Аватар,id);
    }
    assert.equal(p.prestige,0);
    assert.equal(p.flakes,0);
    for(const action of ['buy','wear']) assert.ok(advance(p,{action,id:'king'},start).error);
});

test('Все вагоны, Престиж и выдача предметов только один раз',()=>{
    let p=null;
    for(const [id,station] of seasonData.station.entries()){
        const t=station===0?seasonData.opens:start+station*day;
        const req={action:'calendar',id};
        assert.ok(advance(p,req,t-1).error);
        const result=advance(p,req,t);
        assert.deepEqual(result.reward,seasonData.calendar[id]);
        p=result.p;
        assert.ok(advance(p,req,t).error);
    }
    assert.equal(p.streak,6);
    const time=start+10*day;
    for(const id of Object.keys(seasonData.treeExtras)){
        const req={action:'treeBonus',id};
        assert.ok(advance(p,req,start).error);
        if(!id.startsWith('0'))assert.ok(advance(p,req,time).error);
    }
    p=advance(p,{action:'promo',id:'SNOWPLUS2027'},time).p;
    for(const id of Object.keys(seasonData.treeExtras)){
        const req={action:'treeBonus',id};
        p=advance(p,req,time).p;
        assert.ok(advance(p,req,time).error);
    }
    assert.equal(p.prestige,80);
    assert.ok(p.owned.includes('star'));
    const req={action:'buy',id:'rich'};
    assert.ok(advance(p,req,time).error);
    p=advance(p,{action:'visit'},time).p;
    p=advance(p,{action:'achievement',id:0},time).p;
    const bought=advance(p,req,time).p;
    assert.equal(bought.prestige,0);
    assert.equal(bought.flakes,p.flakes);
    assert.ok(bought.owned.includes('rich'));
    assert.ok(advance(bought,req,time).error);
});

test('Престиж начисляется за девять рубежей один раз',()=>{
    const p=advance(null,{action:'sync'},start).p;
    Object.assign(p.totals,{taps:1000000,coins:1000000,level:15,games:50});
    p.completed=100;
    const credited=advance(p,{action:'sync'},start).p;
    assert.equal(credited.prestige,180);
    assert.equal(advance(credited,{action:'sync'},start).p.prestige,180);
});

test('Серия входов сбрасывается после пропуска, повторы не дают монет',()=>{
    const take=(p,n)=>advance(p,{action:'checkin'},start+n*day);
    const first=take(null,0);
    assert.equal(first.reward.coins,100);
    assert.ok(take(first.p,0).error);
    const second=take(first.p,1);
    assert.equal(second.reward.coins,200);
    assert.equal(take(second.p,3).reward.coins,100);
});

test('Winter quests pay the configured prize once per period',()=>{
    const state=advance(null,{action:'sync'},start).p;
    for(const [id,[,metric,goal,flakes,coins]] of seasonData.tasks.entries()){
        const daily=id<5||id>=9;
        const progress=structuredClone(state);
        progress[daily?'today':'weekly'][metric]=goal;
        const result=advance(progress,{action:'task',id},start);
        assert.deepEqual(result.reward,{flakes,coins});
        assert.equal(result.p.grants.coins,coins);
        assert.equal(result.p.flakes,flakes);
        assert.ok(advance(result.p,{action:'task',id},start).error);
    }
});

test('Рамки, аватары и титулы оплачиваются престижем, остальные предметы снежинками',()=>{
    for(const [id,item] of Object.entries(seasonData.items)){
        const price=item[3];
        if(!price) continue;
        const currency=['Рамка','Аватар','Статус'].includes(item[1])?'prestige':'flakes';
        const other=currency==='prestige'?'flakes':'prestige';
        const state=advance(null,{action:'sync'},start).p;
        state[other]=price;
        const request={action:'buy',id};
        assert.ok(advance(state,request,start).error);
        state[currency]=price;
        const result=advance(state,request,start);
        assert.equal(result.p[currency],0);
        assert.equal(result.p[other],price);
        assert.ok(advance(result.p,request,start).error);
    }
});
