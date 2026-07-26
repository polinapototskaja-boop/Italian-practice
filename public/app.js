const chatEl = document.getElementById('chat');
const inputEl = document.getElementById('input');
const sendBtn = document.getElementById('send');
const micBtn = document.getElementById('mic');
const statusEl = document.getElementById('status');
const topicEl = document.getElementById('topic');
const levelEl = document.getElementById('level');
const autoplayEl = document.getElementById('autoplay');
const restartBtn = document.getElementById('restart');

let history = []; // {role, content}
let italianVoice = null;

const WELCOME = {
  free: 'Ciao! Sono qui per aiutarti a praticare l\'italiano. Di cosa vuoi parlare oggi?',
  viaggi: 'Ciao! Parliamo di viaggi: qual è stato il tuo ultimo viaggio?',
  cibo: 'Ciao! Parliamo di cibo: qual è il tuo piatto italiano preferito?',
  lavoro: 'Ciao! Parliamo del lavoro: di cosa ti occupi?',
  famiglia: 'Ciao! Parliamo della tua famiglia: quante persone ci sono?',
  hobby: 'Ciao! Parliamo dei tuoi hobby: cosa ti piace fare nel tempo libero?',
  cultura: 'Ciao! Parliamo di cultura: hai visto qualche bel film ultimamente?'
};

function loadVoices() {
  const voices = speechSynthesis.getVoices();
  italianVoice = voices.find(v => v.lang === 'it-IT') || voices.find(v => v.lang.startsWith('it')) || null;
}
speechSynthesis.onvoiceschanged = loadVoices;
loadVoices();

function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'it-IT';
  if (italianVoice) utter.voice = italianVoice;
  utter.rate = 0.95;
  speechSynthesis.speak(utter);
}

function addSystemNote(text) {
  const div = document.createElement('div');
  div.className = 'msg system';
  div.textContent = text;
  chatEl.appendChild(div);
  scrollToBottom();
}

function addUserBubble(text) {
  const div = document.createElement('div');
  div.className = 'msg user';
  div.textContent = text;
  chatEl.appendChild(div);
  scrollToBottom();
}

function addCorrectionCard(data) {
  if (!data.has_errors || !data.errors || data.errors.length === 0) {
    const div = document.createElement('div');
    div.className = 'ok-card';
    div.textContent = '✅ Nessun errore, bravo!';
    chatEl.appendChild(div);
    scrollToBottom();
    return;
  }
  const card = document.createElement('div');
  card.className = 'correction-card';

  const title = document.createElement('div');
  title.className = 'cc-title';
  title.textContent = '✏️ Correzione';
  card.appendChild(title);

  const corrected = document.createElement('div');
  corrected.className = 'cc-corrected';
  corrected.innerHTML = `<b>${escapeHtml(data.corrected_text)}</b>`;
  card.appendChild(corrected);

  data.errors.forEach(err => {
    const item = document.createElement('div');
    item.className = 'error-item';
    item.innerHTML = `<span class="orig">${escapeHtml(err.original)}</span> → <span class="corr">${escapeHtml(err.correction)}</span><span class="rule">${escapeHtml(err.rule_ru)}</span>`;
    card.appendChild(item);
  });

  chatEl.appendChild(card);
  scrollToBottom();
}

function addBotBubble(replyIt, replyRu) {
  const div = document.createElement('div');
  div.className = 'msg bot';

  const textEl = document.createElement('div');
  textEl.className = 'bot-text';
  textEl.textContent = replyIt;
  div.appendChild(textEl);

  const translation = document.createElement('div');
  translation.className = 'translation';
  translation.textContent = replyRu;
  div.appendChild(translation);

  const actions = document.createElement('div');
  actions.className = 'bot-actions';

  const playBtn = document.createElement('button');
  playBtn.textContent = '🔊 Ascolta';
  playBtn.onclick = () => speak(replyIt);
  actions.appendChild(playBtn);

  const translateBtn = document.createElement('button');
  translateBtn.textContent = '🌐 Traduci';
  translateBtn.onclick = () => {
    translation.classList.toggle('visible');
    translateBtn.textContent = translation.classList.contains('visible') ? '🌐 Nascondi traduzione' : '🌐 Traduci';
  };
  actions.appendChild(translateBtn);

  div.appendChild(actions);
  chatEl.appendChild(div);
  scrollToBottom();

  if (autoplayEl.checked) speak(replyIt);
}

function escapeHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

function scrollToBottom() {
  chatEl.scrollTop = chatEl.scrollHeight;
}

function setStatus(text) {
  statusEl.textContent = text;
}

function autoresize() {
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(inputEl.scrollHeight, 120) + 'px';
}
inputEl.addEventListener('input', autoresize);

async function sendMessage(text) {
  text = text.trim();
  if (!text) return;

  addUserBubble(text);
  inputEl.value = '';
  autoresize();
  setStatus('L\'insegnante sta scrivendo…');
  sendBtn.disabled = true;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: text,
        history,
        topic: topicEl.value,
        level: levelEl.value
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Errore server (${res.status})`);
    }

    const data = await res.json();

    addCorrectionCard(data);
    addBotBubble(data.reply_it, data.reply_translation_ru);

    history.push({ role: 'user', content: text });
    history.push({ role: 'assistant', content: data.reply_it });
  } catch (e) {
    addSystemNote('Errore: ' + e.message);
  } finally {
    setStatus('');
    sendBtn.disabled = false;
  }
}

sendBtn.addEventListener('click', () => sendMessage(inputEl.value));
inputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage(inputEl.value);
  }
});

restartBtn.addEventListener('click', () => {
  history = [];
  chatEl.innerHTML = '';
  addBotBubble(WELCOME[topicEl.value] || WELCOME.free, '');
  history.push({ role: 'assistant', content: WELCOME[topicEl.value] || WELCOME.free });
});

topicEl.addEventListener('change', () => restartBtn.click());

// --- Voice input (Web Speech API) ---
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let recording = false;

if (SpeechRecognition) {
  recognition = new SpeechRecognition();
  recognition.lang = 'it-IT';
  recognition.interimResults = true;
  recognition.continuous = false;

  recognition.onstart = () => {
    recording = true;
    micBtn.classList.add('recording');
    setStatus('Ascolto in italiano… parla pure.');
  };

  recognition.onresult = (event) => {
    let transcript = '';
    for (let i = 0; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    inputEl.value = transcript;
    autoresize();
  };

  recognition.onerror = (event) => {
    setStatus('Errore microfono: ' + event.error);
  };

  recognition.onend = () => {
    recording = false;
    micBtn.classList.remove('recording');
    setStatus('');
    if (inputEl.value.trim()) sendMessage(inputEl.value);
  };

  micBtn.addEventListener('click', () => {
    if (recording) {
      recognition.stop();
    } else {
      inputEl.value = '';
      recognition.start();
    }
  });
} else {
  micBtn.disabled = true;
  micBtn.title = 'Il riconoscimento vocale non è supportato in questo browser (prova Chrome)';
}

// --- Init ---
addBotBubble(WELCOME.free, '');
history.push({ role: 'assistant', content: WELCOME.free });
