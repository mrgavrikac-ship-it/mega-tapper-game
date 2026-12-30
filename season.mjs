import './season-data.js';
import './lost-data.js';
import {connect} from '@tidbcloud/serverless';
import {sha} from './sessions.mjs';

const {start,day,tasks,pass,items}=globalThis.seasonData;
const empty=()=>({taps:0,coins:0,games:0,mine:0,level:0,daily:0,login:0});
function fresh(){
    return {day:-1,week:-1,today:empty(),weekly:empty(),streak:0,claimed:{},owned:[],wear:{},
        xp:0,flakes:0,earned:0,access:0,completed:0,visited:false,
        totals:empty(),best:0,grants:{coins:0,bags:0,boost:0},until:0,devices:{},history:[]};
}
function grant(p,reward,now){
    for(const key of ['coins','bags','boost']) p.grants[key]+=reward[key]||0;
    if(reward.boost) p.until=Math.max(now,p.until)+300000;
    if(reward.prestige) p.prestige=(p.prestige||0)+reward.prestige;
    if(reward.item && !p.owned.includes(reward.item)) p.owned.push(reward.item);
    p.earned+=reward.flakes||0;
    p.flakes+=reward.flakes||0;
}
function count(p,key,value){
    for(const scope of [p.today,p.weekly,p.totals]) scope[key]+=value;
}
function activity(p,data,now){
    const {device,seq}=data;
    if(typeof device!=='string'||!/^[a-f0-9-]{36}$/.test(device)||!Number.isSafeInteger(seq)||seq<1) return false;
    const prev=p.devices[device];
    if(prev && prev.seq>=seq) return true;
    if(!prev && Object.keys(p.devices).length>=64) return false;
    const seconds=Math.max(1,Math.min(86400,(now-(prev?.time??p.firstSeen))/1000));
    const age=(now-p.firstSeen)/1000;
    const {taps,coins,games,mine,level,best}=data;
    if(![taps,coins,games,mine,level,best].every(n=>Number.isSafeInteger(n)&&n>=0)) return false;
    if(p.today.taps+taps>Math.ceil(age*20)+20 || p.today.games+games>Math.ceil(age/2)+1 ||
        taps>Math.ceil(seconds*20)+100 || games>Math.ceil(seconds/2)+3 || mine>45 || level>15 ||
        coins>Math.ceil(seconds*1000)+taps*30000+10000 || (mine && !level)) return false;
    p.devices[device]={seq,time:now};
    for(const key of ['taps','coins','games','mine']) count(p,key,data[key]);
    for(const scope of [p.today,p.weekly,p.totals]) scope.level=Math.max(scope.level,level);
    p.best=Math.max(p.best,best);
    const wins=Math.floor(p.today.games/3)-Math.floor((p.today.games-games)/3);
    if(wins) grant(p,{flakes:Math.min(wins,Math.max(0,5-Math.floor((p.today.games-games)/3)))*5},now);
    return true;
}
function lostAction(p,action,id,now){
    const {items,pass}=globalThis.lostData;
    if(action==='buy'){
        if(typeof id!=='string'||!Object.hasOwn(items,id)) return;
        const price=items[id][2];
        if(!price||p.flakes<price||p.owned.includes(id)||id==='plus'&&p.access) return;
        p.flakes-=price;
        if(id==='plus'){p.access=1;return {}}
        return id==='chest'?{chests:1}:{item:id};
    }
    if(action==='calendar'){
        if(p.day>=10||p.claimed['gift'+p.day]) return;
        p.claimed['gift'+p.day]=true;
        p.xp+=20;
        return p.day%5===4?{chests:1,flakes:50}:{coins:500,flakes:15};
    }
    if(action==='pass'){
        if(!Number.isInteger(id)||id<0||id>=20||p.claimed['pass'+id]||
            Math.floor(id/2)>=Math.floor(p.xp/100)||id%2&&!p.access) return;
        p.claimed['pass'+id]=true;
        const {crystals,...reward}=pass[Math.floor(id/2)][id%2];
        return crystals?{flakes:crystals}:reward;
    }
    if(action==='event'&&p.day<7&&p.today.taps>=300&&!p.claimed.event){
        p.claimed.event=true;
        p.xp+=50;
        return {flakes:100,chests:1};
    }
    if(action==='chest'&&p.chests>0&&id===p.opened){
        p.chests--;
        p.opened++;
        const rolls=crypto.getRandomValues(new Uint8Array(4));
        return {coins:500+rolls[0]*5,flakes:5+rolls[1]%16,boost:rolls[2]%2,bonus:100+rolls[3]*2};
    }
}
export function roulettePrize(ticket){
    for(const [weight,,reward] of seasonData.roulette){
        ticket-=weight;
        if(ticket<0) return {...reward};
    }
    throw new RangeError('Invalid ticket');
}
export function advance(p,request,now,admin=false){
    const result=applyAction(p,request,now,admin);
    if(request.season===2||result.error||now<seasonData.opens||now>=seasonData.end) return result;
    const state=result.p;
    const metrics=seasonData.milestones(state);
    for(const [key,goal,amount] of seasonData.prestigeGoals){
        const flag='prestige-'+key+'-'+goal;
        if(metrics[key]>=goal&&!state.claimed[flag]){
            state.claimed[flag]=true;
            state.prestige=(state.prestige||0)+amount;
        }
    }
    return result;
}
function applyAction(p,request,now,admin){
    p=structuredClone(p||fresh());
    const lost=request.season===2;
    const d=lost?Math.floor((now-lostData.start)/day):seasonData.dayAt(now);
    const active=d>=0&&(lost||d<seasonData.duration);
    if(lost && p.opened===undefined) Object.assign(p,{opened:0,chests:0});
    const {action='sync',id}=request;
    let message='',reward;
    const reject=()=>({p,error:'Условия ещё не выполнены или награда уже получена.'});
    if(active && d!==p.day){
        p.day=d;
        p.firstSeen=now;
        p.today=empty();
        p.today.login=1;
        const week=Math.floor(d/7);
        if(p.week!==week){
            p.week=week;
            p.weekly=empty();
        }
        p.weekly.login++;
        p.totals.login++;
    }
    if(action==='adminFlakes'){
        if(!admin || lost || d>=seasonData.duration || !Number.isSafeInteger(id) || id<1 || id>1000000 ||
            request.sequence!==(p.adminSequence||0)+1 || !Number.isSafeInteger(p.flakes+id)) return reject();
        p.flakes+=id;
        p.adminSequence=request.sequence;
        return {p,message:'Начислено '+id+' ❄'};
    }
    if(action==='wear'){
        if(!p.owned.includes(id)&&!(!lost&&['smile','polar'].includes(id))) return reject();
        const type=(lost?lostData.items:items)[id][1];
        p.wear[type]=p.wear[type]===id?null:id;
        return {p};
    }
    if(action==='sync'||action==='visit'){
        if(!lost && active && !p.imported){
            p.imported=true;
            if(request.promo==='SNOWPLUS2027') p.access=2;
            else if(request.promo==='MEGASNOW2027') p.access=Math.max(p.access,1);
        }
        if(active && action==='visit') p.visited=true;
        return {p};
    }
    if(action==='shopFlakes'){
        if(lost||d>=seasonData.duration||typeof id!=='string'||!/^(upg|mine|chr):[0-4]$/.test(id)) return reject();
        const [group,index]=id.split(':');
        const price=seasonData.shopPrices[group][index];
        const count=p.purchases?.[id]||0;
        if(!price||count!==(request.previous??0)||count>=(group==='mine'?15:1)) return reject();
        if(p.flakes<price) return {p,error:'Не хватает '+(price-p.flakes)+' ❄'};
        p.purchases??={};
        p.purchases[id]=count+1;
        p.flakes-=price;
        p.history.push({action,id,day:d,price});
        return {p,message:'Покупка сохранена'};
    }
    const earlyPass=!lost && d<0 && (action==='promo'||action==='buy' && Object.hasOwn(items,id));
    if(!active && !earlyPass && !(action==='pass' && d>=seasonData.duration && d<seasonData.duration+7)) return reject();
    if(action==='activity') return request.day===d && activity(p,request,now)?{p}:reject();
    if(lost && action!=='task'){
        reward=lostAction(p,action,id,now);
        if(!reward) return reject();
        p.chests+=reward.chests||0;
        if(reward.bonus) p.grants.coins+=reward.bonus;
    }else if(action==='promo'){
        const tier={MEGASNOW2027:1,SNOWPLUS2027:2}[id];
        if(typeof id!=='string'||!Number.isInteger(tier)||tier<=p.access) return reject();
        p.access=tier;
        return {p,message:items[tier===1?'mega':'plus'][0]+' открыт!'};
    }
    else if(action==='buy'){
        if(typeof id!=='string'||!Object.hasOwn(items,id)) return reject();
        const price=items[id][3];
        const tier=id==='mega'?1:id==='plus'?2:0;
        const currency=seasonData.currencyFor(items[id][1]);
        if(request.currency!==undefined && request.currency!==currency)return reject();
        if(!price||(p[currency]||0)<price||p.owned.includes(id)||(tier&&tier<=p.access)) return reject();
        p[currency]-=price;
        if(tier) p.access=tier;
        reward=id==='bag'?{bags:1}:tier?{}:{item:id};
    }else if(action==='roulette'){
        if(d<3 || now<p.nextRoulette) return reject();
        let roll;
        do { roll=crypto.getRandomValues(new Uint16Array(1))[0]; } while(roll>=65400);
        reward=roulettePrize(roll%200);
        p.nextRoulette=now+3*day;
        if(reward.mega) p.access=Math.max(1,p.access);
        if(reward.tap) p.grants.tap=(p.grants.tap||0)+reward.tap;
    }else if(action==='treeBonus'){
        if(!Object.hasOwn(seasonData.treeExtras,id)||typeof id!=='string'||p.claimed[id]) return reject();
        const [track,slot]=id.split('-').map(Number);
        if(d<1+slot||d>10||track>p.access) return reject();
        p.claimed[id]=true;
        reward={...seasonData.treeExtras[id]};
    }else if(action==='checkin'){
        if(p.lastCheckin===d)return reject();
        p.loginRun=p.lastCheckin===d-1?p.loginRun+1:1;
        p.lastCheckin=d;
        reward={coins:Math.min(7,p.loginRun)*100};
    }else if(action==='calendar'){
        const index=id===undefined?seasonData.station.indexOf(d):id;
        if(!Number.isInteger(index)||seasonData.station[index]!==d||p.claimed['gift'+index]) return reject();
        if(!p.claimed['station'+d]) p.streak=p.claimed['station'+(d-1)]?p.streak+1:1;
        p.claimed['station'+d]=p.claimed['gift'+index]=true;
        reward={...seasonData.calendar[index]};
    }else if(action==='task'){
        if(!Number.isInteger(id)||!(lost?lostData.tasks:tasks)[id]) return reject();
        const daily=id<5||(!lost&&id>=9);
        const key=(daily?'d'+d:'w'+p.week)+'-'+id;
        const [,metric,goal,flakes,coins]=(lost?lostData.tasks:tasks)[id];
        if(p.claimed[key]||(daily?p.today:p.weekly)[metric]<goal) return reject();
        p.claimed[key]=true;
        p.completed++;
        if(daily) count(p,'daily',1);
        if(lost) p.xp+=daily?20:50;
        reward={flakes,coins:lost?(daily?250:1500):coins};
    }else if(action==='pass'){
        if(!Number.isInteger(id)||id<0||id>=20||p.claimed['pass'+id]||
            Math.floor(id/2)>=seasonData.passLevel(d)||(id%2&&!p.access)) return reject();
        p.claimed['pass'+id]=true;
        reward={...pass[Math.floor(id/2)][id%2]};
        if(!active){
            delete reward.flakes;
            message='Получено из первого сезона. ';
        }
    }else if(action==='achievement'){
        const available=[p.visited,seasonData.passLevel(d)===10,p.earned>=500,p.owned.length>=6,p.completed>=30];
        if(!Number.isInteger(id)||!available[id]||p.claimed['award'+id]) return reject();
        p.claimed['award'+id]=true;
        reward=id===1?{flakes:5,prestige:20,coins:1000,item:"crown"}:{flakes:5,prestige:20,coins:1000};
    }else return reject();
    grant(p,reward,now);
    p.history.push({action,id:action==='calendar'?(id??seasonData.station.indexOf(d)):id,day:d,reward});
    return {p,message,reward};
}

export async function seasonRequest(db,subject,request,now=Date.now(),admin=false){
    const key=await sha((request.season===2?'season-two:':'season-one:')+subject);
    for(let attempt=0;attempt<6;attempt++){
        const {rows}=await db.execute('SELECT revision, progress FROM season_one WHERE subject=?',[key]);
        const row=rows[0];
        const old=typeof row?.progress==='string'?JSON.parse(row.progress):row?.progress;
        if(request.action==='buy'&&request.season!==2&&['Рамка','Аватар'].includes(items[request.id]?.[1])&&request.currency!=='prestige'){
            return {p:old||fresh(),error:'Обновите страницу. Рамки и аватары теперь покупаются за престиж.',now};
        }
        const {p,error,reward,message}=advance(old,request,now,admin);
        if(error||JSON.stringify(old)===JSON.stringify(p)) return {p,error,now};
        const value=JSON.stringify(p);
        const result=row
            ?await db.execute('UPDATE season_one SET progress=?, revision=revision+1 WHERE subject=? AND revision=?',[value,key,row.revision])
            :await db.execute('INSERT IGNORE INTO season_one (subject,revision,progress) VALUES (?,1,?)',[key,value]);
        if(result.rowsAffected===1) return {p,reward,message,now};
    }
    throw Error('Concurrent season update');
}

export function seasonDb(url){
    if(!url) throw Error('Missing season database');
    return connect({url,fullResult:true});
}

// Separate namespace: snapshots never modify server-owned rewards or permissions.
export async function gameBackup(db,subject,{revision,snapshot}){
    const key=await sha('game-backup-v1:'+subject);
    if(snapshot!==undefined){
        if(!Number.isSafeInteger(revision)||revision<0||!snapshot||!Number.isFinite(snapshot.score)||snapshot.score<0||
           !Array.isArray(snapshot.chr)||!Array.isArray(snapshot.mine)||!Array.isArray(snapshot.upg))throw Error('Invalid snapshot');
        const value=JSON.stringify(snapshot);
        const result=revision===0
            ?await db.execute('INSERT IGNORE INTO season_one (subject,revision,progress) VALUES (?,1,?)',[key,value])
            :await db.execute('UPDATE season_one SET progress=?, revision=revision+1 WHERE subject=? AND revision=?',[value,key,revision]);
        if(result.rowsAffected===1)return {revision:revision+1};
        if(snapshot.writeId){
            const {rows}=await db.execute('SELECT revision, progress FROM season_one WHERE subject=?',[key]);
            const row=rows[0];
            const previous=typeof row?.progress==='string'?JSON.parse(row.progress):row?.progress;
            if(previous?.writeId===snapshot.writeId && Number(row.revision)===revision+1){
                return {revision:revision+1,replayed:true};
            }
        }
        return {conflict:true};
    }
    const {rows}=await db.execute('SELECT revision, progress FROM season_one WHERE subject=?',[key]);
    const row=rows[0];
    return row?{revision:Number(row.revision),snapshot:typeof row.progress==='string'?JSON.parse(row.progress):row.progress}:{revision:0};
}
