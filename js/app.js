
import { planRoute, distance, cleanName, feetText, nearest as findNearest, placeLabel, shortNames, gate, esc1, esc2, bridge2, bridge3 } from "./routing.js";
import { buildIcs, googleUrl, eventCalendar, boothCalendar, nextBoothSlot, slotLabel, openIcs, parseClock } from "./calendar.js";
import { installPlan } from "./plan.js";

const $ = id => document.getElementById(id);
const assets = (() => {
  const el = document.getElementById("cyelee-ggw-map-config");
  if (el && el.textContent) { try { return JSON.parse(el.textContent); } catch {} }
  return window.CYELEE_GGW_ASSETS || {};
})();
const PAGE = new URL("../", import.meta.url).href;
const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const areas = new Map();
const places = new Map();
const boothPlaces = new Map();
let allPlaces = [];
let activeArea = 1;
let start = null, destination = null, route = null, selected = null, routeLeg = 0;
let mode = "select";
let category = null;
let ready = false;
const SHOW_FLOOR_PHOTOS = self.SHOW_FLOOR_PHOTOS === true;
const SHOW_PARTNER_DEALS = self.SHOW_PARTNER_DEALS === true;
let deals = [], feed = [], eventsSchedule = null, eventDayFilter = "", eventQuery = "";
let geoWatchId = null;
function defaultEventDay(evs) {
  const days = [];
  for (const ev of evs || []) { if (!days.includes(ev.date)) days.push(ev.date); }
  if (!days.length) return "all";
  const now = new Date();
  const iso = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
  return days.includes(iso) ? iso : days[0];
}
const canvas = $("canvas"), ctx = canvas.getContext("2d"), map = $("map");
let view = { scale: 1, x: 0, y: 0 };
let frame = 0;

const ACRONYM_STOP = new Set(["inc","llc","co","corp","corporation","ltd","limited","lp","llp","the","and","of","by","for","usa","us","intl","international","group","industries","company","brands"]);
const MANUAL_ALIASES = [
  [/^united gunworks$/i, ["ugw"]],
  [/^sig sauer/i, ["sig"]],
  [/^smith\s*&\s*wesson/i, ["s&w","sw"]],
  [/^fn$/i, ["fn","fn america"]],
  [/^cz[\s-]/i, ["cz"]],
  [/^heckler\s*&\s*koch/i, ["h&k","hk"]],
  [/\bb\s*&\s*t\b/i, ["b&t","bt"]],
  [/^lwrc\b/i, ["lwrc"]],
  [/^palmetto state armory/i, ["psa"]],
  [/\buscca\b/i, ["uscca"]],
  [/^nssf\b/i, ["nssf"]]
];
function buildAcronyms(name, aliases) {
  const set = new Set();
  const raw = String(name || "");
  for (const [re, list] of MANUAL_ALIASES) {
    if (re.test(raw)) for (const a of list) set.add(norm(a));
  }
  const words = raw.replace(/[&/\-]+/g, " ").replace(/[^a-zA-Z0-9\s]/g, "").trim().split(/\s+/).filter(Boolean);
  const sig = words.filter(w => !ACRONYM_STOP.has(w.toLowerCase()));
  if (sig.length >= 2 && sig.length <= 6) {
    set.add(sig.map(w => w[0].toLowerCase()).join(""));
  }
  if (words.length >= 2 && words.length <= 6 && words.length !== sig.length) {
    const allInit = words.map(w => w[0].toLowerCase()).join("");
    if (allInit.length >= 2) set.add(allInit);
  }
  for (const al of aliases || []) {
    const na = norm(al);
    if (na && na.length <= 6 && !na.includes(" ")) set.add(na);
  }
  set.delete("");
  return [...set];
}
function add(p) {
  p.category = p.category || "booth";
  p.aliases = p.aliases || [];
  p.acronyms = buildAcronyms(p.name, p.aliases);
  const a = areas.get(p.areaId);
  p.hall = a ? a.name : "";
  p.search = (p.name + " " + (p.booth || "") + " " + p.aliases.join(" ") + " " + p.acronyms.join(" ") + " " + p.hall + " " + p.category + " " + (p.keywords || "")).toLowerCase();
  places.set(p.id, p);
  return p;
}

function initialize(floor, ex) {
  for (const a of floor.areas) {
    a.booths = a.booths.map(b => ({...b, name:cleanName(b.name)}));
    areas.set(a.id,a);
  }
  for (const a of floor.areas) {
    for (const b of a.booths) {
      const name = b.name || (b.booth ? "Booth " + b.booth : "Unnamed space");
      const p = add({
        id:"b-"+a.id+"-"+b.id, areaId:a.id, x:b.x+b.w/2, y:b.y+b.h/2,
        name:name, booth:String(b.booth || ""), rect:b, category:"booth",
        url:""
      });
      b.place = p;
      const key = String(b.booth).toUpperCase();
      if (key && !boothPlaces.has(key)) boothPlaces.set(key,p);
      if (/lounge|information booth|member services|shot show store/i.test(name)) {
        p.category="amenity";
      }
    }
  }
  for (const e of ex.exhibitors) {
    for (const raw of e.booths || []) {
      const p=boothPlaces.get(String(raw).toUpperCase());
      if (!p) continue;
      const n=cleanName(e.name);
      if (p.name.toLowerCase() !== n.toLowerCase() && !p.aliases.includes(n)) p.aliases.push(n);
      if (!p.url && /^https:\/\//.test(e.url || "")) p.url=e.url;
    }
  }

  for (const a of floor.areas) {
    const g=add({...gate[a.id],category:"entrance",keywords:"entrance entry exit hall floor"});
    add({
      id:"hall-"+a.id,areaId:a.id,x:g.x,y:g.y,
      name:a.name,category:"hall",
      note:"Route ends at "+g.name+".",
      keywords:"hall floor level "+a.short
    });
  }
  add({...esc1,category:"entrance",keywords:"escalator stairs elevator"});
  add({...esc2,category:"entrance",keywords:"escalator stairs elevator"});
  add({...bridge2,name:"SHOT Bridge — Venetian Level 2",category:"entrance",keywords:"skybridge caesars"});
  add({...bridge3,name:"SHOT Bridge — Caesars Forum",category:"entrance",keywords:"skybridge venetian"});

  const npc=boothPlaces.get("NP");
  if(npc){npc.name="New Product Center";npc.category="event";npc.keywords="events news products launch";}
  const premiere=boothPlaces.get("13067");
  if(premiere){premiere.category="event";premiere.keywords="events stage premiere";}
  add({id:"press",areaId:1,x:1968,y:2460,name:"Press Room — Lando, Level 4",category:"event",
    note:"The Press Room is in Lando on Level 4. Continue upstairs from the Level 1 escalators and follow venue signs.",
    keywords:"event press media"});
  add({id:"food",areaId:1,x:1880,y:2320,name:"Food Court & Restrooms",category:"food",keywords:"food restaurants dining lunch bathroom restroom toilet amenities",secondary:["restroom"]});
  add({id:"restroom",areaId:1,x:1880,y:2320,name:"Restrooms — Venetian Level 1",category:"restroom",
    keywords:"restroom bathroom toilet washroom amenities",note:"These restrooms are at the Level 1 food court marked on the original map."});
  add({id:"linq",areaId:3,x:1760,y:520,name:"The LINQ Promenade — dining via Caesars Forum",category:"food",
    keywords:"food dining restaurants lunch",note:"From Caesars Forum registration, follow venue signs to The LINQ Promenade for additional dining and entertainment."});

  const zones=[
    [1,60000,62999,"Venetian Level 1 Law Enforcement"],
    [1,40000,44999,"Venetian Level 1 Hall G"],
    [2,10000,15999,"Venetian Level 2 Main Hall"],
    [2,20000,20999,"Venetian Level 2 Law Enforcement Ballroom"],
    [2,30000,32999,"Venetian Level 2 Tactical Halls"],
    [3,70100,73999,"Caesars Forum Main Halls"],
    [3,74000,75999,"Caesars Forum Archery / Outdoor"]
  ];
  for(const [id,min,max,name] of zones){
    const bs=areas.get(id).booths.filter(b=>/^\d{5}$/.test(b.booth)&&Number(b.booth)>=min&&Number(b.booth)<=max);
    if(!bs.length)continue;
    const cx=bs.reduce((s,b)=>s+b.x+b.w/2,0)/bs.length;
    const cy=bs.reduce((s,b)=>s+b.y+b.h/2,0)/bs.length;
    bs.sort((a,b)=>Math.hypot(a.x-cx,a.y-cy)-Math.hypot(b.x-cx,b.y-cy));
    const b=bs[0];
    add({id:"zone-"+min,areaId:id,x:b.x+b.w/2,y:b.y+b.h/2,rect:b,name:name,category:"hall",note:"Route ends near booth "+b.booth+" in this hall.",keywords:"hall floor level"});
  }
  for(const p of places.values()){
    p.search=(p.name+" "+(p.booth||"")+" "+p.aliases.join(" ")+" "+p.hall+" "+p.category+" "+(p.keywords||"")).toLowerCase();
  }
  allPlaces=[...places.values()];
}

function subtitle(p){
  return (p.booth ? "Booth "+p.booth+" · " : "") + (shortNames[p.areaId] || p.hall);
}
const label = placeLabel;
const nearest = (areaId, p, exclude) => findNearest(areas, areaId, p, exclude);
function categoryPlaces(c){
  return allPlaces.filter(p=>p.category===c || (p.secondary||[]).includes(c));
}
function norm(s){
  return String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
function editClose(a,b){
  if(Math.abs(a.length-b.length)>1)return false;
  let i=0,j=0,diff=0;
  while(i<a.length&&j<b.length){
    if(a[i]===b[j]){i++;j++;}
    else{
      if(++diff>1)return false;
      if(a.length>b.length)i++;
      else if(b.length>a.length)j++;
      else{i++;j++;}
    }
  }
  return diff+(a.length-i)+(b.length-j)<=1;
}
function search(query,limit=12){
  const raw=String(query||"").trim().toLowerCase().replace(/^#/,"").replace(/^booth\s+/,"");
  const q=norm(raw);
  const compact=raw.replace(/[^a-z0-9]/g,"");
  if(!q){
    const nearby=places.get(gate[activeArea].id);
    return allPlaces.filter(p=>p.category!=="booth"&&p.category!=="hall"&&p.areaId===activeArea)
      .sort((a,b)=>distance(a,nearby)-distance(b,nearby)).slice(0,limit);
  }
  const terms=q.split(/\s+/).filter(Boolean);
  const results=[];
  const seen=new Set();
  for(const p of allPlaces){
    const acrHit=compact.length>=2&&p.acronyms&&p.acronyms.some(a=>a===compact||a===q);
    if(!acrHit&&!terms.every(t=>p.search.includes(t)||norm(p.search).includes(t)))continue;
    const key=(p.booth||p.id)+"|"+p.areaId+"|"+p.name.toLowerCase();
    if(seen.has(key))continue;
    seen.add(key);
    const n=p.name.toLowerCase(), b=(p.booth||"").toLowerCase();
    let score=10;
    if(b===raw||b===q)score=0;
    else if(n===raw||norm(n)===q)score=1;
    else if(acrHit)score=1.5;
    else if(n.startsWith(raw)||norm(n).startsWith(q))score=2;
    else if(p.aliases.some(a=>a.toLowerCase().startsWith(raw)||norm(a).startsWith(q)))score=3;
    else if(n.includes(raw)||norm(n).includes(q))score=4;
    else if(b.startsWith(raw)||b.startsWith(q))score=5;
    else if(p.category!=="booth")score=6;
    if(p.areaId===activeArea)score-=.25;
    if(/^(reserved|available|unnamed space)$/i.test(p.name)&&b!==raw&&b!==q)score+=10;
    results.push({p,score});
  }
  // Typo fallback (1 edit distance on tokens >= 4 chars) if few exact matches
  if(results.length<5 && terms.some(t=>t.length>=4)){
    for(const p of allPlaces){
      const key=(p.booth||p.id)+"|"+p.areaId+"|"+p.name.toLowerCase();
      if(seen.has(key))continue;
      const words=norm(p.name+" "+(p.booth||"")+" "+p.aliases.join(" ")).split(/\s+/);
      const ok=terms.every(t=>p.search.includes(t)||(t.length>=4&&words.some(w=>w.length>=4&&editClose(t,w))));
      if(!ok)continue;
      seen.add(key);
      results.push({p,score:12+(p.areaId===activeArea?0:.25)});
    }
  }
  results.sort((a,b)=>a.score-b.score||a.p.name.localeCompare(b.p.name));
  return results.slice(0,limit).map(r=>r.p);
}

function categoryName(c){
  return ({booth:"Exhibitor booth",entrance:"Entrance / landmark",hall:"Hall / floor",event:"Event / exhibit",food:"Food",restroom:"Restrooms",amenity:"Amenity",custom:"Selected location"})[c]||"";
}


function encodePlace(p){
  if(!p)return "";
  if(p.booth&&p.category==="booth")return String(p.booth);
  return String(p.id||"");
}
function resolvePlaceParam(val){
  const s=String(val||"").trim();
  if(!s)return null;
  if(boothPlaces.has(s.toUpperCase()))return boothPlaces.get(s.toUpperCase());
  if(places.has(s))return places.get(s);
  return null;
}
function focusPlace(p){
  if(!p||!areas.has(p.areaId))return;
  activeArea=p.areaId;
  syncFloors();
  const pad=260;
  fitBounds({x0:p.x-pad,x1:p.x+pad,y0:p.y-pad,y1:p.y+pad});
}
function syncMobileRouteBar(){
  let bar=document.getElementById("mobile-route-bar");
  if(!bar&&map&&map.parentNode){
    bar=document.createElement("div");
    bar.id="mobile-route-bar";
    bar.className="mobile-route-bar";
    bar.hidden=true;
    map.insertAdjacentElement("afterend",bar);
  }
  if(!bar)return;
  if(!route){bar.hidden=true;bar.innerHTML="";return;}
  const {feet,minutes}=route;
  const distText=(minutes?"About "+minutes+(minutes===1?" min":" mins"):"Here")+" · "+feetText(feet);
  bar.innerHTML='<div class="mrb-info"><strong>'+esc(label(destination))+'</strong><span>'+esc(distText)+'</span></div><button type="button" id="mrb-steps">View steps</button>';
  bar.hidden=false;
  const btn=document.getElementById("mrb-steps");
  if(btn)btn.onclick=()=>{$("directions").hidden=false;$("browse").hidden=true;$("directions").scrollIntoView({behavior:"smooth",block:"start"});};
}
function revealRouteOnMobile(){
  if(!route||window.innerWidth>980)return;
  const stage=document.querySelector("#cyelee-ggw-map-root .stage")||map;
  stage.scrollIntoView({behavior:"smooth",block:"start"});
}

function calendarButtonsHtml(ev){
  const cal=eventCalendar(ev);
  if(!cal)return "";
  const g=googleUrl(cal);
  return '<div class="cal-actions"><button type="button" class="cal-ics" data-cal-event="'+esc(ev.id)+'">Add to calendar</button>'+
    (/^https:\/\/calendar\.google\.com\//.test(g)?'<a class="cal-google" href="'+esc(g)+'" target="_blank" rel="noopener noreferrer">Google Calendar</a>':"")+'</div>';
}
function boothCalendarHtml(p){
  if(!p)return "";
  const slot=nextBoothSlot();
  const cal=boothCalendar(p,{slot});
  const g=googleUrl(cal);
  const key=encodePlace(p);
  return '<div class="cal-actions booth-cal"><button type="button" class="cal-ics" data-cal-booth="'+esc(key)+'">Add booth visit to calendar</button>'+
    (/^https:\/\/calendar\.google\.com\//.test(g)?'<a class="cal-google" href="'+esc(g)+'" target="_blank" rel="noopener noreferrer">Google Calendar</a>':"")+
    '<span class="cal-note">'+esc(slotLabel(slot))+' · 30 min · adjust in your calendar</span></div>';
}
function findEventById(id){
  const evs=(eventsSchedule&&eventsSchedule.events)||[];
  return evs.find(e=>e.id===id)||null;
}
function downloadEventIcs(id){
  const ev=findEventById(id);
  if(!ev)return;
  const cal=eventCalendar(ev);
  if(cal)openIcs(buildIcs(cal),cal.filename);
}
function placeByKey(key){
  return resolvePlaceParam(key);
}
function downloadBoothIcs(key){
  const p=placeByKey(key)||(destination&&encodePlace(destination)===key?destination:null)||(selected&&encodePlace(selected)===key?selected:null);
  if(!p)return;
  const cal=boothCalendar(p);
  openIcs(buildIcs(cal),cal.filename);
}
function syncDestinationCalendar(){
  let box=document.getElementById("dest-calendar");
  const host=$("destination")&&$("destination").closest(".field")||$("destination")&&$("destination").parentElement;
  if(!box&&host){
    box=document.createElement("div");
    box.id="dest-calendar";
    host.appendChild(box);
  }
  if(!box)return;
  if(destination){box.innerHTML=boothCalendarHtml(destination);box.hidden=false;}
  else{box.innerHTML="";box.hidden=true;}
}
function syncDirectionsCalendar(){
  let box=document.getElementById("directions-calendar");
  if(!box&&$("directions")){
    box=document.createElement("div");
    box.id="directions-calendar";
    $("summary").insertAdjacentElement("afterend",box);
  }
  if(!box)return;
  if(destination&&route){box.innerHTML=boothCalendarHtml(destination);box.hidden=false;}
  else{box.innerHTML="";box.hidden=true;}
}
function showHerePrompt(p){
  let box=document.getElementById("here-prompt");
  const destField=$("destination").closest(".field")||$("destination").parentElement;
  if(!box){
    box=document.createElement("div");
    box.id="here-prompt";
    box.className="here-prompt";
    box.setAttribute("role","status");
    destField.parentElement.insertBefore(box,destField);
  }
  const who=p.booth?("Booth "+p.booth+(p.name&&!/^Booth /i.test(p.name)?", "+p.name:"")):p.name;
  box.innerHTML='<strong>You\'re at '+esc(who)+'. Where to?</strong><button type="button" class="here-dismiss" aria-label="Dismiss">×</button>';
  box.hidden=false;
  box.querySelector(".here-dismiss").onclick=()=>{box.hidden=true;};
  const input=$("destination");
  setTimeout(()=>{try{input.focus({preventScroll:false});}catch{input.focus();}},60);
}
function hideHerePrompt(){
  const box=document.getElementById("here-prompt");
  if(box)box.hidden=true;
}
function openLinkedEvent(id){
  const ev=findEventById(id);
  if(!ev)return false;
  eventDayFilter=ev.date;
  eventQuery="";
  browse("event",true);
  const card=document.querySelector('[data-event-id="'+CSS.escape(id)+'"]');
  if(card){card.classList.add("event-highlight");card.scrollIntoView({behavior:"smooth",block:"center"});}
  return true;
}

function calculate(syncInputs = true){
  if(!ready)return;
  if(syncInputs){
    $("start").value=label(start);
    $("destination").value=label(destination);
  }
  route=null;
  if(!start||!destination){
    $("directions").hidden=true;
    $("browse").hidden=false;
    $("status").textContent=!start?(destination?"Choose where you are standing to draw your route.":"Choose your starting point or tap a location on the map."):"Now choose a destination or tap the map.";
    syncMobileRouteBar();syncDestinationCalendar();syncDirectionsCalendar();draw();return;
  }
  try{
    route=planRoute(areas,start,destination);
    routeLeg=0;
    const {segments,steps,feet,minutes}=route;
    $("directions").hidden=false;
    $("browse").hidden=true;
    $("directions-title").textContent=label(destination);
    $("summary").textContent=(minutes? "About "+minutes+(minutes===1?" minute":" minutes"): "You are here")+" · "+feetText(feet)+" across the floor plans";
    $("legs").innerHTML=segments.length>1?segments.map((s,i)=>'<button type="button" data-leg="'+i+'">'+(i+1)+'. '+esc(shortNames[s.areaId])+'</button>').join(""):"";
    $("steps").innerHTML=steps.map(s=>'<li><button type="button" data-leg="'+s.leg+'" class="'+(s.transition?"transition":"")+'">'+esc(s.text)+'</button></li>').join("");
    $("status").textContent="";
    showLeg(0,true);
    syncMobileRouteBar();
    syncDestinationCalendar();
    syncDirectionsCalendar();
  }catch(err){
    console.error(err);
    $("directions").hidden=true;
    $("browse").hidden=false;
    $("status").textContent=err.message;
    draw();
  }
}

function clearSavedState(){
  try{
    localStorage.removeItem("cyelee-ggw-wayfinding-start");
    localStorage.removeItem("cyelee-ggw-wayfinding-custom");
  }catch(e){}
}

function setStart(p){
  start=p;selected=null;$("selected").hidden=true;
  setMode("select");closeResults();
  if(!destination){focusPlace(p);}
  calculate();
  if(route)revealRouteOnMobile();
}
function setDestination(p){
  hideHerePrompt();
  category=null;renderCategories();
  destination=p;selected=null;$("selected").hidden=true;
  setMode("select");closeResults();
  if(!start){focusPlace(p);}
  calculate();
  if(route)revealRouteOnMobile();
}
function setMode(m){
  mode=m;
  document.querySelectorAll("[data-mode]").forEach(b=>{
    b.classList.toggle("active",b.dataset.mode===m);
    b.setAttribute("aria-pressed",String(b.dataset.mode===m));
  });
  $("pick-start").setAttribute("aria-pressed",String(m==="start"));
  $("tap-hint").hidden=m==="select";
  $("tap-hint").textContent=m==="start"?"Tap anywhere on this floor to set your starting point.":m==="end"?"Tap a booth or a point on this floor to set your destination.":"";
}
function closeResults(){
  for(const id of ["start","destination"]){
    $(id+"-results").hidden=true;
    $(id).setAttribute("aria-expanded","false");
    $(id).removeAttribute("aria-activedescendant");
  }
}
function setupCombo(id){
  const input=$(id),box=$(id+"-results");
  let results=[],index=-1;
  function render(){
    if(!ready)return;
    const q=input.value;
    results=search(q===label(id==="start"?start:destination)?"":q);
    index=-1;
    box.innerHTML=results.length?results.map((p,i)=>'<div class="search-hit"><button type="button" role="option" aria-selected="false" id="'+id+'-option-'+i+'" data-index="'+i+'"><strong>'+esc(p.name)+'</strong><span>'+esc(subtitle(p))+' · '+esc(categoryName(p.category))+(p.aliases.length?' · '+esc(p.aliases.slice(0,2).join(", ")):'')+'</span></button><button type="button" class="plan-add" data-plan-add="'+esc(p.id)+'">Add to plan</button></div>').join(""):'<p class="empty">No matching locations. Try another name or booth number.</p>';
    box.hidden=false;input.setAttribute("aria-expanded","true");
  }
  function choose(p){
    if(id==="start")setStart(p);else setDestination(p);
    input.blur();
  }
  input.addEventListener("focus",()=>{closeResults();render();input.select();});
  input.addEventListener("input",()=>{
    if(input.value.trim()===""){
      if(id==="start")start=null;else destination=null;
      clearSavedState();
      calculate(false);
    }
    closeResults();render();
  });
  input.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      if(box.hidden)render();
      if(!results.length)return;
      index=e.key==="ArrowDown"?(index+1)%results.length:(index-1+results.length)%results.length;
      [...box.querySelectorAll("[role=option]")].forEach((b,i)=>{b.classList.toggle("highlight",i===index);b.setAttribute("aria-selected",String(i===index));});
      const b=box.querySelectorAll("[role=option]")[index];
      input.setAttribute("aria-activedescendant",b.id);b.scrollIntoView({block:"nearest"});
    }else if(e.key==="Enter"){
      e.preventDefault();
      if(results.length)choose(results[index>=0?index:0]);
    }else if(e.key==="Escape"){
      input.value=label(id==="start"?start:destination);closeResults();
    }
  });
  box.addEventListener("pointerdown",e=>e.preventDefault());
  box.addEventListener("click",e=>{
    const b=e.target.closest("[data-index]");
    if(b)choose(results[Number(b.dataset.index)]);
  });
}
document.addEventListener("pointerdown",e=>{
  if(!e.target.closest(".combo")){
    closeResults();
    if(ready){
      let changed=false;
      if($("start").value.trim()===""){if(start){start=null;clearSavedState();changed=true;}}
      else{$("start").value=label(start);}
      if($("destination").value.trim()===""){if(destination){destination=null;changed=true;}}
      else{$("destination").value=label(destination);}
      if(changed)calculate(false);
    }
  }
});

const categories=[
  ["booth","Exhibitors"],["hall","Halls & floors"],
  ["food","Food"],["restroom","Restrooms"],["amenity","Amenities"],["entrance","Entrances"],["plan","My Plan"],["updates","Live Updates"],["event","Events"]
];
function resolveEventPlace(placeId){
  if(!placeId)return null;
  if(placeId.startsWith("booth:"))return boothPlaces.get(placeId.slice(6).toUpperCase())||null;
  return places.get(placeId)||null;
}
function renderCategories(){
  $("categories").innerHTML=categories.map(c=>'<button type="button" data-category="'+c[0]+'" aria-pressed="'+(category===c[0])+'">'+esc(c[1])+'</button>').join("");
}
function renderEventCardsHtml(evs){
  const q=eventQuery.trim().toLowerCase();
  const filtered=evs.filter(ev=>{
    if(eventDayFilter!=="all"&&ev.date!==eventDayFilter)return false;
    if(!q)return true;
    const hay=(ev.title+" "+ev.day+" "+ev.time+" "+ev.location+" "+ev.venue+" "+ev.category+" "+(ev.note||"")).toLowerCase();
    return q.split(/\s+/).every(t=>hay.includes(t));
  });
  if(!filtered.length){
    const anyAll=q&&eventDayFilter!=="all"&&evs.some(ev=>{
      const hay=(ev.title+" "+ev.day+" "+ev.time+" "+ev.location+" "+ev.venue+" "+ev.category+" "+(ev.note||"")).toLowerCase();
      return q.split(/\s+/).every(t=>hay.includes(t));
    });
    return '<p class="empty">No scheduled events match your filter for this day.'+(anyAll?' <button type="button" class="text-button" data-ev-day="all">Search all days</button>':"")+'</p>';
  }
  const byDay=new Map();
  for(const ev of filtered){
    if(!byDay.has(ev.day))byDay.set(ev.day,[]);
    byDay.get(ev.day).push(ev);
  }
  let body="";
  for(const [dayName,items] of byDay){
    body+='<div class="event-day-group"><h3 class="event-day-title">'+esc(dayName)+'</h3>';
    for(const ev of items){
      const target=resolveEventPlace(ev.placeId);
      body+='<article class="event-card" data-event-id="'+esc(ev.id)+'">'+
        '<div class="event-meta"><span class="event-time">'+esc(ev.time)+'</span><span class="event-cat">'+esc(ev.category)+'</span></div>'+
        '<strong>'+esc(ev.title)+'</strong>'+
        '<span class="event-loc">'+esc(ev.location)+' · '+esc(ev.venue)+'</span>'+
        '<div class="event-actions"><button type="button" class="plan-add" data-plan-event="'+esc(ev.id)+'">Add to plan</button></div>'+
        (ev.note?'<span class="event-note">'+esc(ev.note)+'</span>':"")+
        (target?'<div class="event-actions"><button type="button" class="event-dir" data-go="'+esc(target.id)+'">Get directions</button><button type="button" class="browse-start" data-start="'+esc(target.id)+'" aria-label="Start at '+esc(ev.title)+'">Start here</button></div>':
          '<span class="event-unmapped">Off-site or room not on indoor floor plan</span>')+
        calendarButtonsHtml(ev)+
      '</article>';
    }
    body+='</div>';
  }
  return body;
}
function renderEventsSchedule(){
  const evs=(eventsSchedule&&eventsSchedule.events)||[];
  const days=[];
  for(const ev of evs){if(!days.some(d=>d.date===ev.date))days.push({date:ev.date,day:ev.day,shortDay:ev.shortDay});}
  if(!eventDayFilter)eventDayFilter=defaultEventDay(evs);
  const daySelect='<div class="event-day-bar"><label for="event-day-select">Date:</label><select id="event-day-select" aria-label="Filter events by date">'+
    days.map(d=>'<option value="'+esc(d.date)+'"'+(eventDayFilter===d.date?' selected':'')+'>'+esc(d.day)+'</option>').join("")+
    '<option value="all"'+(eventDayFilter==="all"?' selected':'')+'>All days ('+evs.length+' events)</option>'+
  '</select></div>';
  const dayChips='<div class="event-days" role="group" aria-label="Filter events by day">'+
    days.map(d=>'<button type="button" data-ev-day="'+esc(d.date)+'" class="'+(eventDayFilter===d.date?"active":"")+'" aria-pressed="'+(eventDayFilter===d.date)+'">'+esc(d.shortDay)+'</button>').join("")+
    '<button type="button" data-ev-day="all" class="'+(eventDayFilter==="all"?"active":"")+'" aria-pressed="'+(eventDayFilter==="all")+'">All days</button>'+
  '</div>';
  const searchBar='<div class="event-search-wrap"><label class="sr-only" for="event-search">Search events</label><input id="event-search" type="search" autocomplete="off" placeholder="Search events, times, or venues…" value="'+esc(eventQuery)+'"></div>';
  const srcUrl=(eventsSchedule&&/^https:\/\//.test(eventsSchedule.source||""))?eventsSchedule.source:"https://shotshow.org/schedule/";
  const updated=(eventsSchedule&&eventsSchedule.lastUpdated)||"December 30, 2026";
  const cite='<p class="event-source">Source: <a href="'+esc(srcUrl)+'" target="_blank" rel="noopener noreferrer">Official SHOT Show 2027 Schedule</a> · Last updated: '+esc(updated)+'</p>';
  return (route?'<button type="button" class="back-route" id="back-route">← Back to current directions</button>':"")+searchBar+daySelect+dayChips+'<div id="event-results-body">'+renderEventCardsHtml(evs)+'</div>'+cite;
}
let liveUpdates=[];
function browse(c,initial=false){
  if(!ready)return;
  category=c;closeResults();renderCategories();
  const names={booth:"Exhibitors on "+shortNames[activeArea],event:"SHOT Show 2027 Events",hall:"Halls & floors",food:"Food & dining",restroom:"Restrooms",amenity:"Amenities & services",entrance:"Entrances & landmarks",plan:"My Plan",updates:"Live Updates"};
  $("browse").hidden=false;$("directions").hidden=true;
  $("browse-title").textContent=names[c]||"Browse";
  if(c==="plan"){
    category=c;closeResults();renderCategories();
    $("browse").hidden=false;$("directions").hidden=true;
    if(window.cyeleePlan)window.cyeleePlan.render();
    if(!initial&&window.innerWidth<=850)$("browse").scrollIntoView({behavior:"smooth",block:"nearest"});
    return;
  }
  if(c==="updates"){
    $("browse-note").textContent="";
    const items=Array.isArray(liveUpdates)?liveUpdates:[];
    let content;
    if(!items.length){
      content='<div class="live-updates-empty"><p class="live-updates-label">Coming soon</p><p>Daily photos and notes from the SHOT Show floor, posted here during the show, Jan 19–22.</p></div>';
    }else{
      content=items.map(u=>{
        const raw=String(u.photoUrl||"");
        const mapped=String(assets[raw]||raw);
        const safe=/^(https:\/\/|(?!.*\.\.)[a-z0-9_./-]+$)/i.test(mapped)&&!mapped.startsWith("//");
        return '<article class="live-update-item">'+
          (u.date?'<p class="live-update-date">'+esc(u.date)+'</p>':'')+
          (u.title?'<h3>'+esc(u.title)+'</h3>':'')+
          (raw&&safe?'<img src="'+esc(mapped)+'" alt="'+esc(u.title||"Show floor update")+'" loading="lazy">':'')+
          (u.text?'<p>'+esc(u.text)+'</p>':'')+'</article>';
      }).join("");
    }
    $("browse-list").innerHTML=(route?'<button type="button" class="back-route" id="back-route">← Back to current directions</button>':"")+
      '<div class="live-updates">'+content+'<p class="live-updates-follow"><a href="https://www.instagram.com/cyeleeopticsofficial/" target="_blank" rel="noopener noreferrer">Follow along on Instagram @cyeleeopticsofficial</a></p></div>';
    if(!initial&&window.innerWidth<=850)$("browse").scrollIntoView({behavior:"smooth",block:"nearest"});
    return;
  }
  if(c==="event"){
    $("browse-note").textContent="";
    $("browse-list").innerHTML=renderEventsSchedule();
    if(!initial&&window.innerWidth<=850)$("browse").scrollIntoView({behavior:"smooth",block:"nearest"});
    return;
  }
  let list=categoryPlaces(c);
  if(c==="booth"){
    const origin=start&&start.areaId===activeArea?start:gate[activeArea];
    list=list.filter(p=>p.areaId===activeArea&&!/^(reserved|available|unnamed space)$/i.test(p.name)).sort((a,b)=>distance(a,origin)-distance(b,origin)).slice(0,80);
  }else if(c==="hall"){
    list=list.sort((a,b)=>a.areaId-b.areaId||a.name.localeCompare(b.name));
  }else{
    list=list.sort((a,b)=>(a.areaId===activeArea?0:1)-(b.areaId===activeArea?0:1)||a.name.localeCompare(b.name));
  }
  let note="";
  if(c==="food"||c==="restroom")note="The supplied floor plans mark only the Level 1 food court and restrooms precisely. Other facilities are best located using venue signs or by asking at an information booth.";
  
  $("browse-note").textContent=note;
  $("browse-list").innerHTML=(route?'<button type="button" class="back-route" id="back-route">← Back to current directions</button>':"")+
    list.map(p=>'<div class="browse-item"><button type="button" class="browse-go" data-go="'+esc(p.id)+'"><strong>'+esc(p.name)+'</strong><span>'+esc(subtitle(p))+'</span></button>'+(c==="booth"||c==="food"||c==="amenity"?'<button type="button" class="plan-add" data-plan-add="'+esc(p.id)+'">Add to plan</button>':"")+'<button type="button" class="browse-start" data-start="'+esc(p.id)+'" aria-label="Start at '+esc(p.name)+'">Start here</button></div>').join("");
  if(!initial&&window.innerWidth<=850)$("browse").scrollIntoView({behavior:"smooth",block:"nearest"});
}
$("categories").addEventListener("click",e=>{const b=e.target.closest("[data-category]");if(b)browse(b.dataset.category);});
document.addEventListener("click",e=>{
  const icsEv=e.target.closest("[data-cal-event]");
  if(icsEv){e.preventDefault();downloadEventIcs(icsEv.dataset.calEvent);return;}
  const icsBooth=e.target.closest("[data-cal-booth]");
  if(icsBooth){e.preventDefault();downloadBoothIcs(icsBooth.dataset.calBooth);}
});
$("browse-list").addEventListener("click",e=>{
 const go=e.target.closest("[data-go]"),st=e.target.closest("[data-start]");
 if(go)setDestination(places.get(go.dataset.go));
 else if(st)setStart(places.get(st.dataset.start));
 else if(e.target.closest("[data-ev-day]")){eventDayFilter=e.target.closest("[data-ev-day]").dataset.evDay;browse("event",true);}
 else if(e.target.closest("#back-route")){$("browse").hidden=true;$("directions").hidden=false;}
});
$("browse-list").addEventListener("input",e=>{
  if(e.target&&e.target.id==="event-search"){
    eventQuery=e.target.value;
    const body=$("event-results-body");
    if(body)body.innerHTML=renderEventCardsHtml((eventsSchedule&&eventsSchedule.events)||[]);
  }
});
$("browse-list").addEventListener("change",e=>{
  if(e.target&&e.target.id==="event-day-select"){
    eventDayFilter=e.target.value;
    browse("event",true);
  }
});

function sizeMap(){
 const r=map.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
 canvas.width=Math.round(r.width*dpr);canvas.height=Math.round(r.height*dpr);
 canvas.style.width=r.width+"px";canvas.style.height=r.height+"px";
}
function bounds(a){
 let xs=[],ys=[];
 for(const b of a.booths){xs.push(b.x,b.x+b.w);ys.push(b.y,b.y+b.h);}
 for(const p of allPlaces)if(p.areaId===a.id&&p.category!=="booth"){xs.push(p.x);ys.push(p.y);}
 return {x0:Math.min(...xs)-60,x1:Math.max(...xs)+60,y0:Math.min(...ys)-60,y1:Math.max(...ys)+60};
}
function fitBounds(b){
 const w=map.clientWidth,h=map.clientHeight;
 const padding=w<500?24:40;
 const scale=Math.min((w-padding*2)/Math.max(100,b.x1-b.x0),(h-padding*2)/Math.max(100,b.y1-b.y0));
 view={scale,x:w/2-(b.x0+b.x1)/2*scale,y:h/2-(b.y0+b.y1)/2*scale};
 draw();
}
function fit(){
 if(!areas.has(activeArea))return;
 syncFloors();fitBounds(bounds(areas.get(activeArea)));
}
function syncFloors(){
 $("floors").innerHTML=[...areas.values()].map(a=>'<button type="button" data-area="'+a.id+'" class="'+(a.id===activeArea?"active":"")+'" aria-pressed="'+(a.id===activeArea)+'">'+esc(shortNames[a.id])+'</button>').join("");
 $("map-title").textContent=areas.get(activeArea).name;
 document.querySelectorAll("#legs button").forEach(b=>{
   const on=Number(b.dataset.leg)===routeLeg;
   b.classList.toggle("active",on);b.setAttribute("aria-pressed",String(on));
 });
}
function showLeg(i,fitRoute=true){
 if(!route)return;
 routeLeg=i;activeArea=route.segments[i].areaId;syncFloors();
 if(fitRoute){
   const s=route.segments[i];
   const points=s.points.slice();
   if(i===0)points.push(start);
   if(i===route.segments.length-1)points.push(destination);
   const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
   let x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
   const min=450;
   if(x1-x0<min){const c=(x0+x1)/2;x0=c-min/2;x1=c+min/2;}
   if(y1-y0<min){const c=(y0+y1)/2;y0=c-min/2;y1=c+min/2;}
   fitBounds({x0:x0-100,x1:x1+100,y0:y0-100,y1:y1+100});
 }else draw();
}
function draw(){
 if(frame)return;
 frame=requestAnimationFrame(()=>{frame=0;renderMap();});
}
function renderMap(){
 const dpr=window.devicePixelRatio||1,w=map.clientWidth,h=map.clientHeight;
 ctx.setTransform(dpr,0,0,dpr,0,0);
 ctx.fillStyle="#0b0b0c";ctx.fillRect(0,0,w,h);
 const a=areas.get(activeArea);if(!a)return;
 ctx.save();ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);
 ctx.lineWidth=1/view.scale;
 ctx.strokeStyle="#1c1c1f";
 ctx.beginPath();
 for(let x=0;x<=a.width;x+=120){ctx.moveTo(x,0);ctx.lineTo(x,a.height);}
 for(let y=0;y<=a.height;y+=120){ctx.moveTo(0,y);ctx.lineTo(a.width,y);}
 ctx.stroke();
 for(const b of a.booths){
   const p=b.place;
   const sx=b.x*view.scale+view.x,sy=b.y*view.scale+view.y;
   if(sx>w||sy>h||sx+b.w*view.scale<0||sy+b.h*view.scale<0)continue;
   let fill="#202023",stroke="#3a3a40";
   if(p.category==="event"||p.category==="amenity"){fill="#202023";stroke="#55555c";}
   else if(!b.name||/^(reserved|available)$/i.test(b.name)){fill="#151517";stroke="#26262a";}
   if(b.booth==="41935"){fill="#c8a24a";stroke="#c8a24a";}
   if(selected===p){fill="#1a75cf";stroke="#f2f2f2";}
   ctx.fillStyle=fill;ctx.strokeStyle=stroke;
   ctx.fillRect(b.x,b.y,b.w,b.h);ctx.strokeRect(b.x,b.y,b.w,b.h);
 }
 if(route){
   for(const s of route.segments){
     if(s.areaId!==activeArea||!s.points.length)continue;
     ctx.lineCap="round";ctx.lineJoin="round";
     for(const [color,width] of [["#0b0b0c",9],["#1a75cf",5]]){
       ctx.strokeStyle=color;ctx.lineWidth=width/view.scale;ctx.beginPath();
       s.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
       ctx.stroke();
     }
     for(let i=1;i<s.points.length;i++){
       const p=s.points[i-1],q=s.points[i];
       if(distance(p,q)*view.scale<45)continue;
       const mx=(p.x+q.x)/2,my=(p.y+q.y)/2;
       ctx.save();ctx.translate(mx,my);ctx.rotate(Math.atan2(q.y-p.y,q.x-p.x));ctx.scale(1/view.scale,1/view.scale);
       ctx.strokeStyle="#0b0b0c";ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(-3,-3);ctx.lineTo(1,0);ctx.lineTo(-3,3);ctx.stroke();ctx.restore();
     }
   }
 }
 ctx.restore();

 const occupied=[];
 function textBox(text,x,y,font,color,bg){
   ctx.font=font;ctx.textAlign="center";ctx.textBaseline="middle";
   const tw=ctx.measureText(text).width+10,th=20;
   const box={x:x-tw/2,y:y-th/2,w:tw,h:th};
   if(bg){
     if(occupied.some(o=>box.x<o.x+o.w&&box.x+box.w>o.x&&box.y<o.y+o.h&&box.y+box.h>o.y))return false;
     occupied.push(box);
     ctx.fillStyle=bg;ctx.fillRect(box.x,box.y,box.w,box.h);
   }
   ctx.fillStyle=color;ctx.fillText(text,x,y);return true;
 }
 function marker(p,color,letter){
   const x=p.x*view.scale+view.x,y=p.y*view.scale+view.y;
   ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
   ctx.lineWidth=3;ctx.strokeStyle="#fff";ctx.stroke();
   ctx.fillStyle=color==="#8db7ff"?"#0b0b0c":"#fff";ctx.font="700 12px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(letter,x,y+.5);
 }
 const special=allPlaces.filter(p=>p.areaId===activeArea&&!["booth","hall","custom"].includes(p.category));
 for(const p of special){
   if(p.id==="restroom"||p.id==="linq")continue;
   const x=p.x*view.scale+view.x,y=p.y*view.scale+view.y;
   ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fillStyle=p.category==="food"?"#a1a1a6":p.category==="event"?"#a1a1a6":"#a1a1a6";ctx.fill();
 }
 for(const b of a.booths){
   const p=b.place,x=(p.x*view.scale+view.x),y=(p.y*view.scale+view.y);
   const bw=b.w*view.scale,bh=b.h*view.scale;
   if(b.booth==="41935"){
     textBox("CYELEE 41935",x,y-14,"700 12px Arial","#0b0b0c","#c8a24a");
   }else if(bw>23&&bh>12&&b.booth){
     textBox(b.booth,x,bh>28?y-7:y,"700 10px Arial",selected===p?"#ffffff":"#f2f2f2");
     if(bh>28&&bw>40){
       let name=p.name;
       while(name.length>3&&ctx.measureText(name).width>bw-5)name=name.slice(0,-1);
       if(name!==p.name)name=name.slice(0,-1)+"…";
       textBox(name,x,y+7,"700 10px Arial",selected===p?"#ffffff":"#f2f2f2");
     }
   }
 }
 for(const p of special){
   if(p.id==="restroom"||p.id==="linq")continue;
   if(view.scale<.22&&!["food","entrance-1","entrance-2","entrance-3","bridge-2","bridge-3"].includes(p.id))continue;
   const x=p.x*view.scale+view.x,y=p.y*view.scale+view.y;
   if(x<0||y<0||x>w||y>h)continue;
   const name=p.name.length>32?p.name.slice(0,31)+"…":p.name;
   textBox(name,Math.max(45,Math.min(w-45,x)),y-15,"600 11px Arial","#f2f2f2","rgba(11,11,12,.94)");
 }
 for(const s of route?route.segments:[]){
   if(s.areaId!==activeArea)continue;
   const i=s.index;
   if(i>0&&s.points.length)marker(s.points[0],"#1a75cf","S");
   if(s.transition&&s.points.length)marker(s.points[s.points.length-1],"#3a3a40","→");
 }
 if(start&&start.areaId===activeArea)marker(start,"#1a75cf","S");
 if(destination&&destination.areaId===activeArea)marker(destination,"#1a75cf","D");
}

$("floors").addEventListener("click",e=>{
 const b=e.target.closest("[data-area]");if(!b)return;
 activeArea=Number(b.dataset.area);selected=null;$("selected").hidden=true;
 if(route){const i=route.segments.findIndex(s=>s.areaId===activeArea);if(i>=0)routeLeg=i;}
 fit();
 if(category==="booth"&&!$("browse").hidden)browse("booth");
});
function zoom(factor,x=map.clientWidth/2,y=map.clientHeight/2){
 const next=Math.max(.04,Math.min(5,view.scale*factor));
 const k=next/view.scale;
 view.x=x-(x-view.x)*k;view.y=y-(y-view.y)*k;view.scale=next;draw();
}
$("zoom-in").onclick=()=>zoom(1.4);
$("zoom-out").onclick=()=>zoom(1/1.4);
$("fit").onclick=fit;
canvas.addEventListener("wheel",e=>{
 e.preventDefault();const r=canvas.getBoundingClientRect();
 zoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top);
},{passive:false});
canvas.addEventListener("keydown",e=>{
 if(e.key==="+"||e.key==="=")zoom(1.3);
 else if(e.key==="-")zoom(1/1.3);
 else if(e.key==="ArrowLeft")view.x+=50;
 else if(e.key==="ArrowRight")view.x-=50;
 else if(e.key==="ArrowUp")view.y+=50;
 else if(e.key==="ArrowDown")view.y-=50;
 else return;
 e.preventDefault();draw();
});

const pointers=new Map();
let gesture=null;
canvas.addEventListener("pointerdown",e=>{
 canvas.setPointerCapture(e.pointerId);
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===1)gesture={x:e.clientX,y:e.clientY,moved:false};
 if(pointers.size===2){gesture.moved=true;gesture.pinch=pinch();}
});
function pinch(){
 const [a,b]=[...pointers.values()];
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
}
canvas.addEventListener("pointermove",e=>{
 if(!pointers.has(e.pointerId))return;
 const old=pointers.get(e.pointerId);
 pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(pointers.size===2&&gesture){
   const p=pinch();
   if(gesture.pinch){
     const r=canvas.getBoundingClientRect();
     view.x+=p.x-gesture.pinch.x;view.y+=p.y-gesture.pinch.y;
     zoom(p.d/Math.max(1,gesture.pinch.d),p.x-r.left,p.y-r.top);
   }
   gesture.pinch=p;gesture.moved=true;
 }else if(gesture){
   if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>6)gesture.moved=true;
   if(gesture.moved){view.x+=e.clientX-old.x;view.y+=e.clientY-old.y;}
 }
 draw();
});
function pointerEnd(e){
 if(!pointers.has(e.pointerId))return;
 pointers.delete(e.pointerId);
 if(e.type!=="pointercancel"&&gesture&&!gesture.moved&&pointers.size===0&&ready){
   const r=canvas.getBoundingClientRect();
   tap({x:(e.clientX-r.left-view.x)/view.scale,y:(e.clientY-r.top-view.y)/view.scale});
 }
 if(pointers.size===0)gesture=null;
 else if(gesture){gesture.pinch=null;gesture.moved=true;}
}
canvas.addEventListener("pointerup",pointerEnd);
canvas.addEventListener("pointercancel",pointerEnd);

function tap(point){
 const a=areas.get(activeArea);
 if(point.x<0||point.y<0||point.x>a.width||point.y>a.height)return;
 let hit=null;
 if(mode!=="start"){
   const special=allPlaces.filter(p=>p.areaId===activeArea&&!["booth","hall","custom"].includes(p.category));
   hit=special.find(p=>distance(p,point)*view.scale<13)||null;
 }
 if(!hit){
   const b=[...a.booths].reverse().find(b=>point.x>=b.x&&point.x<=b.x+b.w&&point.y>=b.y&&point.y<=b.y+b.h);
   if(b)hit=b.place;
 }
 if(!hit){
   const near=nearest(activeArea,point);
   hit={id:"custom",areaId:activeArea,x:point.x,y:point.y,name:near?"Point near booth "+near.booth:"Selected point on map",category:"custom",hall:a.name};
 }
 if(mode==="start"){setStart(hit);return;}
 if(mode==="end"){setDestination(hit);return;}
 selected=hit;
 const box=$("selected");
 box.innerHTML='<button type="button" class="selected-close" aria-label="Close selected location">×</button><strong>'+esc(hit.name)+'</strong><span>'+esc(subtitle(hit))+'</span><div><button type="button" id="select-start">I’m here</button><button type="button" id="select-end" class="primary">Directions here</button></div>'+boothCalendarHtml(hit)+
   (hit.url?'<a href="'+esc(hit.url)+'" target="_blank" rel="noopener noreferrer">Exhibitor profile</a>':"");
 box.hidden=false;
 box.querySelector(".selected-close").onclick=()=>{selected=null;box.hidden=true;draw();};
 if(window.shotMapPlan)window.shotMapPlan.decorateSelected(box,hit);
 $("select-start").onclick=()=>setStart(hit);
 $("select-end").onclick=()=>setDestination(hit);
 draw();
}

$("pick-start").onclick=()=>{
 setMode("start");closeResults();
 map.scrollIntoView({behavior:"smooth",block:"center"});
};
document.querySelector(".mode").addEventListener("click",e=>{const b=e.target.closest("[data-mode]");if(b)setMode(b.dataset.mode);});
$("swap").onclick=()=>{
 if(!start||!destination){toast("Choose both a starting point and a destination to swap them.");return;}
 [start,destination]=[destination,start];closeResults();calculate();
};
function clearAll(){
  start=null;destination=null;route=null;selected=null;routeLeg=0;category=null;
  $("selected").hidden=true;$("selected").innerHTML="";
  $("start").value="";$("destination").value="";
  closeResults();
  $("start-results").innerHTML="";$("destination-results").innerHTML="";
  $("legs").innerHTML="";$("steps").innerHTML="";
  $("directions-title").textContent="";$("summary").textContent="";
  $("directions").hidden=true;
  $("location-hint").hidden=true;$("location-hint").innerHTML="";
  $("locate").disabled=false;
  if(geoWatchId!==null&&navigator.geolocation){try{navigator.geolocation.clearWatch(geoWatchId);}catch{}geoWatchId=null;}
  setMode("select");
  clearSavedState();
  try{
    const u=new URL(location.href);
    if(["booth","from","to","here","event"].some(k=>u.searchParams.has(k))){
      u.searchParams.delete("booth");u.searchParams.delete("from");u.searchParams.delete("to");u.searchParams.delete("here");u.searchParams.delete("event");
      history.replaceState(null,"",u.pathname+(u.search?u.search:"")+u.hash);
    }
  }catch{}
  renderCategories();
  syncMobileRouteBar();
  hideHerePrompt();
  syncDestinationCalendar();
  syncDirectionsCalendar();
  calculate(true);
  browse("entrance",true);
  fit();
}
$("clear").onclick=clearAll;
$("directions").addEventListener("click",e=>{
 const b=e.target.closest("[data-leg]");if(b)showLeg(Number(b.dataset.leg));
});
$("visit-cyelee").onclick=()=>{if(ready)setDestination(boothPlaces.get("41935"));};

function meters(lat1,lon1,lat2,lon2){
 const rad=Math.PI/180,dlat=(lat2-lat1)*rad,dlon=(lon2-lon1)*rad;
 const h=Math.sin(dlat/2)**2+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dlon/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
const VENETIAN_VENUE = { name:"the Venetian Expo", areaId:1, lat:36.12167, lng:-115.16583, minLat:36.1200, maxLat:36.1236, minLng:-115.1682, maxLng:-115.1625 };
const CAESARS_VENUE  = { name:"Caesars Forum",     areaId:3, lat:36.11861, lng:-115.16639, minLat:36.1170, maxLat:36.1197, minLng:-115.1678, maxLng:-115.1642 };
function inBounds(lat,lng,b){return lat>=b.minLat&&lat<=b.maxLat&&lng>=b.minLng&&lng<=b.maxLng;}
function detectVenue(latitude,longitude,accuracy=30){
  const inV=inBounds(latitude,longitude,VENETIAN_VENUE);
  const inC=inBounds(latitude,longitude,CAESARS_VENUE);
  const vDist=meters(latitude,longitude,VENETIAN_VENUE.lat,VENETIAN_VENUE.lng);
  const cDist=meters(latitude,longitude,CAESARS_VENUE.lat,CAESARS_VENUE.lng);
  if(Math.min(vDist,cDist)>2500)return {status:"far",vDist,cDist};
  const lowAcc=typeof accuracy==="number"&&accuracy>150;
  const borderline=!inV&&!inC&&Math.abs(vDist-cDist)<120;
  if(lowAcc||borderline||(inV&&inC)){
    return {status:"ambiguous",nearestAreaId:vDist<=cDist?1:3,vDist,cDist,accuracy};
  }
  if(inV)return {status:"matched",areaId:1,inside:true,vDist,cDist,accuracy};
  if(inC)return {status:"matched",areaId:3,inside:true,vDist,cDist,accuracy};
  return {status:"matched",areaId:vDist<=cDist?1:3,inside:false,vDist,cDist,accuracy};
}
$("locate").onclick=()=>{
 const box=$("location-hint");box.hidden=false;
 if(!navigator.geolocation){box.textContent="Location is unavailable in this browser. Choose a booth or tap the map instead.";return;}
 box.textContent="Checking your location…";
 $("locate").disabled=true;
 navigator.geolocation.getCurrentPosition(pos=>{
   $("locate").disabled=false;
   const {latitude,longitude,accuracy}=pos.coords;
   const det=detectVenue(latitude,longitude,accuracy);
   if(det.status==="far"){
     box.textContent="Your location appears to be away from the show venues. Choose your starting point manually or tap the map.";
     return;
   }
   const venPlace=places.get(gate[1].id);
   const caePlace=places.get(gate[3].id);
   const accFt=Math.round((accuracy||0)*3.281);
   if(det.status==="ambiguous"){
     box.innerHTML='<p>Your GPS signal is near the Venetian Expo / Caesars Forum campus (accuracy about '+accFt+' ft), so we can’t be sure which hall you’re in. Confirm your venue:</p><div class="geo-actions"><button type="button" id="use-ven">Venetian Expo — '+esc(venPlace.name)+'</button><button type="button" id="use-cae" class="secondary">Caesars Forum — '+esc(caePlace.name)+'</button></div>';
     $("use-ven").onclick=()=>{box.hidden=true;setStart(venPlace);};
     $("use-cae").onclick=()=>{box.hidden=true;setStart(caePlace);};
     return;
   }
   const primary=det.areaId===1?venPlace:caePlace;
   const other=det.areaId===1?caePlace:venPlace;
   const primaryName=det.areaId===1?"the Venetian Expo":"Caesars Forum";
   const otherName=det.areaId===1?"Caesars Forum":"Venetian Expo";
   box.innerHTML='<p>Your location '+(det.inside?"is inside ":"suggests you are near ")+primaryName+' (accuracy about '+accFt+' ft). GPS cannot reliably identify your indoor floor or aisle.</p><div class="geo-actions"><button type="button" id="use-hint">Start at '+esc(primary.name)+'</button><button type="button" id="use-other" class="secondary">Switch to '+otherName+'</button></div>';
   $("use-hint").onclick=()=>{box.hidden=true;setStart(primary);};
   $("use-other").onclick=()=>{box.hidden=true;setStart(other);};
 },err=>{
   $("locate").disabled=false;
   box.textContent=err.code===1?"Location permission was not granted. Choose a booth or tap the map instead.":"Could not determine your location. Choose a booth or tap the map instead.";
 },{enableHighAccuracy:true,timeout:10000,maximumAge:30000});
};

let toastTimer;
function toast(text){
 $("toast").textContent=text;$("toast").hidden=false;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").hidden=true,3000);
}
function buildShareUrl(){
  const base="https://www.cyeleeoptics.com/cyeleeggwmap";
  if(start&&destination){
    const fromVal=encodePlace(start), toVal=encodePlace(destination);
    if(fromVal&&toVal)return base+"?from="+encodeURIComponent(fromVal)+"&to="+encodeURIComponent(toVal);
  }
  if(destination){
    if(destination.booth)return base+"?booth="+encodeURIComponent(destination.booth);
    if(destination.id)return base+"?to="+encodeURIComponent(destination.id);
  }
  if(start){
    const fromVal=encodePlace(start);
    if(fromVal)return base+"?from="+encodeURIComponent(fromVal);
  }
  return base;
}
$("share").onclick=async()=>{
 const url=buildShareUrl();
 try{
   if(navigator.share)await navigator.share({title:"Cyelee & GGW Interactive SHOT Show Map",url});
   else{await navigator.clipboard.writeText(url);toast("Link copied.");}
 }catch(e){
   if(e.name!=="AbortError")toast("Could not open sharing. The map link is "+url);
 }
};
function dialog(title,html){
 $("dialog-title").textContent=title;$("dialog-content").innerHTML=html;
 $("info-dialog").showModal();
}
function renderPartnerDeals(){
 const root=$("partner-deals-list");
 if(!root)return;
 const visibleDeals=deals.filter(d=>d.active!==false&&((d.codes&&d.codes.length)||String(d.offer||"").trim()));
 root.innerHTML=visibleDeals.length?visibleDeals.map(d=>{
   const booth=(d.booths||[]).find(b=>boothPlaces.has(String(b).toUpperCase()));
   const codes=(d.codes||[]).map(c=>'<div class="popup-code-row"><p>'+esc(c.offer||"")+'</p><div class="popup-code-line"><span class="popup-code">'+esc(c.code)+'</span><button type="button" class="popup-copy" data-copy="'+esc(c.code)+'" aria-label="Copy code '+esc(c.code)+' for '+esc(d.brand)+'">Copy</button></div></div>').join("");
   return '<article class="popup-deal"><h3>'+esc(d.brand)+'</h3>'+codes+(d.offer?'<p>'+esc(d.offer)+'</p>':"")+'<div class="popup-deal-links">'+
   (/^https:\/\//.test(d.url||"")?'<a href="'+esc(d.url)+'" target="_blank" rel="noopener noreferrer" aria-label="View deal from '+esc(d.brand)+'">View deal</a>':"")+
   (/^https:\/\//.test(d.secondaryUrl||"")?'<a href="'+esc(d.secondaryUrl)+'" target="_blank" rel="noopener noreferrer">More offers</a>':"")+
   (booth?'<button type="button" class="popup-link" data-deal="'+esc(booth)+'">Directions to booth '+esc(booth)+'</button>':"")+
   '</div></article>';
 }).join(""):"<p>No partner deals are available.</p>";
}
const mapPopupOpeners=new Map();
function openMapPopup(id,opener){
 const d=$(id);if(!d)return;
 mapPopupOpeners.set(id,opener||document.activeElement);
 if(!d.open)d.showModal();
}
document.querySelectorAll("dialog.map-popup").forEach(d=>{
 let downOutside=false;
 const outside=e=>{
   if(e.target!==d)return false;
   const r=d.getBoundingClientRect();
   return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;
 };
 d.addEventListener("pointerdown",e=>{downOutside=outside(e);});
 d.addEventListener("click",e=>{if(downOutside&&outside(e))d.close();downOutside=false;});
 d.querySelectorAll("[data-close-popup]").forEach(b=>b.addEventListener("click",()=>d.close()));
 d.addEventListener("close",()=>{const o=mapPopupOpeners.get(d.id);if(o&&o.focus)o.focus({preventScroll:true});});
});
if($("shopify-deals-open"))$("shopify-deals-open").addEventListener("click",e=>openMapPopup("shopify-deals-dialog",e.currentTarget));

async function copyPartnerCode(code,button){
 let ok=false;
 try{
   if(navigator.clipboard&&window.isSecureContext){await navigator.clipboard.writeText(code);ok=true;}
 }catch(e){}
 if(!ok){
   const area=document.createElement("textarea");
   area.value=code;area.setAttribute("readonly","");
   area.style.position="fixed";area.style.opacity="0";
   (button.closest("dialog")||document.body).appendChild(area);
   area.select();
   try{ok=document.execCommand("copy");}catch(e){}
   area.remove();button.focus({preventScroll:true});
 }
 button.textContent=ok?"Copied":"Copy failed";
 const status=$("copy-status");
 if(status)status.textContent=ok?"Copied "+code:"Could not copy "+code+". Select the code to copy it.";
 clearTimeout(button._copyTimer);
 button._copyTimer=setTimeout(()=>{button.textContent="Copy";},2000);
}
const dealsDialog=$("shopify-deals-dialog");
if(dealsDialog)dealsDialog.addEventListener("click",e=>{
 const c=e.target.closest("[data-copy]");
 if(c){copyPartnerCode(c.dataset.copy,c);return;}
 const b=e.target.closest("[data-deal]");
 if(b){dealsDialog.close();setDestination(boothPlaces.get(b.dataset.deal.toUpperCase()));}
});
document.addEventListener("click",e=>{
 document.querySelectorAll("details.header-more[open]").forEach(d=>{
   if(!d.contains(e.target)||e.target.closest(".header-menu button,.header-menu a"))d.removeAttribute("open");
 });
});
document.addEventListener("keydown",e=>{
 if(e.key!=="Escape")return;
 document.querySelectorAll("details.header-more[open]").forEach(d=>{
   d.removeAttribute("open");d.querySelector("summary").focus();
 });
});
(()=>{
 const st=$("status");if(!st)return;
 const generic=new Set(["Select a starting point and destination to draw walking directions.","Choose your starting point or tap a location on the map.","Choose where you are standing to draw your route.","Now choose a destination or tap the map."]);
 const sync=()=>st.classList.toggle("status-quiet",generic.has(st.textContent.trim()));
 new MutationObserver(sync).observe(st,{childList:true,characterData:true,subtree:true});
 sync();
})();

const photosButton=$("photos-open");
if(!SHOW_FLOOR_PHOTOS){const about=document.querySelector(".about-offline");if(about)about.innerHTML=about.innerHTML.replace("deals and photos","and deals");}
if(!SHOW_PARTNER_DEALS){
  const dealsBox=document.getElementById("partner-deals");
  if(dealsBox)dealsBox.hidden=true;
  const dealsDialogEl=document.getElementById("shopify-deals-dialog");
  if(dealsDialogEl){dealsDialogEl.hidden=true;dealsDialogEl.removeAttribute("open");}
  const aboutDeals=document.getElementById("about-deals");
  if(aboutDeals)aboutDeals.hidden=true;
  const about=document.querySelector(".about-offline");
  if(about)about.innerHTML=about.innerHTML.replace(", deals and photos"," and photos").replace("deals and photos","photos").replace(", and deals","").replace(" and deals","").replace("deals and ","");
}else{
  const dealsBox=document.getElementById("partner-deals");
  if(dealsBox)dealsBox.hidden=false;
  const dealsDialogEl=document.getElementById("shopify-deals-dialog");
  if(dealsDialogEl)dealsDialogEl.hidden=false;
}
if(photosButton){
 photosButton.hidden=!SHOW_FLOOR_PHOTOS;
 if(SHOW_FLOOR_PHOTOS){
$("photos-open").onclick=()=>{
 dialog("Floor photos",feed.map(p=>'<figure><img class="feed-photo" src="'+esc(/^https?:\/\/|^[a-z0-9_./-]+$/i.test(assets[p.photoUrl]||"")?assets[p.photoUrl]:"") +'" alt="'+esc(p.caption||"Floor photo")+'"><figcaption>'+esc(p.caption)+" · "+esc(p.displayName)+'</figcaption></figure>').join("")||"<p>No floor photos are available.</p>");
};
 }
}
$("dialog-content").addEventListener("click",e=>{
 const b=e.target.closest("[data-deal]");
 if(b){$("info-dialog").close();setDestination(boothPlaces.get(b.dataset.deal.toUpperCase()));}
});
$("dialog-close").onclick=()=>$("info-dialog").close();
$("info-dialog").addEventListener("click",e=>{if(e.target===$("info-dialog"))$("info-dialog").close();});

const mapData=new Map();
const mapDataText=new Map();
const mapDataRefresh=new Map();
const changedMapData=new Set();
let mapDataTimer=null;
function rememberMapData(key,value){mapData.set(key,value);mapDataText.set(key,JSON.stringify(value));}

async function load(key){
 const url=new URL(assets[key],document.baseURI).href;
 const readCache=async()=>{
   if(!("caches" in window))return null;
   try{
     const names=(await caches.keys()).filter(n=>n.startsWith("cyelee-ggw-shot-map-"));
     names.sort((a,b)=>(parseInt(b.split("v").pop(),10)||0)-(parseInt(a.split("v").pop(),10)||0));
     for(const name of names){
       const hit=await (await caches.open(name)).match(url,{ignoreSearch:true});
       if(hit&&hit.ok){try{return {value:await hit.json()};}catch(_){}}
     }
   }catch(_){}
   return null;
 };
 const sameOrigin=new URL(url).origin===location.origin;
 if(!sameOrigin){
   const r=await fetch(assets[key]);
   if(!r.ok)throw new Error("Unable to load "+key+" ("+r.status+")");
   return r.json();
 }
 const cached=await readCache();
 if(cached){
   rememberMapData(key,cached.value);
   setTimeout(()=>refreshMapData(key),0);
   return cached.value;
 }
 try{
   const r=await fetch(url,refreshOptions());
   if(!r.ok)throw new Error("Unable to load "+key+" ("+r.status+")");
   const value=await r.json();
   rememberMapData(key,value);
   return value;
 }catch(err){
   const fallback=await readCache();
   if(fallback){rememberMapData(key,fallback.value);return fallback.value;}
   throw err;
 }
}
function refreshOptions(signal){
 const controlled=!!navigator.serviceWorker?.controller;
 return {cache:"no-cache",...(signal?{signal}:{}),...(controlled?{headers:{"X-Shot-Map-Refresh":"1"}}:{})};
}
function refreshMapData(key){
 if(mapDataRefresh.has(key))return mapDataRefresh.get(key);
 if(!navigator.onLine)return Promise.resolve();
 const task=(async()=>{
   const controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),15000);
   try{
     const url=new URL(assets[key],document.baseURI).href;
     const r=await fetch(url,refreshOptions(controller.signal));
     if(!r.ok)return;
     const value=await r.json();
     if(key==="data/floorplan.json"&&!Array.isArray(value?.areas))return;
     if(key==="data/exhibitors.json"&&!Array.isArray(value?.exhibitors))return;
     if(!navigator.serviceWorker?.controller&&"caches" in window){
       const names=(await caches.keys()).filter(n=>n.startsWith("cyelee-ggw-shot-map-"));
       names.sort((a,b)=>(parseInt(b.split("v").pop(),10)||0)-(parseInt(a.split("v").pop(),10)||0));
       if(names.length)await (await caches.open(names[0])).put(url,new Response(JSON.stringify(value),{headers:{"Content-Type":"application/json"}}));
     }
     if(JSON.stringify(value)!==mapDataText.get(key)){
       rememberMapData(key,value);
       changedMapData.add(key);
       clearTimeout(mapDataTimer);
       mapDataTimer=setTimeout(applyMapDataChanges,50);
     }
   }catch(_){
     // Saved data remains available when a background refresh fails.
   }finally{
     clearTimeout(timeout);
     mapDataRefresh.delete(key);
   }
 })();
 mapDataRefresh.set(key,task);
 return task;
}
function applyMapDataChanges(){
 if(!ready){mapDataTimer=setTimeout(applyMapDataChanges,200);return;}
 try{
   const changed=new Set(changedMapData);changedMapData.clear();
   let rebuilt=false;
   if(changed.has("data/floorplan.json")||changed.has("data/exhibitors.json")){
     const before={areas:new Map(areas),places:new Map(places),booths:new Map(boothPlaces),all:allPlaces};
     const originals=[start,destination,selected];
     try{
       areas.clear();places.clear();boothPlaces.clear();allPlaces=[];
       initialize(JSON.parse(mapDataText.get("data/floorplan.json")),JSON.parse(mapDataText.get("data/exhibitors.json")));
       rebuilt=true;
     }catch(_){
       areas.clear();places.clear();boothPlaces.clear();
       before.areas.forEach((v,k)=>areas.set(k,v));
       before.places.forEach((v,k)=>places.set(k,v));
       before.booths.forEach((v,k)=>beforePlacesFallback(k,v));
       allPlaces=before.all;
     }
     if(rebuilt){
       const remap=p=>p?(places.get(p.id)||(p.category==="custom"?p:null)):null;
       const startText=$("start").value,endText=$("destination").value;
       const oldView={...view},oldArea=activeArea,showingBrowse=!$("browse").hidden;
       [start,destination,selected]=originals.map(remap);
       if(originals[2]&&!selected){$("selected").hidden=true;$("selected").innerHTML="";}
       calculate(false);
       $("start").value=startText;$("destination").value=endText;
       if(showingBrowse){$("browse").hidden=false;$("directions").hidden=true;}
       activeArea=areas.has(oldArea)?oldArea:areas.keys().next().value;
       view=oldView;syncFloors();draw();
     }
   }
   if(changed.has("data/deals.json")){deals=mapData.get("data/deals.json")?.deals||[];renderPartnerDeals();}
   if(changed.has("data/feed.json"))feed=mapData.get("data/feed.json")?.posts||[];
   if(changed.has("data/events.json"))eventsSchedule=mapData.get("data/events.json");
   if(changed.has("data/updates.json")){
     const data=mapData.get("data/updates.json");
     liveUpdates=Array.isArray(data)?data:(Array.isArray(data?.updates)?data.updates.filter(u=>u&&typeof u==="object"):[]);
   }
   if(category&&!$("browse").hidden&&(rebuilt||(changed.has("data/events.json")&&category==="event")||(changed.has("data/updates.json")&&category==="updates"))){
     const scroll=$("categories").scrollLeft;
     browse(category,true);
     $("categories").scrollLeft=scroll;
   }
   window.dispatchEvent(new CustomEvent("shotmap:data-updated",{detail:[...changed]}));
 }catch(err){console.warn("Could not apply refreshed map data",err);}
}
function beforePlacesFallback(k,v){boothPlaces.set(k,v);}
window.addEventListener("shotmap:refresh-data",()=>{
 for(const key of mapData.keys())refreshMapData(key);
});

function applyUrlParams(){
  const params=new URLSearchParams(location.search);
  const hereParam=params.get("here");
  const fromParam=hereParam||params.get("from");
  const toParam=params.get("to")||params.get("booth");
  const fromPlace=fromParam?resolvePlaceParam(fromParam):null;
  const toPlace=toParam?resolvePlaceParam(toParam):null;
  if(fromPlace)start=fromPlace;
  if(toPlace)destination=toPlace;
  if(start&&destination){
    calculate();
    if(route){$("browse").hidden=true;$("directions").hidden=false;}
    return true;
  }
  if(destination){
    calculate();
    focusPlace(destination);
    return true;
  }
  if(start){
    calculate();
    focusPlace(start);
    return true;
  }
  return false;
}
async function init(){
 try{
   const [floor,ex]=await Promise.all([load("data/floorplan.json"),load("data/exhibitors.json")]);
   initialize(floor,ex);
   ready=true;
   sizeMap();renderCategories();fit();
   clearSavedState();
   const hadParams=applyUrlParams();
   if(!hadParams)calculate();
   browse("entrance",true);
   if(shotMapPlan&&shotMapPlan.hasImport())shotMapPlan.showImport();
   if(route){$("browse").hidden=true;$("directions").hidden=false;}
   else if(destination){focusPlace(destination);}
   else if(start){focusPlace(start);}
   const bootParams=new URLSearchParams(location.search);
   if(bootParams.get("here")&&start&&!destination)showHerePrompt(start);
   document.body.dataset.ready="true";
   load("data/updates.json").then(data=>{
     liveUpdates=Array.isArray(data)?data:(Array.isArray(data?.updates)?data.updates.filter(u=>u&&typeof u==="object"):[]);
     if(category==="updates"&&!$("browse").hidden&&liveUpdates.length)browse("updates",true);
   }).catch(()=>{});
   const extras=await Promise.allSettled([SHOW_PARTNER_DEALS?load("data/deals.json"):Promise.resolve({deals:[]}),SHOW_FLOOR_PHOTOS?load("data/feed.json"):Promise.resolve({posts:[]}),load("data/events.json")]);
   if(extras[0].status==="fulfilled"){deals=extras[0].value.deals||[];renderPartnerDeals();}
   if(extras[1].status==="fulfilled")feed=extras[1].value.posts||[];
   if(extras[2].status==="fulfilled"){eventsSchedule=extras[2].value;const eid=new URLSearchParams(location.search).get("event");if(eid)openLinkedEvent(eid);else if(category==="event")browse("event",true);}
 }catch(err){
   console.error(err);
   const st=$("status");st.textContent="The floor plan could not be loaded. ";
   const retry=document.createElement("button");retry.type="button";retry.id="retry";retry.className="text-button";retry.textContent="Try again";
   retry.onclick=()=>location.reload();st.appendChild(retry);
 }
}
let shotMapPlan=null;
function setupPlan(){
  shotMapPlan=installPlan({
    $,esc,
    category:()=>category,
    browse:(c,initial)=>browse(c,initial),
    search,
    subtitle,
    encodePlace,
    resolvePlace:resolvePlaceParam,
    resolveEventPlace,
    placeById:id=>places.get(id)||null,
    findEvent:findEventById,
    parseClock,
    planRoute:(a,b)=>planRoute(areas,a,b),
    feetText,
    toast,
    pageUrl:()=>"https://www.cyeleeoptics.com/cyeleeggwmap",
    showRoute:(a,b)=>{start=a;destination=b;calculate();$("browse").hidden=false;$("directions").hidden=true;}
  });
  window.shotMapPlan=shotMapPlan;
}
setupPlan();
setupCombo("start");setupCombo("destination");
let lastSize="";
new ResizeObserver(()=>{
 const size=map.clientWidth+"x"+map.clientHeight;
 if(size===lastSize)return;
 lastSize=size;sizeMap();
 if(ready){if(route)showLeg(routeLeg);else if(destination)focusPlace(destination);else if(start)focusPlace(start);else fit();}
}).observe(map);
init();

window.cyeleeMap = {
 get state(){return {ready,start,destination,route,activeArea,view,eventDayFilter};},
 search,
 detectVenue,
 buildShareUrl,
 clearAll,
 get places(){return allPlaces;}
};

window.addEventListener("orientationchange",()=>{setTimeout(()=>{if(ready){sizeMap();draw();}},150);});
window.addEventListener("popstate",()=>{if(!ready)return;start=null;destination=null;route=null;if(!applyUrlParams()){clearAll();}});
