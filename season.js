(() => {
    const {start,day,items,tasks,pass,achievements}=seasonData;
    const dialog=document.getElementById('season-dialog');
    const content=document.getElementById('season-content');
    const note=document.getElementById('season-note');
    const summary=document.getElementById('season-summary');
    const nav=dialog.querySelector('nav');
    const tabs={calendar:'Подарки',tasks:'Задания',pass:'Snow Pass',profile:'Профиль'};
    const tree=document.querySelector('.intro-scene');

    let page='calendar',owner,offset=0,queue=Promise.resolve(),loading=false;
    const today=()=>seasonData.dayAt(Date.now()+offset);
    const active=()=>today()>=0 && today()<seasonData.duration;
    const displayDay=()=>testingNewYear()?testDay():today();
    const level=()=>seasonData.passLevel(displayDay());
    const dateLabel=i=>new Date(start+i*day).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'Europe/Moscow'});
    const fmt=n=>n.toLocaleString('ru-RU');
    const signed=()=>identity && s.user==='google:'+identity.subject;
    const state=()=>s.seasonOne;
    const testDay=()=>seasonData.dayAt(winterNow());
    const testDate=()=>testingNewYear() && testDay()>=0 && testDay()<seasonData.duration && !lost();
    const lost=()=>Date.now()>=lostData.start;
    const make=(tag,text,parent=content,cls='')=>{
        const el=document.createElement(tag);
        el.textContent=tr(text);
        el.className=cls;
        parent.append(el);
        return el;
    };
    function button(label,action,parent=content,disabled=false){
        const el=make('button',label,parent);
        el.disabled=disabled;
        el.onclick=action;
        return el;
    }
    function describe(r){
        return [r.prestige && r.prestige+" ⚜",r.coins && fmt(r.coins)+' $',r.flakes && r.flakes+' ❄',r.bags && 'Мешки ×'+r.bags,
            r.tap && "+10 за тап",r.mega && "Mega Snow Pass",r.item && items[r.item][0],r.boost && '+600 $/с · 5 мин',r.promo && 'Промокод'].filter(Boolean).join(' · ');
    }
    function apply(p){
        accrueProgress();
        const applied=s.seasonApplied||{coins:0,bags:0,boost:0};
        for(const key of ['coins','bags']){
            const amount=Math.max(0,p.grants[key]-applied[key]);
            if(key==='coins') s.score+=amount;
            else s.santaBags+=amount;
        }
        if(p.grants.boost>applied.boost) s.incomeUntil=Math.max(s.incomeUntil,p.until);
        s.extraTap+=Math.max(0,(p.grants.tap||0)-(applied.tap||0));
        for(const [id,count] of Object.entries(p.purchases||{})){
            const [group,index]=id.split(':');
            if(group==='upg'){
                s.upg[index].ok=true;
                s.base=Math.max(s.base,s.upg[index].val);
            }else if(group==='chr') s.chr[index].own=true;
            else if(group==='mine'){
                const rig=s.mine[index];
                const delta=Math.max(0,count-(applied.purchases?.[id]||0));
                rig.lvl=Math.min(MAX_MINE_LEVEL,rig.lvl+delta);
                rig.cost=miningPrice(Number(index),rig.lvl);
            }
        }
        s.seasonApplied={...p.grants,purchases:{...p.purchases}};
        s.winterAccess=Math.max(s.winterAccess,p.access);
        s.seasonWear={...p.wear,...s.lostWorld?.wear};
        for(const key of Object.keys(seasonData.treeExtras)) if(p.claimed[key]) s.winterGifts[key]=true;
        s.seasonOne=p;
        if(appearance.open&&!changing) renderAppearance();
        save();
        ui();
    }
    async function send(action,id){
        const current=identity;
        if(!signed()) return {error:'Войдите через Google для сохранения прогресса.'};
        try{
            const fields=typeof action==='object'?action:{action,id};
            if(action==='buy'&&Object.hasOwn(items,id))fields.currency=seasonData.currencyFor(items[id][1]);
            if(action==='sync'||action==='visit') fields.promo=s.holidayPromos.SNOWPLUS2027?'SNOWPLUS2027':s.holidayPromos.MEGASNOW2027?'MEGASNOW2027':undefined;
            const res=await sessionRequest('/api/season',current,fields);
            if(res.status===401||res.status===403) return {error:'Сессия истекла. Войдите через Google повторно.'};
            if(!res.ok) throw Error();
            const data=(await res.json()).message;
            if(identity!==current||!signed()) return {error:'Профиль изменён.'};
            offset=data.now-Date.now();
            apply(data.p);
            return data;
        }catch{
            return {error:'Связь с сервером прервалась. Попробуйте ещё раз.'};
        }
    }
    function pending(){
        if(!s.seasonPending||s.seasonPending.day!==today()){
            s.seasonPending={day:today(),taps:0,coins:0,games:0,mine:0};
        }
        return s.seasonPending;
    }
    window.seasonEvent=(type,coins=0)=>{
        if(!s.user) return;
        const stats=s.tapStats??={taps:0,coins:0,best:0};
        if(type==='taps') stats.taps++;
        stats.coins+=coins;
        stats.best=Math.max(stats.best,s.score);
        if(lost()) return window.lostEvent?.(type,coins);
        if(!active()||!signed()) return;
        const batch=pending();
        if(type!=='income') batch[type]++;
        batch.coins+=coins;
    };
    async function flush(){
        if(!active()||!signed()) return;
        if(!s.seasonSending && !s.seasonPending) return;
        const batch=pending();
        if(!s.seasonSending && (batch.coins||batch.games||batch.taps||batch.mine)){
            s.seasonSending={...batch,action:'activity',device:s.seasonDevice??=crypto.randomUUID(),
                seq:s.seasonSeq=(s.seasonSeq||0)+1,level:Math.max(...s.mine.map(m=>m.lvl)),best:s.score};
            s.seasonPending=null;
            save();
        }
        if(!s.seasonSending) return;
        const current=s.user;
        const sending=s.seasonSending;
        const result=await send(sending);
        if(s.user!==current||s.seasonSending?.seq!==sending.seq) return;
        if(!result.error||result.p){
            s.seasonSending=null;
            save();
        }
        // A rejected activity batch (e.g. after day rollover) must not cancel an unrelated purchase.
        return result.p ? undefined : result.error;
    }
    function request(action,id){
        const user=s.user;
        queue=queue.catch(()=>{}).then(async()=>{
            if(user!==s.user) return {error:'Профиль изменён.'};
            const error=await flush();
            if(error) return {error};
            return send(action,id);
        });
        return queue;
    }
    let spending=false;
    window.buyWithFlakes=async(group,index)=>{
        if(spending) return;
        const output=document.getElementById('flake-notice');
        if(!signed()){
            output.textContent=s.user?'Вы вошли по почте. Снежинки доступны в отдельном профиле Google. ':'Для оплаты снежинками нужен профиль Google. ';
            const login=document.createElement('button');
            login.type='button';
            login.className='gbtn';
            login.textContent='Войти через Google';
            login.onclick=()=>{closeShop();openAuth('signin')};
            output.append(login);
            return;
        }
        const id=group+':'+index;
        const previous=state()?.purchases?.[id]||0;
        const user=s.user;
        spending=true;
        shopModal.classList.add('paying');
        output.textContent='Проверяем баланс…';
        try{
            const sync=await request('sync');
            if(sync.error){output.textContent=sync.error;return}
            if(s.user!==user) return;
            if((state().purchases?.[id]||0)!==previous){
                output.textContent='Баланс обновлён. Проверьте уровень и повторите покупку.';
                return;
            }
            if(
                group==='upg'&&s.upg[index].ok || group==='chr'&&s.chr[index].own ||
                group==='mine'&&s.mine[index].lvl>=MAX_MINE_LEVEL){
                output.textContent='Уже получено';
                return;
            }
            const price=seasonData.shopPrices[group][index];
            const missing=price-state().flakes;
            if(missing>0){output.textContent='Не хватает '+missing+' ❄';return}
            const result=await request({action:'shopFlakes',id,previous});
            if(s.user!==user) return;
            if(result.error){
                if(!result.p) await request('sync');
                if(s.user!==user||state()?.purchases?.[id]!==previous+1){output.textContent=result.error;return}
            }
            if(group==='mine') seasonEvent('mine');
            if(group==='chr') buyChr(index);
            output.textContent='Куплено за '+price+' ❄';
        }finally{
            spending=false;
            shopModal.classList.remove('paying');
            shop();
        }
    };
    window.claimTreeBonus=async key=>{
        if(!signed()){openAuth('signin');return}
        const result=await request('treeBonus',key);
        if(result.error) document.getElementById('advent-door-note').textContent=result.error;
        else playTone(540);
    };
    async function act(action,id){
        if(loading) return;
        loading=true;
        note.textContent='Сохраняем…';
        const result=await request(action,id);
        loading=false;
        if(!dialog.open) return;
        const {reward,message,error}=result;
        note.textContent=error||((message||'')+(reward?describe(reward):'')||'Сохранено');
        if(!error){
            note.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],reducedMotion.matches?0:340);
            if(reward?.item && ['Легендарный','Эксклюзивный','Редкий'].includes(items[reward.item]?.[2])){
                const [name,type,rarity,,,src]=items[reward.item];
                showTreasure(src||(type==='Аватар'?'skins/season-'+reward.item+'.svg':'skins/season-fox.svg'),name,rarity,type);
            }
        }
        render();
    }
    window.seasonConnect=()=>{
        if(lost()) window.lostConnect?.();
        if(signed()) return request(location.hash==='#tree-scene'?'visit':'sync').then(result=>{
            if(result.error)backupStatus(result.error);
            render();
            if(!holiday.hidden&&!shopBusy)shopView();
            return result;
        });
    };
    window.seasonVisit=()=>{
        if(active()&&signed()) request('visit');
    };
    const grantForm=document.getElementById('admin-flakes');
    const grantButton=grantForm.querySelector('button');
    const grantStatus=grantForm.querySelector('output');
    const grantTotal=document.getElementById('admin-flakes-total');
    panel.addEventListener('toggle',()=>{
        if(!panel.open||!isAdmin()) return;
        grantButton.disabled=lost();
        grantStatus.textContent=lost()?'Сезон завершён':'';
        if(!lost()) request('sync').then(result=>{
            if(result.error) grantStatus.textContent=result.error;
        });
    });
    grantForm.onsubmit=async event=>{
        event.preventDefault();
        if(!isAdmin()||lost()||grantButton.disabled) return;
        grantButton.disabled=true;
        grantStatus.textContent='Начисляем…';
        try {
            const id=grantForm.querySelector('input').valueAsNumber;
            const sequence=(state()?.adminSequence||0)+1;
            const result=await request({action:'adminFlakes',nick:s.nick,id,sequence});
            grantStatus.textContent=result.error||result.message;
        } finally {
            grantButton.disabled=lost();
        }
    };
    window.seasonPromo=async code=>{
        const result=await request('promo',code);
        return result.message||result.error||'Пропуск открыт';
    };
    window.seasonRemoveSkin=()=>{
        if(s.lostWorld?.wear.Скин) window.lostWear(s.lostWorld.wear.Скин);
        else if(s.seasonOne?.wear.Скин) request('wear',s.seasonOne.wear.Скин);
    };
    function showItem(id,parent){
        const [name,type]=items[id]||lostData.items[id];
        const visual=make('span','',parent,'season-art');
        visual.dataset.art=id;
        if(type==='Скин'||type==='Аватар'){
            const img=document.createElement('img');
            img.src=items[id]?.[5]|| (lostData.items[id]?'skins/lost-'+(type==='Скин'?'mask':'temple')+'.svg':type==='Скин'?'skins/season-fox.svg':'skins/season-'+id+'.svg');
            img.alt=name;
            visual.append(img);
        }else if(type==='Рамка'){
            const avatar=playerAppearance().Аватар||s.freeAvatar||'smile';
            visual.dataset.frame=id;
            const img=make('img','',visual);
            img.src=items[avatar]?.[5]||'skins/season-'+avatar+'.svg';
            img.alt=name;
        }else visual.textContent=({Эффект:'✦',Мешок:'✧',Пропуск:'❄'})[type];
        return visual;
    }
    function row(title,detail,parent=content){
        const el=make('article','',parent,'season-row');
        const copy=make('div','',el);
        make('strong',title,copy);
        make('small',detail,copy);
        return el;
    }
    function progress(parent,value,max){
        const bar=make('progress','',parent);
        bar.max=max;
        bar.value=Math.min(value,max);
    }
    const spin=document.getElementById('spin-btn');
    const disc=document.getElementById('ny-disc');
    const status=document.getElementById('wheel-status');
    const list=document.getElementById('ny-list');
    for(const [,label] of seasonData.roulette) make('li',label,list);
    let previewPrize='';
    document.getElementById('admin-roulette').onclick=async()=>{
        if(!isAdmin()) return;
        try{
            await adminAction('date',dateField.value||'2027-01-02');
            if(!testDate()||testDay()<3) throw Error('Для теста рулетки выберите дату со 2 по 15 января.');
            panel.close();
            rouletteDemo=true;
            selectGame('luck');
            gamesTrigger.click();
        }catch(error){notice.textContent=error.message}
    };
    window.refreshRoulette=()=>{
        if(rouletteDemo && testingNewYear()){
            spin.disabled=spinning||!testDate()||testDay()<3;
            if(!spinning) status.textContent=spin.disabled?'Тест доступен со 2 по 15 января':
                'Тест · '+dateLabel(testDay())+' · '+(previewPrize||'Без начисления приза');
            return;
        }
        previewPrize='';
        const wait=(state()?.nextRoulette||0)-Date.now()-offset;
        const date=new Date(state()?.nextRoulette||0);
        const reason=today()<3?'Доступно со 2 января, 09:00 МСК':!active()?'Сезон завершён':
            !signed()?'Войдите через Google':wait>0?
            (date.getTime()>=seasonData.end?'Попытки сезона закончились':
            'Следующая попытка · '+date.toLocaleString('ru-RU',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'})+' МСК'):'';
        spin.disabled=spinning||!!reason;
        if(!spinning){
            const last=state()?.history?.findLast(h=>h.action==='roulette');
            status.textContent=(wait>0&&last?'Ваш приз · '+describe(last.reward)+' — ':'')+(reason||'Бесплатно раз в 3 дня');
        }
    };
    function roulettePreview(){
        let ticket=Math.random()*200;
        return seasonData.roulette.find(([weight])=>(ticket-=weight)<0)[2];
    }
    spin.onclick=async()=>{
        refreshRoulette();
        if(spin.disabled) return;
        spinning=true;
        spin.disabled=true;
        status.textContent='Крутим…';
        const demo=rouletteDemo && testingNewYear();
        const result=demo?{reward:roulettePreview()}:await request('roulette').catch(()=>({error:'Нет связи'}));
        if(!result.reward){
            spinning=false;
            refreshRoulette();
            status.textContent=result.error;
            return;
        }
        if(demo) previewPrize=describe(result.reward)+' · без начисления';
        else seasonEvent('games');
        const index=seasonData.roulette.findIndex(([, ,reward])=>Object.keys(reward).every(k=>reward[k]===result.reward[k]));
        const angle=seasonData.roulette[index][3];
        wDeg+=1800+(720-angle-wDeg%360)%360;
        disc.style.transform='rotate('+wDeg+'deg)';
        setTimeout(()=>{
            spinning=false;
            refreshRoulette();
            if(!demo&&result.reward.item==='king'&&spin.offsetWidth)showTreasure(items.king[5]||'skins/season-king.svg',items.king[0],items.king[2],items.king[1]);
        },reducedMotion.matches?0:4050);
    };
    for(const event of ['copy','dragstart']) document.addEventListener(event,e=>{
        if(!e.target.closest?.('input,textarea,[contenteditable=true]')) e.preventDefault();
    });
    const testTrain=new Set();
    const testAwards=new Set();
    window.resetTrainTest=()=>{testTrain.clear();testAwards.clear()};
    function simulateReward(key,reward){
        testAwards.add(key);
        note.textContent='Просмотр без начисления · '+describe(reward);
        render();
    }
    function calendar(p,ribbonOffset,arrivalTime){
        const head=make('div','',content,'ribbon-head');
        make('h3',page==='ribbon'?'30 дек — 4 янв':'Новогодний поезд подарков',head);
        const track=make('div','',content,'season-calendar gift-ribbon');
        track.tabIndex=0;
        track.setAttribute('aria-label','Ежедневные подарки с 30 декабря по 4 января');
        const simulate=testingNewYear();
        const current=simulate?testDay():today();
        for(const direction of [-1,1]){
            const arrow=button(direction<0?'‹':'›',()=>{
                track.scrollBy({left:direction*Math.max(track.children[1].offsetWidth+12,track.clientWidth*.8),
                    behavior:reducedMotion.matches?'instant':'smooth'});
            },head);
            arrow.setAttribute('aria-label',direction<0?'Предыдущие подарки':'Следующие подарки');
        }
        const engine=make('div','',track,'train-engine');
        engine.setAttribute('aria-hidden','true');
        for(let i=0;i<3;i++) make('i','',engine);
        const captions=['Первый подарок','Начинаем собирать!','Небольшой бонус','Зимняя награда','Монетный сюрприз','Новый образ','Подарок в пути','Из сундука','Ценная награда','Большой бонус','Редкий аватар','Почти финал!','Предпоследняя станция','Особенный подарок','Главная награда'];
        seasonData.calendar.forEach(({coins,flakes,item},index)=>{
            const i=seasonData.station[index];
            const done=simulate?testTrain.has(index):p?.claimed['gift'+index];
            const ready=(simulate||!!p&&signed()&&active())&&i===current&&!done;
            const tile=button('',()=>{
                if(!simulate) return act('calendar',index);
                testTrain.add(index);
                note.textContent='Просмотр · '+describe(seasonData.calendar[index])+' · без начисления';
                render();
            },track,!ready);
            if(i===current) tile.setAttribute('aria-current','date');
            tile.dataset.state=done?'claimed':i<current?'missed':'waiting';
            make('span',index===14?'№15 · ФИНАЛ':'Вагон № '+String(index+1).padStart(2,'0'),tile,'gift-day');
            make('strong',dateLabel(i),tile);
            if(item){
                const portrait=make('img','',tile,'train-prize');
                portrait.src='skins/season-'+item+'.svg';
                portrait.alt=item==='legend'?'Титул':'Аватар';
            }else{
                const box=make('span','',tile,'ribbon-box');
                make('i','',box);
            }
            make('b',coins?fmt(coins)+' $':flakes?flakes+' ❄':items[item][0],tile,flakes?'gift-flakes':'gift-coins');
            make('span',captions[index],tile,'train-caption');
            make('span',done?'✓ Получен':i<current?'Пропущен':'Забрать',tile,'gift-action');
        });
        const update=()=>{
            head.children[1].disabled=track.scrollLeft<=1;
            head.children[2].disabled=track.scrollLeft+track.clientWidth>=track.scrollWidth-1;
        };
        track.onscroll=update;
        const focus=track.querySelector('button:enabled')||track.querySelector('[aria-current]')||track.children[current<seasonData.calendarStart?0:track.childElementCount-1];
        track.scrollLeft=ribbonOffset??(current<=seasonData.calendarStart?0:focus.offsetLeft-(track.clientWidth-focus.offsetWidth)/2);
        // Move only the rolling stock. The scenery and scrollbar stay in place.
        if(!reducedMotion.matches && (ribbonOffset===undefined || arrivalTime!=null)){
            track.style.scrollSnapType='none';
            const distance=track.clientWidth+track.scrollLeft;
            for(const car of track.children){
                const animation=car.animate([{translate:distance+'px 0'},{translate:'0px 0'}],{
                    id:'arrival',duration:950,
                    easing:'cubic-bezier(.2,.75,.22,1)'
                });
                if(arrivalTime!=null) animation.currentTime=arrivalTime;
                if(car===engine) animation.onfinish=()=>track.style.removeProperty('scroll-snap-type');
            }
        }
        update();
        make('p',(simulate?'Тест · без начисления · ':'')+'30 декабря с 00:00, далее с 09:00 МСК'+(p?.streak?' · Серия '+p.streak+' дн.':''));
        if(s.santaBags||s.santaRound) button('Мешки Санты · '+(s.santaBags+Number(!!s.santaRound)),()=>{
            dialog.close();
            openSantaBag();
        });
    }
    function quests(p){
        make('p','Задания обновляются в 09:00 МСК. За каждую третью мини-игру — 5 ❄, до 25 ❄ в день.');
        [0,1,2,3,4,9,10,5,6,7,8].forEach(i=>{
            const [title,key,goal,flakes,coins]=tasks[i];
            const daily=i<5||i>=9;
            if(i===0||i===5) make('h3',daily?'Сегодня':'Неделя '+(p.week+1)+' · до '+dateLabel(Math.min(seasonData.duration-1,p.week*7+6)));
            const value=(daily?p.today:p.weekly)[key]||0;
            const done=testingNewYear()?testAwards.has('task'+i):p.claimed[(daily?'d'+p.day:'w'+p.week)+'-'+i];
            const el=row(title,fmt(Math.min(value,goal))+' / '+fmt(goal)+' · '+flakes+' ❄ · '+fmt(coins)+' $');
            progress(el.firstChild,value,goal);
            button(done?'✓': 'Забрать',()=>testingNewYear()?simulateReward('task'+i,{flakes,coins}):act('task',i),el,done||(!testingNewYear()&&!active())||value<goal);
        });
    }
    let selectedTrack=0;
    function passView(){
        const now=testingNewYear()?winterNow():Date.now()+offset;
        const track=winterTracks[selectedTrack];
        const locked=s.winterAccess<track.access;
        const tabs=make('div','',content,'tree-track-tabs');
        winterTracks.forEach(({name},i)=>{
            const tab=button(name,()=>{selectedTrack=i;render()},tabs);
            tab.setAttribute('aria-pressed',String(i===selectedTrack));
        });
        const next=level()<10?'Уровень '+(level()+1)+' откроется '+dateLabel(level()+1)+' в 09:00 МСК.':'Все 10 уровней открыты.';
        make('p',now>=WINTER_END?'Сбор подарков завершён.':next,content,'pass-hint');
        make('p','Выберите подарок, чтобы открыть его на ёлке. Забрать подарки можно до 10 января, 00:00 МСК.');
        if(locked&&now<WINTER_END){
            button('Открыть пропуск · '+items[selectedTrack===1?'mega':'plus'][3]+' ❄',()=>{
                dialog.close();
                goToTreeGift(selectedTrack);
            });
        }
        const list=make('div','',content,'tree-rewards');
        track.rewards.forEach((reward,i)=>{
            const claimed=Boolean(s.winterGifts[selectedTrack+'-'+i]);
            const release=WINTER_START+i*WINTER_DAY;
            const ready=!claimed&&winterGiftAvailable(selectedTrack,i,now);
            const openGift=button('',()=>{
                dialog.close();
                goToTreeGift(selectedTrack,i+1);
            },list);
            openGift.dataset.gift=String(i+1);
            openGift.dataset.status=claimed?'claimed':ready?'ready':'locked';
            make('b','№'+(i+1),openGift);
            const copy=make('span','',openGift);
            make('strong',rewardText(reward,claimed),copy);
            const label=claimed?'✓ Получено':now>=WINTER_END?'Сбор завершён':now<release?dateLabel(i+1)+' · 09:00 МСК':locked?'Нужен пропуск':'Открыть на ёлке';
            make('small',label,copy);
        });
    }
    function seasonBonuses(p){
        const panel=make('details','',content,'store-group season-bonuses');
        make('summary','Дополнительные награды сезона',panel);
        make('p','Открываются ежедневно с 31 декабря по 9 января в 09:00 МСК. Премиум доступен с Mega Snow Pass или Plus. Заберите награды до 24 января, 00:00 МСК. С 17 января снежинки не начисляются.',panel);
        const grid=make('div','',panel,'season-pass');
        make('b','Ур.',grid);make('b','Бесплатно',grid);make('b','Премиум',grid);
        pass.forEach((pair,i)=>{
            make('b',String(i+1),grid);
            pair.forEach((r,j)=>{
                const id=i*2+j;
                const done=testingNewYear()?testAwards.has('pass'+id):p.claimed['pass'+id];
                const available=level()>i && (!j||p.access) && today()<seasonData.duration+7;
                const gift=button(describe(r),()=>testingNewYear()?simulateReward('pass'+id,r):act('pass',id),grid,done||!available);
                if(done)gift.dataset.claimed='';
                const label=done?'✓ Получено':available?'Забрать':level()<=i?dateLabel(i+1)+' · 09:00':j&&!p.access?'Нужен пропуск':'Закрыто';
                make('small',label,gift);
            });
        });
        if(p.claimed.pass18 && active()) make('p','Промокод 10-го уровня · '+SECRET_CODE,panel);
    }
    const holiday=document.getElementById('list-holiday');
    const groups={Рамка:'Рамки',Эффект:'Эффекты тапов',Статус:'Титулы',Скин:'Скины',Аватар:'Аватары',Мешок:'Мешки',Пропуск:'Пропуска'};
    let shopGroup,shopPreview,shopBusy=false;
    const cost=(price,type)=>price+(seasonData.currencyFor(type)==='prestige'?' ⚜':' ❄');
    const purchased=(p,id)=>p?.owned.includes(id)||id==='mega'&&p?.access>=1||id==='plus'&&p?.access>=2;
    function shopView(){
        const p=state();
        holiday.replaceChildren();
        make('p','Престиж · '+fmt(p?.prestige||0)+' ⚜',holiday,'holiday-balance');
        if(!signed()){
            make('p','Для покупки войдите через Google.',holiday);
            button('Войти через Google',()=>{closeShop();openAuth('signin')},holiday);
        }
        if(today()>=seasonData.duration)make('p','Сезон завершён. Можно выбрать уже полученные предметы.',holiday);
        if(shopPreview){
            const id=shopPreview;
            const [name,type,rarity,price,detail]=items[id];
            const owned=purchased(p,id);
            const preview=make('div','',holiday,'style-preview');
            if(type==='Статус'||type==='Рамка'||type==='Аватар'){
                const avatar=type==='Аватар'?id:playerAppearance().Аватар||s.freeAvatar||'smile';
                preview.dataset.frame=type==='Рамка'?id:playerAppearance().Рамка||s.localFrame||'';
                const image=make('img','',preview);
                image.src=items[avatar]?.[5]||'skins/season-'+avatar+'.svg';
                image.alt=items[avatar][0];
                const copy=make('div','',preview);
                make('strong',playerName(),copy);
                const title=type==='Статус'?id:playerAppearance().Статус;
                if(title)make('small',items[title][0],copy);
            }else showItem(id,preview);
            make('h3',name,holiday);
            make('p',rarity+' · '+detail,holiday);
            const balance=p?.[seasonData.currencyFor(type)]||0;
            const worn=p?.wear[type]===id;
            const canWear=!['Мешок','Пропуск'].includes(type);
            if(owned&&canWear){
                button(worn?'Снять':'Выбрать',()=>shopAction('wear',id),holiday,shopBusy||!signed());
            }else if(!owned){
                button('Купить за '+cost(price,type),()=>shopAction('buy',id),holiday,shopBusy||!signed()||balance<price||today()>=seasonData.duration);
                if(signed()&&balance<price)make('p','Не хватает '+cost(price-balance,type),holiday);
            }else make('p','Получено',holiday);
            button('Назад',()=>{shopPreview=null;shopView()},holiday,shopBusy);
            return;
        }
        for(const [type,label] of Object.entries(groups)){
            const section=make('details','',holiday,'store-group');
            section.open=type===shopGroup;
            section.ontoggle=()=>{if(section.isConnected&&section.open)shopGroup=type};
            make('summary',label,section);
            for(const [id,[name,kind,rarity,price,detail]] of Object.entries(items)){
                if(kind!==type||!price)continue;
                const owned=purchased(p,id);
                const el=row(tr(name)+' · '+(owned?tr('Получено'):cost(price,type)),rarity+' · '+detail,section);
                if(type!=='Статус')showItem(id,el);
                button('Посмотреть',()=>{
                    shopGroup=type;
                    shopPreview=id;
                    shopView();
                    holiday.scrollIntoView({block:'nearest'});
                },el);
            }
        }
    }
    async function shopAction(action,id){
        if(shopBusy||!signed())return;
        shopBusy=true;
        const user=s.user;
        const output=document.getElementById('flake-notice');
        output.textContent='Сохраняем…';
        shopView();
        let result=await request(action,id);
        if(result.error&&!result.p&&s.user===user){
            const sync=await request('sync');
            if(!sync.error&&action==='buy'&&purchased(state(),id))result=sync;
        }
        shopBusy=false;
        if(s.user!==user)return;
        if(action==='wear'&&state()?.wear[items[id][1]]===id){
            if(items[id][1]==='Рамка')s.localFrame=null;
            if(items[id][1]==='Аватар')s.freeAvatar=null;
            save();ui();
        }
        output.textContent=result.error|| (action==='buy'?'Покупка сохранена':'Оформление обновлено');
        shopView();
    }
    window.openHolidayShop=()=>{
        shopPreview=null;
        if(lost()){
            closeShop();
            openLost('shop');
            return;
        }
        shopView();
        if(signed())request('sync').then(result=>{
            if(holiday.hidden||shopBusy)return;
            if(result.error)document.getElementById('flake-notice').textContent=result.error;
            shopView();
        });
    };
    function profile(p){
        const stats=s.tapStats||{};
        const head=make('div','',content,'season-person');
        showItem(playerAppearance().Аватар||s.freeAvatar||'smile',head);
        head.dataset.frame=playerAppearance().Рамка||s.localFrame||'';
        make('h3',playerName(),head);
        if(playerAppearance().Статус) make('small',(items[playerAppearance().Статус]||lostData.items[playerAppearance().Статус])[0],head);
        const owned=s.chr.filter(c=>c.own);
        const metrics=make('div','',content,'player-metrics');
        for(const [label,value] of [['Тапы',stats.taps],['Заработано',stats.coins],['Рекорд баланса',Math.max(stats.best||0,s.score)],['Уровень Snow Pass',level()],['Входы подряд',s.visitStreak],['Скины',owned.length]]){
            const cell=make('div','',metrics);
            make('small',label,cell);
            make('strong',fmt(value||0),cell);
        }
        make('p',owned.map(c=>c.n).join(' · '));
        make('h3','Личные достижения');
        for(const [label,value,goal] of [['Первые тапы',stats.taps,100],['Копилка',stats.coins,10000],['Коллекционер',owned.length,5],['Три дня подряд',s.visitBest,3],['Неделя подряд',s.visitBest,7]]){
            row(label,value>=goal?'Получено':fmt(value||0)+' / '+fmt(goal));
        }
        make('p','Новый день начинается в 09:00 МСК.');
        if(!p) return;
        make('p','За сезон · '+fmt(p.totals.taps)+' тапов · '+fmt(p.totals.coins)+' $ · '+p.totals.login+' дней в игре');
        const metricsNow=seasonData.milestones(p);
        const panel=make('details','',content,'store-group');
        make('summary','Престиж · '+fmt(p.prestige||0)+' ⚜',panel);
        make('p','Бонусы начисляются автоматически один раз. Трать престиж на рамки, аватары и титулы в магазине.',panel);
        for(const [key,goal,amount,title] of seasonData.prestigeGoals){
            const done=p.claimed['prestige-'+key+'-'+goal];
            const entry=row(title,(done?'✓ Получено':fmt(Math.min(metricsNow[key],goal))+' / '+fmt(goal))+' · +'+amount+' ⚜');
            panel.append(entry);
        }
        make('h3','Достижений · '+metricsNow.awards,panel);
        for(const [key,label,limits] of seasonData.badgeSeries)
            panel.append(row(label,limits.map(n=>(metricsNow[key]>=n?'✓ ':'')+fmt(n)).join(' · ')));
        make('h3','Коллекция');
        for(const id of p.owned){
            const [name,type,rarity]=items[id];
            const el=row(name,type+' · '+rarity);
            if(type!=='Статус') showItem(id,el);
            button(p.wear[type]===id?'Снять':'Выбрать',()=>act('wear',id),el);
        }
        make('h3','Достижения');
        const goals=[p.visited,level()>=10,p.earned>=500,p.owned.length>=6,p.completed>=30];
        achievements.forEach(([title,detail],i)=>{
            const done=p.claimed['award'+i];
            const el=row(title,detail+' · 5 ❄ · 20 ⚜ · 1 000 $');
            button(done?'✓':goals[i]?'Забрать':'Закрыто',()=>act('achievement',i),el,done||!active()||!goals[i]);
        });
        make('h3','История первого сезона');
        make('p',p.completed+' заданий · '+p.earned+' ❄ собрано');
        const labels={checkin:'Серия входов',roulette:'Рулетка',calendar:'Календарь',treeBonus:'Подарок ёлки',tree:'Ёлка',pass:'Snow Pass',task:'Задание',buy:'Покупка',achievement:'Достижение'};
        for(const h of p.history.slice().reverse()){
            if(h.action==='shopFlakes'){
                const [group,i]=h.id.split(':');
                row(dateLabel(h.day)+' · '+(s[group][i].name||s[group][i].n),'−'+h.price+' ❄');
                continue;
            }
            const name=h.action==='buy'?items[h.id][0]:labels[h.action];
            row(dateLabel(h.day)+' · '+name,describe(h.reward)||'Пропуск');
        }
    }
    let enteringGuest=false;
    document.querySelector('#lobby-auth a').addEventListener('click',event=>{
        if(s.user) return;
        event.preventDefault();
        enteringGuest=true;
        s.freeAvatar??='smile';
        openAppearance();
    });

    const appearance=document.getElementById('appearance');
    const avatarGrid=document.getElementById('avatar-grid');
    const titleSelect=document.getElementById('player-title');
    const avatarNote=document.getElementById('avatar-note');
    const freeAvatars=['smile','polar'];
    let changing=false;
    function renderAppearance(){
        const p=state(), owned=p?.owned||[];
        document.getElementById('avatar-player').textContent=(playerName())+' · '+fmt(p?.prestige||0)+' ⚜';
        avatarGrid.replaceChildren();
        for(const id of [...freeAvatars,'moon','pine','king','snowman','elf']){
            const [name,,,price,,src]=items[id];
            const free=freeAvatars.includes(id);
            const unlocked=isAdmin()||free||owned.includes(id);
            const selected=(playerAppearance().Аватар||s.freeAvatar||'smile')===id;
            const el=button('',()=>chooseAppearance(id),avatarGrid,changing||selected||(!unlocked&&(!price||lost())));
            el.dataset.avatar=id;
            el.setAttribute('aria-pressed',String(selected));
            const img=make('img','',el);
            img.src=src||'skins/season-'+id+'.svg';
            img.alt='';
            make('strong',name,el);
            make('small',selected?'Выбрано':unlocked?(free?'Бесплатно':'Выбрать'):id==='king'?'Приз новогодней рулетки':!price?items[id][4]:lost()?'Сезон завершён':'Купить за '+price+' ⚜',el);
        }
        const frames=document.getElementById('frame-list');
        frames.replaceChildren();
        const avatar=playerAppearance().Аватар||s.freeAvatar||'smile';
        const current=playerAppearance().Рамка||s.localFrame||'';
        for(const id of ['', 'mintFrame','ruby',...Object.keys(items).filter(k=>items[k][1]==='Рамка')]){
            const ownedFrame=!items[id]||isAdmin()||owned.includes(id);
            const [name,,,price,description]=items[id]||[tr(({mintFrame:'Сияние',ruby:'Рубин'})[id]||'Без рамки')];
            const tile=button('',async()=>{
                if(items[id]) await chooseAppearance(id);
                else {
                    const user=s.user;
                    if(playerAppearance().Рамка) await chooseAppearance(playerAppearance().Рамка);
                    if(user!==s.user||playerAppearance().Рамка)return;
                    s.localFrame=id;save();ui();renderAppearance();
                }
            },frames,changing||current===id||(!ownedFrame&&(!price||lost())));
            tile.dataset.frame=id;tile.setAttribute('aria-pressed',String(id===current));
            const icon=make('img','',tile);icon.alt='';icon.src=lostData.items[avatar]?'skins/lost-temple.svg':items[avatar]?.[5]||'skins/season-'+avatar+'.svg';
            make('strong',name,tile);make('small',current===id?tr('Выбрано'):ownedFrame?tr('Выбрать'):price?price+' ⚜':description,tile);
        }
        const titles=(isAdmin()?Object.keys(items):owned).filter(id=>items[id]?.[1]==='Статус');
        titleSelect.replaceChildren(new Option(tr(titles.length?'Без титула':'Пока нет титулов'),''));
        for(const id of titles) titleSelect.add(new Option(items[id][0],id));
        titleSelect.value=playerAppearance().Статус||'';
        titleSelect.disabled=!titles.length||changing;
    }
    async function chooseAppearance(id){
        if(changing||!id) return;
        const user=s.user;
        changing=true;
        avatarNote.textContent='';
        renderAppearance();
        try{
            const free=freeAvatars.includes(id);
            if(isAdmin() && ['Аватар','Статус','Рамка'].includes(items[id]?.[1])){
                const type=items[id][1];
                s.adminAppearance={...playerAppearance(),[type]:playerAppearance()[type]===id?null:id};
            }else if(!signed()){
                if(!free){avatarNote.textContent='Для покупки войдите через Google.';return}
                s.freeAvatar=id;
            }else{
                if(!free&&!state()?.owned.includes(id)){
                    const price=items[id][3];
                    if(!price||!confirm('Купить «'+items[id][0]+'» за '+price+' ⚜?')) return;
                    const purchase=await request('buy',id);
                    if(purchase.error){avatarNote.textContent=purchase.error;return}
                }
                if(user!==s.user) return;
                const result=await request('wear',id);
                if(result.error){avatarNote.textContent=result.error;return}
                if(items[id][1]==='Аватар') s.freeAvatar=null;
            }
            if(items[id][1]==='Рамка') s.localFrame=null;
            save();ui();
        }finally{changing=false;renderAppearance()}
    }
    titleSelect.onchange=()=>chooseAppearance(titleSelect.value||playerAppearance().Статус);
    window.openAppearance=()=>{
        avatarNote.textContent='';
        renderAppearance();
        appearance.showModal();
        if(signed()&&!lost()) request('sync');
    };
    appearance.addEventListener('cancel',()=>{enteringGuest=false});
    document.getElementById('avatar-done').onclick=()=>{
        appearance.close();
        if(enteringGuest&&!s.user){
            s.tutorial=!localStorage.getItem('tap_guest_intro');
            ui();
            location.hash='tap';
        }
        enteringGuest=false;
    };
    appearance.onclose=()=>{if(!document.getElementById('tap').hidden) seasonUI()};
    function render(){
        if(!dialog.open) return;
        const real=state();
        const dayIndex=displayDay();
        const p=testingNewYear()&&['tasks','pass','calendar'].includes(page)?{
            ...real,day:dayIndex,week:Math.floor(dayIndex/7),access:Math.max(s.winterAccess,real?.access||0),
            today:{login:1},weekly:{login:1},claimed:{}
        }:real;
        const bonusOpen=content.querySelector('.season-bonuses')?.open;
        const y=content.scrollTop;
        const previousRibbon=content.querySelector('.gift-ribbon');
        const ribbonOffset=previousRibbon?.scrollLeft;
        const arrivalTime=previousRibbon?.firstElementChild.getAnimations().find(a=>a.id==='arrival')?.currentTime;
        content.replaceChildren();
        summary.textContent=fmt(s.score)+' $ · '+(p?.flakes||0)+' ❄ · '+(p?.prestige||0)+' ⚜ · Уровень '+(p?level():0)+' / 10';
        for(const el of nav.children) el.setAttribute('aria-pressed',String(el.dataset.page===page));
        if(testingNewYear()&&['tasks','pass','calendar'].includes(page)) make('p','Просмотр · '+dateLabel(dayIndex)+' · без начисления');
        if(page==='calendar'){
            const schedule=make('details','',content,'agenda');
            make('summary','Календарь событий',schedule);
            for(const [date,title] of [['30.12','Старт сезона и ежедневных заданий'],['30.12 – 04.01','Поезд · 15 вагонов'],['31.12 – 09.01','Ёлка · 10 подарков'],['01.01','Новогодние подарки'],['02.01 · New Year Roulette','Раз в 3 дня с 09:00 МСК'],['16.01','Финал · заберите награды до 11:00 МСК']]){
                const line=make('div','',schedule);make('b',date,line);make('span',title,line);
            }
            if(active()&&signed()&&real&&!testingNewYear()){
                const done=real.lastCheckin===today();
                const run=done?real.loginRun:real.lastCheckin===today()-1?real.loginRun+1:1;
                const check=button(tr('Серия входов')+' · '+run+' / '+Math.max(7,run)+'   '+(done?'✓':tr('Забрать')+' '+Math.min(7,run)*100+' $'),()=>act('checkin'),content,done);
                check.className='checkin';
            }
        }
        if(page==='ribbon'){
            calendar(signed()?p:null,ribbonOffset,arrivalTime);
            if(testingNewYear()||today()<0) return;
            else if(!signed()){
                make('p','Чтобы забрать подарок, войдите через Google.');
                button('Войти',()=>{dialog.close();openAuth('signin')});
            }
        }else if(page==='pass') passView();
        else if(page==='profile' && (!p||today()<0||!signed())) profile(p);

        else if(dayIndex<0 && page==='tasks'){
            const banner=make('div','',content,'season-preview');
            make('h3','Доступно с '+dateLabel(0)+', 00:00 МСК',banner);
            make('p','Новые задания появляются каждый день в 09:00 МСК.',banner);
        }
        else if(dayIndex<0){
            const banner=make('div','',content,'season-preview');
            const img=make('img','',banner);
            img.src='skins/season-fox.svg';
            img.alt='Полярный лис';
            make('h3','30 декабря — 16 января',banner);
            make('p','Задания и поезд откроются 30 декабря в 00:00, рулетка — 2 января в 09:00 МСК.',banner);
            make('p','С 31 декабря по 9 января в 09:00 МСК каждый день открывается новый подарок на ёлке. Рулетку можно крутить раз в три дня.');
            if(page==='calendar') calendar(null,ribbonOffset,arrivalTime);
        }
        else if(!signed()){
            if(page==='calendar') calendar(null,ribbonOffset,arrivalTime);
            make('p','Для сезонных наград нужен вход через Google.');
            button('Войти',()=>{dialog.close();openAuth('signin')});
        }else if(!p) make('p','Загружаем прогресс…');
        else {
            if(dayIndex>=seasonData.duration) make('p','Первый сезон завершён. '+(today()<seasonData.duration+7?'Заберите дополнительные награды сезона до 24 января.':'Срок получения наград истёк.'));
            if(page==='calendar'){
                if(today()<seasonData.duration+7){
                    seasonBonuses(p);
                    content.querySelector('.season-bonuses').open=!!bonusOpen;
                }
                calendar(p,ribbonOffset,arrivalTime);
            }else ({tasks:quests,profile})[page](p);
        }
        content.scrollTop=y;
    }
    function open(target){
        page=target;
        if(target==='pass')selectedTrack=location.hash==='#tree-scene'?adventTrack:s.winterAccess;
        document.getElementById('season-title').textContent=tr(target==='ribbon'?'Новогодний поезд подарков':target==='profile'?'Мой прогресс':target==='tasks'?'Ежедневные квесты':'Новогодний сезон');
        note.textContent='';
        content.scrollTop=0;
        nav.hidden=target==='ribbon'||displayDay()<0;
        summary.hidden=nav.hidden;
        if(!dialog.open){content.replaceChildren();dialog.showModal()}
        render();
        if(today()>=0 && signed()){
            request(location.hash==='#tree-scene'?'visit':'sync').then(result=>{
                if(result.error) note.textContent=result.error;
                render();
            });
        }
    }
    for(const [id,label] of Object.entries(tabs)){
        button(label,()=>open(id),nav).dataset.page=id;
    }
    for(const trigger of document.querySelectorAll('[data-season]')){
        trigger.onclick=()=>{
            if(trigger.id==='season-profile') return open('profile');
            return lost()&&window.openLost&&!trigger.classList.contains('season-tree')?openLost(trigger.dataset.season):open(trigger.dataset.season);
        };
    }
    window.openArchive=()=>open('profile');
    document.getElementById('season-close').onclick=()=>dialog.close();
    const purchase=document.getElementById('pass-purchase');
    const buy=purchase.querySelector('button');
    const detail=purchase.querySelector('small');
    const passId=()=>adventTrack===1?'mega':'plus';
    const promoForm=document.getElementById('gift-code');
    const promoInput=promoForm.querySelector('input');
    const promoNote=promoForm.querySelector('output');
    const resetCode=()=>{
        promoForm.hidden=true;
        adventPromo.setAttribute('aria-expanded','false');
        promoInput.value='';
        promoNote.textContent='';
    };
    adventPromo.onclick=()=>{
        if(!promoForm.hidden) return resetCode();
        promoForm.hidden=false;
        adventPromo.setAttribute('aria-expanded','true');
        promoInput.focus();
    };
    promoForm.onsubmit=async event=>{
        event.preventDefault();
        const code=promoInput.value.trim().toUpperCase();
        if(code!=='SNOWPLUS2027' && !(adventTrack===1 && code==='MEGASNOW2027')){
            promoNote.textContent='Код не подходит для этого пропуска.';
            return;
        }
        if(!signed()){openAuth('signin');return}
        const submit=promoForm.querySelector('button');
        submit.disabled=true;
        const track=adventTrack;
        try{
            const message=await seasonPromo(code);
            if(track!==adventTrack||adventDoor.hidden) return;
            if(s.winterAccess>=track){
                resetCode();
                updateAdventDoor(winterNow());
                playTone(720);
            }else promoNote.textContent=message;
        }finally{submit.disabled=false}
    };
    new MutationObserver(()=>{
        resetCode();
        if(adventDoor.hidden) adventDoor.after(purchase);
        else if(adventTrack>0) adventPromo.before(purchase);
        refreshPassPurchase();
    }).observe(adventDoor,{attributes:true,attributeFilter:['hidden']});
    let previousTrack=-1;
    window.refreshPassPurchase=()=>{
        if(previousTrack!==adventTrack){
            previousTrack=adventTrack;
            detail.textContent='';
        }
        const offer=adventTrack===0;
        const name=winterTracks[adventTrack].name;
        const caption=name+(!offer&&s.winterAccess>=adventTrack?' · Открыто':'');
        for(const heading of [passName,document.querySelector('.season-tree')]){
            if(heading.textContent!==caption) heading.textContent=caption;
        }
        purchase.hidden=winterNow()>=WINTER_END||location.hash!=='#tree-scene'||lost()||(offer?s.winterAccess>=2:s.winterAccess>=adventTrack);
        if(purchase.hidden){if(!promoForm.hidden) resetCode();return}
        const label=offer?'Посмотреть пропуска':'Купить за '+items[passId()][3]+' снежинок';
        detail.hidden=offer||!detail.textContent;
        if(buy.textContent!==label) buy.textContent=label;

    };
    buy.onclick=async()=>{
        if(adventTrack===0) return changeWinterTrack(s.winterAccess>=1?2:1);
        if(!signed()){openAuth('signin');return}
        const id=passId();
        buy.disabled=true;
        try {
            const sync=await request('sync');
            if(sync.error){detail.hidden=false;detail.textContent=sync.error;return}
            if(purchase.hidden||passId()!==id) return;
            const missing=items[id][3]-state().flakes;
            if(missing>0){detail.hidden=false;detail.textContent='Не хватает '+missing+' ❄';return}
            const result=await request('buy',id);
            if(result.error){detail.hidden=false;detail.textContent=result.error;}
            else playTone(720);
        } finally {buy.disabled=false}
    };
    const greeting=document.getElementById('celebration');
    const wheelLink=document.getElementById('fest-wheel');
    const greetingStart=Date.parse('2027-01-02T09:00:00+03:00');
    const opening=start+3*day;
    function showGreeting(previewOnly=false){
        const canSpin=!previewOnly && Date.now()+offset>=opening;
        wheelLink.hidden=!canSpin;
        document.getElementById('fest-time').hidden=previewOnly||canSpin;
        greeting.showModal();
        greeting.scrollTop=0;
        if(!previewOnly){
            s.seenJanuary2027=true;
            save();
        }
    }
    document.getElementById('admin-greeting').onclick=()=>{
        if(!isAdmin()) return;
        panel.close();
        showGreeting(true);
    };
    greeting.querySelector('.fest-close').onclick=document.getElementById('fest-play').onclick=()=>greeting.close();
    wheelLink.onclick=()=>{
        greeting.close();
        selectGame('luck');
        gamesTrigger.click();
    };
    greeting.onclose=()=>requestAnimationFrame(()=>seasonUI());
    window.seasonUI=()=>{
        const p=state();
        if(owner!==s.user){
            owner=s.user;
            if(dialog.open) dialog.close();
        }
        document.querySelector('.gift-entry').hidden=lost();
        const eligible=p&&signed()&&active()&&!testingNewYear();
        const alerts={
            ribbon:eligible&&seasonData.station.some((d,i)=>d===today()&&!p.claimed['gift'+i]),
            calendar:eligible&&p.lastCheckin!==today(),
            tasks:eligible&&p.day===today()&&tasks.some(([,key,goal],i)=>{
                const daily=i<5||i>=9;
                return (daily?p.today:p.weekly)[key]>=goal&&!p.claimed[(daily?'d'+p.day:'w'+p.week)+'-'+i];
            })
        };
        for(const [key,value] of Object.entries(alerts)){
            const el=document.querySelector('#tap [data-season="'+key+'"]');
            if(el)el.classList.toggle('collectible',!!value);
        }
        if(eligible&&level()>(s.lastPassLevel||0)&&location.hash==='#tap'){
            s.lastPassLevel=level();
            const flag=make('output','Snow Pass · '+tr('Уровень')+' '+level(),document.body,'level-up');
            setTimeout(()=>flag.remove(),3000);
        }
        const enabled=displayDay()>=1&&displayDay()<=10;
        if(dialog.open && displayDay()>=0 && content.querySelector('.season-preview')) open(page==='tasks'?'tasks':'calendar');
        if(isAdmin()) grantTotal.textContent=fmt(p?.flakes||0)+' ❄';
        refreshPassPurchase();
        window.lostUI?.();
        const treeButton=document.querySelector('.season-tree');
        treeButton.hidden=!enabled||location.hash!=='#tree-scene'||winterNow()>=WINTER_END;
        tree.classList.toggle('season-enabled',!treeButton.hidden);
        const currencyLabel=document.getElementById('shop-currency');
        const currencyName=tr(lost()?'Кристаллы':'Снежинки');
        if(currencyLabel.textContent!==currencyName) currencyLabel.textContent=currencyName;
        for(const wallet of document.querySelectorAll('.season-wallet')){
            wallet.hidden=wallet.closest('.shop-wallet')?false:!enabled;
            const text=lost()?(s.lostWorld?.flakes||0)+' ◈':(p?.flakes||0)+' ❄';
            if(wallet.textContent!==text) wallet.textContent=text;
        }
        const tap=document.querySelector('.tap');
        tap.dataset.effect=s.seasonWear?.Эффект||'';
        const skin=s.seasonWear?.Скин||'';
        if(tap.dataset.seasonSkin!==skin){
            tap.dataset.seasonSkin=skin;
            tap.querySelector('.season-art')?.remove();
            if(skin) showItem(skin,tap);
        }
        if(s.user&&location.hash==='#tap'){
            const dayId=Math.floor((Date.now()+offset-6*3600000)/day);
            if(s.visitDay==null||dayId>s.visitDay){
                s.visitStreak=s.visitDay===dayId-1?s.visitStreak+1:1;
                s.visitDay=dayId;
                s.visitBest=Math.max(s.visitBest||0,s.visitStreak);
                save();
            }
        }
        const now=Date.now()+offset;
        if(greeting.open && !document.getElementById('fest-time').hidden && now>=opening){
            document.getElementById('fest-time').hidden=true;
            wheelLink.hidden=false;
        }
        const welcome=s.user&&!s.seenJanuary2027&&now>=greetingStart&&now<greetingStart+15*3600000;
        if((welcome||s.tutorial)&&location.hash==='#tap'&&!document.getElementById('tap').hidden&&
            !document.querySelector('dialog[open],.modal[style*=flex]')){
            if(welcome) showGreeting();
            else academy.start();
        }
    };
    setInterval(()=>{
        if(active()&&signed()&&(s.seasonPending||s.seasonSending||state()?.day!==today())){
            request('sync').then(()=>{if(dialog.open) render()});
        }
    },20000);
    window.addEventListener('hashchange',()=>requestAnimationFrame(()=>seasonUI()));
    seasonUI();
})();
