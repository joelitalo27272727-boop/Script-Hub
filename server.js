const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const MONGO_URI = process.env.MONGO_URI || 'mongodb+srv://adminscript:<SUA_SENHA_AQUI>@cluster0.mongodb.net/scripthub?retryWrites=true&w=majority';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

mongoose.connect(MONGO_URI)
  .then(() => console.log('Conectado ao MongoDB Atlas'))
  .catch((err) => console.error('Erro ao conectar no MongoDB:', err));

const ScriptSchema = new mongoose.Schema({
  title: { type: String, required: true },
  game: { type: String, required: true },
  code: { type: String, required: true },
  createdAt: { type: Date, default: Date.now }
});

const Script = mongoose.model('Script', ScriptSchema);

app.get('/api/scripts', async (req, res) => {
  try {
    const scripts = await Script.find().sort({ createdAt: -1 });
    res.json(scripts);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao buscar scripts' });
  }
});

app.post('/api/scripts', async (req, res) => {
  try {
    const { title, game, code } = req.body;
    if (!title || !game || !code) {
      return res.status(400).json({ error: 'Preencha title, game e code' });
    }
    const newScript = new Script({ title, game, code });
    await newScript.save();
    res.status(201).json(newScript);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao salvar script' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});
