import {getPlatformProxy} from 'wrangler';
import {readFileSync} from 'node:fs';
import {support} from './tickets.mjs';
import {d1Adapter} from './worker.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

test('D1 private support',async t=>{
    const mf=await getPlatformProxy({persist:false});
    t.after(()=>mf.dispose());
    const db=mf.env.DB;
    const sql=readFileSync('schema.sql','utf8').replace(/^\uFEFF/,'').split(/;\r?\n/).filter(q=>q.trim());
    await db.batch(sql.map(q=>db.prepare(q)));
    const call=(subject,action,id,admin=false)=>support(d1Adapter(db),{subject,nick:subject,action,id,title:'test',text:'hello'},admin);
    for(const who of ['one','two']) {
        const [status,data]=await call(who,'create');
        assert.equal(status,200);
        assert.equal(data.messages.length,1);
        const id=data.ticket.id;
        assert.equal((await call('other','read',id))[0],404);
        assert.equal((await call('ARSENIY','send',id,true))[1].messages.length,2);
        assert.equal((await call('MRGAVRIK','close',id,true))[1].ticket.closed,1);
        assert.equal((await call(who,'send',id))[0],400);
    }
    assert.equal((await call('one','list'))[1].rows.length,1);
    assert.equal((await call('ARSENIY','list',null,true))[1].rows.length,2);
});


