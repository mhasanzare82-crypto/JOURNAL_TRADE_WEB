const PERSIAN_DIGITS="۰۱۲۳۴۵۶۷۸۹";
const ARABIC_DIGITS="٠١٢٣٤٥٦٧٨٩";
const toPersian=value=>String(value??"").replace(/[0-9]/g,char=>PERSIAN_DIGITS[Number(char)]);
const toAscii=value=>String(value??"").replace(/[۰-۹٠-٩]/g,char=>{
 const p=PERSIAN_DIGITS.indexOf(char);return String(p>=0?p:ARABIC_DIGITS.indexOf(char));
});
export function createNumberDisplay({S}) {
 let observer=null,installed=false;
 const enabled=()=>!!S.settings.persianDigits;
 function skipText(node){
  const parent=node&&node.parentElement;
  return !parent||!!parent.closest("input,textarea,script,style,[contenteditable='true']");
 }
 function updateText(node){
  if(!node||node.nodeType!==Node.TEXT_NODE||skipText(node))return;
  const next=enabled()?toPersian(node.data):toAscii(node.data);
  if(next!==node.data)node.data=next;
 }
 function prepareInput(input){
  if(!(input instanceof HTMLInputElement))return;
  if(input.type!=="number"&&input.dataset.persianNumeric!=="true")return;
  if(input.type==="number"){input.type="text";input.inputMode=input.inputMode||"decimal";}
  input.dataset.persianNumeric="true";
  const placeholder=input.getAttribute("placeholder");if(placeholder!==null)input.setAttribute("placeholder",enabled()?toPersian(toAscii(placeholder)):toAscii(placeholder));
  if(input.dataset.persianNumericBound==="true")return;
  input.dataset.persianNumericBound="true";
  input.addEventListener("input",()=>{const next=enabled()?toPersian(input.value):toAscii(input.value);if(next!==input.value){const start=input.selectionStart;input.value=next;if(start!==null)try{input.setSelectionRange(start,start)}catch{}}});
  const next=enabled()?toPersian(input.value):toAscii(input.value);
  if(next!==input.value)input.value=next;
 }
 function scan(root){
  if(!root)return;
  if(root.nodeType===Node.TEXT_NODE){updateText(root);return;}
  if(root.nodeType===Node.ELEMENT_NODE){
   if(root.matches("input"))prepareInput(root);
   root.querySelectorAll?.("input").forEach(prepareInput);
  }
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
  let node;while((node=walker.nextNode()))updateText(node);
 }
 function refresh(){
  scan(document.body);
  document.querySelectorAll("input[data-persian-numeric='true']").forEach(input=>{
   const next=enabled()?toPersian(toAscii(input.value)):toAscii(input.value);
   if(next!==input.value)input.value=next;
  });
 }
 function install(){
  if(installed)return;installed=true;
  document.documentElement.lang="fa-IR";
  const descriptor=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value");
  if(descriptor?.get&&descriptor?.set&&!HTMLInputElement.prototype.__persianDigitValuePatched){
   Object.defineProperty(HTMLInputElement.prototype,"value",{configurable:descriptor.configurable,enumerable:descriptor.enumerable,get:descriptor.get,set(value){
    const normalized=this.dataset?.persianNumeric==="true"?(enabled()?toPersian(value):toAscii(value)):value;
    descriptor.set.call(this,normalized);
   }});
   Object.defineProperty(HTMLInputElement.prototype,"__persianDigitValuePatched",{value:true});
  }
  const canvas=globalThis.CanvasRenderingContext2D?.prototype;
  if(canvas&&typeof canvas.fillText==="function"&&!canvas.__persianDigitFillTextPatched){
   const original=canvas.fillText;
   canvas.fillText=function(text,...args){return original.call(this,enabled()?toPersian(text):toAscii(text),...args)};
   Object.defineProperty(canvas,"__persianDigitFillTextPatched",{value:true});
  }
  scan(document.body);
  observer=new MutationObserver(records=>{
   for(const record of records){
    if(record.type==="characterData")updateText(record.target);
    else record.addedNodes.forEach(node=>scan(node));
   }
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true});
 }
 return {install,refresh};
}
