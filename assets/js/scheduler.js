"use strict";
document.addEventListener("DOMContentLoaded",async()=>{
 const $=id=>document.getElementById(id),form=$("tourForm"),status=$("submitStatus"),button=$("submitTour"),params=new URLSearchParams(location.search),id=params.get("floorplan-id")||"",kind=params.get("mode")==="interest"?"interest":"tour";
 const api=String(window.APARTMENT_SITE_CONFIG?.clientIntakeApiUrl||"").replace(/\/$/,"")+"/api/public",storage="ap_verified_session_v1";
 let session="",verified=false,profile={},request=null,widget=null,siteKey="",busy=false,completed=false;
 let epoch=0;
 try{session=localStorage.getItem(storage)||"";}catch{}
 const show=(node,yes)=>node.classList.toggle("hidden",!yes);
 const say=(msg,bad=false)=>{status.textContent=msg;status.className="status "+(bad?"bad":"");};
 const title=kind==="interest"?"Connect with this property":"Schedule a tour";
 $("requestTitle").textContent=title;button.disabled=true;
 if(params.get("embed")==="1")document.documentElement.classList.add("embed-tour");
 for(const l of form.querySelectorAll(".tour-field")){show(l,kind==="tour");for(const input of l.querySelectorAll("input,select"))input.required=kind==="tour";}
 show(form.querySelector(".notes-field"),kind==="tour");
 const call=async(path,p,auth=false)=>{
  const r=await fetch(api+path,{method:p===undefined?"GET":"POST",cache:"no-store",headers:{...(p===undefined?{}:{"Content-Type":"application/json"}),...(auth&&session?{Authorization:"Bearer "+session}:{})},...(p===undefined?{}:{body:JSON.stringify(p)}),signal:AbortSignal.timeout(25000)});
  const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||"Please try again."),{status:r.status});return d;
 };
 const setSession=s=>{session=s;try{if(s)localStorage.setItem(storage,s);else localStorage.removeItem(storage);}catch{}};
 function renderDetails(d){
  if(!d)return;const box=$("privateDetails");box.replaceChildren();
  const h=document.createElement("h2");h.textContent=d.name||"Property information";box.append(h);
  const addr=document.createElement("p");addr.textContent=d.address||"Address unavailable — contact the agent.";box.append(addr);
  const lat=d.coordinates?.latitude,lon=d.coordinates?.longitude;
  if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=85&&Math.abs(lon)<=180){
   const map=document.createElement("iframe"),u=new URL("https://www.openstreetmap.org/export/embed.html");
   u.searchParams.set("bbox",[lon-.012,lat-.009,lon+.012,lat+.009].join(","));u.searchParams.set("layer","mapnik");u.searchParams.set("marker",[lat,lon].join(","));
   map.title="Exact property map";map.loading="lazy";map.referrerPolicy="no-referrer";map.className="property-detail-map";map.src=u.href;box.append(map);
  }else if(d.address){const a=document.createElement("a");a.href="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(d.address);a.target="_blank";a.rel="noopener noreferrer";a.textContent="Locate address on map";box.append(a);}
  try{const u=new URL(d.websiteUrl);if(["http:","https:"].includes(u.protocol)){const a=document.createElement("a");a.href=u.href;a.target="_blank";a.className="btn primary property-visit";a.rel="noopener noreferrer";a.textContent="Visit property website";box.append(a);}}catch{}
  show(box,true);
 }
 function finish(d){completed=true;show(form,false);show($("quickInterest"),false);show($("verificationPanel"),false);renderDetails(d);say("An agent will contact you shortly.");}
 function mount(){
  if(widget!==null||verified)return;
  const start=()=>{if(verified||widget!==null)return;widget=window.turnstile.render(form.querySelector(".turnstile-slot"),{sitekey:siteKey,action:"verify_email",callback:t=>{form.turnstileToken.value=t;button.disabled=busy;}, "expired-callback":()=>{form.turnstileToken.value="";button.disabled=true;}, "error-callback":()=>{button.disabled=true;say("Security check unavailable. Reload and try again.",true);}});};
  if(window.turnstile)start();else{const script=document.createElement("script");script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";script.onload=start;script.onerror=()=>say("Security check unavailable.",true);document.head.appendChild(script);}
 }
 function makeRequest(){return {...(SiteUtil.attribution?.()||{}),submissionId:"WEB-"+crypto.randomUUID(),floorplanId:id,kind,contactConsent:true,date:kind==="tour"?form.tourDate.value:"",time:kind==="tour"?form.tourTime.value:"",moveIn:profile.configured?profile.moveIn:form.moveIn.value,budget:profile.configured?profile.budget:form.budget.value?Number(form.budget.value):null,note:kind==="tour"?form.notes.value.trim():"",smsConsent:!profile.configured&&form.smsConsent.checked,website:form.website.value};}
 async function sendAction(){
  if(busy||completed)return;
  busy=true;button.disabled=true;$("confirmInterest").disabled=true;say("Saving your request…");
  try{const d=await call("/property-action",request,true);if(!d.received)throw Error("Receipt unavailable. Try again.");finish(d.details);}
  catch(e){say(e.message,true);if(e.status===401){resetVerification();}else if(request){show(form,false);show($("quickInterest"),true);$("confirmInterest").textContent="Retry request";}}
  finally{busy=false;button.disabled=completed||!verified&&!form.turnstileToken.value;$("confirmInterest").disabled=completed;}
 }
 async function renderContact(d,pending){
  const current=++epoch;verified=true;profile=d.profile||{};const c=d.contact;
  for(const k of ["firstName","lastName","email","phone"]){form[k].value=c[k];form[k].readOnly=true;}
  for(const l of form.querySelectorAll(".contact-field"))show(l,false);
  $("verifiedContactText").textContent="Email confirmed: "+c.email;
  show($("verifiedContact"),true);show($("verificationPanel"),false);show(form.querySelector(".turnstile-slot"),false);
  if(pending&&pending.floorplanId===id&&pending.kind===kind){request=pending;await sendAction();return;}
  if(kind==="interest"){
    try{const x=await call("/verify/property?floorplan-id="+encodeURIComponent(id),undefined,true);if(current!==epoch)return;finish(x.details);return;}catch(e){if(e.status===401){resetVerification();return;}}
    if(current!==epoch)return;
    if(profile.configured){show(form,false);show($("quickInterest"),true);$("confirmInterest").textContent="Confirm interest in potentially leasing this property";return;}
  }
  show(form,true);
  for(const l of form.querySelectorAll(".preference-field"))show(l,!profile.configured);
  show(form.smsConsent.closest("label"),!profile.configured);
  button.textContent=kind==="interest"?"Confirm interest":"Request tour";button.disabled=false;
 }
 function resetVerification(){
  ++epoch;setSession("");verified=false;profile={};request=null;completed=false;
  for(const field of form.querySelectorAll("input,select,textarea,button"))field.disabled=false;
  for(const k of ["firstName","lastName","email","phone"]){form[k].readOnly=false;form[k].value="";}
  for(const l of form.querySelectorAll(".contact-field,.preference-field"))show(l,true);
  show(form.smsConsent.closest("label"),true);
  show($("quickInterest"),false);show($("privateDetails"),false);show($("verifiedContact"),false);show(form,true);show(form.querySelector(".turnstile-slot"),true);
  button.disabled=true;button.textContent=kind==="interest"?"Confirm interest by email":"Confirm tour request by email";
  if(widget!==null)window.turnstile.reset(widget);else mount();
 }
 if(!id){$("listingSummary").textContent="Choose an apartment first.";return;}
 try{
  const cap=await call("/tour-request/capabilities?floorplan-id="+encodeURIComponent(id));
  if(!cap.secureIntake||cap.contract!=="verified-property-v1"||!cap.pendingIntent)throw Error("Property requests are temporarily unavailable. Please contact the agent.");
  if(!cap.listing)throw Error("This listing is no longer available. Choose another apartment.");
  siteKey=cap.siteKey;const x=cap.listing;
  $("listingSummary").textContent=[x.beds===0?"Studio":x.beds!=null?x.beds+" bed":"",x.baths!=null?x.baths+" bath":"",x.city,x.state,x.zip,x.baseRent>0?SiteUtil.money(x.baseRent)+" / month":""].filter(Boolean).join(" · ");
  const magic=new URLSearchParams(location.hash.slice(1)).get("verify");
  if(magic){
    history.replaceState(null,"",location.pathname+location.search);show($("verificationPanel"),true);
    $("confirmEmail").onclick=async()=>{const b=$("confirmEmail");b.disabled=true;try{const d=await call("/verify/finish",{token:magic});setSession(d.session);await renderContact(d,d.pending);}catch(e){show($("verificationPanel"),false);resetVerification();say(e.message,true);}};
  }else if(session){try{await renderContact(await call("/verify/session",undefined,true));}catch{resetVerification();}}
  else resetVerification();
 }catch(e){say(e.message,true);return;}
 $("signOut").onclick=async()=>{try{await call("/verify/logout",{},true);}catch{}resetVerification();say("");};
 $("confirmInterest").onclick=()=>{if(!request)request=makeRequest();sendAction();};
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(busy||completed||!form.reportValidity())return;
  if(kind==="tour"&&window.ApartmentDateTime&&!window.ApartmentDateTime.validateTour(form,true))return;
  if(verified){request=request||makeRequest();await sendAction();return;}
  if(!form.turnstileToken.value){say("Complete the security check first.",true);return;}
  busy=true;button.disabled=true;
  try{
   say("Sending confirmation email…");
   await call("/verify/start",{floorplanId:id,kind,website:form.website.value,pending:makeRequest(),lead:{firstName:form.firstName.value,lastName:form.lastName.value,email:form.email.value,phone:form.phone.value},turnstileToken:form.turnstileToken.value});
   show(form,false);say("Check your email. Open the link and confirm to complete your property request.");
   const retry=document.createElement("button");retry.type="button";retry.className="btn secondary";retry.textContent="Use another email or resend";retry.onclick=()=>{show(form,true);retry.remove();say("");};status.after(retry);
  }catch(e){say(e.message,true);}
  finally{busy=false;form.turnstileToken.value="";if(widget!==null)window.turnstile.reset(widget);}
 });
});
