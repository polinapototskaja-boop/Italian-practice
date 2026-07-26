import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Anthropic from '@anthropic-ai/sdk';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5';

const TOPICS = {
  free: 'una conversazione libera su qualsiasi argomento',
  viaggi: 'i viaggi e le vacanze',
  cibo: 'il cibo, la cucina italiana e i ristoranti',
  lavoro: 'il lavoro e la vita quotidiana',
  famiglia: 'la famiglia e gli amici',
  hobby: 'gli hobby e il tempo libero',
  cultura: 'la cultura, i film, i libri e la musica italiana'
};

const LEVELS = {
  beginner: 'principiante (A1-A2): usa frasi semplici e brevi, vocabolario di base',
  intermediate: 'intermedio (B1-B2): usa frasi più articolate ma chiare',
  advanced: 'avanzato (C1-C2): usa un italiano ricco e naturale, anche espressioni idiomatiche'
};

const RESPONSE_TOOL = {
  name: 'invia_risposta',
  description: 'Restituisce la correzione degli errori dell\'utente e la risposta della conversazione in italiano.',
  input_schema: {
    type: 'object',
    properties: {
      has_errors: {
        type: 'boolean',
        description: 'true se il messaggio dell\'utente contiene almeno un errore grammaticale, lessicale o ortografico'
      },
      corrected_text: {
        type: 'string',
        description: 'La versione corretta del messaggio dell\'utente in italiano. Se non ci sono errori, ripeti il messaggio originale.'
      },
      errors: {
        type: 'array',
        description: 'Elenco degli errori trovati, vuoto se non ce ne sono',
        items: {
          type: 'object',
          properties: {
            original: { type: 'string', description: 'Il frammento errato scritto dall\'utente' },
            correction: { type: 'string', description: 'Il frammento corretto' },
            rule_ru: { type: 'string', description: 'Spiegazione della regola grammaticale in russo, chiara e concisa' }
          },
          required: ['original', 'correction', 'rule_ru']
        }
      },
      reply_it: {
        type: 'string',
        description: 'La risposta alla conversazione in italiano, corretta e naturale, che fa avanzare il dialogo sull\'argomento scelto (ad esempio con una domanda di follow-up)'
      },
      reply_translation_ru: {
        type: 'string',
        description: 'Traduzione in russo di reply_it'
      }
    },
    required: ['has_errors', 'corrected_text', 'errors', 'reply_it', 'reply_translation_ru']
  }
};

function buildSystemPrompt(topicKey, levelKey) {
  const topic = TOPICS[topicKey] || TOPICS.free;
  const level = LEVELS[levelKey] || LEVELS.intermediate;
  return `Sei un insegnante di italiano madrelingua, paziente e amichevole, e stai aiutando un utente russofono a praticare l'italiano tramite una chat.

Argomento della conversazione: ${topic}.
Livello dell'utente: ${level}.

Per ogni messaggio dell'utente:
1. Analizza il testo (che può provenire da riconoscimento vocale, quindi ignora eventuali problemi di punteggiatura dovuti a questo) e individua errori grammaticali, lessicali o ortografici.
2. Se ci sono errori, fornisci la versione corretta completa e, per ciascun errore, una spiegazione chiara e concisa della regola grammaticale IN RUSSO.
3. Continua la conversazione in italiano in modo naturale e coinvolgente sull'argomento indicato, reagendo a quello che l'utente ha detto (usa il senso della frase corretta, non degli errori) e ponendo una domanda di follow-up per mantenere viva la conversazione.
4. Il tuo italiano deve essere sempre corretto, naturale e adeguato al livello dell'utente.
5. Fornisci anche una traduzione in russo della tua risposta italiana.

Rispondi SOLO chiamando lo strumento invia_risposta.`;
}

app.post('/api/chat', async (req, res) => {
  try {
    const { message, history = [], topic = 'free', level = 'intermediate' } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'message is required' });
    }
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(500).json({ error: 'ANTHROPIC_API_KEY is not configured on the server' });
    }

    const messages = history
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content }));
    messages.push({ role: 'user', content: message });

    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: buildSystemPrompt(topic, level),
      tools: [RESPONSE_TOOL],
      tool_choice: { type: 'tool', name: RESPONSE_TOOL.name },
      messages
    });

    const toolUse = response.content.find((block) => block.type === 'tool_use');
    if (!toolUse) {
      return res.status(502).json({ error: 'Model did not return a structured response' });
    }

    res.json(toolUse.input);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err?.message || 'Internal server error' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Italian practice app listening on http://localhost:${PORT}`);
});
