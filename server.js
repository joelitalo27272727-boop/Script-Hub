'use strict';
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const DiscordStrategy = require('passport-discord').Strategy;
const multer = require('multer');
const sharp = require('sharp');
const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const PROD = process.env.NODE_ENV === 'production';
const GOOGLE_READY = !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.APP_URL);
const DISCORD_READY = !!(process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET && process.env.APP_URL);
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (PROD && !process.env.SESSION_SECRET) throw new Error('Configure SESSION_SECRET em produção.');

const db = new Database(path.join(DATA_DIR, 'scripthub.sqlite'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.exec(`CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,google_id TEXT UNIQUE NOT NULL,display_name TEXT NOT NULL,email TEXT NOT NULL,avatar TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS scripts(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,code TEXT NOT NULL,cover TEXT,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS scripts_created ON scripts(created_at DESC);
CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY,sess TEXT NOT NULL,expire INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_expire ON sessions(expire);`);
db.exec(`CREATE TABLE IF NOT EXISTS luau_checks(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,used_count INTEGER NOT NULL DEFAULT 0,window_started_at INTEGER NOT NULL);`);
const userColumns = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
if (!userColumns.includes('custom_avatar')) db.exec('ALTER TABLE users ADD COLUMN custom_avatar TEXT');
if (!userColumns.includes('font_family')) db.exec("ALTER TABLE users ADD COLUMN font_family TEXT NOT NULL DEFAULT 'DM Sans'");
if (!userColumns.includes('font_size')) db.exec('ALTER TABLE users ADD COLUMN font_size INTEGER NOT NULL DEFAULT 16');

class SQLiteStore extends session.Store {
  get(sid, cb) {
    try { const row = db.prepare('SELECT sess,expire FROM sessions WHERE sid=?').get(sid); if (!row || row.expire <= Date.now()) { db.prepare('DELETE FROM sessions WHERE sid=?').run(sid); return cb(null, null); } cb(null, JSON.parse(row.sess)); }
    catch (e) { cb(e); }
  }
  set(sid, sess, cb = () => {}) {
    try { const exp = sess.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 604800000; db.prepare('INSERT INTO sessions VALUES(?,?,?) ON CONFLICT(sid) DO UPDATE SET sess=excluded.sess,expire=excluded.expire').run(sid, JSON.stringify(sess), exp); cb(null); }
    catch (e) { cb(e); }
  }
  destroy(sid, cb = () => {}) { try { db.prepare('DELETE FROM sessions WHERE sid=?').run(sid); cb(null); } catch (e) { cb(e); } }
  touch(sid, sess, cb = () => {}) { this.set(sid, sess, cb); }
}

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: {
  defaultSrc: ["'self'"], baseUri: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"],
  scriptSrc: ["'self'"], styleSrc: ["'self'", 'https://fonts.googleapis.com'], fontSrc: ["'self'", 'https://fonts.gstatic.com'],
  imgSrc: ["'self'", 'data:', 'https://*.googleusercontent.com', 'https://cdn.discordapp.com'], connectSrc: ["'self'"], formAction: ["'self'", 'https://accounts.google.com', 'https://discord.com']
} } }));
app.use(express.json({ limit: '120kb' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', immutable: true }));
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny', maxAge: PROD ? '1h' : 0 }));
app.use('/api', rateLimit({ windowMs: 60000, limit: 90, standardHeaders: 'draft-7', legacyHeaders: false }));
app.use(session({ name: 'script_hub_session', secret: process.env.SESSION_SECRET || 'local-only-change-before-deploy', store: new SQLiteStore(), resave: false, saveUninitialized: false, rolling: true, cookie: { httpOnly: true, secure: PROD, sameSite: 'lax', maxAge: 604800000 } }));
app.use(passport.initialize());
app.use(passport.session());
passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser((id, done) => { try { done(null, db.prepare('SELECT id,display_name,email,avatar,custom_avatar,font_family,font_size FROM users WHERE id=?').get(id) || false); } catch (e) { done(e); } });

if (GOOGLE_READY) passport.use(new GoogleStrategy({
  clientID: process.env.GOOGLE_CLIENT_ID, clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  callbackURL: `${process.env.APP_URL.replace(/\/$/, '')}/auth/google/callback`, state: true
}, (_access, _refresh, profile, done) => {
  try {
    const email = profile.emails?.find(x => x.verified !== false)?.value || profile.emails?.[0]?.value;
    if (!email) return done(null, false);
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO users(id,google_id,display_name,email,avatar,created_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(google_id) DO UPDATE SET display_name=excluded.display_name,email=excluded.email,avatar=excluded.avatar`)
      .run(id, profile.id, String(profile.displayName || 'Membro Script Hub').slice(0,80), email, profile.photos?.[0]?.value || null, new Date().toISOString());
    done(null, db.prepare('SELECT id,display_name,email,avatar FROM users WHERE google_id=?').get(profile.id));
  } catch (e) { done(e); }
}));


if (DISCORD_READY) passport.use(new DiscordStrategy({
  clientID: process.env.DISCORD_CLIENT_ID, clientSecret: process.env.DISCORD_CLIENT_SECRET,
  callbackURL: `${process.env.APP_URL.replace(/\/$/, '')}/auth/discord/callback`,
  scope: ['identify', 'email'], state: true
}, (_access, _refresh, profile, done) => {
  try {
    const syntheticId = `discord:${profile.id}`;
    const email = profile.email || `discord-${profile.id}@users.invalid`;
    const avatar = profile.avatar ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png` : null;
    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO users(id,google_id,display_name,email,avatar,created_at) VALUES(?,?,?,?,?,?)
      ON CONFLICT(google_id) DO UPDATE SET display_name=excluded.display_name,email=excluded.email,avatar=excluded.avatar`)
      .run(id, syntheticId, String(profile.global_name || profile.username || 'Membro Script Hub').slice(0,80), email, avatar, new Date().toISOString());
    done(null, db.prepare('SELECT id,display_name,email,avatar FROM users WHERE google_id=?').get(syntheticId));
  } catch (e) { done(e); }
}));

const authLimit = rateLimit({ windowMs: 600000, limit: 12, standardHeaders: 'draft-7', legacyHeaders: false });
const publishLimit = rateLimit({ windowMs: 900000, limit: 4, message: { error: 'Muitas publicações em pouco tempo. Aguarde alguns minutos.' }, standardHeaders: 'draft-7', legacyHeaders: false });
const profileLimit = rateLimit({ windowMs: 900000, limit: 12, message: { error: 'Muitas alterações de perfil em pouco tempo. Tente novamente mais tarde.' }, standardHeaders: 'draft-7', legacyHeaders: false });
function sameOrigin(req, res, next) {
  const source = req.get('origin') || req.get('referer');
  if (!source) return res.status(403).json({ error: 'A origem da solicitação não pôde ser verificada.' });
  try {
    const parsed = new URL(source);
    const host = req.get('x-forwarded-host') || req.get('host');
    if (parsed.host !== host || (PROD && parsed.protocol !== 'https:')) return res.status(403).json({ error: 'Origem não autorizada.' });
    next();
  } catch { res.status(403).json({ error: 'Origem inválida.' }); }
}
function loggedIn(req, res, next) { return req.isAuthenticated?.() ? next() : res.status(401).json({ error: 'Entre com Google ou Discord para publicar scripts.' }); }
function validateTitle(input) {
  const title = String(input || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
  if (title.length < 3 || title.length > 56) return 'O nome deve ter de 3 a 56 caracteres.';
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _().-]*$/u.test(title) || !/[\p{L}]{2}/u.test(title)) return 'Use um nome legível, com letras e números. Links e símbolos especiais não são permitidos.';
  const lower = title.toLocaleLowerCase('pt-BR');
  if (/(https?:|www\.|discord\.gg|t\.me|\.com\b|\.net\b)/i.test(lower)) return 'Links não são permitidos no nome.';
  if (/(.)\1{4,}|qwerty|asdfgh|zxcvbn|lorem ipsum/i.test(lower)) return 'Esse nome parece aleatório. Escolha um nome que identifique o script.';
  const letters = lower.match(/\p{L}/gu) || [], vowels = lower.match(/[aeiouáéíóúâêôãõ]/giu) || [];
  if (letters.length >= 7 && vowels.length / letters.length < .2 && !title.includes(' ')) return 'Esse nome parece aleatório. Use um nome legível.';
  if (/phishing|keylogger|stealer|token\s*logger|roubar\s*conta|ddos|golpe|scam|porn|nude/i.test(lower)) return 'Nome bloqueado pelas regras da comunidade.';
  return { title };
}
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 }, fileFilter: (_req, file, cb) => {
  if (!['image/jpeg','image/png','image/webp'].includes(file.mimetype)) return cb(new Error('Use uma capa JPG, PNG ou WEBP válida. SVG e arquivos disfarçados são bloqueados.'));
  cb(null, true);
} });

app.get('/health', (_req, res) => res.json({ ok: true, service: 'Script Hub' }));
app.get('/api/me', (req, res) => res.json({ authenticated: !!req.user, googleConfigured: GOOGLE_READY, discordConfigured: DISCORD_READY, user: req.user ? { id:req.user.id, name:req.user.display_name, email:req.user.email, avatar:req.user.avatar, customAvatar:req.user.custom_avatar, fontFamily:req.user.font_family || 'DM Sans', fontSize:req.user.font_size || 16 } : null }));
const PROFILE_FONTS = new Set(['DM Sans','Space Grotesk','Roboto','Poppins','Montserrat','Lora','Oswald','Playfair Display','Arial','Georgia','Courier New','Verdana']);
const avatarUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024, files: 1 }, fileFilter: (_req,file,cb) => {
  if (!['image/jpeg','image/png','image/webp','image/gif'].includes(file.mimetype)) return cb(new Error('Use JPG, PNG, WEBP ou GIF.'));
  cb(null,true);
}});
app.put('/api/profile', sameOrigin, loggedIn, profileLimit, (req,res) => {
  const name = String(req.body?.name || '').normalize('NFKC').trim().replace(/\s+/g,' ');
  const fontFamily = String(req.body?.fontFamily || 'DM Sans');
  const fontSize = Number(req.body?.fontSize);
  if (name.length < 2 || name.length > 32 || /[<>\x00-\x1f]/.test(name)) return res.status(400).json({error:'O nome deve ter de 2 a 32 caracteres.'});
  if (!PROFILE_FONTS.has(fontFamily)) return res.status(400).json({error:'Fonte não permitida.'});
  if (!Number.isInteger(fontSize) || fontSize < 14 || fontSize > 24) return res.status(400).json({error:'Escolha um tamanho entre 14 e 24.'});
  db.prepare('UPDATE users SET display_name=?,font_family=?,font_size=? WHERE id=?').run(name,fontFamily,fontSize,req.user.id);
  res.json({ok:true,user:db.prepare('SELECT id,display_name,email,avatar,custom_avatar,font_family,font_size FROM users WHERE id=?').get(req.user.id)});
});
app.post('/api/profile/avatar', sameOrigin, loggedIn, profileLimit, avatarUpload.single('avatar'), async (req,res,next) => {
  let saved = null;
  try {
    if (!req.file) return res.status(400).json({error:'Escolha uma imagem de perfil.'});
    const animated = req.file.mimetype === 'image/gif';
    const processor = sharp(req.file.buffer, { animated, failOn:'error', limitInputPixels:16000000 });
    const meta = await processor.metadata();
    if (!['jpeg','png','webp','gif'].includes(meta.format) || !meta.width || !meta.height || meta.width*meta.height > 16000000 || (meta.pages || 1) > 80) return res.status(400).json({error:'Imagem inválida ou com resolução/quantidade de quadros muito alta.'});
    const ext = animated ? 'gif' : 'webp';
    const filename = 'avatar-' + crypto.randomUUID() + '.' + ext;
    const output = animated
      ? await sharp(req.file.buffer,{animated:true,failOn:'error',limitInputPixels:16000000}).resize({width:512,height:512,fit:'cover'}).gif().toBuffer()
      : await sharp(req.file.buffer,{failOn:'error',limitInputPixels:16000000}).rotate().resize({width:512,height:512,fit:'cover'}).webp({quality:86}).toBuffer();
    await fs.promises.writeFile(path.join(UPLOAD_DIR,filename),output,{flag:'wx'});
    saved='/uploads/'+filename;
    const old=db.prepare('SELECT custom_avatar FROM users WHERE id=?').get(req.user.id)?.custom_avatar;
    db.prepare('UPDATE users SET custom_avatar=? WHERE id=?').run(saved,req.user.id);
    if(old && old.startsWith('/uploads/avatar-')) fs.promises.unlink(path.join(UPLOAD_DIR,path.basename(old))).catch(()=>{});
    res.json({ok:true,avatar:saved});
  } catch(e) { if(saved) fs.promises.unlink(path.join(UPLOAD_DIR,path.basename(saved))).catch(()=>{}); next(e); }
});
app.delete('/api/profile/avatar', sameOrigin, loggedIn, profileLimit, (req,res) => {
  const old=db.prepare('SELECT custom_avatar FROM users WHERE id=?').get(req.user.id)?.custom_avatar;
  db.prepare('UPDATE users SET custom_avatar=NULL WHERE id=?').run(req.user.id);
  if(old && old.startsWith('/uploads/avatar-')) fs.promises.unlink(path.join(UPLOAD_DIR,path.basename(old))).catch(()=>{});
  res.json({ok:true});
});
app.get('/auth/google', authLimit, (req, res, next) => { if (!GOOGLE_READY) return res.redirect('/?auth=setup'); passport.authenticate('google', { scope:['profile','email'], prompt:'select_account' })(req,res,next); });
app.get('/auth/google/callback', authLimit, (req,res,next) => {
  if (!GOOGLE_READY) return res.redirect('/?auth=setup');
  passport.authenticate('google', { failureRedirect:'/?auth=failed' }, (err,user) => {
    if (err || !user) return res.redirect('/?auth=failed');
    req.logIn(user, e => e ? next(e) : res.redirect('/?login=success'));
  })(req,res,next);
});

app.get('/auth/discord', authLimit, (req, res, next) => { if (!DISCORD_READY) return res.redirect('/?auth=discord-setup'); passport.authenticate('discord')(req,res,next); });
app.get('/auth/discord/callback', authLimit, (req,res,next) => {
  if (!DISCORD_READY) return res.redirect('/?auth=discord-setup');
  passport.authenticate('discord', { failureRedirect:'/?auth=failed' }, (err,user) => {
    if (err || !user) return res.redirect('/?auth=failed');
    req.logIn(user, e => e ? next(e) : res.redirect('/?login=success'));
  })(req,res,next);
});

app.post('/auth/logout', sameOrigin, (req,res,next) => req.logout(err => {
  if (err) return next(err);
  req.session.destroy(e => { if (e) return next(e); res.clearCookie('script_hub_session', { httpOnly:true, secure:PROD, sameSite:'lax' }); res.json({ ok:true }); });
}));
app.get('/api/scripts', (req,res) => {
  const q = String(req.query.q || '').trim().slice(0,56);
  const rows = q
    ? db.prepare("SELECT s.id,s.title,s.cover,s.created_at,u.display_name AS author FROM scripts s JOIN users u ON u.id=s.user_id WHERE s.title LIKE ? ORDER BY s.created_at DESC LIMIT 60").all(`%${q}%`)
    : db.prepare('SELECT s.id,s.title,s.cover,s.created_at,u.display_name AS author FROM scripts s JOIN users u ON u.id=s.user_id ORDER BY s.created_at DESC LIMIT 60').all();
  res.json(rows);
});
app.get('/api/scripts/:id', (req,res) => {
  const row = db.prepare('SELECT s.id,s.user_id,s.title,s.code,s.cover,s.created_at,u.display_name AS author FROM scripts s JOIN users u ON u.id=s.user_id WHERE s.id=?').get(req.params.id);
  row ? res.json(row) : res.status(404).json({ error:'Script não encontrado.' });
});
function analyzeLuau(source) {
  const diagnostics = [];
  const lines = source.split(/\r?\n/);
  const add = (line, severity, message) => diagnostics.push({ line, severity, message });
  const checks = [
    { re: /(^|[^.\w])wait\s*\(/, severity: 'info', message: 'Considere task.wait() no lugar de wait(), que é legado.' },
    { re: /(^|[^.\w])spawn\s*\(/, severity: 'info', message: 'Considere task.spawn() no lugar de spawn(), que é legado.' },
    { re: /(^|[^.\w])delay\s*\(/, severity: 'info', message: 'Considere task.delay() no lugar de delay(), que é legado.' },
    { re: /\bwhile\s+true\s+do\b/, severity: 'warning', message: 'Loop infinito detectado. Verifique se existe uma pausa/yield em todos os caminhos para não travar o jogo.' },
    { re: /\bloadstring\s*\(/, severity: 'warning', message: 'Execução dinâmica de código detectada. Evite executar texto recebido de terceiros; loadstring é restrito no Roblox Studio.' },
    { re: /HttpService\s*:\s*(GetAsync|PostAsync|RequestAsync)/, severity: 'info', message: 'Uso de HTTP detectado. Revise permissões, validação dos dados e chamadas feitas no servidor.' }
  ];
  const executorOnly = /\b(getgenv|identifyexecutor|hookfunction|hookmetamethod|getrawmetatable|setreadonly|isexecutorclosure|gethui)\b|\b(syn|fluxus|krnl)\s*\./i;
  for (let i = 0; i < lines.length; i++) {
    for (const check of checks) if (check.re.test(lines[i])) add(i + 1, check.severity, check.message);
    if (executorOnly.test(lines[i])) add(i + 1, 'warning', 'API específica de executor detectada; ela não faz parte da API oficial do Roblox Studio e não é portátil entre ambientes.');
  }
  const seen = new Set();
  return diagnostics.filter(item => { const key = item.line + '|' + item.message; if (seen.has(key)) return false; seen.add(key); return true; }).slice(0, 40);
}
const luauCheckLimit = rateLimit({ windowMs: 60000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false });
app.post('/api/tools/luau-check', sameOrigin, loggedIn, luauCheckLimit, (req, res) => {
  const source = String(req.body?.code || '').trim();
  if (source.length < 10 || source.length > 100000) return res.status(400).json({ error: 'O código deve ter de 10 a 100.000 caracteres.' });
  const now = Date.now(), windowMs = 86400000;
  const previous = db.prepare('SELECT used_count,window_started_at FROM luau_checks WHERE user_id=?').get(req.user.id);
  let used = previous?.used_count || 0, started = previous?.window_started_at || now;
  if (!previous || now - started >= windowMs || now < started) { used = 0; started = now; }
  if (used >= 3) {
    const resetAt = started + windowMs;
    return res.status(429).json({ error: 'Você já usou as 3 análises desta janela. Tente novamente após ' + new Date(resetAt).toLocaleString('pt-BR') + '.', remaining: 0, resetAt });
  }
  used++;
  db.prepare('INSERT INTO luau_checks(user_id,used_count,window_started_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET used_count=excluded.used_count,window_started_at=excluded.window_started_at').run(req.user.id, used, started);
  res.json({ diagnostics: analyzeLuau(source), used, remaining: 3 - used, resetAt: started + windowMs, note: 'Análise estática heurística: não executa o código e não substitui testes no Roblox Studio.' });
});

app.post('/api/scripts', sameOrigin, loggedIn, publishLimit, upload.single('cover'), async (req,res,next) => {
  let savedCover = null;
  try {
    const valid = validateTitle(req.body.title);
    if (typeof valid === 'string') return res.status(400).json({ error:valid });
    const code = String(req.body.code || '').trim();
    if (code.length < 10 || code.length > 100000) return res.status(400).json({ error:'O código deve ter de 10 a 100.000 caracteres.' });
    if (/<\s*(script|iframe|object|embed)\b|javascript\s*:|onerror\s*=/i.test(code)) return res.status(400).json({ error:'O código contém marcação web ativa. O Script Hub armazena scripts como texto e nunca os executa.' });
    if (db.prepare('SELECT COUNT(*) AS n FROM scripts WHERE user_id=?').get(req.user.id).n >= 30) return res.status(429).json({ error:'Cada conta pode manter até 30 publicações.' });
    if (req.file) {
      const meta = await sharp(req.file.buffer, { failOn:'error', limitInputPixels:25000000 }).metadata();
      if (!['jpeg','png','webp'].includes(meta.format) || !meta.width || !meta.height || meta.width * meta.height > 25000000) return res.status(400).json({ error:'A imagem não é válida ou excede o limite de resolução.' });
      const filename = `${crypto.randomUUID()}.webp`;
      await sharp(req.file.buffer).rotate().resize({ width:1600, height:1100, fit:'inside', withoutEnlargement:true }).webp({ quality:84 }).toFile(path.join(UPLOAD_DIR,filename));
      savedCover = `/uploads/${filename}`;
    }
    const id = crypto.randomUUID(), created = new Date().toISOString();
    db.prepare('INSERT INTO scripts VALUES(?,?,?,?,?,?)').run(id,req.user.id,valid.title,code,savedCover,created);
    res.status(201).json({ id,title:valid.title,cover:savedCover,created_at:created,author:req.user.display_name });
  } catch (e) { if (savedCover) fs.promises.unlink(path.join(UPLOAD_DIR,path.basename(savedCover))).catch(()=>{}); next(e); }
});
app.delete('/api/scripts/:id', sameOrigin, loggedIn, (req,res) => {
  const row = db.prepare('SELECT id,cover FROM scripts WHERE id=? AND user_id=?').get(req.params.id,req.user.id);
  if (!row) return res.status(404).json({ error:'Publicação não encontrada ou não pertence à sua conta.' });
  db.prepare('DELETE FROM scripts WHERE id=?').run(row.id);
  if (row.cover) fs.promises.unlink(path.join(UPLOAD_DIR,path.basename(row.cover))).catch(()=>{});
  res.json({ ok:true });
});
app.use((err,_req,res,_next) => {
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') return res.status(400).json({ error: err.field === 'avatar' ? 'A foto de perfil pode ter no máximo 3 MB.' : 'A capa pode ter no máximo 4 MB.' });
  if (err.message === 'Use JPG, PNG, WEBP ou GIF.') return res.status(400).json({error:err.message});
  if (/unsupported image format|Input buffer contains unsupported image format/i.test(err.message || '')) return res.status(400).json({ error:'O arquivo enviado não é uma imagem válida.' });
  console.error('Script Hub:',err.message);
  res.status(400).json({ error: err.message?.startsWith('Use uma capa') ? err.message : 'Não foi possível processar a publicação.' });
});
setInterval(() => db.prepare('DELETE FROM sessions WHERE expire<=?').run(Date.now()), 3600000).unref();
app.listen(PORT,'0.0.0.0',() => console.log(`Script Hub na porta ${PORT}. Google OAuth: ${GOOGLE_READY ? 'configurado' : 'aguardando configuração'}. Discord OAuth: ${DISCORD_READY ? 'configurado' : 'aguardando configuração'}.`));
