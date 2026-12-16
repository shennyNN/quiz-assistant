/* Quiz Assistant: structured factual lookup, no API key. */
(() => {
  const WD='https://www.wikidata.org/w/api.php';
  const WP='https://ru.wikipedia.org/w/api.php';
  const clean=s=>String(s||'').trim().replace(/^[\s«"'„]+|[\s»"'“?.!]+$/g,'').trim();
  const norm=s=>clean(s).toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const plans=[
    [/^(?:какая\s+|какой\s+|как называется\s+)?столиц[ауы]\s+(?:государства\s+|страны\s+)?(.+)$/iu,'P36','Столица','entity'],
    [/^какой город является столицей\s+(.+)$/iu,'P36','Столица','entity'],
    [/^кто\s+(?:снял|режисс[её]р)\s+(?:фильм[а]?\s+)?(.+)$/iu,'P57','Режиссёр','entity'],
    [/^кто\s+(?:нарисовал|написал картину|создал картину|автор картины)\s+(.+)$/iu,'P170','Создатель','entity'],
    [/^кто\s+(?:написал|является автором|автор)\s+(?:(?:роман[а]?|повесть|повести|книг[ауи]|рассказ|произведение|стихотворение|пьесу|поэму)\s+)?(.+)$/iu,'P50','Автор','entity'],
    [/^(?:в каком году|когда)\s+родил(?:ся|ась|ись)\s+(.+)$/iu,'P569','Дата рождения','date'],
    [/^(?:в каком году|когда)\s+умер(?:ла|ли)?\s+(.+)$/iu,'P570','Дата смерти','date'],
    [/^(?:в каком году|когда)\s+(?:основан[ао]?|появил(?:ся|ась)|создан[ао]?)\s+(.+)$/iu,'P571','Основание','date'],
    [/^(?:в каком году|когда)\s+(?:вышел|вышла|вышло|опубликован[ао]?)\s+(?:(?:фильм|книга|роман|альбом)\s+)?(.+)$/iu,'P577','Дата публикации','date'],
    [/^в какой стране (?:находится|расположен[ао]?)\s+(.+)$/iu,'P17','Страна','entity'],
    [/^кто\s+(?:основал|основатель)\s+(?:компани[юи]\s+)?(.+)$/iu,'P112','Основатель','entity'],
    [/^(?:какая|какая официальная|какая государственная)\s+валюта\s+(?:в\s+)?(.+)$/iu,'P38','Валюта','entity'],
    [/^кто\s+(?:исполняет|по[её]т)\s+(?:песню\s+)?(.+)$/iu,'P175','Исполнитель','entity'],
    [/^какая\s+самая\s+большая\s+планета(?:\s+(?:в\s+солнечной\s+системе|солнечной\s+системы))?$/iu,null,'Планета','fixed','Юпитер','Q319'],
    [/^какая\s+самая\s+маленькая\s+планета(?:\s+(?:в\s+солнечной\s+системе|солнечной\s+системы))?$/iu,null,'Планета','fixed','Меркурий','Q308']
  ];
  function parse(q){
    const original=clean(q).replace(/^вопрос\s+\d+\s*[:.]?\s*/iu,'');
    for(const [re,property,label,type,fixed,id] of plans){
      const m=original.match(re);
      if(m){
        let subject=clean(m[1]||fixed),releaseYear=null;
        if(property==='P57'){
          const match=subject.match(/\s*[(,]?\s*((?:18|19|20)\d{2})\s*(?:года|год|г\.?)?\s*\)?$/iu);
          if(match){releaseYear=match[1];subject=clean(subject.slice(0,match.index));}
        }
        const novel=property==='P50'&&/роман[а]?\s+/iu.test(original);
        return {subject,property,label,type,novel,year:/^в каком году/iu.test(original),fixed,id,releaseYear};
      }
    }
    return null;
  }
  function variants(subject){
    const s=clean(subject), out=[s];
    // Try common Russian genitive endings; exact match is still required below.
    const add=v=>{if(v&&!out.includes(v))out.push(v);};
    if(/ии$/iu.test(s)){add(s.replace(/ии$/iu,'ия'));add(s.replace(/ии$/iu,'ий'));}
    if(/ии$/iu.test(s)===false&&/ы$/iu.test(s))add(s.replace(/ы$/iu,'а'));
    if(/и$/iu.test(s))add(s.replace(/и$/iu,'ь'));
    if(/е$/iu.test(s)){add(s.replace(/е$/iu,'а'));add(s.replace(/е$/iu,'я'));}
    if(/а$/iu.test(s)){add(s.replace(/а$/iu,''));add(s.replace(/а$/iu,'о'));}
    if(/у$/iu.test(s))add(s.replace(/у$/iu,'а'));
    if(/ю$/iu.test(s))add(s.replace(/ю$/iu,'я'));
    return out.slice(0,4);
  }
  async function api(endpoint,params,signal){
    const url=new URL(endpoint);url.search=new URLSearchParams({...params,format:'json',origin:'*'});
    const response=await fetch(url,{signal,credentials:'omit'});
    if(!response.ok)throw Error('HTTP '+response.status);
    const data=await response.json();if(data.error)throw Error(data.error.code||'API error');
    return data;
  }
  function exactCandidates(results,terms){
    const expected=new Set(terms.map(norm));
    return results.filter(r=>/^Q\d+$/.test(r.id)&&[r.label,r.match?.text,...(r.aliases||[])].some(a=>expected.has(norm(a))));
  }
  function values(claims,current=false){
    const valid=(claims||[]).filter(c=>c.rank!=='deprecated'&&c.mainsnak?.snaktype==='value'&&c.mainsnak.datavalue&&(!current||!c.qualifiers?.P582?.length));
    const preferred=valid.filter(c=>c.rank==='preferred');
    return (preferred.length?preferred:valid).map(c=>c.mainsnak.datavalue.value);
  }
  function dateValue(v,yearOnly){
    if(!v||v.precision<9)return '';
    const m=/^([+-])(\d+)-(\d\d)-(\d\d)T/.exec(v.time||'');if(!m)return '';
    const year=String(Number(m[2]));
    if(m[1]==='-')return year+' до н. э.';
    if(yearOnly||v.precision===9)return year;
    const months=['','января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    if(v.precision===10)return (months[Number(m[3])]||'')+' '+year;
    return Number(m[4])+' '+(months[Number(m[3])]||'')+' '+year;
  }
  async function canonicalIds(terms,signal){
    const data=await api(WP,{action:'query',titles:terms.join('|'),redirects:'1',prop:'pageprops',ppprop:'wikibase_item|disambiguation',formatversion:'2'},signal);
    const pages=data.query?.pages||[];
    return [...new Set(pages.filter(p=>!p.missing&&p.pageprops&&!Object.hasOwn(p.pageprops,'disambiguation')&&/^Q\d+$/.test(p.pageprops.wikibase_item||'')).map(p=>p.pageprops.wikibase_item))];
  }
  async function filmIds(subject,signal){
    const data=await api(WP,{action:'query',generator:'search',gsrsearch:'"'+subject.replace(/"/g,'')+'" фильм',gsrnamespace:'0',gsrlimit:'10',prop:'pageprops',ppprop:'wikibase_item|disambiguation',formatversion:'2'},signal);
    return (data.query?.pages||[]).filter(p=>{
      if(!p.pageprops||Object.hasOwn(p.pageprops,'disambiguation'))return false;
      const base=norm(p.title.replace(/\s*\(.*\)$/u,''));
      return base===norm(subject)&&/^Q\d+$/.test(p.pageprops.wikibase_item||'');
    }).map(p=>p.pageprops.wikibase_item);
  }
  async function getPossible(ids,plan,signal){
    if(!ids.length)return [];
    const data=await api(WD,{action:'wbgetentities',ids:[...new Set(ids)].slice(0,16).join('|'),props:'claims|labels|descriptions',languages:'ru|en'},signal);
    const current=['P36','P17','P38'].includes(plan.property);
    return [...new Set(ids)].slice(0,16).map(id=>{
      const entity=data.entities?.[id];
      const years=values(entity?.claims?.P577).map(v=>dateValue(v,true)).filter(Boolean);
      return {id,entity,years,vals:values(entity?.claims?.[plan.property],current)};
    }).filter(x=>x.vals.length&&(!plan.releaseYear||x.years.includes(plan.releaseYear)));
  }
  async function structured(plan,signal){
    if(!plan)return [];
    if(plan.type==='fixed')return [{title:plan.fixed,extract:'Справочный факт о планетах Солнечной системы.',url:'https://ru.wikipedia.org/wiki/'+encodeURIComponent(plan.fixed+(plan.fixed==='Меркурий'?'_(планета)':'')),source:'Справочный факт · Википедия',kind:'fact'}];
    const terms=variants(plan.subject);
    const current=['P36','P17','P38'].includes(plan.property);
    let possible=[];
    // Exact article and redirects identify the ordinary current country or city.
    if(current||plan.novel){
      try{possible=await getPossible(await canonicalIds(terms,signal),plan,signal);}catch(e){if(signal.aborted)throw e;}
      if(plan.novel)possible=possible.filter(x=>/роман/iu.test(x.entity?.descriptions?.ru?.value||'')||values(x.entity?.claims?.P31).some(v=>v?.id==='Q8261'));
    }
    if(!possible.length){
      const searchTerm=async term=>{
        const data=await api(WD,{action:'wbsearchentities',search:term,language:'ru',uselang:'ru',type:'item',limit:'10'},signal);
        return exactCandidates(data.search||[],terms);
      };
      let matches=await searchTerm(terms[0]);
      // Only after the original spelling fails, try the few grammatical variants together.
      if(!matches.length&&terms.length>1){
        const alternatives=await Promise.allSettled(terms.slice(1).map(searchTerm));
        if(signal.aborted)throw new DOMException('Aborted','AbortError');
        matches=alternatives.filter(x=>x.status==='fulfilled').flatMap(x=>x.value);
      }
      let ids=matches.map(m=>m.id);
      possible=await getPossible(ids,plan,signal);
      if(plan.property==='P57'&&!possible.length){
        try{possible=await getPossible(await filmIds(plan.subject,signal),plan,signal);}catch(e){if(signal.aborted)throw e;}
      }
      if(plan.novel){
        const novels=possible.filter(x=>/роман/iu.test(x.entity?.descriptions?.ru?.value||'')||values(x.entity?.claims?.P31).some(v=>v?.id==='Q8261'));
        if(novels.length)possible=novels;
      }
    }
    if(!possible.length)return [];
    const answerIds=[...new Set(possible.flatMap(x=>x.vals.map(v=>v?.id).filter(v=>/^Q\d+$/.test(v||''))))];
    const allLabels=plan.type==='date'||!answerIds.length?{}:(await api(WD,{action:'wbgetentities',ids:answerIds.slice(0,50).join('|'),props:'labels',languages:'ru|en'},signal)).entities||{};
    const results=[];
    for(const item of possible){
      let answers;
      if(plan.type==='date')answers=item.vals.map(v=>dateValue(v,plan.year)).filter(Boolean);
      else{
        const ids=[...new Set(item.vals.map(v=>v?.id).filter(v=>/^Q\d+$/.test(v||'')))];
        if(!ids.length||ids.length>5)continue;
        answers=ids.map(id=>allLabels[id]?.labels?.ru?.value||allLabels[id]?.labels?.en?.value).filter(Boolean);
        if(answers.length!==ids.length)continue;
      }
      answers=[...new Set(answers)];
      if(!answers.length||answers.length>5)continue;
      const subject=item.entity?.labels?.ru?.value||item.entity?.labels?.en?.value||plan.subject;
      const description=item.entity?.descriptions?.ru?.value||item.entity?.descriptions?.en?.value||'';
      const details=plan.property==='P57'&&item.years.length?item.years.slice(0,3).join(', ')+' г.':description;
      results.push({voice:(details?details+': ':'')+answers.join('; '),title:answers.join('; '),extract:plan.label+' — '+subject+(details?' ('+details+')':'')+'.',url:'https://www.wikidata.org/wiki/'+item.id+'#'+plan.property,source:'Wikidata',kind:possible.length===1&&answers.length===1?'fact':'ambiguous'});
    }
    // Multiple historical or same-named objects with the same fact are harmless.
    if(results.length>1&&results.every(r=>norm(r.title)===norm(results[0].title))){results[0].kind='fact';return [results[0]];}
    return results.slice(0,6);
  }
  function keywords(q){
    return clean(q).replace(/^(?:в каком году|в какой стране|как называется|кто|что|какая|какой|какое|какие|сколько|где|когда)\s+/iu,'').replace(/\b(?:пожалуйста)\b/giu,'').trim()||q;
  }
  async function wiki(query,plan,signal){
    const term=plan?.subject||keywords(query);
    const data=await api(WP,{action:'query',generator:'search',gsrsearch:term,gsrnamespace:'0',gsrlimit:'4',prop:'extracts',exintro:'1',explaintext:'1',exsentences:'3',formatversion:'2'},signal);
    const pages=(data.query?.pages||[]).filter(p=>p.pageid&&p.extract?.trim()).sort((a,b)=>(a.index??999)-(b.index??999));
    return pages.map(p=>({title:p.title,extract:p.extract,url:'https://ru.wikipedia.org/?curid='+p.pageid,source:'Википедия · возможный источник',kind:'article'}));
  }
  const recent=new Map();
  async function lookup(query,signal){
    const key=norm(query);
    const cached=recent.get(key);
    if(cached&&Date.now()-cached.at<300000)return cached.items;
    const plan=parse(query);
    let items=[];
    try{items=await structured(plan,signal);}catch(e){if(signal.aborted)throw e;}
    if(!items.length)items=await wiki(query,plan,signal);
    if(items.length){recent.set(key,{at:Date.now(),items});if(recent.size>30)recent.delete(recent.keys().next().value);}
    return items;
  }
  // Also export for deterministic unit tests under Node.
  const engine={parse,variants,dateValue,lookup,exactCandidates,keywords};
  if(typeof module!=='undefined'&&module.exports)module.exports=engine;
  else window.QuizFacts=engine;
})();
