export function createNavigation(deps) {
 const { $, render, renderTrades, renderHistory, report, renderPrecisionSamples } = deps;
 function show(page){document.querySelectorAll(".page").forEach(x=>x.classList.toggle("active",x.id===page));document.querySelectorAll(".nav button").forEach(x=>x.classList.toggle("active",x.dataset.page===page));if(page==="dashboard")render();if(page==="open")renderTrades();if(page==="history")renderHistory();if(page==="reports")report();if(page==="settings")renderPrecisionSamples()}
 function bindNavigation(){
  document.querySelectorAll(".nav button").forEach(b=>b.onclick=()=>show(b.dataset.page));
  document.querySelectorAll("#journalSubnav button").forEach(b=>b.onclick=()=>{document.querySelectorAll("#journalSubnav button").forEach(x=>{const active=x===b;x.classList.toggle("active",active);x.setAttribute("aria-selected",String(active))});document.querySelectorAll(".journal-view").forEach(x=>x.classList.toggle("active",x.id===b.dataset.journalTab))});
 }
 return { show, bindNavigation };
}
