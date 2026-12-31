"use strict";
(()=>{
  const zone="America/Chicago";
  const formatter=new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});
  function marketClock(now=new Date()){
    const x=Object.fromEntries(formatter.formatToParts(now).map(({type,value})=>[type,value]));
    return {date:x.year+"-"+x.month+"-"+x.day,time:x.hour+":"+x.minute};
  }
  function plusDays(date,days){
    const [y,m,d]=date.split("-").map(Number);
    return new Date(Date.UTC(y,m-1,d+days)).toISOString().slice(0,10);
  }
  function initDates(){
    const {date}=marketClock();
    for(const field of document.querySelectorAll("input[type=date][data-date-offset]")){
      field.min=date;
      if(!field.value)field.value=plusDays(date,Number(field.dataset.dateOffset)||0);
      // Clicking anywhere in the date box opens the native calendar where supported.
      field.addEventListener("click",()=>{try{field.showPicker?.();}catch{}});
    }
  }
  function validateTour(form,focus=false){
    const date=form.elements.namedItem("tourDate"),time=form.elements.namedItem("tourTime"),warning=document.getElementById("tourTimeWarning"),trigger=document.getElementById("openTourTime");
    if(!date||!time||!warning)return true;
    const now=marketClock();
    const past=date.value&&time.value&&(date.value<now.date||date.value===now.date&&time.value<now.time);
    warning.textContent=past?"That time has passed. Choose a later time or another date.":"";
    if(trigger)trigger.setAttribute("aria-invalid",String(Boolean(past)));
    if(past&&focus)(trigger&&!trigger.hidden?trigger:time).focus();
    return !past;
  }
  function initTime(){
    const form=document.getElementById("tourForm"),select=document.getElementById("tourTime"),trigger=document.getElementById("openTourTime"),dialog=document.getElementById("tourTimeDialog"),grid=document.getElementById("tourTimeOptions");
    if(!form||!select||!trigger||!dialog||!grid)return;
    const sync=()=>{
      const label=select.selectedOptions[0]?.textContent||"Choose a time";
      document.getElementById("tourTimeValue").textContent=label;
      for(const b of grid.querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.time===select.value));
      validateTour(form);
    };
    form.elements.namedItem("tourDate").addEventListener("change",sync);
    select.addEventListener("change",sync);
    if(typeof dialog.showModal==="function"){
      for(const option of select.options){
        const b=document.createElement("button");
        b.type="button";b.className="time-option";b.dataset.time=option.value;b.textContent=option.textContent;
        b.addEventListener("click",()=>{select.value=option.value;select.dispatchEvent(new Event("change",{bubbles:true}));dialog.close();});
        grid.append(b);
      }
      trigger.hidden=false;select.hidden=true;
      const label=form.querySelector('label[for="tourTime"]');if(label)label.htmlFor=trigger.id;
      select.setAttribute("tabindex","-1");select.setAttribute("aria-hidden","true");
      trigger.addEventListener("click",()=>{sync();dialog.showModal();grid.querySelector('[aria-pressed="true"]')?.focus();});
      document.getElementById("closeTourTime").addEventListener("click",()=>dialog.close());
      dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
      dialog.addEventListener("close",()=>trigger.focus());
    }
    sync();
  }
  window.ApartmentDateTime={marketClock,plusDays,validateTour};
  document.addEventListener("DOMContentLoaded",()=>{initDates();initTime();});
})();
