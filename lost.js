(() => {
    const {start,items,pass,tasks}=lostData;
    const dialog=document.getElementById('lost');
    const body=dialog.querySelector('section');
    const nav=dialog.querySelector('nav');
    const note=dialog.querySelector('[role=status]');
    const portal=document.querySelector('.lost-portal');
    const day=()=>Math.floor((Date.now()-start)/86400000);
    const signed=()=>identity && s.user==='google:'+identity.subject;
    const level=p=>Math.min(10,Math.floor(p.xp/100));
    const tabs={pass:'LOST PASS',calendar:'Сундуки',tasks:'Задания',shop:'Магазин',profile:'Профиль'};
    let page='portal',preview,queue=Promise.resolve(),busy=false,player,opening;
    function add(tag,text,parent=body,cls=''){
        const node=document.createElement(tag);
        node.textContent=text;
        node.className=cls;
        parent.append(node);
        return node;
    }
    function button(text,click,parent=body,disabled=false){
        const el=add('button',text,parent);
        el.onclick=click;
        el.disabled=disabled;
        return el;
    }
    function describe(r){
        return [r.coins&&r.coins+' $',r.flakes&&r.flakes+' ◈',r.crystals&&r.crystals+' ◈',
            r.chests&&'Сундук',r.item&&items[r.item][0],r.boost&&'+600 $/с на 5 мин',r.bonus&&r.bonus+' $'].filter(Boolean).join(' · ');
    }
    function apply(p){
        accrueProgress();
        const last=s.lostApplied||{coins:0,boost:0};
        s.score+=Math.max(0,p.grants.coins-last.coins);
        if(p.grants.boost>last.boost) s.incomeUntil=Math.max(s.incomeUntil,p.until);
        s.lostApplied={...p.grants};
        s.lostWorld=p;
        s.seasonWear={...s.seasonOne?.wear,...p.wear};
        save();
        ui();
    }
    async function send(fields){
        const current=identity;
        const response=await sessionRequest('/api/season',current,{...fields,season:2});
        if(!response.ok||current!==identity||!signed()) throw Error();
        const data=(await response.json()).message;
        if(current!==identity||!signed()) throw Error();
        apply(data.p);
        return data;
    }
    function request(action,id){
        const user=s.user;
        queue=queue.then(async()=>{
            if(user!==s.user||!signed()) return {error:'Войдите через Google'};
            const batch=s.lostPending;
            if(!s.lostSending&&batch){
                s.lostSending={...batch,action:'activity',seq:s.lostSeq=(s.lostSeq||0)+1,
                    device:s.seasonDevice??=crypto.randomUUID(),level:Math.max(...s.mine.map(m=>m.lvl)),best:s.score};
                s.lostPending=null;
                save();
            }
            if(s.lostSending){
                const result=await send(s.lostSending);
                s.lostSending=null;
                save();
                if(result.error&&!result.p) return result;
            }
            return send({action,id});
        }).catch(()=>({error:'Сервер недоступен. Попробуйте ещё раз.'}));
        return queue;
    }
    window.lostEvent=(type,coins)=>{
        if(!signed()) return;
        if(s.lostPending?.day!==day()) s.lostPending={day:day(),taps:0,coins:0,games:0,mine:0};
        if(type!=='income') s.lostPending[type]++;
        s.lostPending.coins+=coins;
    };
    window.lostConnect=()=>request('sync').then(render);
    window.lostWear=id=>request('wear',id);
    async function act(action,id){
        if(busy) return;
        busy=true;
        note.textContent='Сохраняем…';
        const result=await request(action,id);
        busy=false;
        if(!dialog.open) return;
        note.textContent=result.error||describe(result.reward||{})||'Сохранено';
        if(!result.error){
            preview=null;
            if(action==='chest') opening=result.reward;
            if(action==='buy'&&id==='chest') page='calendar';
            if(!reducedMotion.matches) note.animate([{opacity:0,transform:'scale(.95)'},{opacity:1,transform:'none'}],400);
        }
        render();
    }
    function row(title,detail,action,label,disabled){
        const line=add('article','',body,'season-row');
        const copy=add('div','',line);
        add('strong',title,copy);
        add('small',detail,copy);
        button(label,action,line,disabled);
        return copy;
    }
    function bar(parent,value,max){
        const el=add('progress','',parent);
        el.value=value;
        el.max=max;
    }
    function portalView(){
        add('h3','SEASON 02 · LOST WORLD');
        add('p','Мир, которого нет на картах');
        const arch=add('div','',body,'lost-arch');
        for(let i=0;i<9;i++){
            const rune=add('span','ᚠᚱᚨᛉᛟᛞᚾᛇᛃ'[i],arch);
            rune.style.setProperty('--i',i);
        }
        if(day()<0) add('p','Открытие 17 января, 00:00 МСК',body,'lost-clock');
        else button('ВОЙТИ В ПОРТАЛ',()=>{
            if(arch.classList.contains('enter')) return;
            arch.classList.add('enter');
            setTimeout(()=>{
                if(!dialog.open||page!=='portal') return;
                s.lostIntro=true;
                save();
                dialog.close();
                location.hash='tap';
            },reducedMotion.matches?0:1550);
        });
    }
    function chest(p,click,label){
        const box=button(label,click,body);
        box.className='lost-chest';
        box.style.setProperty('--size',120+level(p)*9+'px');
        box.dataset.level=level(p);
        add('span','◈'.repeat(Math.floor(level(p)/2)+1),box);
        return box;
    }
    function passView(p){
        add('h3','LOST PASS · '+level(p)+' / 10');
        bar(body,p.xp,1000);
        add('p',p.xp+' опыта · '+(level(p)===10?'Все уровни открыты':'До следующего уровня '+(100-p.xp%100)));
        if(page==='pass'){
            add('p','В глубине храма найден сундук. Каждый уровень усиливает его магию.');
            chest(p,()=>open('rewards'),'Открыть сундук');
            return;
        }
        const grid=add('div','',body,'season-pass');
        for(const title of ['Ур.','LOST PASS','LOST PASS PLUS']) add('b',title,grid);
        pass.forEach((pair,i)=>{
            add('b',String(i+1),grid);
            pair.forEach((r,j)=>{
                const id=i*2+j;
                const done=p.claimed['pass'+id];
                const locked=level(p)<=i||j&&!p.access;
                const el=button(describe(r),()=>act('pass',id),grid,done||locked);
                add('small',done?'✓ Получено':locked?'Закрыто':'Забрать',el);
            });
        });
        if(!p.access) button('Открыть PLUS',()=>open('shop'));
    }
    function calendar(p){
        add('h3','Календарь древних сокровищ');
        const grid=add('div','',body,'season-calendar');
        for(let i=0;i<10;i++){
            const done=p.claimed['gift'+i];
            const gift=button(i+17+' января',()=>act('calendar'),grid,i!==day()||done);
            add('small',done?'✓ Получено':i<day()?'Пропущено':i%5===4?'Большой сундук':'Сокровище',gift);
        }
        if(opening){
            const el=add('div','',body,'lost-reveal');
            for(const [key,value] of Object.entries(opening)){
                add('p',describe({[key]:value})||'Пустая ячейка',el);
            }

            button('Готово',()=>{opening=null;render()});
        }else if(p.chests) chest(p,()=>act('chest',p.opened),'Открыть · '+p.chests);
        else button('Найти сундук в магазине',()=>open('shop'));
    }
    function quests(p){
        if(day()<7) row('Испытание портала',p.today.taps+' / 300 тапов за день · 100 ◈ и сундук',()=>act('event'),
            p.claimed.event?'✓':'Забрать',p.claimed.event||p.today.taps<300);
        tasks.forEach(([name,key,goal,amount],i)=>{
            const daily=i<5;
            if(i===0||i===5) add('h3',daily?'Сегодня':'Неделя '+(p.week+1));
            const value=(daily?p.today:p.weekly)[key];
            const done=p.claimed[(daily?'d'+p.day:'w'+p.week)+'-'+i];
            const copy=row(name,Math.min(value,goal)+' / '+goal+' · '+amount+' ◈ · '+(daily?20:50)+' опыта',
                ()=>act('task',i),done?'✓':'Забрать',done||value<goal);
            bar(copy,value,goal);
        });
    }
    function shop(p){
        if(preview){
            const [name,type,price,rarity,detail]=items[preview];
            add('h3',name);
            add('p',type+' · '+rarity+' · '+detail);
            if(preview==='chest') chest(p,()=>act('buy',preview),'Купить за '+price+' ◈').disabled=p.flakes<price;
            else button('Купить за '+price+' ◈',()=>act('buy',preview),body,p.flakes<price);
            button('Назад',()=>{preview=null;render()});
            return;
        }
        for(const [id,[name,type,price,rarity,detail]] of Object.entries(items)){
            if(!price) continue;
            const owned=p.owned.includes(id)||id==='plus'&&p.access;
            row(name+' · '+price+' ◈',type+' · '+rarity+' · '+detail,()=>{preview=id;render()},owned?'Получено':'Подробнее',owned);
        }
    }
    function profile(p){
        const head=add('div','',body,'season-person');
        head.dataset.frame=p.wear.Рамка||'';
        if(p.wear.Аватар){
            const img=add('img','',head,'season-art');
            img.src='skins/lost-temple.svg';
            img.alt=items[p.wear.Аватар][0];
        }
        add('h3',s.nick||'Игрок',head);
        if(p.wear.Статус) add('small',items[p.wear.Статус][0],head);
        add('p','Уровень '+level(p)+' · '+p.completed+' заданий · '+p.earned+' ◈ собрано');
        for(const id of p.owned){
            const [name,type]=items[id];
            row(name,type,()=>act('wear',id),p.wear[type]===id?'Снять':'Выбрать',type==='Артефакт');
        }
        button('Посмотреть портал',()=>open('portal'));
        button('Архив первого сезона',()=>{dialog.close();openArchive()});
    }
    function render(){
        if(!dialog.open) return;
        const p=s.lostWorld;
        const y=body.scrollTop;
        body.replaceChildren();
        nav.hidden=page==='portal';
        for(const tab of nav.children) tab.setAttribute('aria-pressed',String(tab.dataset.page===page));
        document.getElementById('lost-balance').textContent=page==='portal'?'':s.score+' $ · '+(p?.flakes||0)+' ◈ Древние кристаллы';
        if(page==='portal') portalView();
        else if(!signed()) button('Войти через Google',()=>{dialog.close();openAuth('signin')});
        else if(!p) add('p','Загружаем прогресс…');
        else ({pass:passView,rewards:passView,calendar,shop,profile,tasks:quests})[page](p);
        body.scrollTop=y;
    }
    function open(target){
        page=target;
        opening=null;
        preview=null;
        note.textContent='';
        body.scrollTop=0;
        if(!dialog.open) dialog.showModal();
        render();
        if(target!=='portal'&&signed()) request('sync').then(result=>{
            if(result.error) note.textContent=result.error;
            render();
        });
    }
    window.openLost=open;
    for(const [key,title] of Object.entries(tabs)) button(title,()=>open(key),nav).dataset.page=key;
    document.getElementById('lost-close').onclick=()=>dialog.close();
    portal.onclick=()=>open('portal');
    window.lostUI=()=>{
        if(player!==s.user){
            player=s.user;
            if(dialog.open) dialog.close();
        }
        const live=day()>=0;
        portal.hidden=day()<-7;
        document.body.classList.toggle('lost-world',live);
        const entry=document.querySelector('.season-entry');
        if(live && entry.textContent!=='LOST WORLD') entry.textContent='LOST WORLD';
        const tree=document.querySelector('.event-link');
        if(live && tree.textContent!=='LOST PASS'){
            tree.textContent='LOST PASS';
            tree.onclick=e=>{e.preventDefault();open('pass')};
        }
        if(live&&s.user&&!s.lostIntro&&!dialog.open&&!document.querySelector('dialog[open],.modal[style*=flex]')&&!s.lostSeen){
            s.lostSeen=true;
            open('portal');
        }
        const clock=body.querySelector('.lost-clock');
        if(clock){
            const seconds=Math.max(0,Math.ceil((start-Date.now())/1000));
            clock.textContent='До открытия · '+Math.floor(seconds/86400)+' дн. '+fmtTime(seconds%86400);
            if(live) render();
        }
    };
    setInterval(()=>{
        if(day()>=0&&signed()&&(s.lostPending||s.lostSending||s.lostWorld?.day!==day())){
            request('sync').then(()=>{if(page!=='portal'&&!preview) render()});
        }
    },20000);
    lostUI();
})();
