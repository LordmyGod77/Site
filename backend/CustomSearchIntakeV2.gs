/**
 * Optional private custom search intake. Install in the existing Apps Script
 * project; see CUSTOM_SEARCH_V2_DEPLOY.md. Never put credentials in source.
 * Data lives in a dedicated owner-restricted spreadsheet, not the public
 * listing database. No automatic guest cards, screening decisions or email.
 */
const CUSTOM_SEARCH_PRIVATE_ID="LOCATOR_CUSTOM_SEARCH_PRIVATE_SHEET_ID";
const CUSTOM_SEARCH_SECRET="LOCATOR_CUSTOM_SEARCH_TURNSTILE_SECRET";
const CUSTOM_SEARCH_TAB="PrivateCustomSearch";
const CUSTOM_SEARCH_HEADERS=["SubmissionID","ReceivedAt","Status","Name","Email","Phone","PreferredArea","MaxRent","Bedrooms","MoveInDate","AssistanceType","SearchAreaJSON","SuggestedFloorplanIDs","OptionalDetailsConsent","OptionalDetailsJSON"];
function locatorCustomSearchSheet_(){
  const id=PropertiesService.getScriptProperties().getProperty(CUSTOM_SEARCH_PRIVATE_ID);
  if(!id)throw new Error("Private custom search intake is not configured.");
  const sheet=SpreadsheetApp.openById(id).getSheetByName(CUSTOM_SEARCH_TAB);
  if(!sheet||sheet.getLastColumn()!==CUSTOM_SEARCH_HEADERS.length)throw new Error("Private custom search intake needs setup.");
  const headers=sheet.getRange(1,1,1,CUSTOM_SEARCH_HEADERS.length).getValues()[0];
  if(headers.join("|")!==CUSTOM_SEARCH_HEADERS.join("|"))throw new Error("Private custom search intake needs setup.");
  return sheet;
}
// Run manually as owner, after setting properties and confirming the target sheet is restricted.
function setupPrivateCustomSearchIntake(){
  const id=PropertiesService.getScriptProperties().getProperty(CUSTOM_SEARCH_PRIVATE_ID);
  if(!id)throw new Error("Set "+CUSTOM_SEARCH_PRIVATE_ID+" to a private spreadsheet ID.");
  const book=SpreadsheetApp.openById(id);let sheet=book.getSheetByName(CUSTOM_SEARCH_TAB);
  if(!sheet){sheet=book.insertSheet(CUSTOM_SEARCH_TAB);sheet.getRange(1,1,1,CUSTOM_SEARCH_HEADERS.length).setValues([CUSTOM_SEARCH_HEADERS]);sheet.setFrozenRows(1);}
  locatorCustomSearchSheet_();
  return "Private intake sheet ready. Verify its sharing settings before enabling Turnstile.";
}
function locatorCustomSearchCapabilities_(){
  try{
    if(!PropertiesService.getScriptProperties().getProperty(CUSTOM_SEARCH_SECRET))return {contract:"custom-search-v2",secureIntake:false};
    locatorCustomSearchSheet_();return {contract:"custom-search-v2",secureIntake:true};
  }catch(_){return {contract:"custom-search-v2",secureIntake:false};}
}
function customSearchId_(v){return /^SEARCH-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v||""))?String(v):"";}
function customSearchText_(v,n){return typeof v==="string"?v.trim().slice(0,n):"";}
function customSearchEnum_(v,allowed,fallback){return allowed.includes(v)?v:fallback;}
function customSearchSafeCell_(v){return typeof v==="string"&&/^[=+\-@\t\r]/.test(v)?"'"+v:v;}
function customSearchFind_(sheet,id){
  if(sheet.getLastRow()<2)return false;
  return Boolean(sheet.getRange(2,1,sheet.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).findNext());
}
function locatorCustomSearchStatus_(id){
  id=customSearchId_(id);if(!id)return {found:false};
  try{return customSearchFind_(locatorCustomSearchSheet_(),id)?{found:true,status:"NeedsFollowUp"}:{found:false};}
  catch(_){return {found:false};}
}
function customSearchVerify_(token){
  const secret=PropertiesService.getScriptProperties().getProperty(CUSTOM_SEARCH_SECRET);
  if(!secret||typeof token!=="string"||token.length<1||token.length>2048)throw new Error("Security verification required.");
  try{
    const response=UrlFetchApp.fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify",{method:"post",payload:{secret:secret,response:token},muteHttpExceptions:true});
    const result=JSON.parse(response.getContentText());
    if(result.success===true&&["www.avreyanderson.com","avreyanderson.com"].includes(String(result.hostname||"").toLowerCase()))return;
  }catch(_){}
  throw new Error("Security verification failed. Please reload and try again.");
}
function customSearchDetails_(d){
  d=d&&typeof d==="object"?d:{};
  const answer=x=>customSearchEnum_(x,["yes","no","unknown"],"unknown");
  const ages=["lt1","1to2","3to4","5to6","7to9","10plus","unknown"];
  const income=["none","lt1500","1500to2499","2500to3499","3500to4999","5000to7499","7500plus","unknown"];
  const hh=d.household||{},total=customSearchEnum_(hh.occupants,["1","2","3","4","5","6","7","8","9plus"],"");
  const adults=Number(hh.adults);const cap=total==="9plus"?9:Number(total);
  const adultCount=cap&&Number.isInteger(adults)&&adults>=1&&adults<=cap?adults:null;
  const rental={};["eviction","brokenLease","propertyDebt"].forEach(k=>{const x=(d.rental||{})[k]||{},a=answer(x.answer);rental[k]={answer:a,age:a==="yes"?customSearchEnum_(x.age,ages,"unknown"):""};if(k==="propertyDebt"&&a==="yes")rental[k].amount=customSearchEnum_(x.amount,["none","lt500","500to999","1000to2499","2500to4999","5000plus","unknown"],"unknown");});
  const c=d.conviction||{},cAnswer=answer(c.answer),types=["felony","misdemeanor","violent","sex","other"];
  return {household:{occupants:total,adults:adultCount,children:total&&total!=="9plus"&&adultCount!==null?cap-adultCount:null},
    income:{self:customSearchEnum_((d.income||{}).self,income,"unknown"),others:adultCount>1?customSearchEnum_((d.income||{}).others,income,"unknown"):""},
    rental:rental,creditBand:customSearchEnum_(d.creditBand,["lt500","500to549","550to599","600to649","650to699","700plus","none","unknown"],"unknown"),
    conviction:{answer:cAnswer,types:cAnswer==="yes"&&Array.isArray(c.types)?[...new Set(c.types.filter(t=>types.includes(t)))].slice(0,5):[],age:cAnswer==="yes"?customSearchEnum_(c.age,ages,"unknown"):""},
    workArea:customSearchText_(d.workArea,100),currentArea:customSearchText_(d.currentArea,100)};
}
function customSearchArea_(a){
  a=a&&typeof a==="object"?a:{};const p=a.center||{},lat=p.lat,lon=p.lon,r=a.radiusMiles;
  return {center:typeof lat==="number"&&typeof lon==="number"&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=85&&Math.abs(lon)<=180?{lat:Math.round(lat*100)/100,lon:Math.round(lon*100)/100}:null,
    radiusMiles:typeof r==="number"&&Number.isFinite(r)?Math.max(1,Math.min(30,Math.round(r))):5,
    zipCodes:Array.isArray(a.zipCodes)?[...new Set(a.zipCodes.map(String).filter(z=>/^\d{5}$/.test(z)))].slice(0,100):[],
    zipCoverage:"public-catalog-represented-not-boundary-intersections"};
}
function locatorSubmitCustomSearchV2_(req){
  req=req||{};
  const id=customSearchId_(req.submissionId),lead=req.lead||{},first=customSearchText_(lead.firstName,80),last=customSearchText_(lead.lastName,80),email=customSearchText_(lead.email,160),phone=customSearchText_(lead.phone,30);
  const area=customSearchText_(req.preferredArea,130),budget=req.maxRent,beds=req.beds;
  if(!id||req.website||!first||!last||!/^\S+@\S+\.\S+$/.test(email)||phone.replace(/\D/g,"").length<10||!area||typeof budget!=="number"||!Number.isFinite(budget)||budget<1||budget>20000||!(beds===null||Number.isInteger(beds)&&beds>=0&&beds<=4))throw new Error("Check required contact and apartment preferences.");
  if(!Number.isFinite(req.submittedAt)||Date.now()-req.submittedAt<700||Date.now()-req.submittedAt>86400000)throw new Error("Please reload the search form.");
  const sheet=locatorCustomSearchSheet_();customSearchVerify_(req.turnstileToken);
  const consent=req.shareDetails===true,details=consent?customSearchDetails_(req.details):null;
  const date=/^\d{4}-\d{2}-\d{2}$/.test(req.moveInDate||"")?req.moveInDate:"";
  const ids=Array.isArray(req.suggestedFloorplanIds)?[...new Set(req.suggestedFloorplanIds.map(String).filter(x=>/^[a-zA-Z0-9_.:\-]{1,150}$/.test(x)))].slice(0,6):[];
  const row=[id,new Date(),"NeedsFollowUp",first+" "+last,email,phone,area,budget,beds===null?"Any":beds,date,customSearchEnum_(req.assistanceType,["urgent","agent","general"],"general"),JSON.stringify(customSearchArea_(req.searchArea)),JSON.stringify(ids),consent,details?JSON.stringify(details):""].map(customSearchSafeCell_);
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))throw new Error("Intake is busy. Please contact the agent if submission cannot be confirmed.");
  try{if(!customSearchFind_(sheet,id))sheet.appendRow(row);}finally{lock.releaseLock();}
  return {submissionId:id,status:"NeedsFollowUp"};
}
