const express = require('express');
const mongoose = require('mongoose');
const path = require('path');

let protecao;
try {
  protecao = require('./protecaoScriptHub');
} catch (err) {
  console.error('Erro ao carregar ./protecaoScriptHub.js:', err);
  process.exit(1);
}

const { validarEnvioScript, limparItensProibidos } = protecao;

const app = express();
const PORT = process.env.PORT || 3000;
const MONGO_URI =
  process.env.MONGO_URI ||
  'mongodb+srv://Joel:wD0NqruXlKR6dxla@cluster0.xfofrw4.mongodb.net/scripthub?retryWrites=true&w=majority';

app.use(express.json({ limit: '200kb' }));
app.use(express.static(path.join(__dirname, 'public')));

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
      title: item.title || item.game,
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

    const tituloBruto = String(req.body?.title || '').trim();
    const tituloFinal = tituloBruto || validacao.dadosLimpos.game;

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
    res.status(500).json({ error: 'Erro ao limpar itens proibidos' });
  }
});

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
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
