const express = require('express');
const mongoose = require('mongoose');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;
const MONGO_URI =
  process.env.MONGO_URI ||
  'mongodb+srv://Joel:wD0NqruXlKR6dxla@cluster0.xfofrw4.mongodb.net/scripthub?retryWrites=true&w=majority';

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const scriptSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    game: { type: String, required: true, trim: true },
    code: { type: String, required: true }
  },
  { timestamps: true }
);

const Script = mongoose.model('Script', scriptSchema);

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
      return res.status(400).json({ error: 'Preencha título, jogo e código' });
    }
    const created = await Script.create({ title, game, code });
    res.status(201).json(created);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao salvar script' });
  }
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('Conectado ao MongoDB Atlas');
    app.listen(PORT, () => console.log(`Servidor rodando na porta ${PORT}`));
  })
  .catch((err) => console.error('Erro ao conectar no MongoDB:', err));
