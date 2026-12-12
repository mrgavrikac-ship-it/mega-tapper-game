CREATE TABLE IF NOT EXISTS claims(subject TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS tickets(
 id INTEGER PRIMARY KEY, owner TEXT NOT NULL, player TEXT NOT NULL,
 title TEXT NOT NULL, closed INTEGER DEFAULT 0, updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS by_owner ON tickets(owner,updated);
CREATE TABLE IF NOT EXISTS messages(
 id INTEGER PRIMARY KEY, ticket INTEGER NOT NULL REFERENCES tickets(id),
 author TEXT NOT NULL, staff TEXT NOT NULL, body TEXT NOT NULL, sent INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS by_ticket ON messages(ticket,id);
CREATE INDEX IF NOT EXISTS by_author ON messages(author,sent);
CREATE TRIGGER IF NOT EXISTS reject_closed BEFORE INSERT ON messages
 WHEN (SELECT closed FROM tickets WHERE id=NEW.ticket)=1
 BEGIN SELECT RAISE(ABORT,'ticket closed'); END;
CREATE TRIGGER IF NOT EXISTS bump_ticket AFTER INSERT ON messages
 BEGIN UPDATE tickets SET updated=NEW.sent WHERE id=NEW.ticket; END;
CREATE TABLE IF NOT EXISTS sessions(
 digest TEXT PRIMARY KEY, subject TEXT NOT NULL, email_hash TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
