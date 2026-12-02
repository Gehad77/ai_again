import {setLanguage} from './i18n.js';

const switcher=document.querySelector('#home-language');
const copy=Array.from(document.querySelectorAll('[data-en]'),element=>[element,element.textContent]);
const render=language=>{
 setLanguage(language);
 for(const [element,arabic] of copy)element.textContent=language==='en'?element.dataset.en:arabic;
 switcher.textContent=language==='en'?'العربية':'EN';
 switcher.lang=language==='en'?'ar':'en';
 switcher.setAttribute('aria-label',language==='en'?'العربية':'English');
};
let saved;
try{saved=localStorage.getItem('relay-language');}catch{}
render(saved==='en'?'en':'ar');
switcher.onclick=()=>render(document.documentElement.lang==='ar'?'en':'ar');
