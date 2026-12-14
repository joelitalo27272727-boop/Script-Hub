const express = require('express');
const mongoose = require('mongoose');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGO_URI =
  process.env.MONGO_URI ||
  'mongodb+srv://Joel:wD0NqruXlKR6dxla@cluster0.xfofrw4.mongodb.net/scripthub?retryWrites=true&w=majority';

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '').toLowerCase() === 'https';
  if (isHttps) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  next();
});

const CAMINHOS_BLOQUEADOS = [
  /^\/\.env/i,
  /^\/\.git/i,
  /^\/\.svn/i,
  /^\/\.hg/i,
  /^\/\.DS_Store$/i,
  /^\/package(-lock)?\.json$/i,
  /^\/yarn\.lock$/i,
  /^\/composer\.json$/i,
  /^\/config(\/|\.|$)/i
];

app.use((req, res, next) => {
  const rotaLimpa = decodeURIComponent(req.path || '/');
  const temPontoOculto = rotaLimpa
    .split('/')
    .some((parte) => parte.startsWith('.') && parte !== '.well-known');

  if (temPontoOculto || CAMINHOS_BLOQUEADOS.some((rx) => rx.test(rotaLimpa))) {
    return res.status(404).type('text/plain').send('Not Found');
  }

  next();
});

app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'ignore' }));

const rateLimitMap = new Map();

const PALAVRAS_PROIBIDAS = [
  'cu', 'cuzinho', 'cusao', 'cuzao', 'porra', 'caralho', 'buceta', 'piroca',
  'puta', 'putaria', 'viado', 'arrombado', 'desgraca', 'fdp', 'xvideos',
  'pornhub', 'xnxx', 'redtube', 'onlyfans', 'cam4', 'porn', 'nude', 'nudes',
  'hentai', 'escort', 'cassino', 'tigrinho', 'pix gratis', 'hackear',
  'phishing', 'scam', 'free robux', 'robux gratis', 'keylogger', 'trojan',
  'ddos', 'testando', 'teste', 'asdf', 'qwerty', '123', '1234', '12345',
  '123456', '1123123'
];

const PADROES_ATAQUE_E_PROIBIDOS = [
  /<\s*script\b/i,
  /<\s*\/?\s*(iframe|object|embed|link|meta|style|svg|img|body|html|form)\b/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:\s*text\/html/i,
  /on(load|error|click|mouseover|focus|submit|change|input|keydown|keyup)\s*=/i,
  /document\.(cookie|write|location)/i,
  /window\.(location|open)/i,
  /\b(DROP|TRUNCATE|ALTER|DELETE|INSERT|UPDATE)\s+(TABLE|DATABASE|FROM|INTO)\b/i,
  /\bUNION\s+(ALL\s+)?SELECT\b/i,
  /\b(OR|AND)\s+1\s*=\s*1\b/i,
  /\bos\s*\.\s*execute\b/i,
  /\bio\s*\.\s*popen\b/i,
  /\bgetfenv\s*\(/i,
  /\bsetfenv\s*\(/i,
  /\bdebug\s*\.\s*(sethook|getinfo|setlocal|upvalue)\b/i,
  /\b\d{1,3}(\.\d{1,3}){3}\b/,
  /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i,
  /(discord\.gg\/|t\.me\/|bit\.ly\/|tinyurl\.com\/)/i
];

const PADROES_URL_SOLTA = [
  /(https?:\/\/|ftp:\/\/|www\.)/i,
  /\b[a-z0-9-]+\.(com|net|org|io|gg|xyz|top|me|tv|br|info|biz|co|tk|ml|ga|cf|gq|ru|cn)\b/i
];

const PADROES_LOADSTRING_EXECUTOR = [
  /\bloadstring\s*\(\s*game\s*:\s*HttpGet(Async)?\s*\(\s*["']https?:\/\/[^"'\s)]+["']\s*\)\s*\)\s*(\(\s*\))?/i,
  /\bloadstring\s*\(\s*syn\s*\.\s*request\b/i,
  /\bloadstring\s*\(\s*(http|request)\s*\.\s*(get|request)\b/i
];

const PADROES_SCRIPT_LUAU = [
  /\bloadstring\s*\(/i,
  /\bgame\s*:\s*GetService\s*\(/i,
  /\bgame\s*\.\s*(Players|Workspace|ReplicatedStorage|Lighting|RunService|TweenService)\b/i,
  /\blocal\s+[a-z_][a-z0-9_]*\s*=/i,
  /\bfunction\s+[a-z_][a-z0-9_]*\s*\(/i,
  /\bfunction\s*\(/i,
  /\btask\s*\.\s*(wait|spawn|delay)\s*\(/i,
  /\bInstance\s*\.\s*new\s*\(/i,
  /\bgetgenv\s*\(\s*\)/i,
  /\bHttpGet(Async)?\s*\(/i,
  /\bFireServer\s*\(/i,
  /\bInvokeServer\s*\(/i,
  /\b(while|for|repeat)\b[\s\S]*\b(do|until)\b/i,
  /\bif\b[\s\S]*\bthen\b/i
];

function textoSimples(valor) {
  return typeof valor === 'string' || typeof valor === 'number';
}

function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function ehLoadstringExecutorValido(codigo) {
  const texto = String(codigo || '').trim();
  if (!texto || texto.length > 50000) return false;
  return PADROES_LOADSTRING_EXECUTOR.some((rx) => rx.test(texto));
}

function removerUrlsDeLoadstringExecutor(codigo) {
  return String(codigo || '').replace(
    /(\bloadstring\s*\(\s*game\s*:\s*HttpGet(?:Async)?\s*\(\s*["'])https?:\/\/[^"'\s)]+(["']\s*\)\s*\)\s*(?:\(\s*\))?)/gi,
    '$1executor-loader$2'
  );
}

function contemAtaqueOuProibido(texto, permitirLoadstringExecutor = false) {
  const bruto = String(texto || '');
  if (PADROES_ATAQUE_E_PROIBIDOS.some((regex) => regex.test(bruto))) {
    return true;
  }

  const textoParaChecarUrl = permitirLoadstringExecutor
    ? removerUrlsDeLoadstringExecutor(bruto)
    : bruto;

  return PADROES_URL_SOLTA.some((regex) => regex.test(textoParaChecarUrl));
}

function contemPalavraProibida(texto) {
  const norm = normalizarTexto(texto);
  for (const palavra of PALAVRAS_PROIBIDAS) {
    const pNorm = normalizarTexto(palavra);
    if (!pNorm) continue;
    const escaped = pNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(norm)) return true;
  }
  return false;
}

function soNumeroOuSimbolo(texto) {
  const limpo = String(texto || '').trim();
  return /^[\d\s\-_.,!@#$%^&*()+=[\]{}|\\:;"'<>?/~`]+$/.test(limpo);
}

function jogoRobloxValido(jogoBruto) {
  if (!textoSimples(jogoBruto)) return false;
  const jogo = String(jogoBruto).trim();
  if (jogo.length < 2 || jogo.length > 60) return false;
  if (/^\d+$/.test(jogo) || soNumeroOuSimbolo(jogo)) return false;
  if (contemAtaqueOuProibido(jogo, false) || contemPalavraProibida(jogo)) return false;
  if (!/^[a-zA-ZÀ-ÿ0-9\s'!:.-]+$/.test(jogo)) return false;

  const norm = normalizarTexto(jogo).replace(/\s+/g, ' ');
  const palavras = norm.split(' ').filter((p) => /^[a-z0-9]{2,}$/.test(p));
  return palavras.length >= 2;
}

function scriptLuauValido(codigoBruto) {
  if (!textoSimples(codigoBruto)) return false;
  const codigo = String(codigoBruto).trim();
  if (codigo.length < 10 || codigo.length > 50000) return false;
  if (soNumeroOuSimbolo(codigo)) return false;

  const executorValido = ehLoadstringExecutorValido(codigo);
  if (contemAtaqueOuProibido(codigo, executorValido) || contemPalavraProibida(codigo)) {
    return false;
  }

  if (executorValido) return true;

  let matches = 0;
  for (const regex of PADROES_SCRIPT_LUAU) {
    if (regex.test(codigo)) matches++;
  }
  return matches >= 1;
}

function tituloValido(tituloBruto, jogoFallback) {
  if (!textoSimples(tituloBruto)) return jogoFallback;
  const titulo = String(tituloBruto).trim();
  if (!titulo || titulo.length > 80) return jogoFallback;
  if (soNumeroOuSimbolo(titulo)) return jogoFallback;
  if (contemAtaqueOuProibido(titulo, false) || contemPalavraProibida(titulo)) return jogoFallback;
  return titulo;
}

function verificarRateLimit(ip, limite = 5, janelaMs = 60 * 1000) {
  const agora = Date.now();
  const chave = ip || 'unknown';
  const historico = (rateLimitMap.get(chave) || []).filter((ts) => agora - ts < janelaMs);

  if (historico.length >= limite) {
    return { ok: false, erro: 'Muitos envios seguidos. Espere 1 minuto para tentar de novo.' };
  }

  historico.push(agora);
  rateLimitMap.set(chave, historico);
  return { ok: true };
}

function validarEnvioScript(dados, ip) {
  const limitCheck = verificarRateLimit(ip);
  if (!limitCheck.ok) {
    return { permitido: false, erro: limitCheck.erro };
  }

  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) {
    return { permitido: false, erro: 'Formato de envio inválido.' };
  }

  if (!textoSimples(dados.game) || !textoSimples(dados.code)) {
    return {
      permitido: false,
      erro: 'Envio inválido: os campos de jogo e código devem ser texto.'
    };
  }

  const jogo = String(dados.game).trim();
  const codigo = String(dados.code).trim();

  if (!jogoRobloxValido(jogo)) {
    return {
      permitido: false,
      erro: 'Jogo bloqueado: informe apenas um nome válido de jogo do Roblox (sem links, números soltos ou palavras proibidas).'
    };
  }

  if (!scriptLuauValido(codigo)) {
    return {
      permitido: false,
      erro: 'Código bloqueado: envie um script Luau/Roblox válido (como loadstring(game:HttpGet("...")))(), sem links soltos ou comandos proibidos.'
    };
  }

  return {
    permitido: true,
    dadosLimpos: {
      game: jogo,
      code: codigo,
      description: null,
      descriptionStatus: 'private_beta'
    }
  };
}

function limparItensProibidos(listaScripts) {
  if (!Array.isArray(listaScripts)) return [];
  return listaScripts.filter((item) => {
    const jogo = String(item?.game || item?.title || '').trim();
    const codigo = String(item?.code || '').trim();
    return jogoRobloxValido(jogo) && scriptLuauValido(codigo);
  });
}

const scriptSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    game: { type: String, required: true, trim: true },
    code: { type: String, required: true },
    description: { type: String, default: null },
    descriptionStatus: { type: String, default: 'private_beta' }
  },
  { timestamps: true }
);

const Script = mongoose.models.Script || mongoose.model('Script', scriptSchema);

async function limparProibidosNoBanco() {
  try {
    const todos = await Script.find({});
    const validos = limparItensProibidos(todos.map((item) => item.toObject()));
    const idsValidos = new Set(validos.map((item) => String(item._id)));

    const idsParaApagar = todos
      .filter((doc) => !idsValidos.has(String(doc._id)))
      .map((doc) => doc._id);

    if (idsParaApagar.length > 0) {
      await Script.deleteMany({ _id: { $in: idsParaApagar } });
      console.log(`Apagados ${idsParaApagar.length} itens proibidos do MongoDB.`);
    }
  } catch (err) {
    console.error('Erro ao limpar itens proibidos:', err);
  }
}

app.get('/api/scripts', async (req, res) => {
  try {
    const scripts = await Script.find().sort({ createdAt: -1 });
    const limpos = limparItensProibidos(scripts.map((item) => item.toObject())).map((item) => ({
      _id: item._id,
      title: tituloValido(item.title, item.game),
      game: item.game,
      code: item.code,
      createdAt: item.createdAt
    }));
    res.json(limpos);
  } catch (err) {
    console.error('Erro ao buscar scripts:', err);
    res.status(500).json({ error: 'Erro ao buscar scripts' });
  }
});

app.post('/api/scripts', async (req, res) => {
  try {
    const ip =
      req.headers['x-forwarded-for']?.toString().split(',')[0].trim() ||
      req.socket?.remoteAddress ||
      'unknown';

    const validacao = validarEnvioScript(req.body, ip);
    if (!validacao.permitido) {
      return res.status(400).json({ error: validacao.erro });
    }

    const tituloFinal = tituloValido(req.body?.title, validacao.dadosLimpos.game);

    const created = await Script.create({
      title: tituloFinal,
      game: validacao.dadosLimpos.game,
      code: validacao.dadosLimpos.code,
      description: null,
      descriptionStatus: 'private_beta'
    });

    res.status(201).json({
      _id: created._id,
      title: created.title,
      game: created.game,
      code: created.code,
      createdAt: created.createdAt
    });
  } catch (err) {
    console.error('Erro ao salvar script:', err);
    res.status(500).json({ error: 'Erro ao salvar script' });
  }
});

app.post('/api/scripts/limpar-proibidos', async (req, res) => {
  try {
    await limparProibidosNoBanco();
    const total = await Script.countDocuments();
    res.json({ ok: true, totalRestante: total });
  } catch (err) {
    console.error('Erro ao limpar itens proibidos:', err);
    res.status(500).json({ error: 'Erro ao limpar itens proibidos' });
  }
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido na requisição.' });
  }
  console.error('Erro inesperado no servidor:', err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

mongoose
  .connect(MONGO_URI)
  .then(async () => {
    console.log('Conectado ao MongoDB Atlas');
    await limparProibidosNoBanco();
    app.listen(PORT, () => console.log(`Servidor rodando na porta ${PORT}`));
  })
  .catch((err) => {
    console.error('Erro ao conectar no MongoDB:', err);
    process.exit(1);
  });
