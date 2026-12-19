"use strict";
document.addEventListener("DOMContentLoaded",()=>{
 const $=id=>document.getElementById(id),form=$("customSearchForm"),status=$("customStatus"),steps=[...document.querySelectorAll(".wizard-step")],M=window.SearchMatching;
 const field=name=>form.elements.namedItem(name),val=name=>field(name)?.value||"",choice=name=>form.querySelector('input[name="'+name+'"]:checked')?.value||"",checked=name=>[...form.querySelectorAll('input[name="'+name+'"]:checked')].map(x=>x.value);
 let step=0,catalog=[],catalogState="pending",discoveryMode=false,rankedItems=[],reviewSeq=0,capability=null,selectedCenter=null,submissionId=null,submitting=false,turnstileWidget=null,turnstileLoading=null,saved=false,frozenRequest=null,capabilityCheck=null,activeSteps=[0,1,2,3,4,5,6],navigating=false;
 const recent=[["lt1","Within 1 year"],["1to2","1–2 years"],["3to4","3–4 years"],["5to6","5–6 years"],["7to9","7–9 years"],["10plus","10+ years"],["unknown","Not sure"]],yesNo=[["no","No"],["yes","Yes"],["unknown","Not sure / prefer not to say"]];
 const amounts=[["none","None"],["lt500","Under $500"],["500to999","$500–$999"],["1000to2499","$1,000–$2,499"],["2500to4999","$2,500–$4,999"],["5000plus","$5,000+"],["unknown","Not sure"]];
 const income=[["none","No income"],["lt1500","Under $1,500"],["1500to2499","$1,500–$2,499"],["2500to3499","$2,500–$3,499"],["3500to4999","$3,500–$4,999"],["5000to7499","$5,000–$7,499"],["7500plus","$7,500+"],["unknown","Not sure / prefer not to say"]];
 const choiceSet=(target,name,opts,{multi=false,selected="",required=false}={})=>{
  const node=typeof target==="string"?$(target):target;node.replaceChildren();
  for(const [value,label] of opts){const wrap=document.createElement("label");wrap.className="choice-option";const input=document.createElement("input");input.type=multi?"checkbox":"radio";input.name=name;input.value=value;input.checked=value===selected;input.required=required;wrap.append(input,document.createTextNode(" "+label));node.append(wrap);}
 };
 const escape=SiteUtil.escapeHtml;
 choiceSet("occupantChoices","occupants",Array.from({length:8},(_,i)=>[String(i+1),String(i+1)]).concat([["9plus","9+"]] ),{selected:"1",required:true});
 choiceSet("bedChoices","bedsChoice",[["any","Any"],["0","Studio"],["1","1"],["2","2"],["3","3"],["4","4+"]],{selected:"any"});
 const budget=field("maxRent");for(let i=500;i<=3000;i+=100)budget.add(new Option("$"+i.toLocaleString(),i));for(let i=3250;i<=6000;i+=250)budget.add(new Option("$"+i.toLocaleString(),i));budget.add(new Option("$7,500",7500));budget.add(new Option("$10,000+",10000));
 choiceSet("incomeChoices","incomeSelf",income,{selected:"unknown"});choiceSet("otherIncomeChoices","incomeOthers",income,{selected:"unknown"});
 choiceSet("creditChoices","creditBand",[["lt500","Below 500"],["500to549","500–549"],["550to599","550–599"],["600to649","600–649"],["650to699","650–699"],["700plus","700+"],["none","No established credit"],["unknown","Not sure / prefer not to say"]],{selected:"unknown"});
 choiceSet("convictionChoices","conviction",yesNo,{selected:"unknown"});choiceSet("crimeTypes","crimeType",[["felony","Felony"],["misdemeanor","Misdemeanor"],["violent","Violent offense"],["sex","Sex offense"],["other","Other / unsure"]],{multi:true});choiceSet("crimeAge","crimeAge",recent,{selected:"unknown"});
 const rentalLabels={eviction:"Prior eviction",brokenLease:"Broken lease",propertyDebt:"Unpaid property or rental debt"};
 for(const [key,label] of Object.entries(rentalLabels)){
  const block=document.createElement("div");block.className="rental-block";
  block.innerHTML='<fieldset><legend>'+label+'</legend><div class="choice-row" id="'+key+'Choices"></div></fieldset><div class="wizard-subquestions" id="'+key+'Details" hidden><fieldset><legend>How long ago?</legend><div class="choice-row" id="'+key+'Age"></div></fieldset>'+(key==="propertyDebt"?'<fieldset><legend>Estimated amount still owed</legend><div class="choice-row" id="debtAmount"></div></fieldset>':'')+'</div>';
  $("rentalQuestions").append(block);choiceSet(key+"Choices",key,yesNo,{selected:"unknown"});choiceSet(key+"Age",key+"Age",recent,{selected:"unknown"});
 }
 choiceSet("debtAmount","debtAmount",amounts,{selected:"unknown"});
 function household(){
  const total=choice("occupants"),n=total==="9plus"?9:Number(total||1),prior=choice("adults");
  $("adultField").hidden=n===1;choiceSet("adultChoices","adults",Array.from({length:n},(_,i)=>[String(i+1),String(i+1)+(total==="9plus"&&i===8?"+":"")]),{selected:String(Math.min(n,Number(prior||1))),required:n>1});
  updateAdults();
 }
 function updateAdults(){const n=choice("occupants"),adults=Number(choice("adults")||1);$("otherIncomeField").hidden=adults<2;$("childCount").textContent=n==="9plus"?"Household size is approximate. We can confirm the final breakdown later.":(Number(n||1)-adults)+" children";}
 function conditional(){for(const k of Object.keys(rentalLabels))$(k+"Details").hidden=choice(k)!=="yes";$("crimeDetails").hidden=choice("conviction")!=="yes";}
 household();conditional();form.addEventListener("change",e=>{if(e.target.name==="occupants")household();if(e.target.name==="adults")updateAdults();conditional();});
 form.submittedAt.value=Date.now();const help=new URLSearchParams(location.search).get("help"),type=help==="urgent"?"urgent":help==="agent"?"agent":"general";form.assistanceType.value=type;
 if(help){$("assistanceIntro").textContent=type==="urgent"?"Need to move in quickly? Choose your earliest move-in date.":"Tell me what you need help with; apartment locating is free to renters.";$("assistanceIntro").classList.remove("hidden");}
 function showStatus(message,bad=false){status.textContent=message;status.className=message?"status"+(bad?" bad":""):"";}
 function validStep(){const current=steps[step];for(const control of current.querySelectorAll("input,select")){if(control.closest("[hidden]"))continue;if(!control.checkValidity()){control.reportValidity();return false;}}
  if(step===0&&val("phone").replace(/\D/g,"").length<10){field("phone").focus();showStatus("Enter a valid contact phone number.",true);return false;}
  return true;
 }
 function showStep(i){step=Math.max(0,Math.min(steps.length-1,i));steps.forEach((el,j)=>el.hidden=j!==step);const position=activeSteps.indexOf(step)+1;$("stepProgress").max=activeSteps.length;$("stepProgress").value=position;$("stepLabel").textContent="Step "+position+" of "+activeSteps.length;$("stepPercent").textContent=Math.round(position/activeSteps.length*100)+"% complete";$("wizardBack").hidden=step===0;$("wizardNext").hidden=step===steps.length-1;$("wizardSubmit").hidden=step!==steps.length-1;showStatus("");steps[step].querySelector("h2").focus({preventScroll:true});if(step===5)map.render();if(step===6){renderMatches();refreshCapability();}}
 async function goNext(){if(navigating||!validStep())return;navigating=true;try{if(step===1){$("wizardNext").disabled=true;showStatus("Checking private intake availability…");capability=await capabilityCheck;activeSteps=capability?[0,1,2,3,4,5,6]:[0,1,5,6];$("wizardNext").disabled=false;}const next=activeSteps[activeSteps.indexOf(step)+1];if(next!==undefined)showStep(next);}finally{navigating=false;}}
 $("wizardBack").onclick=()=>{if(!submitting&&!navigating&&!frozenRequest&&!saved){const prev=activeSteps[activeSteps.indexOf(step)-1];if(prev!==undefined)showStep(prev);}};$("wizardNext").onclick=goNext;
 form.addEventListener("keydown",e=>{if(e.key==="Enter"&&step<steps.length-1&&e.target.matches('input:not([type=radio]):not([type=checkbox]):not([type=range])')){e.preventDefault();goNext();}});
 // Map uses only visible tiles, no geocoding of personal addresses, no geolocation permission.
 const map=(()=>{
  let center={lat:30.2672,lon:-97.7431},zoom=10,drag=null,hover=null,tileNodes=new Map();
  const el=$("radiusMap"),tiles=$("mapTiles"),circle=$("radiusCircle"),r=() => Number($("radiusMiles").value);
  function projection(p){const n=256*2**zoom,lat=Math.max(-85,Math.min(85,p.lat))*Math.PI/180;return {x:(p.lon+180)/360*n,y:(1-Math.asinh(Math.tan(lat))/Math.PI)/2*n};}
  function inverse(x,y){const n=256*2**zoom;return {lat:Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI,lon:((x/n*360)%360+360)%360-180};}
  function origin(){const p=projection(center);return{x:p.x-el.clientWidth/2,y:p.y-el.clientHeight/2};}
  function fromScreen(x,y){const o=origin();return inverse(o.x+x,o.y+y);}
  function setCircle(p){if(!p||!el.clientWidth){circle.style.display="none";return;}const o=origin(),w=projection(p),scale=256*2**zoom/(24901*Math.cos(p.lat*Math.PI/180));circle.style.cssText="display:block;left:"+(w.x-o.x)+"px;top:"+(w.y-o.y)+"px;width:"+r()*2*scale+"px;height:"+r()*2*scale+"px";}
  function render(){
   if(steps[5].hidden||!el.clientWidth)return;const o=origin(),n=2**zoom,w=el.clientWidth,h=el.clientHeight,visible=new Set();
   for(let x=Math.floor(o.x/256);x<=Math.floor((o.x+w-1)/256);x++)for(let y=Math.floor(o.y/256);y<=Math.floor((o.y+h-1)/256);y++){if(y<0||y>=n)continue;const tx=((x%n)+n)%n,key=zoom+"/"+x+"/"+y;visible.add(key);let im=tileNodes.get(key);if(!im){im=document.createElement("img");im.alt="";im.draggable=false;im.src="https://tile.openstreetmap.org/"+zoom+"/"+tx+"/"+y+".png";tiles.append(im);tileNodes.set(key,im);}im.style.left=(x*256-o.x)+"px";im.style.top=(y*256-o.y)+"px";}
   for(const [key,img] of tileNodes)if(!visible.has(key)){img.remove();tileNodes.delete(key);}setCircle(hover||selectedCenter);
  }
  function fitRadius(){const dim=Math.min(el.clientWidth,el.clientHeight);if(dim>0)while(zoom>5&&r()*2*256*2**zoom/(24901*Math.cos(center.lat*Math.PI/180))>dim*.90)zoom--;}
  function select(p){selectedCenter={lat:Math.round(p.lat*100)/100,lon:Math.round(p.lon*100)/100};center={...selectedCenter};hover=null;fitRadius();render();areaFeedback();}
  function zoomTo(p){center=p;zoom=10;select(p);}
  function pan(dx,dy){const p=projection(center);center=inverse(p.x+dx,p.y+dy);center.lat=Math.max(-85,Math.min(85,center.lat));render();}
  el.addEventListener("pointerdown",e=>{if(e.target.closest("button,a"))return;drag={x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,moved:false};el.setPointerCapture(e.pointerId);});
  el.addEventListener("pointermove",e=>{const box=el.getBoundingClientRect();if(drag){if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5)drag.moved=true;if(drag.moved){hover=null;pan(drag.lastX-e.clientX,drag.lastY-e.clientY);drag.lastX=e.clientX;drag.lastY=e.clientY;}}else if(e.pointerType==="mouse"){hover=fromScreen(e.clientX-box.left,e.clientY-box.top);setCircle(hover);}});
  el.addEventListener("pointerup",e=>{if(!drag)return;const box=el.getBoundingClientRect();if(!drag.moved)select(fromScreen(e.clientX-box.left,e.clientY-box.top));drag=null;if(el.hasPointerCapture(e.pointerId))el.releasePointerCapture(e.pointerId);});
  el.addEventListener("pointercancel",()=>{drag=null;hover=null;render();});el.addEventListener("pointerleave",()=>{hover=null;setCircle(selectedCenter);});
  el.addEventListener("keydown",e=>{if(e.target!==el)return;const moves={ArrowUp:[0,-65],ArrowDown:[0,65],ArrowLeft:[-65,0],ArrowRight:[65,0]};if(moves[e.key]){e.preventDefault();pan(...moves[e.key]);}else if(e.key==="Enter"||e.key===" "){e.preventDefault();select(center);}});
  $("zoomIn").onclick=()=>{zoom=Math.min(14,zoom+1);render();};$("zoomOut").onclick=()=>{zoom=Math.max(5,zoom-1);render();};$("useMapCenter").onclick=()=>select(center);
  $("radiusMiles").oninput=()=>{$("radiusText").textContent=r()+" mile"+(r()===1?"":"s");fitRadius();render();areaFeedback();};
  window.addEventListener("resize",()=>render());return {render,zoomTo};
 })();
 function areaFeedback(){if(!selectedCenter)return;const zips=M.zipCandidates(catalog,selectedCenter,Number($("radiusMiles").value));$("areaStatus").textContent="Selected approximate area · "+(zips.length?zips.length+" ZIP codes represented by nearby available catalog locations ("+zips.slice(0,12).join(", ")+(zips.length>12?", …":"")+")":"No nearby catalog ZIP centers verified yet. Alternatives will still appear.")+".";}
 function find(preference){const q=val(preference);if(!q){field(preference).focus();return;}const found=M.areaLookup(catalog,q);if(!found){$("areaStatus").textContent="No map center found for that city or ZIP in the public catalog. Pan the map and choose a center, or continue using the typed area.";return;}map.zoomTo(found);}
 $("findArea").onclick=()=>find("preferredArea");$("findWork").onclick=()=>find("workArea");$("findHome").onclick=()=>find("currentArea");
 async function loadCatalog(){
  try{const health=await window.RenterDiscovery?.init();if(health){discoveryMode=true;catalog=await RenterDiscovery.areas();catalogState="ready";$("areaSuggestions").replaceChildren(...[...new Set(catalog.flatMap(x=>[x.city,x.zip]).filter(Boolean))].sort().map(x=>new Option(x,x)));$("rememberWizardBox").hidden=!health.profiles;areaFeedback();if(step===6)renderMatches();return;}const base=String(window.APARTMENT_SITE_CONFIG?.approvedMediaApiUrl||"").replace(/\/+$/,"");if(!base)throw Error("Catalog not configured.");const response=await fetch(base+"/api/public/listing-previews",{mode:"cors",cache:"no-store",signal:AbortSignal.timeout(20000)});if(!response.ok)throw Error("Catalog unavailable");const raw=await response.json(),data=raw.data||raw;if(data.privacyContract!=="anonymous-v1"||data.scrapeEligibility!=="approved-media-v1")throw Error("Catalog contract unavailable");catalog=(Array.isArray(data.results)?data.results:[]).filter(M.validMedia);catalogState="ready";const suggestions=[...new Set(catalog.flatMap(x=>[x.city,x.zip]).filter(Boolean))].sort();$("areaSuggestions").replaceChildren(...suggestions.map(x=>new Option(x,x)));areaFeedback();}catch(_){catalogState="unavailable";}if(step===6)renderMatches();}
 function requestArea(){const point=selectedCenter||M.areaLookup(catalog,val("preferredArea"));return {center:point,radius:Number($("radiusMiles").value),area:val("preferredArea"),maxRent:Number(val("maxRent")),beds:choice("bedsChoice")==="any"?null:Number(choice("bedsChoice")),zipCodes:point?M.zipCandidates(catalog,point,Number($("radiusMiles").value)):[]};}
 function safeArea(criteria){const value=criteria.area.trim();return catalog.some(x=>[x.city,x.zip].some(v=>String(v||"").toLowerCase()===value.toLowerCase()))?value:"";}
 async function renderMatches(){
  const seq=++reviewSeq,criteria=requestArea(),out=$("matchResults");out.replaceChildren();
  let items=[];
  if(discoveryMode){$("matchStatus").textContent="Finding your closest available options…";try{const r=await RenterDiscovery.listings({mode:"recommend",area:safeArea(criteria),lat:criteria.center?.lat,lon:criteria.center?.lon,radius:criteria.radius,maxRent:criteria.maxRent,beds:criteria.beds,limit:24},undefined,true);if(seq!==reviewSeq||step!==6)return;items=M.rank((r.results||[]).filter(M.validMedia),criteria);catalogState="ready";}catch{if(seq!==reviewSeq)return;catalogState="unavailable";}}
  else items=M.rank(catalog,criteria);
  if(seq!==reviewSeq||step!==6)return;rankedItems=items;
  $("matchStatus").textContent=catalogState==="pending"?"Loading approved listings…":catalogState==="unavailable"?"Live shortlist unavailable right now. You can still request agent assistance.":items.length?"Up to six best available public options, including clearly labeled alternatives.":"There are no approved public listings to preview right now. Request assistance and the agent can search additional properties.";
  for(const item of items){const row=item.row,a=document.createElement("a");a.className="wizard-result";a.href=SiteUtil.listingUrl(row);a.target="_blank";a.rel="noopener";const photo=row.media.find(m=>m.type==="image"&&/^https:\/\//i.test(m.url));if(photo){const img=document.createElement("img");img.src=photo.url;img.alt=SiteUtil.publicListingTitle(row)+" · apartment photo";img.loading="lazy";a.append(img);}else{const label=document.createElement("span");label.textContent="View plan";a.append(label);}const body=document.createElement("div"),h=document.createElement("h3"),p=document.createElement("p"),note=document.createElement("p");h.textContent=SiteUtil.publicListingTitle(row);p.textContent=(item.rent===null?"Ask for pricing":SiteUtil.money(item.rent))+" · "+SiteUtil.publicLocation(row);note.className="match-note";note.textContent=item.notes.join(" · ");body.append(h,p,note);a.append(body);out.append(a);}
  $("reviewSummary").textContent="Preferred area: "+val("preferredArea")+" · Up to "+SiteUtil.money(Number(val("maxRent")))+" / month · "+(criteria.beds===null?"Any bedrooms":criteria.beds===0?"Studio":criteria.beds+(criteria.beds===4?"+":"")+(criteria.beds===1?" bedroom":" bedrooms"))+".";
 }
 $("rememberWizardSearch").onclick=async()=>{const c=requestArea();const node=$("rememberWizardStatus");try{await RenterDiscovery.update("remember",{preferences:{area:safeArea(c),center:c.center,radius:c.radius,beds:c.beds,maxRent:c.maxRent}});node.textContent="Your apartment preferences were remembered. You can clear them on the listings page.";}catch{node.textContent="Could not save preferences. Please try again.";}};
 const intakeBase=String(window.APARTMENT_SITE_CONFIG?.clientIntakeApiUrl||"").replace(/\/+$/,"");
 const intakePath=intakeBase+"/api/public/custom-search";
 async function probeCapability(){
  if(!intakeBase)return null;
  try{const res=await fetch(intakePath+"/capabilities",{mode:"cors",cache:"no-store",signal:AbortSignal.timeout(8000)});if(!res.ok)return null;const r=await res.json();return r?.contract==="custom-search-v2"&&r?.secureIntake===true&&typeof r.siteKey==="string"&&r.siteKey?r:null;}catch{return null;}
 }
 function securityToken(token){field("turnstileToken").value=token||"";$("wizardSubmit").disabled=!token||submitting||saved||!capability;}
 async function mountSecurity(){
  if(turnstileWidget!==null)return;
  const slot=form.querySelector(".turnstile-slot");
  if(!turnstileLoading)turnstileLoading=(async()=>{
   if(!window.turnstile)await new Promise((resolve,reject)=>{const script=document.createElement("script");script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";script.async=true;script.onload=resolve;script.onerror=reject;document.head.append(script);});
   if(!window.turnstile)throw Error("Security check unavailable");
   turnstileWidget=window.turnstile.render(slot,{sitekey:capability.siteKey,action:"custom_search",callback:securityToken,"expired-callback":()=>securityToken(""),"error-callback":()=>{securityToken("");showStatus("Security check unavailable. Reload to try again.",true);}});
  })();
  try{await turnstileLoading;}catch{securityToken("");showStatus("Security check unavailable. Reload to try again.",true);turnstileLoading=null;}
 }
 async function refreshCapability(){
  $("wizardSubmit").disabled=true;$("secureNotice").textContent="Checking private intake availability…";
  capability=await (capabilityCheck||probeCapability());
  $("consentDetailsWrap").hidden=!capability||!activeSteps.includes(2);
  $("secureNotice").textContent=capability?"Your contact and search preferences will be saved privately for your agent. Optional detailed answers are shared only with your consent.":"Private request intake is temporarily unavailable. You can preview listings, but the form cannot be submitted. Please contact the agent directly or reload later.";
  if(capability){await mountSecurity();securityToken(val("turnstileToken"));}
 }
 const age=k=>choice(k+"Age")||"unknown";
 function details(){const total=choice("occupants"),adults=Number(choice("adults")||1);return {household:{occupants:total,adults,children:total==="9plus"?null:Math.max(0,Number(total)-adults)},income:{self:choice("incomeSelf"),others:adults>1?choice("incomeOthers"):""},rental:Object.fromEntries(Object.keys(rentalLabels).map(k=>[k,{answer:choice(k),age:choice(k)==="yes"?age(k):"",...(k==="propertyDebt"&&choice(k)==="yes"?{amount:choice("debtAmount")}: {})}])),creditBand:choice("creditBand"),conviction:{answer:choice("conviction"),types:choice("conviction")==="yes"?checked("crimeType"):[],age:choice("conviction")==="yes"?choice("crimeAge"):""},workArea:val("workArea").trim(),currentArea:val("currentArea").trim()};}
 form.noValidate=true;form.addEventListener("submit",async e=>{
  e.preventDefault();if(step!==steps.length-1||submitting||saved||!capability)return;
  if(!val("turnstileToken")){showStatus("Complete the security check first.",true);return;}
  const criteria=requestArea(),consent=activeSteps.includes(2)&&field("shareDetails").checked;
  if(!frozenRequest){
   submissionId="SEARCH-"+crypto.randomUUID();
   frozenRequest={submissionId,website:val("website"),lead:{firstName:val("firstName").trim(),lastName:val("lastName").trim(),email:val("email").trim(),phone:val("phone").trim()},preferredArea:val("preferredArea").trim(),maxRent:criteria.maxRent,beds:criteria.beds,moveInDate:val("moveInDate"),assistanceType:val("assistanceType"),searchArea:{center:criteria.center,radiusMiles:criteria.radius,zipCodes:criteria.zipCodes},shareDetails:consent,details:consent?details():null,suggestedFloorplanIds:rankedItems.map(x=>String(x.row.floorplanId))};
  }
  submitting=true;$("wizardSubmit").disabled=true;$("wizardBack").disabled=true;field("shareDetails").disabled=true;
  try{
   showStatus("Saving your request…");
   const response=await fetch(intakePath,{method:"POST",mode:"cors",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({...frozenRequest,turnstileToken:val("turnstileToken")}),signal:AbortSignal.timeout(20000)});
   const result=await response.json();
   if(!response.ok||result.received!==true||result.submissionId!==submissionId||result.status!=="NeedsFollowUp")throw Error("Not confirmed");
   saved=true;showStatus("Your apartment search request has been saved. Your agent can review your search and contact you.");form.querySelectorAll("input,select,button").forEach(x=>x.disabled=true);
  }catch{showStatus("We could not confirm your request was saved. Complete the security check and retry this same request, or contact the agent directly.",true);securityToken("");if(turnstileWidget!==null)window.turnstile.reset(turnstileWidget);}
  finally{submitting=false;if(!saved)securityToken(val("turnstileToken"));}
 });
 capabilityCheck=probeCapability();capabilityCheck.then(c=>{capability=c;if(step<=1){activeSteps=c?[0,1,2,3,4,5,6]:[0,1,5,6];const position=activeSteps.indexOf(step)+1;$("stepProgress").max=activeSteps.length;$("stepProgress").value=position;$("stepLabel").textContent="Step "+position+" of "+activeSteps.length;$("stepPercent").textContent=Math.round(position/activeSteps.length*100)+"% complete";}});loadCatalog();
});
