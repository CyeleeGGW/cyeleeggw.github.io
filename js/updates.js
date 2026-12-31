/* Automatic update checks for the installed and browser app. */
(function(){
"use strict";
if(!("serviceWorker" in navigator) || !(location.protocol==="https:" || location.hostname==="localhost" || location.hostname==="127.0.0.1"))return;
var meta=document.querySelector('meta[name="app-version"]');
var pageVersion=meta?meta.content:"";
var hadController=!!navigator.serviceWorker.controller;
var running=null,reloading=false,pendingVersion="",lastInteraction=0;
var KEY="cyelee-ggw-map-auto-reload";

document.addEventListener("pointerdown",function(e){
 if(!e.target.closest||!e.target.closest("#map-update-bar"))lastInteraction=Date.now();
},true);
document.addEventListener("keydown",function(){lastInteraction=Date.now();},true);

function busy(){
 var a=document.activeElement;
 if(a&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))return true;
 if(document.querySelector("dialog[open]"))return true;
 var s=window.cyeleeMap&&window.cyeleeMap.state;
 if(s&&(!s.ready||s.route||s.start||s.destination))return true;
 var inputs=document.querySelectorAll("#start,#destination,#event-search");
 for(var i=0;i<inputs.length;i++)if(inputs[i].value)return true;
 return Date.now()-lastInteraction<5000;
}
function reload(){
 if(reloading)return;
 reloading=true;
 try{sessionStorage.setItem(KEY,JSON.stringify({version:pendingVersion,time:Date.now()}));}catch(_){}
 location.reload();
}
function showBar(){
 var bar=document.getElementById("map-update-bar");
 if(!bar){
   bar=document.createElement("button");
   bar.id="map-update-bar";bar.type="button";
   bar.textContent="Map updated, tap to refresh";
   bar.setAttribute("aria-live","polite");
   bar.addEventListener("click",reload);
 }
 var dialogs=document.querySelectorAll("dialog[open]");
 var parent=dialogs.length?dialogs[dialogs.length-1]:document.body;
 if(bar.parentNode!==parent)parent.appendChild(bar);
}
function apply(s){
 if(!s||!s.version||s.version===pageVersion||reloading)return;
 pendingVersion=s.version;
 if(!s.complete||!navigator.onLine||busy()||document.visibilityState==="hidden"){showBar();return;}
 var last=null;
 try{last=JSON.parse(sessionStorage.getItem(KEY)||"null");}
 catch(_){showBar();return;}
 if(last&&(last.version===s.version||Date.now()-last.time<30000)){showBar();return;}
 try{sessionStorage.setItem(KEY,JSON.stringify({version:s.version,time:Date.now()}));}
 catch(_){showBar();return;}
 reloading=true;
 location.reload();
}
function activeStatus(){
 return new Promise(function(resolve){
   var w=navigator.serviceWorker.controller;
   if(!w){resolve(null);return;}
   var ch=new MessageChannel(),done=false;
   var t=setTimeout(function(){finish(null);},4000);
   function finish(v){if(done)return;done=true;clearTimeout(t);ch.port1.close();resolve(v);}
   ch.port1.onmessage=function(e){finish(e.data);};
   try{w.postMessage("GET_OFFLINE_STATUS",[ch.port2]);}catch(_){finish(null);}
 });
}
function checkActive(){return activeStatus().then(apply).catch(function(){});}
navigator.serviceWorker.addEventListener("controllerchange",function(){
 if(!hadController){hadController=!!navigator.serviceWorker.controller;return;}
 checkActive();
});

async function get(path){
 var c=new AbortController();
 var t=setTimeout(function(){c.abort();},10000);
 try{return await fetch(new URL(path,document.baseURI).href,{cache:"no-cache",signal:c.signal});}
 finally{clearTimeout(t);}
}
function check(reason){
 if(running)return running;
 if(!navigator.onLine)return Promise.resolve();
 running=(async function(){
   var remote="";
   try{var r=await get("./version.json");if(r.ok){var v=await r.json();remote=v.version||"";}}catch(_){}
   try{await get("./sw.js");}catch(_){}
   try{
     var reg=await navigator.serviceWorker.getRegistration("./");
     if(reg)await reg.update();
   }catch(_){}
   if(reason!=="launch"){
     window.dispatchEvent(new CustomEvent("shotmap:refresh-data",{detail:{force:!!remote&&remote!==pageVersion}}));
   }
   await checkActive();
 })().catch(function(){}).then(function(){running=null;});
 return running;
}
window.shotMapCheckForUpdates=check;
navigator.serviceWorker.ready.then(function(){check("launch");}).catch(function(){});
window.addEventListener("online",function(){check("online");});
document.addEventListener("visibilitychange",function(){if(document.visibilityState==="visible")check("visible");});
window.addEventListener("pageshow",function(e){if(e.persisted)check("visible");});
setInterval(function(){check("interval");},30*60*1000);
setInterval(function(){if(document.getElementById("map-update-bar"))showBar();},1000);
})();
