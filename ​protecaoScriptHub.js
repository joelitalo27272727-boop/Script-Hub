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
  'porn',
  'nude',
  'nudes',
  'hentai',
  'escort',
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
  'ddos',
  'testando',
  'teste',
  'asdf',
  'qwerty',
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
  /\bInvokeServer\s*\(/i,
  /\b(while|for|repeat)\b[\s\S]*\b(do|until)\b/i,
  /\bif\b[\s\S]*\bthen\b/i
];

const JOGOS_BASE_ROBLOX = new Set([
  'blox fruits', 'king legacy', 'evade', 'blade ball', 'flee the facility',
  'forsaken', 'brookhaven', 'adopt me', 'pet simulator', 'bedwars',
  'murder mystery', 'arsenal', 'doors', 'anime defenders', 'anime vanguards',
  'sols rng', 'blue lock rivals', 'fisch', 'dead rails', 'tower of hell',
  'bee swarm', 'anime last stand', 'type soul', 'peroxide', 'project slayers',
  'grand piece', 'da hood', 'phantom forces', 'jailbreak', 'piggy',
  'royale high', 'dress to impress', 'rivals', 'boxing league', 'jujutsu shenanigans',
  'strongest battlegrounds', 'bloxburg', 'sonaria', 'dragon adventures', 'shindo life',
  'star tower defense', 'toilet tower defense', 'pls donate', 'dungeon quest', 'slap battles',
  'survive the killer', 'ninja legends', 'muscle legends', 'legends of speed', 'anime fighters',
  'anime dimensions', 'pet catchers', 'mining simulator', 'fishing simulator', 'zombie rush',
  'naval warfare', 'mic up', 'ragdoll engine', 'super league', 'blade quest',
  'fruit battlegrounds', 'haze piece', 'rock fruit', 'one fruit', 'grand kaizen'
]);

const MODOS_ROBLOX = [
  'simulator', 'tycoon', 'legends', 'rng', 'rivals',
  'battlegrounds', 'tower defense', 'obby', 'rp', 'quest',
  'wars', 'clash', 'chronicles', 'odyssey', 'unleashed',
  'reborn', 'origins', 'x', 'ii', 'iii'
];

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
  const jogo = String(jogoBruto || '').trim();
  if (jogo.length < 2 || jogo.length > 60) return false;
  if (/^\d+$/.test(jogo) || soNumeroOuSimbolo(jogo)) return false;
  if (contemAtaqueOuProibido(jogo) || contemPalavraProibida(jogo)) return false;
  if (!/^[a-zA-ZÀ-ÿ0-9\s'!:.-]+$/.test(jogo)) return false;

  const norm = normalizarTexto(jogo).replace(/\s+/g, ' ');
  if (JOGOS_BASE_ROBLOX.has(norm)) return true;

  for (const base of JOGOS_BASE_ROBLOX) {
    if (norm.startsWith(base + ' ')) return true;
  }

  const palavras = norm.split(' ').filter((p) => /^[a-z0-9]{2,}$/.test(p));
  const temModo = MODOS_ROBLOX.some((modo) => norm.includes(modo));
  return palavras.length >= 2 || (palavras.length >= 1 && temModo);
}

function scriptLuauValido(codigoBruto) {
  const codigo = String(codigoBruto || '').trim();
  if (codigo.length < 10 || codigo.length > 50000) return false;
  if (soNumeroOuSimbolo(codigo)) return false;
  if (contemAtaqueOuProibido(codigo) || contemPalavraProibida(codigo)) return false;

  let matches = 0;
  for (const regex of PADROES_SCRIPT_LUAU) {
    if (regex.test(codigo)) matches++;
  }
  return matches >= 1;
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

  const jogo = String(dados?.game || '').trim();
  const codigo = String(dados?.code || '').trim();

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

module.exports = {
  validarEnvioScript,
  limparItensProibidos,
  jogoRobloxValido,
  scriptLuauValido
};
