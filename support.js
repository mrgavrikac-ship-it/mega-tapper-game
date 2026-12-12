(()=>{
    const dialog=document.createElement('dialog');
    dialog.className='win';
    dialog.id='tickets';
    dialog.innerHTML=`<style>
    #tickets{color:var(--text);width:min(94vw,540px);max-height:86dvh;overflow:auto;overflow-wrap:anywhere}
    #tickets::backdrop{background:#071222ba}
    #tickets [hidden]{display:none!important}
    #tickets .gbtn{max-width:none;margin:4px 0;text-align:left;white-space:pre-wrap}
    #tickets section button{display:block;width:100%}
    #tickets article{margin:10px 0;padding:12px;border-radius:14px;background:#20334b;white-space:pre-wrap}
    #tickets article.staff{background:#16433f}
    #tickets small{display:block;color:#b9dcff;margin-bottom:6px}
    #tickets textarea{display:block;width:100%;border-radius:12px;background:#121728;color:white;padding:12px;margin:8px 0;font:inherit;resize:vertical}
    </style>
    <form method="dialog"><button class="close" aria-label="Закрыть" style="float:right">×</button></form>
    <h2>Техподдержка</h2>
    <button class="gbtn" id="threads">К списку</button>
    <button class="gbtn" id="new-ticket">Написать</button>
    <button class="gbtn" id="resolve"></button>
    <p role="status"></p><section></section>
    <form id="compose">
    <input aria-label="Тема" maxlength="90" required placeholder="Тема обращения">
    <textarea aria-label="Сообщение" placeholder="Что случилось? Не указывайте пароли и коды." rows="4" required maxlength="1500"></textarea>
    <button type="submit" class="gbtn">Отправить</button>
    </form>
    <button class="gbtn" id="sign-in">Войти через Google</button>`;
    document.body.append(dialog);
    const find=q=>dialog.querySelector(q);
    const compose=find('#compose'), title=find('input'), body=find('textarea'), status=find('p');
    const area=find('section'), resolve=find('#resolve'), login=find('#sign-in');
    let current=null, version=0, interval, busy=false, view='list', stamp='';
    const when=time=>new Date(time).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
    function add(tag,label,parent=area){
        const el=document.createElement(tag);
        el.textContent=label;
        parent.append(el);
        return el;
    }
    function reset(mode){
        version++;
        view=mode;
        current=null;
        stamp='';
        compose.reset();
        area.replaceChildren();
        status.textContent='';
        resolve.hidden=login.hidden=true;
        compose.hidden=mode!=='create';
        title.disabled=title.hidden=mode!=='create';
        find('#new-ticket').hidden=true;
        find('#threads').textContent=mode==='list'?'Обновить':'К списку';
        find('h2').textContent=mode==='create'?'Новое обращение':'Техподдержка';
    }
    async function request(action,id,quiet=false){
        if(busy && quiet) return;
        const key=++version, session=identity;
        if(!session || session.exp<=Date.now() || s.user!=='google:'+session.subject){
            reset('login');
            login.hidden=false;
            status.textContent='Для переписки войдите через Google. Также можно написать на taphappensinc@gmail.com.';
            return;
        }
        busy=true;
        if(!quiet) status.textContent='Подключаемся к поддержке… Первый запуск может занять около минуты.';
        const controls=dialog.querySelectorAll('.gbtn,textarea');
        if(!quiet) controls.forEach(el=>el.disabled=true);
        try{
            const payload={credential:session.credential,subject:session.subject,nick:s.nick,action,id};
            if(action==='create' || action==='send') Object.assign(payload,{title:title.value,text:body.value});
            const response=await fetch(serviceOrigin+'/api/tickets',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(90000)});
            const data=(await response.json()).message;
            if(key!==version || session!==identity) return;
            if(!response.ok){
                if(response.status===401) login.hidden=false;
                status.textContent=data || 'Войдите через Google повторно.';
                return;
            }
            if(!data || (!data.rows && !data.ticket)) throw Error();
            status.textContent='';
            const next=JSON.stringify(data);
            if(quiet && next===stamp) return;
            stamp=next;
            area.replaceChildren();
            if(data.rows){
                find('#new-ticket').hidden=false;
                find('h2').textContent=data.admin?'Все обращения':'Мои обращения';
                if(!data.rows.length) add('p','Здесь пока нет обращений.');
                for(const row of data.rows){
                    const btn=add('button','#'+row.id+' · '+(row.closed?'Закрыто':'Открыто')+' · '+row.title+'\n'+row.player+' · '+when(row.updated));
                    btn.className='gbtn';
                    btn.onclick=()=>{reset('thread');request('read',row.id)};
                }
                return;
            }
            current=data.ticket;
            view='thread';
            find('h2').textContent='#'+current.id+' · '+current.title;
            add('p',current.player+' · '+(current.closed?'Закрыто':'Открыто'));
            for(const msg of data.messages){
                const item=add('article','');
                if(msg.staff) item.className='staff';
                add('small',(msg.staff?'Поддержка · '+msg.staff:'Игрок · '+current.player)+' · '+when(msg.sent),item);
                item.append(document.createTextNode(msg.body));
            }
            resolve.hidden=!data.admin;
            resolve.textContent=current.closed?'Открыть повторно':'Закрыть обращение';
            title.disabled=title.hidden=true;
            compose.hidden=Boolean(current.closed);
            if(!quiet){body.value='';dialog.scrollTop=dialog.scrollHeight}
        }catch{
            if(key===version){
                find('#new-ticket').hidden=true;
                stamp='';
                status.textContent=action==='create'||action==='send'
                    ? 'Отправка не подтверждена. Скопируйте текст перед закрытием окна. '
                    : 'Обращения в игре пока недоступны. ';
                const mail=add('a','Написать на taphappensinc@gmail.com',status);
                mail.href='mailto:taphappensinc@gmail.com';
                mail.style.color='#a7eaff';
            }
        }finally{
            busy=false;
            controls.forEach(el=>el.disabled=false);
        }
    }
    const list=()=>{reset('list');request('list')};
    find('#threads').onclick=list;
    find('#new-ticket').onclick=()=>{reset('create');title.focus()};
    resolve.onclick=()=>request(current.closed?'reopen':'close',current.id);
    compose.onsubmit=e=>{e.preventDefault();request(current?'send':'create',current?.id)};
    login.onclick=()=>{dialog.close();gameSettings.close();openAuth()};
    document.getElementById('support-open').onclick=()=>{
        dialog.showModal();
        list();
        interval=setInterval(()=>{
            if(document.hidden || !dialog.open) return;
            if(view==='list') request('list',undefined,true);
            else if(current) request('read',current.id,true);
        },15000);
    };
    dialog.onclose=()=>{clearInterval(interval);reset('list')};
})();
