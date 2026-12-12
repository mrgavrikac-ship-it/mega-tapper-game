import pg from 'pg';
const url=process.env.DATABASE_URL;
if(process.env.RENDER && !url) throw Error('DATABASE_URL required');
const pool=url ? new pg.Pool({connectionString:url,max:4,connectionTimeoutMillis:10000}) : null;
const local=pool ? null : new (await import('@electric-sql/pglite')).PGlite(process.env.ADMIN_DB===':memory:' ? undefined : './local-pg');
const schema=`
CREATE TABLE IF NOT EXISTS claims (subject TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS tickets (
            id SERIAL PRIMARY KEY, owner TEXT, player TEXT, title TEXT,
            closed INTEGER DEFAULT 0, updated DOUBLE PRECISION
        );
        CREATE INDEX IF NOT EXISTS by_owner ON tickets(owner,updated);
        CREATE TABLE IF NOT EXISTS messages (
            id SERIAL PRIMARY KEY, ticket INTEGER, author TEXT, staff TEXT, body TEXT, sent DOUBLE PRECISION
        );
        CREATE INDEX IF NOT EXISTS by_ticket ON messages(ticket,id);
    `;
if(pool) await pool.query(schema);
else await local.exec(schema);

export async function transaction(work){
    if(local) return local.transaction(work);
    const client=await pool.connect();
    try {
        await client.query('BEGIN');
        const result=await work(client);
        await client.query('COMMIT');
        return result;
    } catch(error){
        await client.query('ROLLBACK');
        throw error;
    } finally {client.release()}
}
