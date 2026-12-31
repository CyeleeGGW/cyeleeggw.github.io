
import { buildGrid, walk, distance, cleanName } from "./routing.js";

const $ = id => document.getElementById(id);
const assets = window.CYELEE_GGW_ASSETS;
const PAGE = "https://www.cyeleeoptics.com/pages/cyelee-ggw-map";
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
let deals = [], feed = [];
const canvas = $("canvas"), ctx = canvas.getContext("2d"), map = $("map");
let view = { scale: 1, x: 0, y: 0 };
let frame = 0;
const shortNames = { 1:"Venetian Level 1", 2:"Venetian Level 2", 3:"Caesars Forum", 4:"Venetian Level 5", 7:"Level 5 Reloaded" };

const gate = {
  1: { id:"entrance-1", areaId:1, name:"Main Entrance / Exit", x:1968, y:2420 },
  2: { id:"entrance-2", areaId:2, name:"Level 2 Escalator Entrance", x:1450, y:2460 },
  3: { id:"entrance-3", areaId:3, name:"Caesars Forum Registration / Lobby", x:1760, y:520 },
  4: { id:"entrance-4", areaId:4, name:"Level 5 Elevators", x:1800, y:2000 },
  7: { id:"entrance-7", areaId:7, name:"Level 5 Reloaded Elevators", x:1620, y:1620 }
};
const esc1 = {id:"esc-1",areaId:1,name:"Level 1 Escalators",x:1968,y:2460};
const esc2 = {id:"esc-2",areaId:2,name:"Level 2 Escalators",x:1450,y:2460};
const bridge2 = {id:"bridge-2",areaId:2,name:"SHOT Bridge",x:820,y:1680};
const bridge3 = {id:"bridge-3",areaId:3,name:"SHOT Bridge",x:2100,y:2140};

function add(p) {
  p.category = p.category || "booth";
  p.aliases = p.aliases || [];
  const a = areas.get(p.areaId);
  p.hall = a ? a.name : "";
  p.search = (p.name + " " + (p.booth || "") + " " + p.aliases.join(" ") + " " + p.hall + " " + p.category + " " + (p.keywords || "")).toLowerCase();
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
function label(p){
  if(!p)return "";
  return p.booth && p.category==="booth" && !p.name.startsWith("Booth ") ? p.name+" ("+p.booth+")" : p.name;
}
function nearest(areaId,p,exclude){
  let best=null,bd=Infinity;
  for(const b of areas.get(areaId).booths){
    if(!b.booth || b===exclude)continue;
    const dx=Math.max(b.x-p.x,0,p.x-b.x-b.w),dy=Math.max(b.y-p.y,0,p.y-b.y-b.h);
    const d=Math.hypot(dx,dy);
    if(d<bd){bd=d;best=b;}
  }
  return best;
}
function categoryPlaces(c){
  return allPlaces.filter(p=>p.category===c || (p.secondary||[]).includes(c));
}
function search(query,limit=12){
  const q=query.trim().toLowerCase();
  if(!q){
    const nearby=places.get(gate[activeArea].id);
    return allPlaces.filter(p=>p.category!=="booth"&&p.category!=="hall"&&p.areaId===activeArea).slice(0,limit).concat(
      category==="booth"?[]:[]
    ).sort((a,b)=>distance(a,nearby)-distance(b,nearby));
  }
  const terms=q.split(/\s+/);
  const results=[];
  for(const p of allPlaces){
    if(!terms.every(t=>p.search.includes(t)))continue;
    const n=p.name.toLowerCase(), b=(p.booth||"").toLowerCase();
    let score=10;
    if(b===q)score=0;
    else if(n===q)score=1;
    else if(n.startsWith(q))score=2;
    else if(p.aliases.some(a=>a.toLowerCase().startsWith(q)))score=3;
    else if(n.includes(q))score=4;
    else if(b.startsWith(q))score=5;
    else if(p.category!=="booth")score=6;
    if(p.areaId===activeArea)score-=.25;
    if(/^(reserved|available|unnamed space)$/i.test(p.name)&&b!==q)score+=10;
    results.push({p,score});
  }
  results.sort((a,b)=>a.score-b.score||a.p.name.localeCompare(b.p.name));
  return results.slice(0,limit).map(r=>r.p);
}

function categoryName(c){
  return ({booth:"Exhibitor booth",entrance:"Entrance / landmark",hall:"Hall / floor",event:"Event / exhibit",food:"Food",restroom:"Restrooms",amenity:"Amenity",custom:"Selected location"})[c]||"";
}

function transitions(a,b){
  if(a===b)return [];
  const legs=[];
  let current=a;
  function venetianTo(target){
    if(current===target)return;
    const exit=current===1?esc1:current===2?esc2:gate[current];
    const entry=target===1?esc1:target===2?esc2:gate[target];
    let text;
    if((current===1&&target===2)||(current===2&&target===1)){
      text="Take the escalators "+(target===2?"up":"down")+" to "+shortNames[target]+".";
    }else if(target===4||target===7){
      text="Take the Venetian elevators to Level 5, Palazzo Ballroom ("+areas.get(target).name+").";
    }else{
      text="Take the Venetian elevators from Level 5 to "+shortNames[target]+".";
    }
    legs.push({from:current,to:target,exit,entry,text,minutes:(current===1||current===2)&&(target===1||target===2)?3:5});
    current=target;
  }
  if(a===3){
    legs.push({from:3,to:2,exit:bridge3,entry:bridge2,text:"Cross the SHOT Bridge from Caesars Forum to Venetian Expo Level 2.",minutes:12});
    current=2;
    venetianTo(b);
  }else if(b===3){
    venetianTo(2);
    legs.push({from:2,to:3,exit:bridge2,entry:bridge3,text:"Cross the SHOT Bridge from Venetian Expo Level 2 to Caesars Forum.",minutes:12});
  }else venetianTo(b);
  return legs;
}

function feetText(f){
  if(f<10)return "a few feet";
  return (f<100?Math.round(f/5)*5:Math.round(f/10)*10).toLocaleString()+" ft";
}

function walkingSteps(seg){
  const a=areas.get(seg.areaId), pts=seg.points;
  const out=[];
  let chunk=null;
  const chunks=[];
  for(let i=1;i<pts.length;i++){
    const p=pts[i-1],q=pts[i],len=distance(p,q);
    if(!len)continue;
    const dir=[Math.sign(q.x-p.x),Math.sign(q.y-p.y)];
    if(chunk&&chunk.dir[0]===dir[0]&&chunk.dir[1]===dir[1]){
      chunk.len+=len;chunk.end=q;
    }else{
      chunk={dir,len,start:p,end:q};chunks.push(chunk);
    }
  }
  // Combine tiny aisle adjustments into neighboring directions for readable instructions.
  const merged=[];
  for(const c of chunks){
    c.total=c.len;
    merged.push({...c});
  }
  for(let i=0;i<merged.length;i++){
    if(merged.length>1&&merged[i].len/a.pxPerFt<12){
      const j=i===0?1:i-1;
      const target=merged[j],c=merged[i];
      if(i===0)target.start=c.start;else target.end=c.end;
      target.total+=c.total;
      merged.splice(i,1);i--;
    }
  }
  for(let i=0;i<merged.length;i++){
    const c=merged[i];
    const direction=c.dir[0]>0?"right":c.dir[0]<0?"left":c.dir[1]>0?"bottom":"top";
    const near=nearest(seg.areaId,c.end);
    let text;
    if(i===0)text="Walk "+feetText(c.total/a.pxPerFt)+" toward the "+direction+" of the map";
    else{
      const p=merged[i-1].dir;
      const cross=p[0]*c.dir[1]-p[1]*c.dir[0];
      if(cross===0&&p[0]===c.dir[0]&&p[1]===c.dir[1])text="Continue "+feetText(c.total/a.pxPerFt)+" toward the "+direction+" of the map";
      else text="Turn "+(cross>0?"right":cross<0?"left":"around")+" and walk "+feetText(c.total/a.pxPerFt);
    }
    if(near)text+=", near booth "+near.booth;
    out.push({text:text+".",leg:seg.index});
  }
  return out;
}

function calculate(){
  if(!ready)return;
  $("start").value=label(start);
  $("destination").value=label(destination);
  route=null;
  if(!start||!destination){
    $("directions").hidden=true;
    $("browse").hidden=false;
    $("status").textContent=!start?(destination?"Choose where you are standing to draw your route.":"Choose your starting point or tap a location on the map."):"Now choose a destination or tap the map.";
    draw();return;
  }
  try{
    const changes=transitions(start.areaId,destination.areaId);
    const segments=[];
    let current=start;
    for(const t of changes){
      segments.push({...walk(areas.get(current.areaId),current,t.exit),transition:t});
      current=t.entry;
    }
    segments.push(walk(areas.get(current.areaId),current,destination));
    const steps=[{text:"Start at "+label(start)+" — "+shortNames[start.areaId]+".",leg:0}];
    segments.forEach((s,i)=>{
      s.index=i;
      steps.push(...walkingSteps(s));
      if(s.transition)steps.push({text:s.transition.text+" Then view "+shortNames[s.transition.to]+".",leg:i+1,transition:true});
    });
    steps.push({text:"Arrive at "+label(destination)+" in "+shortNames[destination.areaId]+".",leg:segments.length-1});
    if(destination.note)steps.push({text:destination.note,leg:segments.length-1});
    const feet=segments.reduce((s,x)=>s+x.feet,0);
    const minutes=Math.max(0,Math.ceil(feet/220+changes.reduce((s,t)=>s+t.minutes,0)));
    route={segments,steps,feet,minutes};
    routeLeg=0;
    $("directions").hidden=false;
    $("browse").hidden=true;
    $("directions-title").textContent=label(destination);
    $("summary").textContent=(minutes? "About "+minutes+(minutes===1?" minute":" minutes"): "You are here")+" · "+feetText(feet)+" across the floor plans";
    $("legs").innerHTML=segments.length>1?segments.map((s,i)=>'<button type="button" data-leg="'+i+'">'+(i+1)+'. '+esc(shortNames[s.areaId])+'</button>').join(""):"";
    $("steps").innerHTML=steps.map(s=>'<li><button type="button" data-leg="'+s.leg+'" class="'+(s.transition?"transition":"")+'">'+esc(s.text)+'</button></li>').join("");
    $("status").textContent="";
    showLeg(0,true);
    save();
  }catch(err){
    console.error(err);
    $("directions").hidden=true;
    $("browse").hidden=false;
    $("status").textContent=err.message;
    draw();
  }
}

function save(){
  try{
    if(start)localStorage.setItem("cyelee-ggw-wayfinding-start",JSON.stringify(start.id));
    if(start&&start.category==="custom")localStorage.setItem("cyelee-ggw-wayfinding-custom",JSON.stringify(start));
  }catch(e){}
}

function setStart(p){
  start=p;selected=null;$("selected").hidden=true;
  setMode("select");closeResults();
  if(!destination){activeArea=p.areaId;fit();}
  calculate();
}
function setDestination(p){
  category=null;renderCategories();
  destination=p;selected=null;$("selected").hidden=true;
  setMode("select");closeResults();
  if(!start){activeArea=p.areaId;fit();}
  calculate();
  if(route&&window.innerWidth<=850){
    map.scrollIntoView({behavior:"smooth",block:"center"});
  }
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
    box.innerHTML=results.length?results.map((p,i)=>'<button type="button" role="option" aria-selected="false" id="'+id+'-option-'+i+'" data-index="'+i+'"><strong>'+esc(p.name)+'</strong><span>'+esc(subtitle(p))+' · '+esc(categoryName(p.category))+(p.aliases.length?' · '+esc(p.aliases.slice(0,2).join(", ")):'')+'</span></button>').join(""):'<p class="empty">No matching locations. Try another name or booth number.</p>';
    box.hidden=false;input.setAttribute("aria-expanded","true");
  }
  function choose(p){
    if(id==="start")setStart(p);else setDestination(p);
    input.blur();
  }
  input.addEventListener("focus",()=>{closeResults();render();input.select();});
  input.addEventListener("input",()=>{closeResults();render();});
  input.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){
      e.preventDefault();
      if(box.hidden)render();
      if(!results.length)return;
      index=e.key==="ArrowDown"?(index+1)%results.length:(index-1+results.length)%results.length;
      [...box.querySelectorAll("button")].forEach((b,i)=>{b.classList.toggle("highlight",i===index);b.setAttribute("aria-selected",String(i===index));});
      const b=box.querySelectorAll("button")[index];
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
    if(ready){$("start").value=label(start);$("destination").value=label(destination);}
  }
});

const categories=[
  ["booth","Exhibitors"],["event","Events & stages"],["hall","Halls & floors"],
  ["food","Food"],["restroom","Restrooms"],["amenity","Amenities"],["entrance","Entrances"]
];
function renderCategories(){
  $("categories").innerHTML=categories.map(c=>'<button type="button" data-category="'+c[0]+'" aria-pressed="'+(category===c[0])+'">'+(c[0]==="food"?"Food":c[1])+'</button>').join("");
}
function browse(c,initial=false){
  if(!ready)return;
  category=c;closeResults();renderCategories();
  let list=categoryPlaces(c);
  if(c==="booth"){
    const origin=start&&start.areaId===activeArea?start:gate[activeArea];
    list=list.filter(p=>p.areaId===activeArea&&!/^reserved$|^available$/i.test(p.name)).sort((a,b)=>distance(a,origin)-distance(b,origin)).slice(0,40);
  }else if(start){
    list.sort((a,b)=>{
      const ca=(a.areaId===start.areaId?0:1);
      return (ca-(b.areaId===start.areaId?0:1)) || ((a.areaId===start.areaId?distance(a,start)/areas.get(a.areaId).pxPerFt:0)-(b.areaId===start.areaId?distance(b,start)/areas.get(b.areaId).pxPerFt:0));
    });
  }
  $("directions").hidden=true;$("browse").hidden=false;
  const names={booth:"Exhibitors near you",event:"Events & exhibition areas",hall:"Halls & floors",food:"Food & dining",restroom:"Restrooms",amenity:"Amenities & lounges",entrance:"Entrances & landmarks"};
  $("browse-title").textContent=names[c];
  let note=c==="booth"?"Showing booths on "+shortNames[activeArea]+". Use the destination search to find any exhibitor.":"Select a destination to draw a route.";
  if(c==="food"||c==="restroom")note="The supplied floor plans mark only the Level 1 food court and restrooms precisely. Other facilities are best located using venue signs or by asking at an information booth.";
  if(c==="event")note="These event locations appear in the supplied floor plan. Check the official event schedule for sessions and stage announcements.";
  if(route)note+=' You can return to your current route below.';
  $("browse-note").textContent=note;
  $("browse-list").innerHTML=(route?'<button type="button" class="back-route" id="back-route">← Back to current directions</button>':"")+
    list.map(p=>'<div class="browse-item"><button type="button" class="browse-go" data-go="'+esc(p.id)+'"><strong>'+esc(p.name)+'</strong><span>'+esc(subtitle(p))+'</span></button><button type="button" class="browse-start" data-start="'+esc(p.id)+'" aria-label="Start at '+esc(p.name)+'">Start here</button></div>').join("");
  if(c==="event")$("browse-list").insertAdjacentHTML("beforeend",'<p><a href="https://shotshow.org/schedule/" target="_blank" rel="noopener noreferrer">View official SHOT Show schedule</a></p>');
  if(!initial&&window.innerWidth<=850)$("browse").scrollIntoView({behavior:"smooth",block:"nearest"});
}
$("categories").addEventListener("click",e=>{const b=e.target.closest("[data-category]");if(b)browse(b.dataset.category);});
$("browse-list").addEventListener("click",e=>{
 const go=e.target.closest("[data-go]"),st=e.target.closest("[data-start]");
 if(go)setDestination(places.get(go.dataset.go));
 else if(st)setStart(places.get(st.dataset.start));
 else if(e.target.closest("#back-route")){$("browse").hidden=true;$("directions").hidden=false;}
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
 ctx.fillStyle="#101216";ctx.fillRect(0,0,w,h);
 const a=areas.get(activeArea);if(!a)return;
 ctx.save();ctx.translate(view.x,view.y);ctx.scale(view.scale,view.scale);
 ctx.lineWidth=1/view.scale;
 ctx.strokeStyle="#1a1d23";
 ctx.beginPath();
 for(let x=0;x<=a.width;x+=120){ctx.moveTo(x,0);ctx.lineTo(x,a.height);}
 for(let y=0;y<=a.height;y+=120){ctx.moveTo(0,y);ctx.lineTo(a.width,y);}
 ctx.stroke();
 for(const b of a.booths){
   const p=b.place;
   const sx=b.x*view.scale+view.x,sy=b.y*view.scale+view.y;
   if(sx>w||sy>h||sx+b.w*view.scale<0||sy+b.h*view.scale<0)continue;
   let fill="#1c2128",stroke="#3a414c";
   if(p.category==="event"||p.category==="amenity"){fill="#292536";stroke="#655b80";}
   else if(!b.name||/^(reserved|available)$/i.test(b.name)){fill="#14161a";stroke="#2c313a";}
   if(b.booth==="41935"){fill="#c8a24a";stroke="#e4c878";}
   if(selected===p){fill="#e0ba63";stroke="#f5f5f2";}
   ctx.fillStyle=fill;ctx.strokeStyle=stroke;
   ctx.fillRect(b.x,b.y,b.w,b.h);ctx.strokeRect(b.x,b.y,b.w,b.h);
 }
 if(route){
   for(const s of route.segments){
     if(s.areaId!==activeArea||!s.points.length)continue;
     ctx.lineCap="round";ctx.lineJoin="round";
     for(const [color,width] of [["#0b0c0e",9],["#3496ed",5]]){
       ctx.strokeStyle=color;ctx.lineWidth=width/view.scale;ctx.beginPath();
       s.points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));
       ctx.stroke();
     }
     for(let i=1;i<s.points.length;i++){
       const p=s.points[i-1],q=s.points[i];
       if(distance(p,q)*view.scale<45)continue;
       const mx=(p.x+q.x)/2,my=(p.y+q.y)/2;
       ctx.save();ctx.translate(mx,my);ctx.rotate(Math.atan2(q.y-p.y,q.x-p.x));ctx.scale(1/view.scale,1/view.scale);
       ctx.strokeStyle="#0b0c0e";ctx.lineWidth=1.6;ctx.beginPath();ctx.moveTo(-3,-3);ctx.lineTo(1,0);ctx.lineTo(-3,3);ctx.stroke();ctx.restore();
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
   ctx.fillStyle=color==="#8db7ff"?"#0b0c0e":"#fff";ctx.font="700 12px Arial";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(letter,x,y+.5);
 }
 const special=allPlaces.filter(p=>p.areaId===activeArea&&!["booth","hall","custom"].includes(p.category));
 for(const p of special){
   if(p.id==="restroom"||p.id==="linq")continue;
   const x=p.x*view.scale+view.x,y=p.y*view.scale+view.y;
   ctx.beginPath();ctx.arc(x,y,5,0,Math.PI*2);ctx.fillStyle=p.category==="food"?"#c8a24a":p.category==="event"?"#a99bd6":"#b7b3a8";ctx.fill();
 }
 for(const b of a.booths){
   const p=b.place,x=(p.x*view.scale+view.x),y=(p.y*view.scale+view.y);
   const bw=b.w*view.scale,bh=b.h*view.scale;
   if(b.booth==="41935"){
     textBox("CYELEE 41935",x,y-14,"700 12px Arial","#0b0c0e","#c8a24a");
   }else if(bw>23&&bh>12&&b.booth){
     textBox(b.booth,x,bh>28?y-7:y,"700 10px Arial",selected===p?"#0b0c0e":"#f5f5f2");
     if(bh>28&&bw>40){
       let name=p.name;
       while(name.length>3&&ctx.measureText(name).width>bw-5)name=name.slice(0,-1);
       if(name!==p.name)name=name.slice(0,-1)+"…";
       textBox(name,x,y+7,"700 10px Arial",selected===p?"#0b0c0e":"#f5f5f2");
     }
   }
 }
 for(const p of special){
   if(p.id==="restroom"||p.id==="linq")continue;
   if(view.scale<.22&&!["food","entrance-1","entrance-2","entrance-3","bridge-2","bridge-3"].includes(p.id))continue;
   const x=p.x*view.scale+view.x,y=p.y*view.scale+view.y;
   if(x<0||y<0||x>w||y>h)continue;
   const name=p.name.length>32?p.name.slice(0,31)+"…":p.name;
   textBox(name,Math.max(45,Math.min(w-45,x)),y-15,"600 11px Arial","#f5f5f2","rgba(11,12,14,.94)");
 }
 for(const s of route?route.segments:[]){
   if(s.areaId!==activeArea)continue;
   const i=s.index;
   if(i>0&&s.points.length)marker(s.points[0],"#1a75cf","S");
   if(s.transition&&s.points.length)marker(s.points[s.points.length-1],"#3a414c","→");
 }
 if(start&&start.areaId===activeArea)marker(start,"#1a75cf","S");
 if(destination&&destination.areaId===activeArea)marker(destination,"#8db7ff","D");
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
 box.innerHTML='<button type="button" class="selected-close" aria-label="Close selected location">×</button><strong>'+esc(hit.name)+'</strong><span>'+esc(subtitle(hit))+'</span><div><button type="button" id="select-start">I’m here</button><button type="button" id="select-end" class="primary">Directions here</button></div>'+
   (hit.url?'<a href="'+esc(hit.url)+'" target="_blank" rel="noopener noreferrer">Exhibitor profile</a>':"");
 box.hidden=false;
 box.querySelector(".selected-close").onclick=()=>{selected=null;box.hidden=true;draw();};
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
$("clear").onclick=()=>{
 destination=null;route=null;selected=null;$("selected").hidden=true;category=null;renderCategories();calculate();fit();
};
$("directions").addEventListener("click",e=>{
 const b=e.target.closest("[data-leg]");if(b)showLeg(Number(b.dataset.leg));
});
$("visit-cyelee").onclick=()=>{if(ready)setDestination(boothPlaces.get("41935"));};

function meters(lat1,lon1,lat2,lon2){
 const rad=Math.PI/180,dlat=(lat2-lat1)*rad,dlon=(lon2-lon1)*rad;
 const h=Math.sin(dlat/2)**2+Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin(dlon/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
$("locate").onclick=()=>{
 const box=$("location-hint");box.hidden=false;
 if(!navigator.geolocation){box.textContent="Location is unavailable in this browser. Choose a booth or tap the map instead.";return;}
 box.textContent="Checking your location…";
 $("locate").disabled=true;
 navigator.geolocation.getCurrentPosition(pos=>{
   $("locate").disabled=false;
   const {latitude,longitude,accuracy}=pos.coords;
   const v=meters(latitude,longitude,36.1325,-115.1535);
   const c=meters(latitude,longitude,36.1243,-115.1738);
   if(Math.min(v,c)>2500){
     box.textContent="Your location appears to be away from the show venues. Choose your starting point manually or tap the map.";
     return;
   }
   const id=c<v?3:1;
   const p=places.get(gate[id].id);
   box.innerHTML='<p>Your location suggests you are near '+(c<v?"Caesars Forum":"the Venetian Expo")+' (accuracy about '+Math.round(accuracy*3.281)+' ft). GPS cannot reliably identify your indoor position.</p><button type="button" id="use-hint">Start at '+esc(p.name)+'</button>';
   $("use-hint").onclick=()=>{box.hidden=true;setStart(p);};
 },err=>{
   $("locate").disabled=false;
   box.textContent=err.code===1?"Location permission was not granted. Choose a booth or tap the map instead.":"Could not determine your location. Choose a booth or tap the map instead.";
 },{enableHighAccuracy:true,timeout:10000,maximumAge:60000});
};

let toastTimer;
function toast(text){
 $("toast").textContent=text;$("toast").hidden=false;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").hidden=true,3000);
}
$("share").onclick=async()=>{
 const url=destination&&destination.booth?PAGE+"?booth="+encodeURIComponent(destination.booth):PAGE;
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
$("deals-open").onclick=()=>{
 dialog("Partner deals",deals.length?deals.filter(d=>d.active!==false).map(d=>{
   const booth=(d.booths||[]).find(b=>boothPlaces.has(String(b).toUpperCase()));
   return '<article class="deal"><h3>'+esc(d.brand)+'</h3><p>'+(d.codes||[]).map(c=>'<strong>'+esc(c.code)+'</strong> — '+esc(c.offer)).join("<br>")+(d.offer?'<br>'+esc(d.offer):"")+'</p><div class="deal-actions">'+
   (booth?'<button type="button" data-deal="'+esc(booth)+'">Directions to booth '+esc(booth)+'</button>':"")+
   (/^https:\/\//.test(d.url||"")?'<a href="'+esc(d.url)+'" target="_blank" rel="noopener noreferrer">View deal</a>':"")+
   (/^https:\/\//.test(d.secondaryUrl||"")?'<a href="'+esc(d.secondaryUrl)+'" target="_blank" rel="noopener noreferrer">More offers</a>':"")+
   '</div></article>';
 }).join(""):"<p>No partner deals are available.</p>");
};
$("photos-open").onclick=()=>{
 dialog("Floor photos",feed.map(p=>'<figure><img class="feed-photo" src="'+esc(assets[p.photoUrl]||"") +'" alt="'+esc(p.caption||"Floor photo")+'"><figcaption>'+esc(p.caption)+" · "+esc(p.displayName)+'</figcaption></figure>').join("")||"<p>No floor photos are available.</p>");
};
$("dialog-content").addEventListener("click",e=>{
 const b=e.target.closest("[data-deal]");
 if(b){$("info-dialog").close();setDestination(boothPlaces.get(b.dataset.deal.toUpperCase()));}
});
$("dialog-close").onclick=()=>$("info-dialog").close();
$("info-dialog").addEventListener("click",e=>{if(e.target===$("info-dialog"))$("info-dialog").close();});

async function load(key){
 const r=await fetch(assets[key]);
 if(!r.ok)throw new Error("Unable to load "+key+" ("+r.status+")");
 return r.json();
}
async function init(){
 try{
   const [floor,ex]=await Promise.all([load("data/floorplan.json"),load("data/exhibitors.json")]);
   initialize(floor,ex);
   ready=true;
   sizeMap();renderCategories();fit();
   try{
     const id=JSON.parse(localStorage.getItem("cyelee-ggw-wayfinding-start")||"null");
     if(id==="custom"){
       const p=JSON.parse(localStorage.getItem("cyelee-ggw-wayfinding-custom")||"null");
       if(p&&areas.has(p.areaId))start=p;
     }else if(id)start=places.get(id)||null;
   }catch(e){}
   const params=new URLSearchParams(location.search);
   const booth=params.get("booth");
   if(booth&&boothPlaces.has(booth.toUpperCase()))destination=boothPlaces.get(booth.toUpperCase());
   calculate();
   browse("entrance",true);
   if(route){$("browse").hidden=true;$("directions").hidden=false;}
   document.body.dataset.ready="true";
   const extras=await Promise.allSettled([load("data/deals.json"),load("data/feed.json")]);
   if(extras[0].status==="fulfilled")deals=extras[0].value.deals||[];
   if(extras[1].status==="fulfilled")feed=extras[1].value.posts||[];
 }catch(err){
   console.error(err);
   $("status").innerHTML='The floor plan could not be loaded. <button type="button" id="retry">Try again</button>';
   $("retry").onclick=()=>location.reload();
 }
}
setupCombo("start");setupCombo("destination");
let lastSize="";
new ResizeObserver(()=>{
 const size=map.clientWidth+"x"+map.clientHeight;
 if(size===lastSize)return;
 lastSize=size;sizeMap();
 if(ready){if(route)showLeg(routeLeg);else fit();}
}).observe(map);
init();

window.cyeleeMap = {
 get state(){return {ready,start,destination,route,activeArea,view};},
 search,
 get places(){return allPlaces;}
};
