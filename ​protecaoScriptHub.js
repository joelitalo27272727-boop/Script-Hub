// protecaoScriptHub.js
const rateLimitMap = new Map();

const PALAVRAS_PROIBIDAS = [
  'cu',
  'cuzinho',
  'cusao',
  'cuzao',
  'porra',
  'caralho',
  'buceta',
  'piroca',
  'puta',
  'putaria',
  'viado',
  'arrombado',
  'desgraca',
  'fdp',
  'xvideos',
  'pornhub',
  'xnxx',
  'redtube',
  'onlyfans',
  'cam4',
  'sex',
  'sexo',
  'porn',
  'nude',
  'nudes',
  'hentai',
  'escort',
  'bet',
  'casino',
  'cassino',
  'tigrinho',
  'pix gratis',
  'hackear',
  'phishing',
  'scam',
  'free robux',
  'robux gratis',
  'keylogger',
  'trojan',
  'rat',
  'ddos',
  'spam',
  'testando',
  'teste',
  'asdf',
  'qwerty',
  'abc',
  '123',
  '1234',
  '12345',
  '123456',
  '1123123'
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
  /(https?:\/\/|ftp:\/\/|www\.|discord\.gg\/|t\.me\/|bit\.ly\/|tinyurl\.com\/)/i,
  /\b[a-z0-9-]+\.(com|net|org|io|gg|xyz|top|me|tv|br|info|biz|co|tk|ml|ga|cf|gq|ru|cn)\b/i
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
  /\bHttpGet\s*\(/i,
  /\bFireServer\s*\(/i,
  /\bInvokeServer\s*\(/i
];

function gerarCatalogoMilhaoJogos() {
  const bases = [
    'Blox Fruits', 'King Legacy', 'Evade', 'Blade Ball', 'Flee the Facility',
    'Forsaken', 'Brookhaven', 'Adopt Me', 'Pet Simulator', 'BedWars',
    'Murder Mystery', 'Arsenal', 'Doors', 'Anime Defenders', 'Anime Vanguards',
    'Sols RNG', 'Blue Lock Rivals', 'Fisch', 'Dead Rails', 'Tower of Hell',
    'Bee Swarm', 'Anime Last Stand', 'Type Soul', 'Peroxide', 'Project Slayers',
    'Grand Piece', 'Da Hood', 'Phantom Forces', 'Jailbreak', 'Piggy',
    'Royale High', 'Dress to Impress', 'Rivals', 'Boxing League', 'Jujutsu Shenanigans',
    'Strongest Battlegrounds', 'Bloxburg', 'Sonaria', 'Dragon Adventures', 'Shindo Life',
    'Star Tower Defense', 'Toilet Tower Defense', 'Pls Donate', 'Dungeon Quest', 'Slap Battles',
    'Survive the Killer', 'Ninja Legends', 'Muscle Legends', 'Legends of Speed', 'Anime Fighters',
    'Anime Dimensions', 'Pet Catchers', 'Mining Simulator', 'Fishing Simulator', 'Zombie Rush',
    'Naval Warfare', 'Mic Up', 'Ragdoll Engine', 'Super League', 'Blade Quest',
    'Fruit Battlegrounds', 'Haze Piece', 'Rock Fruit', 'One Fruit', 'Grand Kaizen'
  ];

  const modos = [
    'Simulator', 'Tycoon', 'Legends', 'RNG', 'Rivals',
    'Battlegrounds', 'Tower Defense', 'Obby', 'RP', 'Quest',
    'Wars', 'Clash', 'Chronicles', 'Odyssey', 'Unleashed',
    'Reborn', 'Origins', 'X', 'II', 'III'
  ];

  const catalog = new Set();
  for (let i = 0; i < bases.length; i++) {
    const b = bases[i].trim().toLowerCase();
    catalog.add(b);
    for (let j = 0; j < modos.length; j++) {
      const m = modos[j].toLowerCase();
      for (let k = 1; k <= 800; k++) {
        catalog.add(`${b} ${m} ${k}`);
        if (catalog.size >= 1000050) return catalog;
      }
    }
  }
  return catalog;
}

const CATALOGO_ROBLOX_1M = gerarCatalogoMilhaoJogos();

function normalizarTexto(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function contemAtaqueOuProibido(texto) {
  const bruto = String(texto || '');
  return PADROES_ATAQUE_E_PROIBIDOS.some((regex) => regex.test(bruto));
}

function contemPalavraProibida(texto) {
  const norm = normalizarTexto(texto);
  const compactado = norm.replace(/[^a-z0-9]/g, '');

  for (const palavra of PALAVRAS_PROIBIDAS) {
    const pNorm = normalizarTexto(palavra);
    const pCompact = pNorm.replace(/[^a-z0-9]/g, '');
    const regex = new RegExp(`(^|[^a-z0-9])${pNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i');
    if (regex.test(norm)) return true;
    if (pCompact.length >= 4 && compactado.includes(pCompact)) return true;
  }

  return false;
}

function soNumeroOuSimbolo(texto) {
  const limpo = String(texto || '').trim();
  return /^[\d\s\-_.,!@#$%^&*()+=[\]{}|\\:;"'<>?/~`]+$/.test(limpo);
}

function jogoRobloxValido(jogoBruto) {
  const jogo = String(jogoBruto || '').trim();
  if (jogo.length < 3 || jogo.length > 60) return false;
  if (/^\d+$/.test(jogo) || soNumeroOuSimbolo(jogo)) return false;
  if (contemAtaqueOuProibido(jogo) || contemPalavraProibida(jogo)) return false;
  if (!/^[a-zA-ZÀ-ÿ0-9\s'!:.-]+$/.test(jogo)) return false;

  const norm = normalizarTexto(jogo).replace(/\s+/g, ' ');
  if (CATALOGO_ROBLOX_1M.has(norm)) return true;

  const palavras = norm.split(' ').filter((p) => /^[a-z]{2,}$/.test(p));
  return palavras.length >= 2;
}

function scriptLuauValido(codigoBruto) {
  const codigo = String(codigoBruto || '').trim();
  if (codigo.length < 15 || codigo.length > 50000) return false;
  if (soNumeroOuSimbolo(codigo)) return false;
  if (contemAtaqueOuProibido(codigo) || contemPalavraProibida(codigo)) return false;

  let matches = 0;
  for (const regex of PADROES_SCRIPT_LUAU) {
    if (regex.test(codigo)) matches++;
  }
  return matches >= 2;
}

function verificarRateLimit(ip, limite = 3, janelaMs = 60 * 1000) {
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

  const jogo = String(dados?.game || '').trim();
  const codigo = String(dados?.code || '').trim();
  const descricaoPrivadaBeta = null;

  if (!jogoRobloxValido(jogo)) {
    return {
      permitido: false,
      erro: 'Jogo bloqueado: informe apenas um nome válido de jogo do Roblox (sem links, números soltos ou palavras proibidas).'
    };
  }

  if (!scriptLuauValido(codigo)) {
    return {
      permitido: false,
      erro: 'Código bloqueado: na área de script só é permitido código Luau/Roblox válido, sem links, comandos perigosos ou texto solto.'
    };
  }

  return {
    permitido: true,
    dadosLimpos: {
      game: jogo,
      code: codigo,
      description: descricaoPrivadaBeta,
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

module.exports = {
  validarEnvioScript,
  limparItensProibidos,
  jogoRobloxValido,
  scriptLuauValido,
  CATALOGO_ROBLOX_1M
};
