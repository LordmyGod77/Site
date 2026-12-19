"use strict";
// The host website is static; this first-party *anonymous* cookie is JS-readable.
// It is not a login, never grants access to client records, and contains no personal details.
(function(){
 const base=String(window.APARTMENT_SITE_CONFIG?.discoveryApiUrl||"").replace(/\/+$/,""),route="/api/public/discovery/",cookieName="ap_renter_preferences",seconds=180*86400;
 let state=null,health=null,queue=Promise.resolve();
 const token=()=>{const m=document.cookie.match(/(?:^|;\s*)ap_renter_preferences=([a-f0-9]{64})(?:;|$)/);return m?.[1]||"";};
 const create=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("");
 const store=t=>{document.cookie=cookieName+"="+t+"; Max-Age="+seconds+"; Path=/; Secure; SameSite=Lax";};
 const clear=()=>{document.cookie=cookieName+"=; Max-Age=0; Path=/; Secure; SameSite=Lax";};
 async function ask(path,{method="GET",body,auth=token(),signal,keepalive=false}={}){
  if(!base)throw Error("Discovery unavailable");
  const headers={...(auth?{Authorization:"Bearer "+auth}:{}),...(body?{"Content-Type":"application/json"}:{})};
  const r=await fetch(base+path,{method,mode:"cors",credentials:"omit",cache:"no-store",headers,body:body?JSON.stringify(body):undefined,signal:signal||AbortSignal.timeout(12000),keepalive});
  if(!r.ok)throw Error("Discovery request unavailable (HTTP "+r.status+")");return r.json();
 }
 const init=async()=>{if(!health)health=(async()=>{try{const x=await ask("/health",{auth:"",signal:AbortSignal.timeout(3500)});return x.discoveryContract==="discovery-v1"?x:null;}catch{return null;}})();return health;};
 const profile=async()=>{if(!token())return state=null;try{const p=await ask(route+"profile");state=p.exists?p:null;if(!p.exists)clear();return state;}catch{return null;}};
 const serial=fn=>{const r=queue.catch(()=>{}).then(fn);queue=r;return r;};
 const update=(action,payload={})=>serial(async()=>{const existing=token();if(action!=="remember"&&!existing)throw Error("Remember your preferences first.");const t=existing||create();const r=await ask(route+"profile",{method:"POST",auth:t,body:{action,...payload},keepalive:action==="view"});if(!r.exists)throw Error("Preferences not saved");store(t);state=r;return state;});
 const reset=()=>serial(async()=>{if(token())await ask(route+"profile",{method:"DELETE"});clear();state=null;});
 const listings=async(params,signal,anonymous=false)=>{const query=new URLSearchParams();for(const [k,v] of Object.entries(params||{}))if(v!==null&&v!==undefined&&v!=="")query.set(k,String(v));const r=await ask(route+"listings?"+query,{signal,...(anonymous?{auth:""}:{})});if(r.discoveryContract!=="discovery-v1"||r.privacyContract!=="anonymous-v1"||r.scrapeEligibility!=="approved-media-v1")throw Error("Catalog contract unavailable");return r;};
 const areas=async()=>{const r=await ask(route+"areas",{auth:""});if(r.discoveryContract!=="discovery-v1")throw Error("Area catalog unavailable");return r.areas||[];};
 window.RenterDiscovery={init,profile,update,reset,listings,areas,current:()=>state,hasToken:()=>!!token()};
})();
