(() => {
  "use strict";

  const PENDING_KEY = "gloryYoutubeImportPending";
  const MAX_PENDING_AGE_MS = 10 * 60 * 1000;
  let applying = false;
  let observer = null;
  const isNewSongRoute = () => location.hash.includes("/admin/songs/new");

  function detectLanguage(title) {
    const value = (title || "").normalize("NFC");
    const words = value.toLowerCase().split(/[^\p{L}\p{M}]+/u).filter(Boolean);
    const has = (...terms) => terms.some(term => words.includes(term));
    if (/[\u0A80-\u0AFF]/.test(value)) return {language:"Gujarati",confidence:"high"};
    if (has("dangi","dangigeet")) return {language:"Dangi",confidence:"medium"};
    if (has("gamit","gamiti")) return {language:"Gamit",confidence:"medium"};
    if (has("mavchi","mavchigeet")) return {language:"Mavchi",confidence:"medium"};
    if (has("ahe","aahe","majha","maza","tujha","tuzha","mauli","abhang")) return {language:"Marathi",confidence:"medium"};
    if (has("hai","hain","mera","meri","tera","teri","yeshu","यीशु","धन्यवाद","स्तुति","प्रभु")) return {language:"Hindi",confidence:"medium"};
    return {language:null,confidence:"low"};
  }

  function setNativeValue(element,value) {
    const proto = element instanceof HTMLSelectElement ? HTMLSelectElement.prototype :
      element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto,"value")?.set;
    if (setter) setter.call(element,value); else element.value=value;
    element.dispatchEvent(new Event("input",{bubbles:true}));
    element.dispatchEvent(new Event("change",{bubbles:true}));
  }

  function findSongTitleInput() {
    for (const label of document.querySelectorAll("label")) {
      if (/song\s*title/i.test(label.textContent || "")) {
        const input=label.control||label.querySelector("input,textarea");
        if(input) return input;
      }
    }
    return [...document.querySelectorAll("input,textarea")].find(input =>
      /song title/i.test((input.getAttribute("aria-label")||"")+" "+(input.placeholder||""))) || null;
  }

  function findYoutubeInput() {
    const direct=document.querySelector('input[type="url"],input[placeholder*="youtube.com"],input[placeholder*="youtu.be"],input[aria-label*="YouTube" i],input[aria-label*="video link" i]');
    if(direct) return direct;
    for(const label of document.querySelectorAll("label")){
      if(/youtube|video\s*link/i.test(label.textContent||"")){
        const input=label.control||label.querySelector("input");
        if(input) return input;
      }
    }
    return null;
  }

  function findYearInput() {
    for(const label of document.querySelectorAll("label")){
      const text=(label.childNodes.length?[...label.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join(" "):label.textContent).trim();
      if(/^year$/i.test(text)){const input=label.control||label.querySelector("input");if(input)return input;}
    }
    return [...document.querySelectorAll("input")].find(input =>
      /^year$/i.test((input.getAttribute("aria-label")||"").trim()) ||
      /^year$/i.test((input.getAttribute("name")||"").trim()) ||
      /^year$/i.test((input.placeholder||"").trim())) || null;
  }

  function findLanguageSelect() {
    for(const label of document.querySelectorAll("label")){
      if(/language/i.test(label.textContent||"")){const select=label.control||label.querySelector("select");if(select)return select;}
    }
    return document.querySelector('select[aria-label*="language" i]');
  }

  function matchingOption(select,language) {
    return [...select.options].find(option =>
      option.value.toLowerCase()===language.toLowerCase() ||
      option.textContent.trim().toLowerCase()===language.toLowerCase());
  }

  function showNotice(message,isError=false) {
    const notice=document.createElement("div");
    notice.textContent=message;
    Object.assign(notice.style,{position:"fixed",right:"20px",bottom:"20px",zIndex:"2147483647",maxWidth:"360px",padding:"12px 16px",borderRadius:"10px",background:isError?"#6b2929":"#153f35",color:"#effff8",font:"600 13px/1.45 system-ui",boxShadow:"0 8px 28px rgba(0,0,0,.25)"});
    document.body.append(notice);
    setTimeout(()=>notice.remove(),6000);
  }

  function applySelectedFields(pending,fields) {
    if(isNewSongRoute()) throw new Error("This is the New Song page. Open the song you want to edit, then choose Existing Song.");
    const targets = {};
    const missing = [];
    if(fields.includes("title")) {
      targets.title = findSongTitleInput();
      if(!targets.title) missing.push("Song title");
    }
    if(fields.includes("youtube")) {
      targets.youtube = findYoutubeInput();
      if(!targets.youtube) missing.push("YouTube link");
    }
    if(fields.includes("year")) {
      targets.year = findYearInput();
      if(!targets.year || !/^(19|20)\d{2}$/.test(String(pending.year||""))) missing.push("Year");
    }
    if(fields.includes("language")) {
      targets.language = findLanguageSelect();
      const detected = detectLanguage(pending.title);
      targets.languageOption = targets.language && detected.language ? matchingOption(targets.language,detected.language) : null;
      if(!targets.languageOption) missing.push("Language (could not detect a matching option)");
    }
    if(missing.length) throw new Error("Could not find/update: "+missing.join(", ")+". Nothing was changed.");

    if(targets.title) setNativeValue(targets.title,pending.title);
    if(targets.youtube) setNativeValue(targets.youtube,pending.url);
    if(targets.year) setNativeValue(targets.year,String(pending.year));
    if(targets.languageOption) setNativeValue(targets.language,targets.languageOption.value);
    showNotice("Selected fields updated in the existing song form. Review before saving.");
  }

  async function applyPendingImport() {
    if(applying||!isNewSongRoute())return;
    applying=true;
    try{
      const stored=await chrome.storage.local.get(PENDING_KEY);
      const pending=stored[PENDING_KEY];
      if(!pending||pending.source!=="glory-youtube-importer"||!pending.url||!pending.title)return;
      if(!pending.createdAt||Date.now()-pending.createdAt>MAX_PENDING_AGE_MS){
        await chrome.storage.local.remove(PENDING_KEY);
        showNotice("This YouTube import expired. Return to YouTube and try again.",true);
        return;
      }
      const titleInput=findSongTitleInput(),youtubeInput=findYoutubeInput();
      const languageSelect=findLanguageSelect(),yearInput=findYearInput();
      if(!titleInput||!youtubeInput)return;
      setNativeValue(titleInput,pending.title);
      setNativeValue(youtubeInput,pending.url);
      if(yearInput&&/^(19|20)\d{2}$/.test(String(pending.year||"")))setNativeValue(yearInput,String(pending.year));
      const detected=detectLanguage(pending.title);
      let languageFilled=false;
      if(languageSelect&&detected.language&&detected.confidence!=="low"){
        const option=matchingOption(languageSelect,detected.language);
        if(option&&!languageSelect.value){setNativeValue(languageSelect,option.value);languageFilled=true;}
      }
      await chrome.storage.local.remove(PENDING_KEY);
      showNotice("YouTube details added to the new-song form. "+(languageFilled?"Suggested language: "+detected.language+". ":"Check the language manually. ")+"Review everything before saving.");
    }finally{applying=false;}
  }

  chrome.runtime.onMessage.addListener((message,_sender,sendResponse)=>{
    if(message?.type==="GLORY_CONFIRM_NEW_SONG_NAVIGATION"){
      const confirmed=window.confirm("Reuse this Glory tab for a new song? You may lose unsaved changes on the current page.");
      sendResponse({confirmed});
      return false;
    }
    if(message?.type==="GLORY_APPLY_EXISTING_SONG_IMPORT"){
      try{
        const fields=Array.isArray(message.fields)?message.fields:[];
        if(!message.video?.title||!message.video?.url)throw new Error("YouTube video details are incomplete.");
        applySelectedFields(message.video,fields);
        sendResponse({ok:true});
      }catch(error){sendResponse({ok:false,error:error?.message||"Could not update the existing song."});}
      return false;
    }
    return false;
  });

  function start(){
    if(observer)observer.disconnect();
    observer=new MutationObserver(()=>applyPendingImport().catch(()=>{}));
    observer.observe(document.documentElement,{childList:true,subtree:true});
    applyPendingImport().catch(()=>{});
  }
  window.addEventListener("hashchange",start);
  chrome.storage.onChanged.addListener((changes,area)=>{
    if(area==="local"&&changes[PENDING_KEY])applyPendingImport().catch(()=>{});
  });
  start();
})();
