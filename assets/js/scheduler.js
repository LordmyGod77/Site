"use strict";
// Tour requests now use the isolated D1 client-intake Worker. Apps Script is
// only used by the owner-side email delivery process, never by this form.
document.addEventListener("DOMContentLoaded",async()=>{
 const $=id=>document.getElementById(id),form=$("tourForm"),status=$("submitStatus"),button=$("submitTour"),id=new URLSearchParams(location.search).get("floorplan-id")||"";
 const endpoint=String(window.APARTMENT_SITE_CONFIG?.clientIntakeApiUrl||"").replace(/\/$/,"")+"/api/public/tour-request";
 let receipt=null,request=null,widget=null,enabled=false,inFlight=false;
 const say=(message,bad=false)=>{status.textContent=message;status.className="status "+(bad?"bad":"");};
 button.disabled=true;
 if(new URLSearchParams(location.search).get("embed")==="1")document.documentElement.classList.add("embed-tour");
 if(!id){form.classList.add("hidden");$("listingSummary").innerHTML='<p>Choose an apartment first.</p><a class="btn primary" href="'+SiteUtil.escapeHtml(SiteUtil.siteUrl("listings/"))+'">Find apartments</a>';return;}
 $("floorplanId").value=id;$("submittedAt").value=Date.now();
 try{
  const res=await fetch(endpoint+"/capabilities?floorplan-id="+encodeURIComponent(id),{cache:"no-store",signal:AbortSignal.timeout(12000)}),cap=await res.json();
  if(!res.ok||!cap.secureIntake||cap.contract!=="tour-intake-v1")throw Error("Secure tour requests are temporarily unavailable. Please contact the agent.");
  if(!cap.listing)throw Error("This listing is not currently available for tour requests. Please choose another apartment.");
  const x=cap.listing;
  $("listingSummary").innerHTML='<div class="panel"><h2>Apartment option</h2><p>'+SiteUtil.escapeHtml([x.beds===0?"Studio":x.beds!=null?x.beds+" bed":"Bedroom count not verified",x.baths!=null?x.baths+" bath":"",x.city,x.state,x.zip].filter(Boolean).join(" · "))+'</p><p>'+SiteUtil.escapeHtml(x.baseRent>0?SiteUtil.money(x.baseRent)+" base rent / month":"Current rent needs confirmation")+'</p></div>';
  const mount=()=>{try{widget=window.turnstile.render(form.querySelector(".turnstile-slot"),{sitekey:cap.siteKey,action:"tour_request",callback:token=>{form.turnstileToken.value=token;button.disabled=inFlight||!!receipt;}, "expired-callback":()=>{form.turnstileToken.value="";button.disabled=true;}, "error-callback":()=>{form.turnstileToken.value="";button.disabled=true;say("Security check unavailable. Reload and try again.",true);}});enabled=true;}catch{say("Security check unavailable. Reload and try again.",true);}};
  if(window.turnstile)mount();else{const script=document.createElement("script");script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";script.onload=mount;script.onerror=()=>say("Security check unavailable. Reload and try again.",true);document.head.appendChild(script);}
 }catch(e){say(e.message,true);return;}
 form.addEventListener("submit",async e=>{
  e.preventDefault();if(!enabled||inFlight||receipt)return;
  if(!form.turnstileToken.value||!form.contactConsent.checked){say("Complete the security check and tour-contact authorization.",true);return;}
  if(!request)request={...(SiteUtil.attribution?.()||{}),submissionId:"WEB-"+crypto.randomUUID(),website:form.website.value,contactConsent:true,floorplanId:id,lead:{firstName:form.firstName.value.trim(),lastName:form.lastName.value.trim(),email:form.email.value.trim(),phone:form.phone.value.trim()},moveIn:form.moveIn.value,budget:form.budget.value?Number(form.budget.value):null,date:form.tourDate.value,time:form.tourTime.value,note:form.notes.value.trim(),smsConsent:form.smsConsent.checked};
  inFlight=true;button.disabled=true;say("Saving your tour request…");
  // Freeze the request on first submission so retries cannot create duplicates.
  for(const f of form.querySelectorAll("input:not([type=hidden]),select,textarea"))f.disabled=true;
  try{
   const res=await fetch(endpoint,{method:"POST",mode:"cors",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({...request,turnstileToken:form.turnstileToken.value}),signal:AbortSignal.timeout(20000)});
   const data=await res.json();if(!res.ok||data.received!==true||data.submissionId!==request.submissionId)throw Error(data.error||"Receipt not confirmed.");
   receipt=data;say("Your tour request is saved. Avrey will contact the property and then contact you. Please wait for the confirmed tour time.");
  }catch(err){say(err.message+" Complete the security check again to retry this same request. Contact the agent if you need to change details.",true);form.turnstileToken.value="";if(widget!==null)window.turnstile.reset(widget);}
  finally{inFlight=false;button.disabled=!!receipt||!form.turnstileToken.value;}
 });
});
