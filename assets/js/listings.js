"use strict";
// Public listings are anonymous. Media and broad map centers originate in the
// reviewed Cloudflare public preview API, never raw website scrape URLs.
let allListings=[];
let visibleLimit=40;
let discoveryMode=false,discoveryProfiles=false,discoveryPage=0,discoveryAbort=null,discoveryPending=false,discoveryAreas=[],discoveryCursor=null,useApproximate=false,discoveryReady=false,indexedMarket=false;
const discovery=()=>window.RenterDiscovery;
const mediaSlideIndex=new Map();
const failedMedia=new Map();
const esc=()=>SiteUtil.escapeHtml;
const supportYes=(s,key)=>Boolean(s&&s[key]===true);
const allowedGuarantors=new Set(["OneApp","TheGuarantors","Leap","Cosign","Liberty Rent","Insurent"]);
const guarantorNames=x=>Array.isArray(x.support?.guarantorProviders)?[...new Set(x.support.guarantorProviders.filter(v=>allowedGuarantors.has(v)))]:[];
const imageUrl=url=>{try{const p=new URL(url,location.href);return p.protocol==="https:"||p.origin===location.origin?p.href:"";}catch(_){return "";}};
function housingTypeOf(x){
  const type=String(x.support?.housingType||"").trim();
  if(["Conventional","Affordable","55+","Student"].includes(type))return type;
  if(x.support?.affordableProgram)return "Affordable";
  return "";
}
function areaMap(x,{exact=false}={}){
  const m=exact?x.exactMap:x.privacyContract==="anonymous-v1"?x.areaMap:null;
  const latitude=m?.latitude==null||m.latitude===''?NaN:Number(m.latitude),longitude=m?.longitude==null||m.longitude===''?NaN:Number(m.longitude);
  if(!m||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180){
    return '<div class="ap-map-unavailable">Approximate location: '+esc()(SiteUtil.publicLocation(x))+'</div>';
  }
  // Approximate 4-mile coverage centered on the already-coarsened public coordinate.
  // Neither the original street address nor exact lat/lon is sent to the browser.
  const radiusMiles=4;
  const frameRadiusMiles=9; // 18-mile-high map; circle diameter is 8 miles.
  const dlat=frameRadiusMiles/69.0;
  const dlon=frameRadiusMiles/(69*Math.max(0.2,Math.cos(latitude*Math.PI/180)));
  const bbox=[longitude-dlon,latitude-dlat,longitude+dlon,latitude+dlat].map(n=>n.toFixed(5)).join(",");
  const source="https://www.openstreetmap.org/export/embed.html?bbox="+encodeURIComponent(bbox)+"&layer=mapnik";
  const circle=exact?'<div class="ap-map-pin" aria-label="Exact verified location">📍</div>':'<div class="ap-map-circle" role="img" aria-label="Approximate four-mile radius, not a property address"></div>';
  const caption=exact?"Exact property location · Verified property request":"Approximate four-mile search area · center generalized for privacy, not a property pin";
  return '<div class="ap-map"><iframe loading="lazy" tabindex="-1" aria-hidden="true" referrerpolicy="no-referrer" title="Area map" src="'+esc()(source)+'"></iframe>'+circle+'<div class="ap-map-caption">'+caption+'</div></div>';
}
function approvedMedia(x){
  if(x.privacyContract!=='anonymous-v1')return []; // Legacy media has no explicit rights proof.
  // Never fall back to source URLs, 3D reference images, or unapproved recordings.
  const list=Array.isArray(x.media)?x.media:(
    x.privacyContract==="anonymous-v1"&&Array.isArray(x.images)
      ?x.images.map(url=>({type:"image",url}))
      :[]);
  const failed=failedMedia.get(x.floorplanId)||new Set();
  return list.filter(m=>m&&["image","video"].includes(m.type)&&imageUrl(m.url)&&!failed.has(imageUrl(m.url)))
    .slice(0,100).map(m=>({type:m.type,url:imageUrl(m.url)}));
}
function mediaPanel(x){
  const all=approvedMedia(x),photos=all.filter(m=>m.type==="image"),videos=all.filter(m=>m.type==="video");
  const fid=esc()(x.floorplanId||"");
  if(!all.length)return '<div class="ap-media-empty"><strong>Photos coming soon</strong></div>';
  const raw=mediaSlideIndex.get(x.floorplanId)||0;
  const index=Math.min(raw,Math.max(0,photos.length-1));
  const poster=photos[index]?.url||"";
  const view=photos.length
    ?'<img loading="lazy" decoding="async" src="'+esc()(poster)+'" alt="'+esc()(SiteUtil.publicListingTitle(x))+' · photo '+(index+1)+'">'
    :'<div class="ap-video-placeholder" aria-label="Apartment video tour available"><span aria-hidden="true">▶</span><strong>Video walkthrough available</strong></div>';
  const tabs='<div class="ap-media-tabs" aria-label="Property media">'+
    (photos.length?'<span class="ap-media-tab active">Photos ('+photos.length+')</span>':'')+
    (videos.length?'<button class="ap-media-tab video" type="button" data-video-open="'+fid+'" aria-label="Watch apartment video">▶ Watch video'+(videos.length>1?' ('+videos.length+')':'')+'</button>':'')+
    '</div>';
  return '<div class="ap-media" data-media-id="'+fid+'">'+view+
    (photos.length>1?'<button class="ap-arrow ap-prev" type="button" data-media-step="-1" aria-label="Previous photo">‹</button><button class="ap-arrow ap-next" type="button" data-media-step="1" aria-label="Next photo">›</button>':'')+
    (photos.length?'<span class="ap-counter">'+(index+1)+' / '+photos.length+' photos</span>':'')+
    tabs+'</div>';
}
function openVideoDialog(floorplanId,index=0){
  const x=allListings.find(item=>item.floorplanId===floorplanId);
  if(!x)return;
  const videos=approvedMedia(x).filter(m=>m.type==="video");
  if(!videos.length)return;
  const chosen=Math.max(0,Math.min(videos.length-1,index));
  let d=document.getElementById("apVideoDialog");
  if(!d){
    d=document.createElement("dialog");d.id="apVideoDialog";d.className="ap-video-dialog";
    document.body.append(d);
  }
  // Never autoplay; explicitly unload the remote video when the dialog closes.
  d.innerHTML='<div class="ap-video-dialog-head"><h2>'+esc()(SiteUtil.publicListingTitle(x))+' · Video</h2>'+
    '<button class="modal-close" type="button" aria-label="Close video">×</button></div>'+
    '<video controls preload="metadata" playsinline controlslist="nodownload" '+
    'poster="'+esc()(approvedMedia(x).find(m=>m.type==="image")?.url||"")+'" '+
    'src="'+esc()(videos[chosen].url)+'" aria-label="Approved apartment walkthrough video">Video unavailable</video>'+
    '<div class="ap-video-dialog-foot"><span>Video '+(chosen+1)+' of '+videos.length+'</span><button class="btn secondary ap-video-fullscreen" type="button" aria-label="View approved video fullscreen">Fullscreen</button>'+
    (videos.length>1?'<button type="button" class="btn secondary" data-next-video="'+esc()(floorplanId)+'" data-next-index="'+((chosen+1)%videos.length)+'">Next video</button>':'')+
    '</div>';
  d.querySelector(".modal-close").onclick=()=>d.close();
  const activeVideo=d.querySelector("video");
  d.querySelector(".ap-video-fullscreen").onclick=()=>{
    const target=activeVideo.requestFullscreen?activeVideo:d;
    if(target.requestFullscreen)target.requestFullscreen().catch(()=>{
      const note=d.querySelector(".ap-video-dialog-foot span");if(note)note.textContent="Fullscreen is unavailable in this browser.";
    });
  };
  d.addEventListener("close",()=>{if(activeVideo){activeVideo.pause();activeVideo.removeAttribute("src");activeVideo.load();}},{once:true});
  activeVideo.addEventListener("error",()=>{
    const note=d.querySelector(".ap-video-dialog-foot span");
    if(note)note.textContent="Video is temporarily unavailable. Try another video or contact the agent.";
  });
  if(!d.open)d.showModal();
}
function listingCard(x){
  const u=esc(),badges=[];
  if(x.availableNow)badges.push('<span class="badge green">Available now</span>');
  if(x.specialSummary)badges.push('<span class="badge orange">Special</span>');
  const type=housingTypeOf(x);
  badges.unshift(type?'<span class="badge housing">'+u(type)+' housing</span>':'<span class="badge unverified">Housing type not verified</span>');
  if(supportYes(x.support,"creditIssuesConsidered"))badges.push('<span class="badge green">Credit concerns considered</span>');
  if(supportYes(x.support,"evictionIssuesConsidered"))badges.push('<span class="badge green">Eviction history considered</span>');
  if(x.support?.affordableProgram===true)badges.push('<span class="badge green">Community offers affordable housing</span>');
  for(const provider of guarantorNames(x))badges.push('<span class="badge green">Guarantor: '+u(provider)+'</span>');
  const detail=SiteUtil.listingUrl(x),title=u(SiteUtil.publicListingTitle(x)),fid=u(x.floorplanId||"");
  const label=u(SiteUtil.publicLocation(x));
  return '<article class="listing-card">'+mediaPanel(x)+'<div class="listing-body">'+
    '<div class="listing-title"><a data-view-listing="'+fid+'" href="'+u(detail)+'">'+title+'</a></div>'+
    '<div class="listing-meta">'+label+'</div>'+
    '<div class="listing-meta">'+u(x.beds??"?")+' beds · '+u(x.baths??"?")+' baths'+(x.sqft?' · '+u(x.sqft)+' sq ft':'')+'</div>'+
    '<div class="rent">'+SiteUtil.money(finiteRent(x.netEffectiveRent)??finiteRent(x.baseRent))+'</div>'+
    (finiteRent(x.netEffectiveRent)===null&&finiteRent(x.baseRent)===null&&finiteRent(x.lastKnownRent)!==null?'<div class="listing-meta"><strong>Last recorded:</strong> '+u(SiteUtil.money(x.lastKnownRent))+(x.lastKnownPriceAsOf&&Number.isFinite(Date.parse(x.lastKnownPriceAsOf))?' · '+u(new Date(x.lastKnownPriceAsOf).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})):'')+' · Verify current pricing</div>':'')+
    (x.specialSummary?'<div class="listing-meta"><strong>Special:</strong> '+u(x.specialSummary)+'</div>':'')+
    '<div class="badges">'+badges.join("")+'</div>'+
    areaMap(x)+(x.privacyContract==="anonymous-v1"&&x.areaMap?.latitude!=null&&x.areaMap?.longitude!=null&&Number.isFinite(Number(x.areaMap.latitude))&&Number.isFinite(Number(x.areaMap.longitude))?'<button class="ap-media-map-trigger" type="button" data-area-map="'+fid+'">Enlarge area map</button>':"")+
    '<div class="listing-actions"><a class="btn secondary" data-view-listing="'+fid+'" href="'+u(detail)+'">View floorplan</a>'+
    '<button class="btn primary tour-modal-trigger" type="button" data-floorplan-id="'+fid+'">Schedule tour</button>'+
    '<button class="btn secondary tour-modal-trigger" type="button" data-mode="interest" data-floorplan-id="'+fid+'">Connect with property</button>'+
    (discoveryMode&&discovery()?.current()?'<button class="btn secondary" type="button" data-favorite="'+fid+'" aria-pressed="'+String(discovery().current().favorites.includes(x.floorplanId))+'">'+(discovery().current().favorites.includes(x.floorplanId)?'Saved ♥':'Save ♡')+'</button>':'')+
    '<button class="btn secondary share-listing" type="button" data-share-url="'+u(detail)+'">Share</button></div></div></article>';
}
// Filter once over normalized, indexed fields rather than repeatedly parsing
// media URLs and prices on every keystroke. Only D1-confirmed fields are indexed.
let listingIndex=[];
const normFilter=x=>String(x??"").trim().toLocaleLowerCase("en-US").replace(/\s+/g," ");
const finiteRent=v=>v==null||v===""?null:Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
function rebuildListingIndex(){
 listingIndex=allListings.map(x=>{
  const rent=finiteRent(x.netEffectiveRent)??finiteRent(x.baseRent);
  const bed=x.beds==null||x.beds===""?null:Number(x.beds);
  const media=approvedMedia(x);
  return {
   x,rent,bed:bed!==null&&Number.isFinite(bed)?bed:null,
   city:normFilter(x.city),type:housingTypeOf(x),
   searchable:normFilter([x.areaLabel,x.city,x.state,x.zip,SiteUtil.publicLocation(x),
     SiteUtil.publicListingTitle(x)].filter(Boolean).join(" ")),
   available:x.availableNow===true,hasVideo:media.some(m=>m.type==="video"),
   credit:supportYes(x.support,"creditIssuesConsidered"),
   eviction:supportYes(x.support,"evictionIssuesConsidered"),
   affordable:housingTypeOf(x)==="Affordable"||x.support?.affordableProgram===true,
   guarantor:guarantorNames(x).length>0
  };
 });
}
// An unpopulated optional field is unknown, not false. Keep unsupported
// filters visibly unavailable until the backend has verified coverage.
function updateFilterCoverage(){
 const countType=type=>listingIndex.filter(r=>r.type===type).length;
 const housing=document.getElementById("housingType");
 for(const opt of Array.from(housing?.options||[])){
  if(!opt.value)continue;
  const n=countType(opt.value);
  opt.disabled=n===0;
  opt.textContent=opt.value+(n?" ("+n+")":" (unverified)");
 }
 const filters=[
  ["creditIssues",listingIndex.some(r=>r.credit),"Credit policies"],
  ["evictionIssues",listingIndex.some(r=>r.eviction),"Eviction policies"],
  ["affordable",listingIndex.some(r=>r.affordable),"Affordable designation"],
  ["guarantor",listingIndex.some(r=>r.guarantor),"Third-party guarantors"],
  ["hasVideo",listingIndex.some(r=>r.hasVideo),"Video tours"]
 ];
 const unavailable=[];
 for(const [id,covered,label] of filters){
  const control=document.getElementById(id);
  if(!control)continue;
  control.disabled=!covered;
  if(!covered){control.checked=false;unavailable.push(label);}
  control.closest("label")?.classList.toggle("ap-filter-unverified",!covered);
 }
 const note=document.getElementById("filterCoverage");
 if(note)note.textContent=unavailable.length
  ? "Not enough verified data to offer these filters yet: "+unavailable.join(", ")+". Ask the locator to confirm a specific property."
  : "All displayed filters use currently verified listing information.";
}
function applyFilters(){
 if(discoveryMode){refreshDiscovery(false);return;}
 const q=normFilter(document.getElementById("q").value);
 const city=normFilter(document.getElementById("city").value);
 const beds=document.getElementById("beds").value;
 const maxInput=document.getElementById("maxRent").value;
 const max=finiteRent(maxInput);
 const type=document.getElementById("housingType").value;
 const available=document.getElementById("available").checked;
 const affordable=document.getElementById("affordable").checked;
 const guarantor=document.getElementById("guarantor")?.checked===true;
 const credit=document.getElementById("creditIssues").checked;
 const eviction=document.getElementById("evictionIssues").checked;
 const hasVideo=document.getElementById("hasVideo")?.checked===true;
 const pricedOnly=document.getElementById("pricedOnly")?.checked===true;
 const sort=document.getElementById("sortBy")?.value||"price-asc";
 const requestedFloorplan=new URLSearchParams(location.search).get("floorplan-id")||"";
 const matched=listingIndex.filter(r=>{
  const x=r.x;
  if(requestedFloorplan&&x.floorplanId!==requestedFloorplan)return false;
  if(q&&!r.searchable.includes(q))return false;
  if(city&&r.city!==city)return false;
  if(beds!==""&&(r.bed===null||(beds==="4"?r.bed<4:r.bed!==Number(beds))))return false;
  if(max!==null&&(r.rent===null||r.rent>max))return false;
  if(pricedOnly&&r.rent===null)return false;
  if(available&&!r.available)return false;
  if(hasVideo&&!r.hasVideo)return false;
  if(type&&r.type!==type)return false;
  if(affordable&&!r.affordable)return false;
  if(guarantor&&!r.guarantor)return false;
  if(credit&&!r.credit)return false;
  if(eviction&&!r.eviction)return false;
  return true;
 });
 // Stable ties and unknown rent last. Priced floorplans are immediately useful.
 matched.sort((a,b)=>{
  if(sort==="price-desc")return (b.rent!==null)-(a.rent!==null)||(b.rent??-1)-(a.rent??-1);
  if(sort==="available")return Number(b.available)-Number(a.available)||
    (a.rent===null)-(b.rent===null)||(a.rent??Infinity)-(b.rent??Infinity);
  if(sort==="beds")return (b.bed??-1)-(a.bed??-1)||
    (a.rent===null)-(b.rent===null)||(a.rent??Infinity)-(b.rent??Infinity);
  return (a.rent===null)-(b.rent===null)||(a.rent??Infinity)-(b.rent??Infinity);
 });
 const total=matched.length;
 const priced=matched.filter(r=>r.rent!==null).length;
 document.getElementById("count").textContent=total+" approved apartment option"+(total===1?"":"s")+" found · "+
  priced+" with recent pricing"+(max!==null?" · Up to $"+max.toLocaleString():"");
 const shown=matched.slice(0,visibleLimit).map(r=>r.x);
 document.getElementById("listingGrid").innerHTML=total?shown.map(listingCard).join(""):
  '<div class="empty-state">No verified matches for these filters. Try clearing an optional filter or <a href="../custom-search/?help=assistance">ask for assistance</a> with a property whose policy is still unknown.</div>';
 const more=document.getElementById("loadMoreListings");
 if(more){more.classList.toggle("hidden",shown.length>=total);more.textContent="Show more apartments · "+shown.length+" of "+total;}
}
function discoveryParams(){const field=id=>document.getElementById(id),val=id=>field(id)?.value||"",selected=id=>field(id)?.checked?"1":"";
 return {zip:indexedMarket?val("q"):"",q:indexedMarket?"":val("q"),city:val("city"),nearMe:useApproximate?"1":"",beds:val("beds"),maxRent:val("maxRent"),housingType:val("housingType"),sort:val("sortBy"),available:selected("available"),affordable:selected("affordable"),guarantor:selected("guarantor"),creditIssues:selected("creditIssues"),evictionIssues:selected("evictionIssues"),hasVideo:selected("hasVideo"),pricedOnly:selected("pricedOnly"),savedOnly:selected("savedOnly"),floorplanId:new URLSearchParams(location.search).get("floorplan-id")||""};
}
function updatePreferencePanel(){
 const box=document.getElementById("discoveryPreferences"),p=discovery().current(),summary=document.getElementById("discoverySummary");
 box.hidden=!discoveryProfiles;document.getElementById("clearPreferences").hidden=!p;document.getElementById("savedFilterWrap").hidden=!p;
 document.getElementById("rememberSearch").textContent=p?"Update remembered preferences":"Remember these preferences";
 summary.textContent=p?"Remembered on this browser · "+[p.preferences.area,p.preferences.beds===null?"":p.preferences.beds+" bedrooms",p.preferences.maxRent?"Up to $"+p.preferences.maxRent:"",p.favorites.length+" saved"].filter(Boolean).join(" · ")+". You can forget this at any time.":"Optional: save your city or ZIP, budget, bedrooms, favorites and viewed listings on this browser for up to 180 days. No application details are included.";
}
async function refreshDiscovery(append){
 if(!discoveryReady||append&&discoveryPending)return;
 if(discoveryAbort)discoveryAbort.abort();const controller=new AbortController();discoveryAbort=controller;discoveryPending=true;
 const status=document.getElementById("loadStatus"),more=document.getElementById("loadMoreListings"),grid=document.getElementById("listingGrid");
 const page=append?discoveryPage+1:0;if(!append){discoveryCursor=null;status.classList.remove("hidden");status.className="status";status.textContent="Finding apartment options…";}more.disabled=true;
 try{const r=await discovery().listings({...discoveryParams(),page,limit:indexedMarket?40:24,cursor:append?discoveryCursor:null},controller.signal);if(controller.signal.aborted)return;
  const batch=(r.results||[]).filter(x=>x.privacyContract==="anonymous-v1"&&x.scrapeEligibility==="approved-media-v1"&&approvedMedia(x).length);
  if(append){const known=new Set(allListings.map(x=>x.floorplanId)),fresh=batch.filter(x=>!known.has(x.floorplanId));allListings.push(...fresh);grid.insertAdjacentHTML("beforeend",fresh.map(listingCard).join(""));}else{allListings=batch;grid.innerHTML=batch.length?batch.map(listingCard).join(""):'<div class="empty-state">No results for these filters. Clear a filter or <a href="../custom-search/">ask your locator</a> for more options.</div>';}
  renderSearchMap(!append);
  discoveryPage=page;discoveryCursor=r.nextCursor||null;
  const location=document.getElementById("marketStatus");
  if(location)location.textContent=!indexedMarket?"":r.locationMode==="selected"?"Showing "+(r.marketLabel||"your selected market")+".":r.locationMode==="preferences"?"Starting near your remembered area"+(r.marketLabel?" · "+r.marketLabel:"")+".":r.locationMode==="approximate"?"Starting near your estimated IP location"+(r.marketLabel?" · "+r.marketLabel:"")+". Choose a city or ZIP to change markets.":r.locationMode==="default"?"Starting with available local Texas markets. Choose a city or ZIP to change markets.":"";
  status.classList.add("hidden");document.getElementById("count").textContent=allListings.length+" apartment options loaded"+(r.hasMore?" · more available":"");more.classList.toggle("hidden",!r.hasMore);more.textContent="Show more apartments";more.disabled=false;
 }catch(e){if(!controller.signal.aborted){status.className="status bad";status.classList.remove("hidden");status.textContent="Apartment discovery is temporarily unavailable. Change a filter or reload to try again.";more.disabled=false;}}finally{if(discoveryAbort===controller)discoveryPending=false;}
}
async function startDiscovery(){
 const health=await discovery()?.init();if(!health)return false;
 indexedMarket=health.marketIndexContract==="indexed-zip-v1"&&health.marketIndexReady;
 document.getElementById("nearMe").hidden=!indexedMarket;
 discoveryMode=true;discoveryProfiles=health.profiles===true;discoveryAreas=await discovery().areas().catch(()=>[]);if(discoveryProfiles)await discovery().profile();
 const cities=[...new Set(discoveryAreas.map(x=>x.city).filter(Boolean))].sort();
 document.getElementById("cityChoices").replaceChildren(...cities.map(c=>new Option(c,c)));
 function zips(){const city=document.getElementById("city").value.trim().toLowerCase();const matching=discoveryAreas.filter(x=>!city||x.city.toLowerCase()===city);document.getElementById("zipChoices").replaceChildren(...[...new Set(matching.map(x=>x.zip).filter(Boolean))].sort().map(z=>new Option(z,z)));}
 zips();
 document.getElementById("city").addEventListener("change",()=>{document.getElementById("q").value="";zips();useApproximate=false;});
 document.getElementById("q").addEventListener("change",()=>{const zip=document.getElementById("q").value.trim(),city=document.getElementById("city");if(zip&&!discoveryAreas.some(x=>x.zip===zip&&x.city.toLowerCase()===city.value.trim().toLowerCase()))city.value="";zips();useApproximate=false;});
 document.getElementById("searchMarket").onclick=()=>{useApproximate=false;refreshDiscovery(false);};
 document.getElementById("nearMe").onclick=()=>{document.getElementById("city").value="";document.getElementById("q").value="";zips();useApproximate=true;refreshDiscovery(false);};
 for(const id of ["q","city"])document.getElementById(id).addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();document.getElementById("searchMarket").click();}});
 document.getElementById("sortBy").value="recommended";
 if(!indexedMarket)document.querySelector('#sortBy option[value="recommended"]').textContent="Recommended for you";
 for(const opt of document.getElementById("housingType").options)if(opt.value&&opt.value!=="Affordable")opt.disabled=true;
 for(const id of ["creditIssues","evictionIssues"])document.getElementById(id).disabled=true;
 document.getElementById("filterCoverage").textContent="Affordable and guarantor filters use documented participation. Credit and eviction policy coverage is not verified.";
 if(discoveryProfiles)updatePreferencePanel();
 document.getElementById("rememberSearch").onclick=async()=>{const p=discoveryParams(),status=document.getElementById("discoveryStatus");try{const area=p.zip||p.q||p.city,centers=discoveryAreas.filter(x=>x.city===area||x.zip===area).map(x=>x.areaMap).filter(Boolean),center=centers.length?{lat:centers.reduce((n,x)=>n+x.latitude,0)/centers.length,lon:centers.reduce((n,x)=>n+x.longitude,0)/centers.length}:null;await discovery().update("remember",{preferences:{area,center,radius:5,beds:p.beds,maxRent:p.maxRent,video:p.hasVideo==="1"}});updatePreferencePanel();status.textContent="Preferences saved.";refreshDiscovery(false);}catch{status.textContent="Could not save preferences. Please try again.";}};
 document.getElementById("clearPreferences").onclick=async()=>{try{await discovery().reset();document.getElementById("savedOnly").checked=false;updatePreferencePanel();document.getElementById("discoveryStatus").textContent="Preferences cleared.";refreshDiscovery(false);}catch{document.getElementById("discoveryStatus").textContent="Could not confirm deletion. Try again.";}};
 document.getElementById("savedOnly").onchange=()=>refreshDiscovery(false);
 discoveryReady=true;await refreshDiscovery(false);return true;
}
async function loadListings(){
 const status=document.getElementById("loadStatus");
 discoveryMode=true;
 try{
  status.textContent="Loading apartment options…";
  if(await startDiscovery())return;
  throw Error("The listing service is temporarily unavailable. Please reload shortly.");
 }catch(err){status.className="status bad";status.textContent=err.message;}
}
async function areaDialog(floorplanId){
  const x=allListings.find(item=>item.floorplanId===floorplanId);if(!x)return;
  let d=document.getElementById("apAreaDialog");
  if(!d){d=document.createElement("dialog");d.id="apAreaDialog";d.className="ap-map-dialog";document.body.append(d);}
  const heading=SiteUtil.publicListingTitle(x);
  d.dataset.floorplanId=floorplanId;
  d.innerHTML='<button class="modal-close" type="button" aria-label="Close map">×</button><h2>'+esc()(heading)+'</h2>'+
    '<p class="ap-entry-notice" id="apMapInfo">Approximate area. Confirm your email and request information about this property to see its exact address.</p>'+areaMap(x)+
    '<button class="btn secondary" id="apMapInterest" type="button">Connect with property</button>';
  d.querySelector(".modal-close").onclick=()=>d.close();
  d.querySelector("#apMapInterest").onclick=()=>{d.close();SiteUtil.openTourModal(floorplanId,"interest");};
  if(!d.open)d.showModal();
  try{
    const token=localStorage.getItem("ap_verified_session_v1");if(!token)return;
    const endpoint=String(window.APARTMENT_SITE_CONFIG?.clientIntakeApiUrl||"").replace(/\/$/,"")+"/api/public/verify/property?floorplan-id="+encodeURIComponent(floorplanId);
    const response=await fetch(endpoint,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(10000)});
    if(!response.ok)return;const data=(await response.json()).details;
    if(!data||!d.open||d.dataset.floorplanId!==floorplanId)return;
    if(data.coordinates&&Number.isFinite(Number(data.coordinates.latitude))&&Number.isFinite(Number(data.coordinates.longitude))&&d.querySelector(".ap-map")){
      d.querySelector(".ap-map").outerHTML=areaMap({...x,exactMap:data.coordinates},{exact:true});
    }
    d.querySelector("#apMapInfo").textContent=data.address||"Exact address unavailable; contact the agent.";
    d.querySelector("h2").textContent=data.name||heading;
    d.querySelector("#apMapInterest").hidden=true;
  }catch{}
}
const helpCopy={
  q:["ZIP code","Choose a ZIP code from the searchable suggestions. Property names and exact addresses are intentionally hidden."],
  city:["City","Limit the search to the municipality you want to live in. This helps separate nearby markets with different availability and commute patterns."],
  beds:["Bedrooms","Set the number of bedrooms you need. Studio means no separate bedroom; 4+ includes units with at least four bedrooms."],
  maxRent:["Maximum monthly rent","Show published options within your stated monthly limit. Fees, utilities, specials and screening requirements may change the total."],
  housingType:["Housing type","Conventional means standard market-rate housing; Affordable means a verified restricted or assisted program; 55+ and Student indicate specialized housing. Unknown categories are not guessed."],
  creditIssues:["Credit issues","Only shows properties whose willingness to consider credit concerns has been explicitly documented. Consideration never guarantees approval; qualifying criteria and fees still apply."],
  evictionIssues:["Eviction issues","Only shows properties with documented willingness to consider eviction history. Screening varies by circumstances and property. If none appear, ask your locator to verify alternatives."],
  affordable:["Affordable housing","Shows communities with documented affordable housing programs. Not every floorplan or unit is necessarily restricted; confirm the specific unit and income limits."],
  guarantor:["Third-party guarantor","Shows communities with documented participation or manually verified acceptance. Fees, availability and final approval vary."],
  available:["Available now","Show properties reporting current availability. Listings may change before the leasing office confirms a specific unit."]
};
function mountHelp(){
  for(const [id,[title,body]] of Object.entries(helpCopy)){
    const field=document.getElementById(id);if(!field)continue;
    const holder=field.closest("label")||field.parentElement;
    const btn=document.createElement("button");
    btn.type="button";btn.className="ap-help";btn.textContent="?";btn.setAttribute("aria-label","Explain "+title);btn.dataset.help=id;
    if(field.tagName==="INPUT"&&field.type==="checkbox")holder.append(btn);
    else holder.insertBefore(btn,field);
  }
}
// A missing/broken R2 object should never strand the entire carousel.
document.addEventListener("error",e=>{
  const element=e.target;
  if(!(element instanceof HTMLImageElement||element instanceof HTMLVideoElement))return;
  const root=element.closest(".ap-media");if(!root)return;
  const fid=root.dataset.mediaId,x=allListings.find(item=>item.floorplanId===fid);
  if(!x)return;
  const url=element.currentSrc||element.src;
  if(!failedMedia.has(fid))failedMedia.set(fid,new Set());
  failedMedia.get(fid).add(url);
  mediaSlideIndex.set(fid,0);
  const replacement=document.createElement("div");replacement.innerHTML=mediaPanel(x);
  root.replaceWith(replacement.firstElementChild);
},true);
document.addEventListener("click",async e=>{
 const favorite=e.target.closest("[data-favorite]");if(favorite&&discoveryMode&&discovery().current()){favorite.disabled=true;const id=favorite.dataset.favorite;try{const r=await discovery().update("favorite",{floorplanId:id,saved:!discovery().current().favorites.includes(id)});favorite.textContent=r.favorites.includes(id)?"Saved ♥":"Save ♡";favorite.setAttribute("aria-pressed",String(r.favorites.includes(id)));updatePreferencePanel();if(document.getElementById("savedOnly").checked)refreshDiscovery(false);}catch{document.getElementById("discoveryStatus").textContent="Could not update saved apartments.";}finally{favorite.disabled=false;}return;}
 const viewed=e.target.closest("[data-view-listing]");if(viewed&&discoveryMode&&discovery().current())discovery().update("view",{floorplanId:viewed.dataset.viewListing}).catch(()=>{});

  const openVideo=e.target.closest("[data-video-open]");
  if(openVideo){openVideoDialog(openVideo.dataset.videoOpen);return;}
  const nextVideo=e.target.closest("[data-next-video]");
  if(nextVideo){
    const d=document.getElementById("apVideoDialog");if(d?.open)d.close();
    openVideoDialog(nextVideo.dataset.nextVideo,Number(nextVideo.dataset.nextIndex)||0);
    return;
  }
  const reset=e.target.closest("#clearListingFilters");
  if(reset){
    for(const id of ["q","city","beds","maxRent","housingType","sortBy"]){const node=document.getElementById(id);if(node)node.value=id==="sortBy"?(discoveryMode?"recommended":"price-asc"):"";}
    for(const id of ["available","creditIssues","evictionIssues","affordable","guarantor","hasVideo","pricedOnly"]){
      const node=document.getElementById(id);if(node)node.checked=false;
    }
    if(discoveryMode)document.getElementById("savedOnly").checked=false;visibleLimit=40;useApproximate=false;applyFilters();return;
  }
  const tour=e.target.closest(".tour-modal-trigger");
  if(tour){SiteUtil.openTourModal(tour.dataset.floorplanId,tour.dataset.mode||'tour');return;}
  const share=e.target.closest(".share-listing");
  if(share){const url=share.dataset.shareUrl;try{if(navigator.share)await navigator.share({title:"Apartment option",url});else await navigator.clipboard.writeText(url);}catch(_){}return;}
  const slide=e.target.closest("[data-media-step]");
  if(slide){
    const root=slide.closest("[data-media-id]");const x=allListings.find(item=>item.floorplanId===root?.dataset.mediaId);
    if(!x)return;
    // Photo arrows must count photos only; videos have a separate playback tab.
    const photos=approvedMedia(x).filter(m=>m.type==="image");if(photos.length<2)return;
    const n=((mediaSlideIndex.get(x.floorplanId)||0)+Number(slide.dataset.mediaStep)+photos.length)%photos.length;
    mediaSlideIndex.set(x.floorplanId,n);
    const el=document.createElement("div");el.innerHTML=mediaPanel(x);
    root.replaceWith(el.firstElementChild);
    return;
  }
  if(e.target.closest("#loadMoreListings")){if(discoveryMode){refreshDiscovery(true);return;}visibleLimit+=24;applyFilters();return;}
  const help=e.target.closest("[data-help]");
  if(help){
    const item=helpCopy[help.dataset.help];if(!item)return;
    let dialog=document.getElementById("apHelpDialog");
    if(!dialog){dialog=document.createElement("dialog");dialog.id="apHelpDialog";dialog.className="ap-help-dialog";document.body.append(dialog);}
    dialog.innerHTML='<button class="modal-close" type="button" aria-label="Close explanation">×</button><h2>'+esc()(item[0])+'</h2><p>'+esc()(item[1])+'</p>';
    dialog.querySelector(".modal-close").onclick=()=>dialog.close();
    dialog.showModal();return;
  }
  const map=e.target.closest("[data-area-map]");
  if(map){areaDialog(map.dataset.areaMap);return;}
});
// A public map never uses precise property coordinates. Cluster each coarse point,
 // and use a keyed group from the discovery Worker to distinguish communities within it.
let browseMap=null,browseMarkers=null,browseView="cards";
function renderSearchMap(fit=false){
 if(browseView!=="map")return;
 const el=document.getElementById("browseMap"),note=document.getElementById("mapFallback");
 if(!window.L){note.textContent="Map view unavailable. The list remains available.";return;}
 if(!browseMap){
  browseMap=L.map(el,{scrollWheelZoom:false,maxZoom:13}).setView([30.2,-97.8],9);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(browseMap);
  browseMarkers=L.layerGroup().addTo(browseMap);fit=true;
 }
 browseMap.invalidateSize();browseMarkers.clearLayers();
 const byPoint=new Map();
 for(const row of allListings){
  if(row.privacyContract!=="anonymous-v1")continue;
  const lat=row.areaMap?.latitude,lon=row.areaMap?.longitude;
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180)continue;
  const key=lat.toFixed(4)+","+lon.toFixed(4);
  if(!byPoint.has(key))byPoint.set(key,{lat,lon,groups:new Map(),count:0});
  const cluster=byPoint.get(key),group=/^[a-f0-9]{32}$/.test(row.communityKey||"")?row.communityKey:"unknown:"+row.floorplanId;
  if(!cluster.groups.has(group))cluster.groups.set(group,[]);cluster.groups.get(group).push(row);cluster.count++;
 }
 const points=[];
 for(const cluster of byPoint.values()){
  const pos=[cluster.lat,cluster.lon];points.push(pos);
  const html='<span class="map-point">'+cluster.count+' '+(cluster.count===1?'option':'options')+'</span>';
  const pin=L.marker(pos,{icon:L.divIcon({className:"browse-map-marker",html,iconSize:[90,30],iconAnchor:[45,15]}),title:cluster.count+" approximate apartment options"}).addTo(browseMarkers);
  const popup=document.createElement("div"),heading=document.createElement("strong");heading.textContent=cluster.count+" apartment options near this area";popup.append(heading);
  let groupNumber=0;
  for(const [key,rows] of cluster.groups){
   const group=document.createElement("div");group.className="map-group";const label=document.createElement("strong");label.textContent=key.startsWith("unknown:")?"Apartment option":"Community "+(++groupNumber);group.append(label);
   for(const r of rows){const item=document.createElement("div");item.className="map-floor";const description=document.createElement("div");description.textContent=[r.beds===0?"Studio":r.beds!=null?r.beds+" bed":"",r.baths!=null?r.baths+" bath":"",r.sqft?r.sqft+" sq ft":"",r.baseRent!=null?SiteUtil.money(r.baseRent):"Rent on request"].filter(Boolean).join(" · ");item.append(description);
    for(const [title,mode] of [["Connect with property","interest"],["Schedule tour","tour"]]){const b=document.createElement("button");b.className="btn secondary";b.type="button";b.textContent=title;b.onclick=ev=>{ev.stopPropagation();SiteUtil.openTourModal(r.floorplanId,mode);};item.append(b);}
    group.append(item);
   }popup.append(group);
  }pin.bindPopup(popup,{maxWidth:320,maxHeight:340});
 }
 note.textContent=points.length?"":"No approximate map locations for the loaded results.";
 if(fit&&points.length)browseMap.fitBounds(L.latLngBounds(points).pad(.15),{maxZoom:11,padding:[30,30]});
}
function setupBrowseViews(){
 const toggle=document.getElementById("advancedToggle"),advanced=document.getElementById("advancedFilters");
 toggle.onclick=()=>{advanced.hidden=!advanced.hidden;toggle.setAttribute("aria-expanded",String(!advanced.hidden));};
 const host=document.getElementById("browseWorkspace"),panel=document.getElementById("mapPanel");
 for(const button of document.querySelectorAll("[data-view-mode]"))button.onclick=()=>{
  browseView=button.dataset.viewMode;host.dataset.view=browseView;panel.hidden=browseView!=="map";
  for(const b of document.querySelectorAll("[data-view-mode]"))b.setAttribute("aria-pressed",String(b===button));
  renderSearchMap(true);
 };
}
document.addEventListener("DOMContentLoaded",()=>{
  setupBrowseViews();
  let filterTimer=null;
  ["beds","maxRent","housingType","available","creditIssues","evictionIssues","affordable","guarantor","hasVideo","sortBy","pricedOnly"].forEach(id=>{
    const field=document.getElementById(id);
    field?.addEventListener("change",()=>{
      visibleLimit=40;
      if(filterTimer!==null)clearTimeout(filterTimer);
      applyFilters();
    });
  });
  mountHelp();
  const params=new URLSearchParams(location.search),initial=params.get("q")||"";
  document.getElementById("city").value=params.get("city")||(!/^\d{5}$/.test(initial)?initial:"");
  document.getElementById("q").value=params.get("zip")||(/^\d{5}$/.test(initial)?initial:"");
  if(params.get("affordable")==="1")document.getElementById("affordable").checked=true;
  if(params.get("guarantor")==="1"&&document.getElementById("guarantor"))document.getElementById("guarantor").checked=true;
  if(params.get("affordable")==="1"||params.get("guarantor")==="1"||params.get("secondChance")==="1"){
    const advanced=document.getElementById("advancedFilters"),toggle=document.getElementById("advancedToggle");
    advanced.hidden=false;toggle.setAttribute("aria-expanded","true");
  }
  if(params.get("secondChance")==="1"){
    const disclaimer=document.querySelector(".search-disclaimer");
    if(disclaimer)disclaimer.prepend("Looking for second-chance options? Use the credit or eviction filters below. ");
  }
  loadListings();
});


