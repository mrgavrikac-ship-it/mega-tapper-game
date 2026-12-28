(() => {
    const {start,day,items,tasks,pass,achievements,ornaments}=seasonData;
    const dialog=document.getElementById('season-dialog');
    const content=document.getElementById('season-content');
    const note=document.getElementById('season-note');
    const summary=document.getElementById('season-summary');
    const nav=dialog.querySelector('nav');
    const tabs={calendar:'Подарки',tasks:'Задания',pass:'Snow Pass',shop:'Магазин',profile:'Профиль'};
    const tree=document.querySelector('.intro-scene');
    const gifts=[...document.querySelectorAll('.tree-gift')];
    let page='calendar',preview,selected,owner,offset=0,queue=Promise.resolve(),loading=false;
    const today=()=>seasonData.dayAt(Date.now()+offset);
    const active=()=>today()>=0 && today()<seasonData.duration;
    const level=p=>Math.min(10,Math.floor(p.xp/100));
    const dateLabel=i=>new Date(start+i*day).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'Europe/Moscow'});
    const fmt=n=>n.toLocaleString('ru-RU');
    const signed=()=>identity && s.user==='google:'+identity.subject;
    const state=()=>s.seasonOne;
    const testDay=()=>Math.floor((Date.parse(dateField.value+'T12:00:00+03:00')-start)/day);
    const testTree=()=>testingNewYear() && testDay()>=0 && testDay()<seasonData.duration && !lost();
    const decorated=p=>testTree()?p?.testDecor||0:p?.decor||0;
    const treeLevel=p=>testTree()?Math.min(10,testDay()+1):level(p||{xp:0});
    document.getElementById('admin-decorate').onclick=async()=>{
        if(!isAdmin()) return;
        try{
            if(!dateField.value) dateField.value='2027-01-08';
            await adminAction('date',dateField.value);
            if(!testTree()) throw Error('Выберите дату с 30 декабря по 16 января.');
            const result=await request('sync');
            if(result.error) throw Error(result.error);
            panel.close();
            location.hash='tree-scene';
            seasonUI();
        }catch(error){notice.textContent=error.message}
    };
    const lost=()=>Date.now()>=lostData.start;
    const make=(tag,text,parent=content,cls='')=>{
        const el=document.createElement(tag);
        el.textContent=text;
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
        return [r.coins && fmt(r.coins)+' $',r.flakes && r.flakes+' ❄',r.bags && 'Мешки ×'+r.bags,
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
        s.seasonApplied={...p.grants};
        s.winterAccess=Math.max(s.winterAccess,p.access);
        s.seasonWear={...p.wear,...s.lostWorld?.wear};
        s.seasonOne=p;
        save();
        ui();
    }
    async function send(action,id){
        const current=identity;
        if(!signed()) return {error:'Войдите через Google для сохранения прогресса.'};
        try{
            const fields=typeof action==='object'?action:{action,id};
            if(action==='sync'||action==='visit') fields.promo=s.holidayPromos.SNOWPLUS2027?'SNOWPLUS2027':s.holidayPromos.MEGASNOW2027?'MEGASNOW2027':undefined;
            const res=await sessionRequest('/api/season',current,fields);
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
        const result=await send(s.seasonSending);
        if(s.user!==current) return;
        if(!result.error||result.p){
            s.seasonSending=null;
            save();
        }
        return result.error;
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
            if(action==='buy') preview=null;
        }
        render();
    }
    window.seasonConnect=()=>{
        if(lost()) window.lostConnect?.();
        if(today()>=0 && signed()) request(location.hash==='#tree-scene'?'visit':'sync').then(render);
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
    window.seasonOrnament=gift=>{
        if(!testTree() && testingNewYear()) return false;
        if(!testTree() && today()<3){
            open('calendar');
            return true;
        }
        selected=Number(gift.dataset.day);
        open('tree');
        return true;
    };
    function showItem(id,parent){
        const [name,type]=items[id]||lostData.items[id];
        const visual=make('span','',parent,'season-art');
        visual.dataset.art=id;
        if(type==='Скин'||type==='Аватар'){
            const img=document.createElement('img');
            img.src=lostData.items[id]?'skins/lost-'+(type==='Скин'?'mask':'temple')+'.svg':type==='Скин'?'skins/season-fox.svg':'skins/season-'+id+'.svg';
            img.alt=name;
            visual.append(img);
        }else visual.textContent=({Рамка:'◇',Эффект:'✦',Статус:name,Мешок:'✧',Пропуск:'❄'})[type];
        return visual;
    }
    function row(title,detail){
        const el=make('article','',content,'season-row');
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
            if(!testTree()||testDay()<3) throw Error('Для теста рулетки выберите дату со 2 по 16 января.');
            panel.close();
            selectGame('luck');
            gamesTrigger.click();
        }catch(error){notice.textContent=error.message}
    };
    window.refreshRoulette=()=>{
        if(testingNewYear()){
            spin.disabled=spinning||!testTree()||testDay()<3;
            if(!spinning) status.textContent=spin.disabled?'Тест доступен со 2 по 16 января':
                'Тест · '+dateLabel(testDay())+' · '+(previewPrize||'Без начисления приза');
            return;
        }
        previewPrize='';
        const wait=(state()?.nextRoulette||0)-Date.now()-offset;
        const date=new Date(state()?.nextRoulette||0);
        const reason=today()<3?'Доступно со 2 января, 11:00 МСК':!active()?'Сезон завершён':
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
        const demo=testingNewYear();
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
        },reducedMotion.matches?0:4050);
    };
    for(const event of ['copy','dragstart']) document.addEventListener(event,e=>{
        if(!e.target.closest?.('input,textarea,[contenteditable=true]')) e.preventDefault();
    });
    function calendar(p){
        make('h3','Серия · '+p.streak+' дн.');
        make('p','Подарки и украшения ёлки доступны со 2 по 16 января. Новый подарок каждый день в 11:00 МСК.');
        const grid=make('div','',content,'season-calendar');
        for(let i=3;i<seasonData.duration;i++){
            const [coins,flakes]=seasonData.calendar[i-3];
            const done=p.claimed['gift'+i];
            const tile=button(dateLabel(i),()=>act('calendar'),grid,!active()||i!==today()||done);
            make('small',fmt(coins)+' $ · '+flakes+' ❄',tile);
            make('small',done?'✓ Получен':i<today()?'Пропущен':i===today()?'Открыть':'Подарок',tile);
        }
        if(s.santaBags||s.santaRound) button('Мешки Санты · '+(s.santaBags+Number(!!s.santaRound)),()=>{
            dialog.close();
            openSantaBag();
        });
    }
    function quests(p){
        make('p','Задания обновляются в 11:00 МСК. Каждые 100 очков открывают уровень и украшение. За каждую третью мини-игру — 5 ❄, до 25 ❄ в день.');
        tasks.forEach(([title,key,goal,flakes],i)=>{
            const daily=i<5;
            if(i===0||i===5) make('h3',daily?'Сегодня':'Неделя '+(p.week+1)+' · до '+dateLabel(Math.min(seasonData.duration-1,p.week*7+6)));
            const value=(daily?p.today:p.weekly)[key];
            const done=p.claimed[(daily?'d'+p.day:'w'+p.week)+'-'+i];
            const el=row(title,fmt(Math.min(value,goal))+' / '+fmt(goal)+' · '+flakes+' ❄ · '+(daily?250:1500)+' $ · '+(daily?20:50)+' очк.');
            progress(el.firstChild,value,goal);
            button(done?'✓': 'Забрать',()=>act('task',i),el,done||!active()||value<goal);
        });
    }
    function passView(p){
        const tier=['Snow Pass','Mega Snow Pass','Mega Snow Pass Plus'][p.access];
        make('h3',tier+' · '+level(p)+' / 10');
        progress(content,p.xp,1000);
        make('p',p.xp+' очков · Награды доступны до 24 января, 00:00 МСК. С 17 января снежинки не начисляются.');
        if(!p.access && active()) button('Открыть премиум',()=>open('shop'));
        const grid=make('div','',content,'season-pass');
        make('b','Ур.',grid);make('b','Бесплатно',grid);make('b','Премиум',grid);
        pass.forEach((pair,i)=>{
            make('b',String(i+1),grid);
            pair.forEach((r,j)=>{
                const id=i*2+j;
                const done=p.claimed['pass'+id];
                const available=level(p)>i && (!j||p.access) && today()<seasonData.duration+7;
                const gift=button(describe(r),()=>act('pass',id),grid,done||!available);
                make('small',done?'✓ Получено':available?'Забрать':j&&!p.access?'Нужен пропуск':'Закрыто',gift);
            });
        });
        if(p.claimed.pass18 && active()) make('p','Промокод 10-го уровня · '+SECRET_CODE);
    }
    function shopView(p){
        if(!active()) return make('p','Праздничный магазин закрыт.');
        if(preview){
            const [name,type,rarity,price,detail]=items[preview];
            showItem(preview,content);
            make('h3',name);
            make('p',type+' · '+rarity+' · '+detail);
            button('Купить за '+price+' ❄',()=>act('buy',preview),content,p.flakes<price);
            button('Назад',()=>{preview=null;render()});
            return;
        }
        for(const [id,[name,type,rarity,price,detail]] of Object.entries(items)){
            if(!price) continue;
            const owned=p.owned.includes(id)||id==='mega'&&p.access>=1||id==='plus'&&p.access>=2;
            const el=row(name+' · '+(owned?'Получено':price+' ❄'),type+' · '+rarity+' · '+detail);
            showItem(id,el);
            button('Посмотреть',()=>{preview=id;render()},el,owned);
        }
    }
    function profile(p){
        const stats=s.tapStats||{};
        const head=make('div','',content,'season-person');
        if(p?.wear.Аватар) showItem(p.wear.Аватар,head);
        head.dataset.frame=p?.wear.Рамка||'';
        make('h3',s.nick||'Игрок',head);
        if(p?.wear.Статус) make('small',items[p.wear.Статус][0],head);
        const owned=s.chr.filter(c=>c.own);
        const metrics=make('div','',content,'player-metrics');
        for(const [label,value] of [['Тапы',stats.taps],['Заработано',stats.coins],['Рекорд баланса',Math.max(stats.best||0,s.score)],['Уровень Snow Pass',level(p||{xp:0})],['Входы подряд',s.visitStreak],['Скины',owned.length]]){
            const cell=make('div','',metrics);
            make('small',label,cell);
            make('strong',fmt(value||0),cell);
        }
        make('p',owned.map(c=>c.n).join(' · '));
        make('h3','Личные достижения');
        for(const [label,value,goal] of [['Первые тапы',stats.taps,100],['Копилка',stats.coins,10000],['Коллекционер',owned.length,5],['Снежный кот',s.visitBest,3],['Северный кот',s.visitBest,7]]){
            row(label,value>=goal?'Получено':fmt(value||0)+' / '+fmt(goal));
        }
        make('p','За 3 и 7 дней входа подряд открываются скины котов. Новый день начинается в 11:00 МСК.');
        if(!p) return;
        make('p','За сезон · '+fmt(p.totals.taps)+' тапов · '+fmt(p.totals.coins)+' $ · '+p.totals.login+' дней в игре');
        make('h3','Коллекция');
        for(const id of p.owned){
            const [name,type,rarity]=items[id];
            const el=row(name,type+' · '+rarity);
            showItem(id,el);
            button(p.wear[type]===id?'Снять':'Выбрать',()=>act('wear',id),el);
        }
        make('h3','Достижения');
        const goals=[p.visited,p.decor===10,p.earned>=500,p.owned.length>=6,p.completed>=30];
        achievements.forEach(([title,detail],i)=>{
            const done=p.claimed['award'+i];
            const el=row(title,detail+' · 50 ❄ · 1 000 $');
            button(done?'✓':goals[i]?'Забрать':'Закрыто',()=>act('achievement',i),el,done||!active()||!goals[i]);
        });
        make('h3','История первого сезона');
        make('p',p.completed+' заданий · '+p.earned+' ❄ собрано · '+p.decor+' украшений');
        const labels={roulette:'Рулетка',calendar:'Календарь',tree:'Ёлка',pass:'Snow Pass',task:'Задание',buy:'Покупка',achievement:'Достижение'};
        for(const h of p.history.slice().reverse()){
            const name=h.action==='buy'?items[h.id][0]:labels[h.action];
            row(dateLabel(h.day)+' · '+name,describe(h.reward)||'Пропуск');
        }
    }
    function ornament(p){
        if(!testTree()&&today()<3) return make('p','Украшения откроются 2 января в 11:00 МСК.');
        const i=selected;
        make('h3',i+' · '+ornaments[i-1]);
        const count=decorated(p);
        const testing=testTree();
        if(testing) make('p',dateLabel(testDay())+' · Тестовая ёлка · +4 ❄');
        else {
            make('p','Уровень '+i+' · '+(200*i)+' $ · 4 ❄');
            make('p','За всю ёлку — два мешка Санты и статус «Хранитель ёлки».');
        }
        const claim=()=>testing?act({action:'adminTree',nick:s.nick,testDay:testDay(),id:i}):act('tree',i);
        button(count>=i?'Уже на ёлке':'Украсить',claim,content,(!testing&&!active())||count+1!==i||treeLevel(p)<i);
        if(count+1<i) make('p','Сначала откройте украшение №'+(count+1)+'.');
        if(testing&&treeLevel(p)<i) make('p','Доступно с '+dateLabel(i-1));
        button('К ёлке',()=>dialog.close());
    }
    let lesson=0, practice=0;
    document.getElementById('learn-game').onclick=()=>{
        gameSettings.close();
        open('tutorial');
    };
    function tutorial(){
        const steps=[
            ['Попробуй тапнуть','Нажми на персонажа три раза. Монеты останутся у тебя. Одна единица энергии восстанавливается за 15 секунд.'],
            ['Зарабатывай без тапов','Открой «Магазин» → «Майнинг». Первая мастерская стоит 1 200 монет и приносит 2 монеты в секунду. В «Бонусах» можно усилить тап.'],
            ['Собери коллекцию','Заходи 3 дня подряд, чтобы открыть Снежного кота, и 7 дней — Северного. Выбрать их можно в магазине в разделе «Скины».']
        ];
        const box=make('div','',content,'lesson');
        make('small','Шаг '+(lesson+1)+' из 3',box);
        make('h3',steps[lesson][0],box);
        make('p',steps[lesson][1],box);
        if(!lesson){
            const target=button('',e=>{
                if(practice>=3||(!s.energy&&infTime<=0)) return;
                tap(e);
                practice++;
                counter.textContent=practice+' / 3 · '+fmt(s.score)+' $';
                if(practice===3||(!s.energy&&infTime<=0)){target.disabled=true;next.disabled=false;next.focus()}
            },box);
            target.className='lesson-tap';
            target.setAttribute('aria-label','Заработать монеты');
            target.append(makeSkinImage(s.chr[s.cur]));
            const counter=make('strong',practice+' / 3 · '+fmt(s.score)+' $',box);
            counter.setAttribute('aria-live','polite');
            target.disabled=practice>=3;
        }else{
            const img=make('img','',box);
            img.src=lesson===1?'skins/coin.svg':'skins/cat-7.svg';
            img.alt='';
        }
        const actions=make('div','',box,'lesson-actions');
        button(lesson?'Назад':'Пропустить',()=>{if(lesson){lesson--;render()}else dialog.close()},actions);
        const next=button(lesson===2?'Играть':'Дальше',()=>{if(lesson===2) dialog.close();else{lesson++;render()}},actions,!lesson&&practice<3&&s.energy>0);
    }
    function render(){
        if(!dialog.open) return;
        const p=state();
        const y=content.scrollTop;
        content.replaceChildren();
        summary.textContent=fmt(s.score)+' $ · '+(p?.flakes||0)+' ❄ · Уровень '+(p?level(p):0)+' / 10';
        for(const el of nav.children) el.setAttribute('aria-pressed',String(el.dataset.page===page));
        if(page==='tutorial'){
            tutorial();
        }else if(page==='profile' && (!p||today()<0||!signed())) profile(p);
        else if(page==='tree' && testTree() && p) ornament(p);
        else if(today()<0 && page==='tasks'){
            const banner=make('div','',content,'season-preview');
            make('h3','Доступно с '+dateLabel(0)+', 11:00 МСК',banner);
            make('p','Каждый день в полночь по Москве появятся новые задания.',banner);
        }
        else if(today()<0){
            const banner=make('div','',content,'season-preview');
            const img=make('img','',banner);
            img.src='skins/season-fox.svg';
            img.alt='Полярный лис';
            make('h3','30 декабря — 16 января',banner);
            make('p','Задания с 30 декабря, подарки и рулетка со 2 января. Старт в 11:00 МСК.',banner);
            make('p','За каждые 100 очков открываются украшение и новый уровень Snow Pass. За каждое установленное украшение вы получите 4 снежинки.');
        }
        else if(!signed()){
            make('p','Для сезонных наград нужен вход через Google.');
            button('Войти',()=>{dialog.close();openAuth('signin')});
        }else if(!p) make('p','Загружаем прогресс…');
        else {
            if(!active()) make('p','Первый сезон завершён. '+(today()<seasonData.duration+7?'Заберите открытые награды Snow Pass до 24 января.':'Срок получения наград истёк.'));
            ({calendar,tasks:quests,pass:passView,shop:shopView,profile,tree:ornament})[page](p);
        }
        content.scrollTop=y;
    }
    function open(target){
        page=target;
        if(target==='tutorial'){lesson=0;practice=0}
        document.getElementById('season-title').textContent=target==='tutorial'?'Как играть':target==='profile'?'Мой прогресс':target==='tasks'?'Ежедневные квесты':'Новогодний сезон';
        preview=null;
        note.textContent='';
        content.scrollTop=0;
        nav.hidden=target==='tutorial'||today()<0;
        summary.hidden=nav.hidden;
        if(!dialog.open) dialog.showModal();
        render();
        if(today()>=0 && signed() && target!=='tutorial'){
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
            if(testTree() && trigger.classList.contains('season-tree')){
                selected=Math.min(10,decorated(state())+1);
                open('tree');
                return;
            }
            return lost()&&window.openLost&&!trigger.classList.contains('season-tree')?openLost(trigger.dataset.season):open(trigger.dataset.season);
        };
    }
    window.openArchive=()=>open('profile');
    document.getElementById('season-close').onclick=()=>dialog.close();
    dialog.onclose=()=>{
        if(page==='tutorial'){s.tutorial=false;save()}
    };
    const purchase=document.getElementById('pass-purchase');
    const buy=purchase.querySelector('button');
    const detail=purchase.querySelector('small');
    const passId=()=>adventTrack===1?'mega':'plus';
    let previousTrack=-1;
    window.refreshPassPurchase=()=>{
        if(previousTrack!==adventTrack){
            previousTrack=adventTrack;
            detail.textContent='';
        }
        const offer=adventTrack===0;
        purchase.hidden=location.hash!=='#tree-scene'||lost()||(offer?s.winterAccess>=2:s.winterAccess>=adventTrack);
        if(purchase.hidden) return;
        const label=offer?'Посмотреть пропуска':'Купить за '+items[passId()][3]+' снежинок';
        if(offer) detail.textContent='Mega · 300 ❄   /   Plus · 450 ❄';
        if(buy.textContent!==label) buy.textContent=label;
        if(!detail.textContent) detail.textContent=items[passId()][0];
    };
    buy.onclick=async()=>{
        if(adventTrack===0) return changeWinterTrack(s.winterAccess>=1?2:1);
        if(!signed()){openAuth('signin');return}
        const id=passId();
        buy.disabled=true;
        try {
            const sync=await request('sync');
            if(sync.error){detail.textContent=sync.error;return}
            if(purchase.hidden||passId()!==id) return;
            const missing=items[id][3]-state().flakes;
            if(missing>0){detail.textContent='Не хватает '+missing+' ❄';return}
            const result=await request('buy',id);
            if(result.error) detail.textContent=result.error;
            else playTone(720);
        } finally {buy.disabled=false}
    };
    const greeting=document.getElementById('celebration');
    const wheelLink=document.getElementById('fest-wheel');
    const greetingStart=Date.parse('2027-01-02T00:00:00+03:00');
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
        const enabled=testTree() || today()>=3&&!testingNewYear();
        if(dialog.open && today()>=0 && content.querySelector('.season-preview')) open(page==='tasks'?'tasks':'calendar');
        if(isAdmin()) grantTotal.textContent=fmt(p?.flakes||0)+' ❄';
        refreshPassPurchase();
        window.lostUI?.();
        const treeButton=document.querySelector('.season-tree');
        treeButton.hidden=!enabled||location.hash!=='#tree-scene';
        const count=decorated(p);
        const title=(testTree()?'Тест · '+dateLabel(testDay())+' · '+(p?.flakes||0)+' ❄':winterTracks[adventTrack].name)+' · '+count+'/10';
        if(treeButton.textContent!==title) treeButton.textContent=title;
        tree.classList.toggle('season-enabled',enabled);
        for(const gift of gifts){
            const i=Number(gift.dataset.day);
            const status=count>=i?'open':treeLevel(p)>=i?'ready':'locked';
            if(enabled && gift.dataset.status!==status){
                gift.dataset.status=status;
                gift.setAttribute('aria-label',ornaments[i-1]+' · '+i);
            }
        }
        for(const wallet of document.querySelectorAll('.season-wallet')){
            wallet.hidden=!enabled;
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
            const dayId=Math.floor((Date.now()+offset-8*3600000)/day);
            if(s.visitDay==null||dayId>s.visitDay){
                s.visitStreak=s.visitDay===dayId-1?s.visitStreak+1:1;
                s.visitDay=dayId;
                s.visitBest=Math.max(s.visitBest||0,s.visitStreak);
                for(const skin of s.chr) if(skin.days<=s.visitStreak) skin.own=true;
                save();
            }
        }
        const now=Date.now()+offset;
        if(greeting.open && !document.getElementById('fest-time').hidden && now>=opening){
            document.getElementById('fest-time').hidden=true;
            wheelLink.hidden=false;
        }
        const welcome=s.user&&!s.seenJanuary2027&&now>=greetingStart&&now<greetingStart+day;
        if((welcome||s.tutorial)&&location.hash==='#tap'&&!document.getElementById('tap').hidden&&
            !document.querySelector('dialog[open],.modal[style*=flex]')){
            if(welcome) showGreeting();
            else open('tutorial');
        }
    };
    setInterval(()=>{
        if(active()&&signed()&&(s.seasonPending||s.seasonSending||state()?.day!==today())){
            request('sync').then(()=>{if(dialog.open && !preview) render()});
        }
    },20000);
    window.addEventListener('hashchange',()=>requestAnimationFrame(()=>seasonUI()));
    seasonUI();
})();
