(() => {
  const listenBtn = document.getElementById('listenBtn');
  const speakBtn = document.getElementById('speakBtn');
  const stopBtn = document.getElementById('stopBtn');
  const testBtn = document.getElementById('testBtn');
  const clearBtn = document.getElementById('clearBtn');
  const copyBtn = document.getElementById('copyBtn');
  const question = document.getElementById('question');
  const status = document.getElementById('status');

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let listening = false;

  function setStatus(message) { status.textContent = message; }

  if (!('speechSynthesis' in window)) {
    speakBtn.disabled = true;
    testBtn.disabled = true;
    setStatus('В этом браузере недоступна системная озвучка.');
  }

  if (!SpeechRecognition) {
    listenBtn.disabled = true;
    setStatus('Распознавание речи не поддерживается этим браузером. Открой приложение в актуальном Google Chrome на Android.');
  } else {
    recognition = new SpeechRecognition();
    recognition.lang = 'ru-RU';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      listening = true;
      listenBtn.textContent = '■ Остановить распознавание';
      setStatus('Слушаю… Говори рядом с телефоном.');
    };

    recognition.onresult = (event) => {
      let finalText = '';
      let interimText = '';
      for (let i = 0; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalText += transcript + ' ';
        else interimText += transcript;
      }
      if (finalText.trim()) {
        question.value = (question.value.trim() ? question.value.trim() + ' ' : '') + finalText.trim();
      }
      if (interimText) setStatus('Распознано предварительно: ' + interimText);
      else if (finalText.trim()) setStatus('Распознавание завершено. При необходимости исправь текст.');
    };

    recognition.onerror = (event) => {
      const messages = {
        'not-allowed': 'Нет доступа к микрофону. Разреши его для сайта в настройках браузера.',
        'no-speech': 'Речь не обнаружена. Попробуй ещё раз.',
        'network': 'Ошибка сетевого распознавания. Проверь подключение к Wi-Fi.',
        'audio-capture': 'Не удалось получить звук с микрофона.',
        'aborted': 'Распознавание остановлено.'
      };
      setStatus(messages[event.error] || ('Ошибка распознавания: ' + event.error));
    };

    recognition.onend = () => {
      listening = false;
      listenBtn.textContent = '🎙 Начать распознавание';
    };
  }

  listenBtn.addEventListener('click', () => {
    if (!recognition) return;
    if (listening) {
      recognition.stop();
      setStatus('Останавливаю распознавание…');
    } else {
      try {
        recognition.start();
      } catch (e) {
        setStatus('Не удалось запустить микрофон. Подожди немного и попробуй снова.');
      }
    }
  });

  speakBtn.addEventListener('click', () => {
    const text = question.value.trim();
    if (!text) { setStatus('Сначала распознай речь или введи текст вручную.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ru-RU';
    utterance.rate = 1.05;
    utterance.pitch = 1;
    utterance.onstart = () => setStatus('Озвучиваю текст…');
    utterance.onend = () => setStatus('Озвучивание завершено.');
    utterance.onerror = () => setStatus('Не удалось озвучить текст.');
    window.speechSynthesis.speak(utterance);
  });

  stopBtn.addEventListener('click', () => {
    window.speechSynthesis.cancel();
    if (listening && recognition) recognition.stop();
    setStatus('Воспроизведение остановлено.');
  });

  testBtn.addEventListener('click', () => {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance('Проверка звука. Quiz Assistant готов к работе.');
    utterance.lang = 'ru-RU';
    window.speechSynthesis.speak(utterance);
    setStatus('Проверка звука. Если ничего не слышно, проверь громкость и Bluetooth-подключение.');
  });

  clearBtn.addEventListener('click', () => {
    question.value = '';
    setStatus('Текст очищен.');
  });

  copyBtn.addEventListener('click', async () => {
    if (!question.value.trim()) { setStatus('Пока нечего копировать.'); return; }
    try {
      await navigator.clipboard.writeText(question.value);
      setStatus('Текст скопирован.');
    } catch {
      question.select();
      setStatus('Выделила текст. Скопируй его через меню телефона.');
    }
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
})();
