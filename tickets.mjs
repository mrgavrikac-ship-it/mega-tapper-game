export function support(db,{subject,nick,action,id,title,text},admin,reply){
    db.exec(`
        CREATE TABLE IF NOT EXISTS tickets (
            id INTEGER PRIMARY KEY, owner TEXT, player TEXT, title TEXT,
            closed INTEGER DEFAULT 0, updated INTEGER
        );
        CREATE INDEX IF NOT EXISTS by_owner ON tickets(owner,updated);
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY, ticket INTEGER, author TEXT, staff INTEGER, body TEXT, sent INTEGER
        );
        CREATE INDEX IF NOT EXISTS by_ticket ON messages(ticket,id);
    `);
    const now=Date.now();
    const player=typeof nick==='string' && nick.trim() ? nick.trim().slice(0,48) : 'Игрок';
    const fail=message=>reply(400,message);
    if(action==='list'){
        const rows=db.prepare('SELECT id,title,player,closed,updated FROM tickets WHERE owner=? OR ? ORDER BY closed,updated DESC,id DESC').all(subject,+admin);
        return reply(200,{admin,rows});
    }
    if(action==='create' || action==='send'){
        if(typeof text!=='string' || !text.trim() || text.length>1500) return fail('Введите сообщение до 1500 знаков.');
        if(db.prepare('SELECT count(*) n FROM messages WHERE author=? AND sent>?').get(subject,now-60000).n>=15)
            return fail('Слишком много сообщений. Подождите минуту.');
    }
    if(action==='create'){
        if(typeof title!=='string' || !title.trim() || title.length>90) return fail('Укажите тему до 90 знаков.');
        if(db.prepare('SELECT count(*) n FROM tickets WHERE owner=? AND closed=0').get(subject).n>=10)
            return fail('У вас уже 10 открытых обращений. Напишите в существующем тикете.');
    } else {
        if(!Number.isSafeInteger(id)) return fail('Выберите обращение.');
        const row=db.prepare('SELECT owner,closed FROM tickets WHERE id=?').get(id);
        if(!row || (!admin && row.owner!==subject)) return reply(404,'Обращение недоступно.');
        if(action==='close' || action==='reopen'){
            if(!admin) return reply(403,'Только для поддержки.');
            db.prepare('UPDATE tickets SET closed=?,updated=? WHERE id=?').run(+(action==='close'),now,id);
        } else if(action==='send'){
            if(row.closed) return fail('Обращение закрыто.');
        } else if(action!=='read') return fail('Неизвестная команда.');
    }
    if(action==='create' || action==='send'){
        db.exec('BEGIN IMMEDIATE');
        try {
            if(action==='create') id=db.prepare('INSERT INTO tickets(owner,player,title,updated) VALUES(?,?,?,?)').run(subject,player,title.trim(),now).lastInsertRowid;
            db.prepare('INSERT INTO messages(ticket,author,staff,body,sent) VALUES(?,?,?,?,?)').run(id,subject,admin?player:'',text.trim(),now);
            db.prepare('UPDATE tickets SET updated=? WHERE id=?').run(now,id);
            db.exec('COMMIT');
        } catch(e){ db.exec('ROLLBACK'); throw e; }
    }
    const ticket=db.prepare('SELECT id,title,player,closed,updated FROM tickets WHERE id=?').get(id);
    const messages=db.prepare('SELECT staff,body,sent FROM messages WHERE ticket=? ORDER BY id').all(id);
    return reply(200,{admin,ticket,messages});
}
