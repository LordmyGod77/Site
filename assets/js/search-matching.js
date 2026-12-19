"use strict";
// Public-only recommendation engine. Protected household composition and optional screening
// answers are deliberately not inputs. Unknown/approximate facts never imply approval.
(function(root){
 const norm=v=>String(v??"").trim().toLowerCase().replace(/\s+/g," ");
 const num=v=>v===null||v===""||v===undefined?null:Number.isFinite(Number(v))?Number(v):null;
 function point(row){
  const m=row?.areaMap,lat=num(m?.latitude),lon=num(m?.longitude);
  return row?.privacyContract==="anonymous-v1"&&lat!==null&&lon!==null&&Math.abs(lat)<=85&&Math.abs(lon)<=180?{lat,lon}:null;
 }
 function distance(a,b){
  if(!a||!b)return null;const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlon=(b.lon-a.lon)*rad;
  const n=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlon/2)**2;
  return 3958.76*2*Math.asin(Math.min(1,Math.sqrt(n)));
 }
 function locationText(r){return [r.city,r.state,r.zip,r.areaLabel].filter(Boolean).join(" ");}
 function rent(r){return [r.netEffectiveRent,r.baseRent].map(num).find(x=>x!==null&&x>0)??null;}
 function areaLookup(rows,query){
  const q=norm(query);if(!q)return null;
  const matches=rows.filter(r=>point(r)&&[r.city,r.zip,r.areaLabel,locationText(r)].some(v=>norm(v)===q));
  const more=matches.length?matches:rows.filter(r=>point(r)&&norm(locationText(r)).includes(q));
  if(!more.length)return null;const byPoint=new Map();
  for(const r of more){const p=point(r);byPoint.set(p.lat+","+p.lon,p);}
  const ps=[...byPoint.values()];return {lat:ps.reduce((a,p)=>a+p.lat,0)/ps.length,lon:ps.reduce((a,p)=>a+p.lon,0)/ps.length};
 }
 function zipCandidates(rows,center,radius){
  return [...new Set(rows.filter(r=>/^\d{5}$/.test(String(r.zip||""))&&point(r)&&distance(center,point(r))<=radius).map(r=>String(r.zip)))].sort();
 }
 function rank(rows,{center=null,radius=5,area="",maxRent=0,beds=null,limit=6}={}){
  const q=norm(area),max=num(maxRent),wanted=num(beds);
  return rows.map(row=>{
   const current=rent(row),bed=num(row.beds),d=distance(center,point(row));
   const textMatch=!!q&&norm(locationText(row)).includes(q);
   const inArea=d!==null?d<=radius:(!center&&q?textMatch:null);
   const outside=d!==null?Math.max(0,d-radius):inArea===false?null:0;
   const over=max&&current!==null?Math.max(0,current-max):null;
   const bedDiff=wanted===null?0:bed===null?null:wanted===4?(bed>=4?0:4-bed):Math.abs(bed-wanted);
   // Prefer current-fit listings, then allow meaningful alternatives instead of a hard empty result.
   const score=(bedDiff===null?6:bedDiff*28)+(max?(over===null?12:Math.min(90,over/20)):0)+
    (d===null?(inArea===true?0:(q&&!textMatch?42:20)):Math.min(150,outside*2.5+d*.15))+(row.availableNow===true?0:3);
   const notes=[];
   if(d!==null&&outside>0)notes.push(Math.max(.1,Math.round(outside*10)/10)+" mi outside preferred radius (approx.)");
   else if(d!==null)notes.push("Within preferred radius (approx.)");
   else if(center)notes.push(q&&!textMatch?"Different catalog area; distance not verified":"Distance not verified");
   else if(q&&inArea===false)notes.push("Outside preferred area");
   if(over>0)notes.push("$"+Math.round(over).toLocaleString("en-US")+" over budget");
   if(current===null)notes.push("Current rent unverified");
   if(bedDiff===null)notes.push("Bedroom count unverified");else if(bedDiff>0)notes.push("Different bedroom count");
   return {row,score,notes,distance:d,rent:current,inArea,over,bedDiff};
  }).sort((a,b)=>a.score-b.score||(a.distance??Infinity)-(b.distance??Infinity)||(a.rent??Infinity)-(b.rent??Infinity)||String(a.row.floorplanId).localeCompare(String(b.row.floorplanId))).slice(0,limit);
 }
 function validMedia(r){
  return r?.privacyContract==="anonymous-v1"&&r.scrapeEligibility==="approved-media-v1"&&Array.isArray(r.media)&&r.media.some(m=>["image","video"].includes(m?.type)&&/^https:\/\//i.test(String(m.url||"")));
 }
 const api={point,distance,areaLookup,zipCandidates,rank,rent,validMedia,locationText};
 if(typeof module!=="undefined")module.exports=api;else root.SearchMatching=api;
})(typeof globalThis!=="undefined"?globalThis:this);
