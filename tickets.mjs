export async function support(db,{subject,nick,action,id,title,text},admin){
    const reply=(status,message)=>[status,message];
    const now=Date.now();
    const player=typeof nick==='string' && nick.trim() ? nick.trim().slice(0,48) : 'Игрок';
    const fail=message=>reply(400,message);
    if(action==='list'){
        const rows=(await db.query('SELECT id,title,player,closed,updated FROM tickets WHERE owner=$1 OR $2=1 ORDER BY closed,updated DESC,id DESC',[subject,+admin])).rows;
        return reply(200,{admin,rows});
    }
    if(action==='create' || action==='send'){
        if(typeof text!=='string' || !text.trim() || text.length>1500) return fail('Введите сообщение до 1500 знаков.');
        if((await db.query('SELECT count(*) n FROM messages WHERE author=$1 AND sent>$2',[subject,now-60000])).rows[0].n>=15)
            return fail('Слишком много сообщений. Подождите минуту.');
    }
    if(action==='create'){
        if(typeof title!=='string' || !title.trim() || title.length>90) return fail('Укажите тему до 90 знаков.');
        if((await db.query('SELECT count(*) n FROM tickets WHERE owner=$1 AND closed=0',[subject])).rows[0].n>=10)
            return fail('У вас уже 10 открытых обращений. Напишите в существующем тикете.');
    } else {
        if(!Number.isSafeInteger(id)) return fail('Выберите обращение.');
        const row=(await db.query('SELECT owner,closed FROM tickets WHERE id=$1 FOR UPDATE',[id])).rows[0];
        if(!row || (!admin && row.owner!==subject)) return reply(404,'Обращение недоступно.');
        if(action==='close' || action==='reopen'){
            if(!admin) return reply(403,'Только для поддержки.');
            (await db.query('UPDATE tickets SET closed=$1,updated=$2 WHERE id=$3',[+(action==='close'),now,id]));
        } else if(action==='send'){
            if(row.closed) return fail('Обращение закрыто.');
        } else if(action!=='read') return fail('Неизвестная команда.');
    }
    if(action==='create' || action==='send'){
        if(db.post){
            id=await db.post(action==='create'?null:id,subject,player,action==='create'?title.trim():null,admin?player:'',text.trim(),now);
        } else {
            if(action==='create') id=(await db.query('INSERT INTO tickets(owner,player,title,updated) VALUES($1,$2,$3,$4) RETURNING id',[subject,player,title.trim(),now])).rows[0].id;
            (await db.query('INSERT INTO messages(ticket,author,staff,body,sent) VALUES($1,$2,$3,$4,$5)',[id,subject,admin?player:'',text.trim(),now]));
            (await db.query('UPDATE tickets SET updated=$1 WHERE id=$2',[now,id]));
        }

    }
    const ticket=(await db.query('SELECT id,title,player,closed,updated FROM tickets WHERE id=$1',[id])).rows[0];
    const messages=(await db.query('SELECT staff,body,sent FROM messages WHERE ticket=$1 ORDER BY id',[id])).rows;
    return reply(200,{admin,ticket,messages});
}
