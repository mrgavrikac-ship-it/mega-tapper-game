// The guide observes real controls. Its overlay never captures clicks outside the bubble.
window.academy=(()=>{
    const steps=[
        ['Добро пожаловать в Tap Happens!', 'Зарабатывай монеты, развивай доход и собирай редкие предметы. За первые десять тапов получишь 250 монет, за полную программу — ещё 2 000. Покупать ничего не придётся.'],
        ['Главный экран','Вверху баланс и профиль, под балансом сила тапа. Доход в секунду растёт с майнингом. Найди персонажа в центре и нажми на него.'],
        ['Первые тапы','Каждое нажатие приносит монеты по силе тапа. Энергия восстанавливается по единице за 15 секунд. Сделай 10 тапов.'],
        ['Магазин и улучшения','Открой магазин и посмотри бонусы. Они повышают силу нажатия. Рядом находятся майнинг, скины, промокоды и праздничные предложения.'],
        ['Майнинг','Открой «Майнинг». Постройки приносят монеты даже между тапами. Мастерская даёт 2 в секунду, фабрика — 10, резиденция — 45 за уровень.'],
        ['Твой профиль','Нажми на имя в шапке. Здесь живут ник, аватар и титул. Статистику, рамки и коллекцию ищи в «Моём прогрессе» в настройках.'],
        ['Скины и аватары','В магазине открой «Скины». Скин меняет персонажа, аватар — картинку у имени. Смотри редкость и бонус, купленные предметы можно выбрать снова.'],
        ['Новогодний сезон','Открой сезон. Забирай подарки ёлки и мешки Санты, проверяй 15 вагонов поезда. Снежинки нужны для покупок. Mega и Mega Plus открывают дополнительные подарки.'],
        ['Ежедневные квесты','Открой квесты. Сверяй счётчик с целью и забирай награду после выполнения. Новые задания появляются в 09:00 МСК.'],
        ['Мини-игры','Открой «Игры». В «Угадай подарок» следи за перемещениями, в джекпоте собирай совпадения. Крути праздничную рулетку раз в три дня ради монет, снежинок и редкого аватара. Цены попыток указаны перед игрой.'],
        ['Ты готов к Tap Happens!','Теперь ты умеешь зарабатывать, улучшать майнинг и собирать коллекцию. Впереди новые достижения и события. Твоя история начинается прямо сейчас!']
    ];
    const q=id=>document.querySelector(id);
    const guide=document.createElement('aside');
    guide.id='academy';
    guide.setAttribute('popover','manual');
    document.body.append(guide);
    let owner, focus, seen=false;
    const data=()=>s.academy??={step:0,taps:0,done:[]};
    function persist(){
        if(s.user) save();
        else localStorage.setItem('tap_guest_academy',JSON.stringify(data()));
    }
    function help(){
        const body=q('#academy-help');
        body.replaceChildren();
        steps.slice(1).forEach(([name,text],i)=>{
            const line=document.createElement('p');
            line.textContent=(data().done.includes(i+1)?'✓ ':'')+name+' — '+text;
            body.append(line);
        });
    }
    function clear(){
        focus?.classList.remove('academy-target');
        focus=null;
        if(guide.matches(':popover-open')) guide.hidePopover();
        guide.hidden=true;
    }
    function finish(){
        s.tutorial=false;
        if(!s.user) localStorage.setItem('tap_guest_intro','1');
        persist();clear();help();ui();
    }
    function next(skip=false){
        const a=data(),step=a.step;
        if(!skip&&step&&!a.done.includes(step)) a.done.push(step);
        if(skip){
            if(step===4||step===6) closeShop();
            if(step===5) closeAuth();
        }
        seen=false;
        if(step===10){
            if(!skip&&a.done.length===10&&!a.paid){s.score+=2000;a.paid=true}
            return finish();
        }
        a.step++;
        persist();draw();
    }
    function target(n){
        const shop=q('#modal').style.display==='flex';
        if(n<=2) return '.tap';
        if(n===3||n===4||n===6&&!data().skins) return shop?({3:'#t-upg',4:'#t-mine',6:'#t-chr'})[n]:'.sbtn';
        return ({5:'#abtn',6:'#open-settings',7:'.season-entry',8:'.daily-quests',9:'#open-games'})[n];
    }
    function draw(){
        clear();
        if(!s.tutorial||owner!==s||location.hash!=='#tap') return;
        const a=data(),n=a.step;
        const [name,text]=steps[n];
        const final=n===10, full=a.done.filter(x=>x<10).length===9;
        const selector=seen||!n||final?null:target(n);
        focus=selector?q(selector):null;
        if(n===6&&a.skins&&gameSettings.open) focus=q('#settings-appearance');
        let message=text;
        if(n===6&&a.skins&&!seen) message='Теперь открой настройки и выбери «Аватар и титул».';
        if(n===2) message+=' '+a.taps+' / 10';
        if(n===3&&a.tapPaid) message='✓ 250 монет за тапы. '+message;
        if(final) message+=a.paid?' Награда уже получена.':full?' Награда за обучение — 2 000 монет.':'Для награды пройди пропущенные этапы при повторе.';
        guide.innerHTML='<div>TAP HAPPENS ACADEMY · '+n+' / 10</div><progress value="'+n+'" max="10"></progress><strong>'+name+'</strong><p>'+message+'</p><div class="lesson-actions"></div>';
        const add=(label,fn)=>{
            const b=document.createElement('button');b.textContent=label;b.onclick=fn;
            guide.lastChild.append(b);
        };
        if(!final) add('Пропустить',finish);
        if(n&&!final&&!seen) add('Пропустить этап',()=>next(true));
        if(!n||seen||final) add(!n?'Начать обучение':final?'Завершить':'Далее · '+steps[n+1][0],()=>{
            if(n===4||n===6) closeShop();
            if(n===5) closeAuth();
            if(n===6){q('#appearance').close();gameSettings.close()}
            if(n===7||n===8){q('#season-dialog').close();q('#lost').close()}
            if(n===9) closeGames();
            next();
        });
        const modal=q('#appearance[open]')||q('#season-dialog[open]')||q('#lost[open]')||q('#game-settings[open]');
        (modal||document.body).append(guide);
        guide.hidden=false;
        guide.showPopover();
        if(focus){
            focus.classList.add('academy-target');
            focus.scrollIntoView({block:'nearest'});
        }
        const top=focus?.getBoundingClientRect().top||0;
        guide.dataset.side=top>innerHeight/2?'top':'bottom';
        if(focus&&focus.getBoundingClientRect().bottom>guide.getBoundingClientRect().top&&guide.dataset.side==='bottom'&&n===2){
            guide.dataset.side='top';
        }
    }
    function start(){
        if(owner===s&&!guide.hidden) return;
        owner=s;
        if(!s.user&&!s.academy) s.academy=JSON.parse(localStorage.getItem('tap_guest_academy')||'null');
        seen=false;draw();
    }
    document.addEventListener('click',e=>{
        if(e.target.closest('#open-settings')) help();
        if(!s.tutorial||s!==owner||guide.contains(e.target)||guide.hidden) return;
        const a=data(),n=a.step;
        if(n<3||n===10) return;
        const hit=x=>e.target.closest(x);
        if(n===3&&hit('.sbtn,#t-upg')&&q('#t-upg').classList.contains('active')||
           n===4&&hit('#t-mine')&&q('#t-mine').classList.contains('active')||
           n===5&&hit('#abtn')&&q('#amodal').style.display==='flex'||
           n===6&&a.skins&&q('#appearance').open||
           n===7&&hit('.season-entry')||n===8&&hit('.daily-quests')||
           n===9&&hit('#open-games')&&gamesModal.style.display==='flex') seen=true;
        if(n===6&&hit('#t-chr')){a.skins=true;persist();closeShop()}
        draw();
    });
    document.addEventListener('close',()=>{
        if(owner===s&&s.tutorial&&location.hash==='#tap')draw();
    },true);
    window.addEventListener('hashchange',()=>{if(location.hash!=='#tap') clear()});
    return {start,repeat(){
        owner=s;Object.assign(data(),{step:0,taps:0,skins:false});
        s.tutorial=true;seen=false;persist();draw();
    },tap(){
        if(!s.tutorial||s!==owner) return;
        const a=data();
        if(a.step===1) next();
        else if(a.step===2){
            if(++a.taps===10){
                if(!a.tapPaid){s.score+=250;a.tapPaid=true}
                next();
            }else{persist();draw()}
        }
    }};
})();
