"use strict";
document.addEventListener("DOMContentLoaded",async()=>{
 const $=id=>document.getElementById(id),form=$("tourForm"),status=$("submitStatus"),button=$("submitTour"),params=new URLSearchParams(location.search),id=params.get("floorplan-id")||"",kind=params.get("mode")==="interest"?"interest":"tour";
 const api=String(window.APARTMENT_SITE_CONFIG?.clientIntakeApiUrl||"").replace(/\/$/,"")+"/api/public",storage="ap_verified_session_v1";
 let session="",verified=false,request=null,widget=null,siteKey="",busy=false,completed=false;
 try{session=localStorage.getItem(storage)||"";}catch{}
 const show=(node,yes)=>node.classList.toggle("hidden",!yes);
 const say=(msg,bad=false)=>{status.textContent=msg;status.className="full status "+(bad?"bad":"");};
 const title=kind==="interest"?"I'm interested in this property":"Request a tour";
 $("requestTitle").textContent=title;
 if(params.get("embed")==="1")document.documentElement.classList.add("embed-tour");
 for(const label of form.querySelectorAll(".tour-field")){show(label,kind==="tour");for(const input of label.querySelectorAll("input"))input.required=kind==="tour";}
 button.disabled=true;button.textContent="Send confirmation email";
 const showRequestFields=on=>{for(const l of form.querySelectorAll("label:not(.contact-field),.notice")){if(l.closest("#slotWrap"))continue;show(l,on&&(!l.classList.contains("tour-field")||kind==="tour"));}};showRequestFields(false);
 const call=async(path,p,auth=false)=>{
  const r=await fetch(api+path,{method:p===undefined?"GET":"POST",cache:"no-store",headers:{...(p===undefined?{}:{"Content-Type":"application/json"}),...(auth&&session?{Authorization:"Bearer "+session}:{})},...(p===undefined?{}:{body:JSON.stringify(p)}),signal:AbortSignal.timeout(25000)});
  const d=await r.json();if(!r.ok)throw Object.assign(Error(d.error||"Please try again."),{status:r.status});return d;
 };
 const setSession=s=>{session=s;try{if(s)localStorage.setItem(storage,s);else localStorage.removeItem(storage);}catch{}};
 function renderDetails(d){
  if(!d)return;const box=$("privateDetails");box.replaceChildren();
  const h=document.createElement("h2");h.textContent="Property information";box.append(h);
  for(const v of [d.name,d.address].filter(Boolean)){const p=document.createElement("p");p.textContent=v;box.append(p);}
  try{const u=new URL(d.websiteUrl);if(["http:","https:"].includes(u.protocol)){const a=document.createElement("a");a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";a.textContent="Visit property website";box.append(a);}}catch{}
  show(box,true);
 }
 function renderContact(d){
  verified=true;showRequestFields(true);for(const k of ["firstName","lastName","email","phone"]){form[k].value=d[k];form[k].readOnly=true;}
  for(const l of form.querySelectorAll(".contact-field"))show(l,false);
  $("verifiedContactText").textContent="Email confirmed: "+d.email;
  show($("verifiedContact"),true);show($("verificationPanel"),false);
  show(form.querySelector(".turnstile-slot"),false);button.textContent=title;button.disabled=busy||completed;
  call("/verify/property?floorplan-id="+encodeURIComponent(id),undefined,true).then(x=>renderDetails(x.details)).catch(()=>{});
 }
 function mount(){
  if(widget!==null||verified)return;
  const start=()=>{if(verified||widget!==null)return;widget=window.turnstile.render(form.querySelector(".turnstile-slot"),{sitekey:siteKey,action:"verify_email",callback:t=>{form.turnstileToken.value=t;button.disabled=busy;}, "expired-callback":()=>{form.turnstileToken.value="";button.disabled=true;}, "error-callback":()=>{button.disabled=true;say("Security check unavailable. Reload and try again.",true);}});};
  if(window.turnstile)start();else{const script=document.createElement("script");script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";script.onload=start;script.onerror=()=>say("Security check unavailable.",true);document.head.appendChild(script);}
 }
 function resetVerification(){
  setSession("");verified=false;request=null;completed=false;showRequestFields(false);
  for(const field of form.querySelectorAll("input,select,textarea,button"))field.disabled=false;
  for(const k of ["firstName","lastName","email","phone"]){form[k].readOnly=false;form[k].value="";}
  for(const l of form.querySelectorAll(".contact-field"))show(l,true);
  show($("privateDetails"),false);show($("verifiedContact"),false);show(form,true);show(form.querySelector(".turnstile-slot"),true);
  button.disabled=true;button.textContent="Send confirmation email";if(widget!==null)window.turnstile.reset(widget);else mount();
 }
 if(!id){show(form,false);$("listingSummary").textContent="Choose an apartment first.";return;}
 try{
  const cap=await call("/tour-request/capabilities?floorplan-id="+encodeURIComponent(id));
  if(!cap.secureIntake||cap.contract!=="verified-property-v1")throw Error("Secure property requests are temporarily unavailable. Please contact the agent.");
  if(!cap.listing)throw Error("This listing is no longer available. Choose another apartment.");
  siteKey=cap.siteKey;const x=cap.listing;
  $("listingSummary").textContent=[x.beds===0?"Studio":x.beds!=null?x.beds+" bed":"",x.baths!=null?x.baths+" bath":"",x.city,x.state,x.zip,x.baseRent>0?SiteUtil.money(x.baseRent)+" / month":""].filter(Boolean).join(" · ");
  const magic=new URLSearchParams(location.hash.slice(1)).get("verify");
  if(magic){
   // Keep the token out of the address bar and referrer; consume only on explicit click.
   history.replaceState(null,"",location.pathname+location.search);
   show($("verificationPanel"),true);show(form,false);
   $("confirmEmail").onclick=async()=>{const b=$("confirmEmail");b.disabled=true;try{const d=await call("/verify/finish",{token:magic});setSession(d.session);renderContact(d.contact);show(form,true);say("Email confirmed. Review the request and submit it.");}catch(e){show($("verificationPanel"),false);show(form,true);say(e.message,true);mount();}};
  }else if(session){try{const d=await call("/verify/session",undefined,true);renderContact(d.contact);}catch{resetVerification();}}
  else mount();
 }catch(e){say(e.message,true);return;}
 $("signOut").onclick=async()=>{try{await call("/verify/logout",{},true);}catch{}resetVerification();};
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(busy||completed)return;
  busy=true;button.disabled=true;
  try{
   if(!verified){
    if(!form.turnstileToken.value)throw Error("Complete the security check first.");
    say("Sending confirmation email…");
    await call("/verify/start",{floorplanId:id,kind,website:form.website.value,lead:{firstName:form.firstName.value,lastName:form.lastName.value,email:form.email.value,phone:form.phone.value},turnstileToken:form.turnstileToken.value});
    say("Check your inbox. Open the confirmation link, confirm your email, then submit your request.");
    return;
   }
   if(!form.contactConsent.checked)throw Error("Confirm authorization to share contact information.");
   if(!request)request={...(SiteUtil.attribution?.()||{}),submissionId:"WEB-"+crypto.randomUUID(),floorplanId:id,kind,contactConsent:true,date:kind==="tour"?form.tourDate.value:"",time:kind==="tour"?form.tourTime.value:"",moveIn:form.moveIn.value,budget:form.budget.value?Number(form.budget.value):null,note:form.notes.value.trim(),smsConsent:form.smsConsent.checked,website:form.website.value};
   say("Saving your request…");const data=await call("/property-action",request,true);
   if(!data.received)throw Error("Could not confirm receipt. Retry this request.");
   renderDetails(data.details);completed=true;say("An agent will contact you shortly.");
   for(const field of form.querySelectorAll("input,select,textarea,button"))field.disabled=true;
  }catch(e){say(e.message,true);if(e.status===401)resetVerification();}
  finally{busy=false;if(!verified){form.turnstileToken.value="";if(widget!==null)window.turnstile.reset(widget);}button.disabled=completed||!verified&&!form.turnstileToken.value;}
 });
 // Browser validation must not force a tour date or consent before email verification.
 form.noValidate=true;
 // Validate contact for confirmation and only validate request fields when verified.
 form.addEventListener("submit",e=>{if(verified){if(!form.reportValidity()){e.stopImmediatePropagation();e.preventDefault();}}else for(const k of ["firstName","lastName","email","phone"]){if(!form[k].reportValidity()){e.stopImmediatePropagation();e.preventDefault();break;}}},true);
});
