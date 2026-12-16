(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = {listen:$('listen'), consent:$('consent'), micState:$('micState'), micLabel:$('micLabel'), micStatus:$('micStatus'), question:$('question'), interim:$('interim'), search:$('search'), autoSearch:$('autoSearch'), autoSpeak:$('autoSpeak'), searchStatus:$('searchStatus'), results:$('results'), speak:$('speak'), history:$('history')};
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let enabled = false, recognition = null, restartTimer = null, searchTimer = null;
  let phraseOpen=false;
  let errors = 0, speaking = false, voiceToken = 0, currentResults = [], searchController = null, requestId = 0, lastQuery = '', history = [];
  const text = (element, value) => {element.textContent = value;};
  const voiceSupported = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  function showMic(active, message) {
    el.micState.dataset.active = String(active);
    text(el.micLabel, active ? 'Слушаю' : enabled ? 'Ожидание' : 'Выключен');
    if (message) text(el.micStatus, message);
    el.listen.textContent = enabled ? 'Остановить распознавание' : 'Начать распознавание';
    el.listen.classList.toggle('stop', enabled);
  }
  function stopMic(message = 'Микрофон выключен.') {
    enabled = false; phraseOpen=false; clearTimeout(restartTimer); clearTimeout(searchTimer);
    const old = recognition; recognition = null;
    if (old) {try {old.abort();} catch {}}
    text(el.interim, ''); showMic(false,message);
  }
  function restart(delay = 450) {
    clearTimeout(restartTimer);
    if (enabled && !speaking && !document.hidden) restartTimer = setTimeout(startSession, delay);
  }
  function startSession() {
    if (!enabled || recognition || speaking || document.hidden) return;
    let r;
    try {
      r = new SpeechRecognition();
      r.lang='ru-RU'; r.continuous=true; r.interimResults=true; r.maxAlternatives=1;
      recognition=r;
      r.onstart=()=>{if(recognition===r) showMic(true,'Распознавание активно. Для выключения нажми «Остановить».');};
      r.onresult = event => {
        if (recognition!==r || !enabled) return;
        let final='', interim='';
        for(let i=event.resultIndex;i<event.results.length;i++){
          const item=event.results[i];
          if(item.isFinal) final += item[0].transcript+' ';
          else interim += item[0].transcript+' ';
        }
        text(el.interim,interim.trim());
        if(interim.trim())clearTimeout(searchTimer);
        if(final.trim()){
          errors=0;
          if(!phraseOpen){requestId++;searchController?.abort();searchController=null;lastQuery='';el.question.value='';}
          el.question.value=(el.question.value.trim()+' '+final.trim()).trim();
          phraseOpen=true;
        }
        if(phraseOpen&&!interim.trim()){
          clearTimeout(searchTimer);
          searchTimer=setTimeout(()=>{
            phraseOpen=false;
            if(enabled&&el.autoSearch.checked)runSearch(el.question.value);
          },Number($('pause').value)||2000);
        }
      };
      r.onerror=event=>{
        if(recognition!==r) return;
        const err=event.error;
        text(el.interim,'');
        if(['not-allowed','service-not-allowed','audio-capture','language-not-supported'].includes(err)){
          stopMic('Не удалось получить доступ к распознаванию: '+err+'. Проверь разрешения и браузер.'); return;
        }
        if(err==='aborted') return;
        if(err!=='no-speech' && ++errors>=3){stopMic('Распознавание несколько раз завершилось с ошибкой. Проверь интернет и включи микрофон снова.');return;}
        showMic(false,err==='no-speech'?'Речь не обнаружена. Возобновляю прослушивание…':'Ошибка распознавания. Повторная попытка…');
      };
      r.onend=()=>{if(recognition!==r)return;recognition=null;text(el.interim,'');if(phraseOpen){clearTimeout(searchTimer);searchTimer=setTimeout(()=>{phraseOpen=false;if(enabled&&el.autoSearch.checked)runSearch(el.question.value);},Number($('pause').value)||2000);}showMic(false,'Возобновляю прослушивание…');restart(errors?1600:450);};
      showMic(false,'Подключаю микрофон…'); r.start();
    }catch{recognition=null;if(++errors>=3)stopMic('Не удалось запустить микрофон. Нажми «Начать распознавание» для новой попытки.');else restart(1600);}
  }
  el.listen.addEventListener('click',()=>{
    if(enabled){stopMic();return;}
    if(!el.consent.checked){showMic(false,'Подтверди согласие участников перед включением микрофона.');return;}
    errors=0;enabled=true;showMic(false,'Подключаю микрофон…');startSession();
  });
  el.consent.addEventListener('change',()=>{if(!el.consent.checked)stopMic();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopMic('Микрофон выключен при уходе со страницы.');stopSpeaking();}});
  window.addEventListener('pagehide',()=>{stopMic();stopSpeaking();});
  if(!SpeechRecognition){el.listen.disabled=true;showMic(false,'Этот браузер не поддерживает распознавание речи. Используй Chrome или вводи вопрос вручную.');}
  function stopSpeaking(){
    voiceToken++;speaking=false;
    if(voiceSupported) window.speechSynthesis.cancel();
    if(enabled){showMic(false,'Возобновляю прослушивание…');restart();}
  }
  function say(value){
    if(!voiceSupported || !value) return;
    stopSpeaking(); const token=++voiceToken; speaking=true;clearTimeout(restartTimer);
    if(recognition){const old=recognition;recognition=null;try{old.abort();}catch{}}
    if(enabled)showMic(false,'Пауза распознавания на время озвучивания.');
    const u=new SpeechSynthesisUtterance(value);u.lang='ru-RU';u.rate=Number($('rate').value)||1.05;
    const finish=()=>{if(token!==voiceToken)return;speaking=false;if(enabled){showMic(false,'Возобновляю прослушивание…');restart();}};
    u.onend=finish;u.onerror=finish;
    try{window.speechSynthesis.speak(u);}catch{finish();}
  }
  $('stopVoice').addEventListener('click',stopSpeaking);
  $('testVoice').addEventListener('click',()=>say('Проверка звука. Quiz Assistant.'));
  function spokenResults(items){
    if(!items.length||items[0].kind==='article')return 'Точный ответ не найден. Проверь источники на экране.';
    if(items[0].kind==='fact')return items[0].title;
    return 'Есть несколько вариантов. '+items.slice(0,3).map(item=>item.voice||item.extract+' '+item.title).join('. ')+(items.length>3?'. Остальные варианты на экране.':'');
  }
  el.speak.addEventListener('click',()=>{if(currentResults.length)say(spokenResults(currentResults));});
  if(!voiceSupported){el.autoSpeak.disabled=true;$('testVoice').disabled=true;$('stopVoice').disabled=true;}
  function shorten(value,max=390){const s=(value||'').trim().replace(/\s+/g,' ');if(s.length<=max)return s;const cut=s.lastIndexOf(' ',max);return s.slice(0,cut>max/2?cut:max)+'…';}
  function renderResults(items){
    el.results.replaceChildren();currentResults=items;el.speak.disabled=!voiceSupported||!items.length;
    items.forEach(item=>{
      const card=document.createElement('article');card.className='result '+item.kind;
      const title=document.createElement('h3');text(title,item.title);
      const paragraph=document.createElement('p');text(paragraph,shorten(item.extract));
      const source=document.createElement('p');source.className='source';text(source,item.source);
      const link=document.createElement('a');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';text(link,'Проверить источник ↗');
      card.append(title,paragraph,source,link);el.results.append(card);
    });
  }
  function renderHistory(){
    el.history.replaceChildren();
    if(!history.length){const p=document.createElement('p');p.className='small';text(p,'Здесь появятся поисковые запросы.');el.history.append(p);}
    history.forEach(h=>{
      const row=document.createElement('div');row.className='history-item';
      const p=document.createElement('p');text(p,h.result);
      const b=document.createElement('button');b.className='text-btn';text(b,h.query);b.addEventListener('click',()=>{el.question.value=h.query;runSearch(h.query,true);});row.append(b,p);el.history.append(row);
    });
  }
  async function runSearch(raw,force=false){
    const query=raw.trim().slice(0,400);
    if(!query){text(el.searchStatus,'Сначала введи или произнеси вопрос.');return;}
    if(!force && query===lastQuery)return;
    lastQuery=query;clearTimeout(searchTimer);phraseOpen=false;
    if(searchController)searchController.abort();
    const id=++requestId;
    const started=Date.now();
    const controller=new AbortController();searchController=controller;
    const timer=setTimeout(()=>controller.abort(),20000);
    text(el.searchStatus,'Ищу: '+query);renderResults([]);
    try{
      const items=await window.QuizFacts.lookup(query,controller.signal);
      if(id!==requestId)return;
      renderResults(items);
      const elapsed=((Date.now()-started)/1000).toFixed(1).replace('.',',');
      text(el.searchStatus,(items[0]?.kind==='fact'?'Найден краткий факт. Проверь источник.':items[0]?.kind==='ambiguous'?'Есть несколько вариантов. Проверь названия и год или уточни вопрос.':items.length?'Точный ответ не найден. Ниже возможные источники.':'Ничего подходящего не найдено. Попробуй короткие ключевые слова.')+' Поиск: '+elapsed+' с.');
      history.unshift({query,result:items[0]?.title||'Нет результатов'});history=history.slice(0,30);renderHistory();
      if(el.autoSpeak.checked&&!document.hidden) say(spokenResults(items));
    }catch(err){
      if(id!==requestId)return;
      lastQuery='';text(el.searchStatus,err.name==='AbortError'?'Время поиска истекло. Попробуй ещё раз.':'Не удалось выполнить поиск. Проверь интернет и повтори запрос.');
    }finally{clearTimeout(timer);if(id===requestId)searchController=null;}
  }
  el.search.addEventListener('click',()=>runSearch(el.question.value,true));
  el.question.addEventListener('input',()=>{clearTimeout(searchTimer);phraseOpen=false;});
  $('clear').addEventListener('click',()=>{
    clearTimeout(searchTimer);phraseOpen=false;requestId++;searchController?.abort();searchController=null;lastQuery='';el.question.value='';text(el.interim,'');renderResults([]);text(el.searchStatus,'Пока нет результатов.');stopSpeaking();
  });
  $('clearHistory').addEventListener('click',()=>{history=[];renderHistory();});
  if('serviceWorker' in navigator&&location.protocol.startsWith('http')){
    navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).then(reg=>{reg.update().catch(()=>{});text($('updateStatus'),'Оболочка PWA');}).catch(()=>text($('updateStatus'),'Веб-режим'));
    let reloading=false;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloading)return;reloading=true;location.reload();});
  }
})();
