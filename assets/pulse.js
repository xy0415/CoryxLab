/* 日內脈衝 Intraday Pulse 1RR — CoryxLab 第三套策略
   1H 基準訊號、四類預設、固定 1RR、持單上限 24h。
   加密貨幣與貴金屬（XAU/XAG/XPT/XPD）：瀏覽器即時抓 OKX 公開 1H K 線計算
   （貴金屬為 OKX 現貨指數永續，與現貨報價對齊；Yahoo 現貨代號無資料）。
   股票/外匯/銅 HG：讀 snapshot.json 的 pulse 快照（Yahoo 1H，排程更新；
   銅為 HG=F 期貨）。
   所有持倉皆為公開數據計算的理論模型，非實際帳戶。 */
"use strict";

/* ---------- 標的收藏 ---------- */
const PULSE_SYMBOLS = {
  crypto: ["BTC","ETH","SOL","XRP","DOGE","BNB","LINK","TRX","ADA","AVAX","DOT","LTC",
           "BCH","NEAR","UNI","ATOM","FIL","APT","ARB","OP","INJ","SUI","ETC","XLM"],
  stock:  ["SPY","QQQ","DIA","IWM","NVDA","TSLA","AAPL","MSFT","AMZN","META","GOOGL","AMD",
           "AVGO","COST","NFLX","PLTR","COIN","MSTR","MU","CRM","ORCL","JPM","V","MA","UNH"],
  fx:     ["EURUSD","GBPUSD","USDJPY","AUDUSD","USDCAD","USDCHF","NZDUSD",
           "EURGBP","EURJPY","GBPJPY","AUDJPY","CADJPY","CHFJPY","EURAUD"],
  metal:  ["XAU","XAG","XPT","XPD","HG"]
};
const PULSE_NAMES = {XAU:"黃金",XAG:"白銀",XPT:"鉑金",XPD:"鈀金",HG:"銅"};
const PULSE_CLS_LABEL = {crypto:"加密貨幣",stock:"股票",fx:"外匯",metal:"貴金屬"};
const PULSE_PRESETS = {
  crypto:{sess:[14,20],thr:10,mult:3,  er:0.20,roc:0.02,  plays:"A", adx_min:20,dev_max:3,  vol_min:0},
  fx:    {sess:[7,21], thr:7, mult:4,  er:0.10,roc:0.0008,plays:"A", adx_min:0, dev_max:2.5,vol_min:0},
  metal: {sess:[13,20],thr:8, mult:3,  er:0.15,roc:0.003, plays:"AB",adx_min:0, dev_max:0,  vol_min:0},
  stock: {sess:[15,21],thr:7, mult:1.5,er:0.10,roc:0.003, plays:"A", adx_min:25,dev_max:2.5,vol_min:1.2}
};
const PULSE_FX_FLIP = ["EURUSD","GBPUSD","AUDUSD","NZDUSD"];
const PULSE_METAL_OKX = ["XAU","XAG","XPT","XPD"];  // OKX spot-index perps, live
const PULSE_METAL_SNAP = ["HG"];                    // Yahoo futures snapshot

/* ---------- 引擎（與 Python engine.py 1H 版對照） ---------- */
function pulseEma(a,n){const k=2/(n+1);let e=a[0];return a.map(v=>e=v*k+e*(1-k));}
function pulseFeatures(candles){
  const n=candles.length, t=[],o=[],h=[],l=[],c=[],v=[];
  for(const x of candles){t.push(x[0]);o.push(x[1]);h.push(x[2]);l.push(x[3]);c.push(x[4]);v.push(x[5]||0);}
  const tr=c.map((_,i)=>i===0?h[0]-l[0]:Math.max(h[i]-l[i],Math.abs(h[i]-c[i-1]),Math.abs(l[i]-c[i-1])));
  const ewm=(a,alpha)=>{let e=a[0];return a.map(x=>e=alpha*x+(1-alpha)*e);};
  const atr=ewm(tr,1/14);
  const emaT1=pulseEma(c,100), emaT2=pulseEma(c,400);
  const er48=c.map((_,i)=>{if(i<48)return NaN;let s=0;for(let j=i-47;j<=i;j++)s+=Math.abs(c[j]-c[j-1]);
    return s>0?Math.abs(c[i]-c[i-48])/s:NaN;});
  const sma=(a,n2)=>a.map((_,i)=>{if(i<n2-1)return NaN;let s=0;for(let j=i-n2+1;j<=i;j++)s+=a[j];return s/n2;});
  const ma20=sma(c,20);
  const sd20=c.map((_,i)=>{if(i<19)return NaN;const m=ma20[i];let s=0;for(let j=i-19;j<=i;j++)s+=(c[j]-m)**2;return Math.sqrt(s/19);});
  const bbUp=c.map((_,i)=>ma20[i]+2*sd20[i]), bbLo=c.map((_,i)=>ma20[i]-2*sd20[i]);
  const bbw=c.map((_,i)=>4*sd20[i]/ma20[i]);
  const bbwMa=sma(bbw,200); const bbwRatio=bbw.map((x,i)=>bbwMa[i]?x/bbwMa[i]:NaN);
  const roc12h=c.map((_,i)=>i>=12?c[i]/c[i-12]-1:NaN);
  const gain=c.map((_,i)=>i===0?0:Math.max(c[i]-c[i-1],0));
  const loss=c.map((_,i)=>i===0?0:Math.max(c[i-1]-c[i],0));
  const gE=ewm(gain,1/14), lE=ewm(loss,1/14);
  const rsi=c.map((_,i)=>lE[i]===0?NaN:100-100/(1+gE[i]/lE[i]));
  const up=c.map((_,i)=>i===0?0:h[i]-h[i-1]), dn=c.map((_,i)=>i===0?0:l[i-1]-l[i]);
  const pdm=up.map((x,i)=>(x>dn[i]&&x>0)?x:0), mdm=dn.map((x,i)=>(x>up[i]&&x>0)?x:0);
  const pdi=ewm(pdm,1/14).map((x,i)=>100*x/atr[i]);
  const mdi=ewm(mdm,1/14).map((x,i)=>100*x/atr[i]);
  const dx=pdi.map((x,i)=>(x+mdi[i])===0?NaN:100*Math.abs(x-mdi[i])/(x+mdi[i]));
  const adx=ewm(dx.map(x=>isNaN(x)?0:x),1/14);
  const vwap=new Array(n), dayOpen=new Array(n);
  let curDay=null,pv=0,vv=0,typSum=0,typCnt=0,dOpen=NaN;
  for(let i=0;i<n;i++){
    const day=Math.floor(t[i]/86400000), typ=(h[i]+l[i]+c[i])/3;
    if(day!==curDay){curDay=day;pv=0;vv=0;typSum=0;typCnt=0;dOpen=o[i];}
    pv+=typ*v[i]; vv+=v[i]; typSum+=typ; typCnt++;
    vwap[i]=vv>0?pv/vv:typSum/typCnt; dayOpen[i]=dOpen;
  }
  const donHi=c.map((_,i)=>i<48?NaN:Math.max(...h.slice(i-48,i)));
  const donLo=c.map((_,i)=>i<48?NaN:Math.min(...l.slice(i-48,i)));
  const hour=t.map(ts=>{const d=new Date(ts);return d.getUTCHours()+d.getUTCMinutes()/60;});
  const clv=c.map((_,i)=>(h[i]-l[i])===0?NaN:((c[i]-l[i])-(h[i]-c[i]))/(h[i]-l[i]));
  const vm96=sma(v,96);
  const volRatio=v.map((x,i)=>vm96[i]>0?x/vm96[i]:1);
  return {t,o,h,l,c,v,atr,emaT1,emaT2,er48,bbUp,bbLo,bbwRatio,roc12h,rsi,adx,
          vwap,dayOpen,donHi,donLo,hour,clv,volRatio,n};
}
function pulseBenchSigns(benchCandles,times){
  if(!benchCandles||!benchCandles.length)return times.map(()=>0);
  const bc=benchCandles.map(x=>x[4]), ema=pulseEma(bc,100);
  const bt=benchCandles.map(x=>x[0]), bs=bc.map((x,i)=>Math.sign(x-ema[i]));
  let j=-1;
  return times.map(ts=>{while(j+1<bt.length&&bt[j+1]<=ts)j++;return j>=0?bs[j]:0;});
}
function pulseSignals(d,p,cls,sym,benchSigns){
  const n=d.n, lo=new Array(n).fill(false), sh=new Array(n).fill(false);
  const playL=new Array(n).fill("A"), playS=new Array(n).fill("A");
  const rawL=new Array(n).fill(0), rawS=new Array(n).fill(0);
  const flip=(cls==="fx"&&PULSE_FX_FLIP.includes(sym))?-1:1;
  function side(sgn,i){
    const c=d.c[i];
    let trend,bb,roc,vwapSide,touch,reclaim,sweep,rsiExt,dev,rsiMid,clvOk,dayDir;
    if(sgn>0){
      trend=c>d.emaT1[i]&&c>d.emaT2[i]; bb=c>d.bbUp[i]; roc=d.roc12h[i]>p.roc;
      vwapSide=c>d.vwap[i];
      touch=false; for(let j=Math.max(0,i-5);j<=i;j++)if(d.l[j]<=d.vwap[j]+0.25*d.atr[j])touch=true;
      reclaim=i>0&&c>d.vwap[i]&&c>d.h[i-1];
      sweep=d.l[i]<d.donLo[i]&&c>d.donLo[i]&&c>d.o[i];
      rsiExt=i>0&&d.rsi[i]<38&&d.rsi[i]>d.rsi[i-1]; dev=(d.vwap[i]-c)>1.5*d.atr[i];
      rsiMid=d.rsi[i]>=45&&d.rsi[i]<=72; clvOk=d.clv[i]>0.3; dayDir=c>d.dayOpen[i];
    }else{
      trend=c<d.emaT1[i]&&c<d.emaT2[i]; bb=c<d.bbLo[i]; roc=d.roc12h[i]<-p.roc;
      vwapSide=c<d.vwap[i];
      touch=false; for(let j=Math.max(0,i-5);j<=i;j++)if(d.h[j]>=d.vwap[j]-0.25*d.atr[j])touch=true;
      reclaim=i>0&&c<d.vwap[i]&&c<d.l[i-1];
      sweep=d.h[i]>d.donHi[i]&&c<d.donHi[i]&&c<d.o[i];
      rsiExt=i>0&&d.rsi[i]>62&&d.rsi[i]<d.rsi[i-1]; dev=(c-d.vwap[i])>1.5*d.atr[i];
      rsiMid=d.rsi[i]>=28&&d.rsi[i]<=55; clvOk=d.clv[i]<-0.3; dayDir=c<d.dayOpen[i];
    }
    const erOk=d.er48[i]>p.er;
    const aRaw=(bb?2:0)+(trend?2:0)+(erOk?1:0)+(roc?1:0)+(d.bbwRatio[i]>1?1:0)+(vwapSide?1:0)+(clvOk?1:0)+(dayDir?1:0);
    const bRaw=(trend?2:0)+(reclaim?2:0)+(touch?1:0)+(rsiMid?1:0)+(d.er48[i]>p.er*0.7?1:0)+(dayDir?1:0);
    let a=(bb&&trend&&erOk)?aRaw:0;
    let b=(trend&&reclaim&&touch)?bRaw:0;
    if(!p.plays.includes("A"))a=0;
    if(!p.plays.includes("B"))b=0;
    const raw=Math.max(p.plays.includes("A")?aRaw:0,p.plays.includes("B")?bRaw:0);
    const score=Math.max(a,b), play=a>=b?"A":"B";
    const sess=d.hour[i]>=p.sess[0]&&d.hour[i]<p.sess[1];
    const benchOk=flip*benchSigns[i]===sgn;
    let ok=sess&&score>=p.thr&&benchOk;
    if(p.adx_min>0)ok=ok&&d.adx[i]>p.adx_min;
    if(p.vol_min>0)ok=ok&&d.volRatio[i]>p.vol_min;
    if(p.dev_max>0)ok=ok&&(Math.abs(c-d.vwap[i])/d.atr[i]<p.dev_max);
    return {ok,play,raw};
  }
  for(let i=0;i<n;i++){
    const L=side(1,i), S=side(-1,i);
    lo[i]=L.ok; sh[i]=S.ok; playL[i]=L.play; playS[i]=S.play; rawL[i]=L.raw; rawS[i]=S.raw;
  }
  return {lo,sh,playL,playS,rawL,rawS};
}
function pulseSimulate(candles,cls,sym,benchCandles,windowBars){
  const p=PULSE_PRESETS[cls], d=pulseFeatures(candles);
  const bs=pulseBenchSigns(benchCandles,d.t);
  const sig=pulseSignals(d,p,cls,sym,bs);
  const n=d.n, trades=[]; let openPos=null;
  let i=Math.max(200,n-(windowBars||720));
  const perDay={};
  while(i<n-1){
    const sgn=sig.lo[i]?1:(sig.sh[i]?-1:0);
    if(sgn===0||!isFinite(d.atr[i])||d.atr[i]<=0){i++;continue;}
    const entryT=d.t[i+1], day=new Date(entryT).toISOString().slice(0,10);
    if((perDay[day]||0)>=3){i++;continue;}
    const entry=d.o[i+1], dist=p.mult*0.5*d.atr[i];
    const tp=entry+sgn*dist, sl=entry-sgn*dist, deadline=entryT+24*3600*1000;
    let exitPx=null,reason=null,j=i+1;
    while(j<n){
      if(d.t[j]>=deadline){exitPx=d.o[j];reason="TIME";break;}
      let hitSl,hitTp;
      if(sgn>0){
        if(d.o[j]<=sl){exitPx=d.o[j];reason="SL";break;}
        if(d.o[j]>=tp){exitPx=d.o[j];reason="TP";break;}
        hitSl=d.l[j]<=sl; hitTp=d.h[j]>=tp;
      }else{
        if(d.o[j]>=sl){exitPx=d.o[j];reason="SL";break;}
        if(d.o[j]<=tp){exitPx=d.o[j];reason="TP";break;}
        hitSl=d.h[j]>=sl; hitTp=d.l[j]<=tp;
      }
      if(hitSl){exitPx=sl;reason="SL";break;}
      if(hitTp){exitPx=tp;reason="TP";break;}
      j++;
    }
    perDay[day]=(perDay[day]||0)+1;
    if(exitPx===null){
      openPos={cls,sym,side:sgn,play:sgn>0?sig.playL[i]:sig.playS[i],
        entryTime:entryT,entry,tp,sl,dist,deadline};
      break;
    }
    trades.push({cls,sym,side:sgn,play:sgn>0?sig.playL[i]:sig.playS[i],
      entryTime:entryT,exitTime:d.t[j],entry,exit:exitPx,reason,
      R:sgn*(exitPx-entry)/dist,holdH:(d.t[j]-entryT)/3600000});
    i=j+1+4;
  }
  const last=n-1;
  const pending=!openPos&&last>=200&&(sig.lo[last]||sig.sh[last])
    ?{side:sig.lo[last]?1:-1,play:sig.lo[last]?sig.playL[last]:sig.playS[last]}:null;
  return {trades,openPos,pending,
    scoreL:sig.rawL[last],scoreS:sig.rawS[last],
    regime:d.er48[last]>p.er?"趨勢":"震盪",er:d.er48[last],
    lastClose:d.c[last],lastTime:d.t[last]};
}

/* ---------- 數據載入（漸進渲染 + 快取） ---------- */
const PULSE={loaded:false,loading:false,error:null,rows:[],open:[],closed:[],
  cryptoAt:null,snapAt:null,snapSource:"",filterCls:"all",query:"",errors:[],
  liveData:null,snapData:null,pendingLive:false,pendingSnap:false,
  cacheAt:null,fromCache:false};
const PULSE_CACHE_KEY="coryxlab-pulse-v1";
function pulseRender(){
  if(typeof current!=="undefined"&&current==="pulse"&&typeof renderMain==="function"){
    const ae=document.activeElement;
    if(!(ae&&ae.id==="pulseSearch"))renderMain();
  }
}
function pulseCombine(){
  const parts=[PULSE.liveData,PULSE.snapData].filter(Boolean);
  PULSE.rows=parts.flatMap(x=>x.rows);
  PULSE.open=parts.flatMap(x=>x.open).sort((a,b)=>b.entryTime-a.entryTime);
  PULSE.closed=parts.flatMap(x=>x.closed).sort((a,b)=>b.exitTime-a.exitTime).slice(0,30);
  PULSE.errors=parts.flatMap(x=>x.errors);
  PULSE.loaded=parts.length>0;
}
function pulseSaveCache(){
  try{localStorage.setItem(PULSE_CACHE_KEY,JSON.stringify({
    at:Date.now(),rows:PULSE.rows,open:PULSE.open,closed:PULSE.closed,
    cryptoAt:PULSE.cryptoAt,snapAt:PULSE.snapAt,snapSource:PULSE.snapSource}));
  }catch(e){/* storage full/blocked: cache is best-effort */}
}
function pulseHydrateCache(){
  if(PULSE.loaded)return;
  try{
    const c=JSON.parse(localStorage.getItem(PULSE_CACHE_KEY)||"null");
    if(c&&c.rows&&c.rows.length){
      PULSE.rows=c.rows;PULSE.open=c.open||[];PULSE.closed=c.closed||[];
      PULSE.cryptoAt=c.cryptoAt;PULSE.snapAt=c.snapAt;PULSE.snapSource=c.snapSource||"";
      PULSE.cacheAt=c.at;PULSE.fromCache=true;PULSE.loaded=true;
    }
  }catch(e){/* ignore corrupt cache */}
}
async function pulseFetchOKX(sym){
  // 2 pages x 300 = ~599 closed bars: EMA400 warmup + simulation window.
  // Verified vs 1199 bars: current open positions identical.
  let rows=[],after=null;
  for(let pg=0;pg<2;pg++){
    let url=`https://www.okx.com/api/v5/market/history-candles?instId=${sym}-USDT-SWAP&bar=1H&limit=300`;
    if(after)url+=`&after=${after}`;
    const r=await fetch(url);
    if(r.status===429)throw new Error("OKX 429");
    if(!r.ok)throw new Error("OKX "+r.status);
    const j=await r.json(); const data=j.data||[];
    if(!data.length)break;
    rows=rows.concat(data); after=data[data.length-1][0];
  }
  return rows.filter(x=>x[8]==="1").reverse()
    .map(x=>[+x[0],+x[1],+x[2],+x[3],+x[4],+x[5]]);
}
async function pulseFetchOKXRetry(sym){
  try{return await pulseFetchOKX(sym);}
  catch(e){
    await new Promise(r=>setTimeout(r,700));
    return pulseFetchOKX(sym);
  }
}
async function pulsePool(items,limit,fn){
  const out=new Array(items.length); let idx=0;
  async function worker(){while(idx<items.length){const k=idx++;out[k]=await fn(items[k]).catch(e=>({error:String(e&&e.message||e)}));}}
  await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));
  return out;
}
async function pulseLoadLive(){
  const errors=[];
  const [cryptoRes,tickers]=await Promise.all([
    pulsePool(PULSE_SYMBOLS.crypto.concat(PULSE_METAL_OKX),12,
      async sym=>({sym,candles:await pulseFetchOKXRetry(sym)})),
    fetch("https://www.okx.com/api/v5/market/tickers?instType=SWAP").then(r=>r.json()).catch(()=>null)
  ]);
  const tickMap={};
  if(tickers&&tickers.data)for(const x of tickers.data)tickMap[x.instId]=x;
  const rows=[],open=[],closed=[],candlesMap={};
  for(const r of cryptoRes){
    if(r.error||!r.candles||r.candles.length<450){
      errors.push((PULSE_METAL_OKX.includes(r.sym)?"貴金屬 ":"加密 ")+(r.sym||"")+" 載入失敗");continue;}
    candlesMap[r.sym]=r.candles;
  }
  const groups=[["crypto",PULSE_SYMBOLS.crypto,candlesMap["BTC"]],
                ["metal",PULSE_METAL_OKX,candlesMap["XAU"]]];
  for(const [cls,syms,bench] of groups){
    for(const sym of syms){
      const candles=candlesMap[sym]; if(!candles)continue;
      const sim=pulseSimulate(candles,cls,sym,bench,720);
      const tk=tickMap[sym+"-USDT-SWAP"];
      const last=tk?+tk.last:sim.lastClose;
      const chg24=tk&&+tk.open24h>0?last/+tk.open24h-1:null;
      rows.push({cls,sym,last,chg24,scoreL:sim.scoreL,scoreS:sim.scoreS,
        regime:sim.regime,state:sim.openPos?(sim.openPos.side>0?"持倉多":"持倉空"):(sim.pending?"訊號待進場":"等待訊號"),
        updated:sim.lastTime,source:"OKX 即時"});
      if(sim.openPos)open.push(Object.assign({},sim.openPos,{last,source:"OKX 即時"}));
      closed.push(...sim.trades);
    }
  }
  PULSE.cryptoAt=Date.now();
  return {rows,open,closed,errors,benchMetal:candlesMap["XAU"]||null};
}
async function pulseLoadSnap(liveBenchP){
  const errors=[],rows=[],open=[],closed=[];
  // No cache-busting query: GitHub Pages serves max-age=600, repeat loads
  // reuse the HTTP cache; the snapshot timestamp is shown on the page.
  const snap=await fetch("snapshot.json").then(r=>r.ok?r.json():null).catch(()=>null);
  const pulseSnap=snap&&snap.pulse;
  if(!pulseSnap||!pulseSnap.symbols){
    errors.push("股票/外匯/銅快照尚未產生或載入失敗");
    return {rows,open,closed,errors};
  }
  PULSE.snapAt=pulseSnap.updated; PULSE.snapSource=pulseSnap.source||"";
  const benchMetal=liveBenchP?await liveBenchP.catch(()=>null):null;
  const benchByCls={stock:pulseSnap.symbols.stock&&pulseSnap.symbols.stock.SPY&&pulseSnap.symbols.stock.SPY.candles,
    metal:benchMetal,
    fx:pulseSnap.symbols.bench&&pulseSnap.symbols.bench.DXY&&pulseSnap.symbols.bench.DXY.candles};
  for(const cls of ["stock","fx","metal"]){
    const group=pulseSnap.symbols[cls]||{};
    for(const sym of (cls==="metal"?PULSE_METAL_SNAP:PULSE_SYMBOLS[cls])){
      const item=group[sym];
      if(!item||!item.candles||item.candles.length<450){errors.push(PULSE_CLS_LABEL[cls]+" "+sym+" 快照缺失");continue;}
      const sim=pulseSimulate(item.candles,cls,sym,benchByCls[cls],720);
      const last=item.last!=null?item.last:sim.lastClose;
      const ref=item.candles.filter(x=>x[0]<=sim.lastTime-24*3600*1000).pop();
      const chg24=ref?last/ref[4]-1:null;
      rows.push({cls,sym,last,chg24,scoreL:sim.scoreL,scoreS:sim.scoreS,
        regime:sim.regime,state:sim.openPos?(sim.openPos.side>0?"持倉多":"持倉空"):(sim.pending?"訊號待進場":"等待訊號"),
        updated:item.updated||pulseSnap.updated,source:cls==="metal"?"快照（期貨）":"快照"});
      if(sim.openPos)open.push(Object.assign({},sim.openPos,{last,source:cls==="metal"?"快照（期貨）":"快照"}));
      closed.push(...sim.trades);
    }
  }
  return {rows,open,closed,errors};
}
async function pulseLoad(){
  if(PULSE.loading)return; PULSE.loading=true;
  pulseHydrateCache();          // instant paint from last result, if any
  if(PULSE.loaded)pulseRender();
  PULSE.pendingLive=true; PULSE.pendingSnap=true;
  const liveP=pulseLoadLive().then(d=>{
      PULSE.liveData=d; PULSE.pendingLive=false;
      pulseCombine(); PULSE.fromCache=false; pulseRender();
    }).catch(e=>{
      PULSE.pendingLive=false;
      PULSE.liveData={rows:[],open:[],closed:[],errors:["OKX 即時載入失敗："+(e&&e.message||e)]};
      pulseCombine(); pulseRender();
    });
  const snapP=pulseLoadSnap(liveP.then(()=>PULSE.liveData&&PULSE.liveData.benchMetal)).then(d=>{
      PULSE.snapData=d; PULSE.pendingSnap=false;
      pulseCombine(); if(!PULSE.pendingLive)PULSE.fromCache=false; pulseRender();
    }).catch(e=>{
      PULSE.pendingSnap=false;
      PULSE.snapData={rows:[],open:[],closed:[],errors:["快照載入失敗："+(e&&e.message||e)]};
      pulseCombine(); pulseRender();
    });
  await Promise.all([liveP,snapP]);
  PULSE.loading=false; PULSE.error=null;
  if(PULSE.rows.length)pulseSaveCache();
  pulseRender();
}

/* ---------- 呈現 ---------- */
function pulseFmtPrice(v){
  if(v==null||!isFinite(v))return "—";
  const dec=v>=1000?1:v>=10?2:v>=1?3:5;
  return v.toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec});
}
function pulseFmtTime(ts){
  const d=new Date(ts);
  return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
}
function pulseHoldText(entryTime){
  const mins=Math.max(0,Math.floor((Date.now()-entryTime)/60000));
  if(mins<60)return mins+" 分鐘";
  return Math.floor(mins/60)+" 小時 "+(mins%60)+" 分";
}
function pulseSourceNote(){
  const parts=[];
  if(PULSE.fromCache&&PULSE.cacheAt)parts.push("顯示上次結果（"+pulseFmtTime(PULSE.cacheAt)+"），背景更新中");
  if(PULSE.pendingLive)parts.push("加密貨幣與貴金屬即時數據載入中");
  if(PULSE.pendingSnap)parts.push("股票/外匯/銅快照載入中");
  if(PULSE.cryptoAt)parts.push("加密貨幣與貴金屬（XAU/XAG/XPT/XPD 現貨指數永續）：OKX 公開 1H K 線瀏覽器即時計算（"+pulseFmtTime(PULSE.cryptoAt)+" 更新）");
  if(PULSE.snapAt)parts.push("股票/外匯/銅（HG 期貨）："+(PULSE.snapSource||"Yahoo 1H 快照")+"，快照時間 "+pulseFmtTime(PULSE.snapAt));
  if(PULSE.errors.length)parts.push("⚠ "+PULSE.errors.slice(0,4).join("；")+(PULSE.errors.length>4?" 等":""));
  return parts.join("。")+(parts.length?"。":"");
}
function pulseOpenCard(p){
  const short=p.side<0, price=p.last;
  const rNow=p.side*(price-p.entry)/p.dist;
  const pctNow=p.side*(price-p.entry)/p.entry*100;
  const lo=Math.min(p.sl,p.tp), hi=Math.max(p.sl,p.tp);
  const pct=v=>((v-lo)/(hi-lo)*100).toFixed(1);
  const curPct=Math.max(0,Math.min(100,pct(price)));
  const name=PULSE_NAMES[p.sym]?` ${PULSE_NAMES[p.sym]}`:"";
  return `<div class="posdash" style="margin-bottom:14px">
    <div class="posdash-head"><span class="posdash-sym">${p.sym}${name}</span>
      <span class="posdash-badge">${PULSE_CLS_LABEL[p.cls]} · ${short?"空":"多"}單 · 理論模型</span>
      <span class="tag-pill">${p.source}</span></div>
    <div class="posdash-pnl ${rNow>=0?'up':'down'}">${rNow>=0?'+':''}${rNow.toFixed(2)}R <small>未實現 · ${pctNow>=0?'+':''}${pctNow.toFixed(2)}%</small></div>
    <div class="posdash-hold">進場 ${pulseFmtTime(p.entryTime)} · 持單 ${pulseHoldText(p.entryTime)} · 到期 ${pulseFmtTime(p.deadline)}（24 小時上限）</div>
    <div class="posdash-grid">
      <div><div class="label">進場價 Entry</div><div class="value">${pulseFmtPrice(p.entry)}</div></div>
      <div><div class="label">現價 Current</div><div class="value">${pulseFmtPrice(price)}</div></div>
      <div><div class="label">停損 Stop Loss</div><div class="value down">${pulseFmtPrice(p.sl)}</div></div>
      <div><div class="label">停利 Take Profit</div><div class="value up">${pulseFmtPrice(p.tp)}</div></div>
    </div>
    <div class="ladder">
      <div class="ladder-track ${short?'':'rev'}">
        <span class="ladder-cur-label" style="left:${curPct}%">現價 ${pulseFmtPrice(price)}</span>
        <span class="ladder-entry" style="left:${pct(p.entry)}%"></span>
        <span class="ladder-cur" style="left:${curPct}%"></span>
      </div>
      <div class="ladder-labels">
        <span style="left:0">${short?'停利':'停損'} ${pulseFmtPrice(lo)}</span>
        <span style="left:${pct(p.entry)}%">進場 ${pulseFmtPrice(p.entry)}</span>
        <span style="left:100%">${short?'停損':'停利'} ${pulseFmtPrice(hi)}</span>
      </div>
    </div>
  </div>`;
}
function pulseClosedTable(list){
  if(!list.length)return `<div class="empty">近期尚無已平倉訊號</div>`;
  const reason={TP:"停利",SL:"停損",TIME:"逾時"};
  return `<div style="overflow-x:auto"><table><tr><th>標的</th><th>類別</th><th>方向</th><th>進場</th><th>進場價</th><th>出場</th><th>出場價</th><th>結果</th><th>R</th></tr>
  ${list.map(r=>`<tr><td><b>${r.sym}</b></td><td>${PULSE_CLS_LABEL[r.cls]}</td><td>${r.side>0?"多":"空"}</td>
    <td>${pulseFmtTime(r.entryTime)}</td><td>${pulseFmtPrice(r.entry)}</td>
    <td>${pulseFmtTime(r.exitTime)}</td><td>${pulseFmtPrice(r.exit)}</td>
    <td>${reason[r.reason]||r.reason}</td>
    <td class="${r.R>=0?'up':'down'}">${r.R>=0?'+':''}${r.R.toFixed(2)}</td></tr>`).join("")}</table></div>`;
}
function pulseSignalsHTML(){
  if(!PULSE.loaded)return `<div class="empty">正在載入行情並計算訊號…（加密貨幣與貴金屬先顯示，股票/外匯隨後補上）</div>`;
  const head=`<div class="sec-title" style="margin-top:0">目前持倉 · Open Positions（${PULSE.open.length} 筆）</div>
    <div class="note" style="margin:0 0 14px">理論模型依策略邏輯以公開行情模擬開單，非實際帳戶持倉。${pulseSourceNote()}</div>`;
  const openHTML=PULSE.open.length?PULSE.open.map(pulseOpenCard).join("")
    :`<div class="empty">目前沒有標的在持倉中<br>四類共 ${PULSE.rows.length} 個標的監控中，訊號觸發後會出現在這裡</div>`;
  return head+openHTML+
    `<div class="sec-title">最近已平倉訊號 · Recent Closed</div>`+pulseClosedTable(PULSE.closed)+
    `<div class="note">紀錄由公開行情依策略邏輯模擬產生（近 30 天模擬窗），非實際帳戶成交；未扣手續費與滑價。</div>`;
}
function pulseWatchlistHTML(){
  if(!PULSE.loaded)return `<div class="empty">正在載入行情並計算訊號…（加密貨幣與貴金屬先顯示，股票/外匯隨後補上）</div>`;
  const counts={}; for(const r of PULSE.rows)counts[r.cls]=(counts[r.cls]||0)+1;
  const filters=[["all","全部"],["crypto","加密貨幣"],["stock","股票"],["fx","外匯"],["metal","貴金屬"]];
  const q=PULSE.query.trim().toUpperCase();
  const rows=PULSE.rows.filter(r=>(PULSE.filterCls==="all"||r.cls===PULSE.filterCls)&&
    (!q||r.sym.includes(q)||(PULSE_NAMES[r.sym]||"").includes(q)));
  const stateBadge=s=>s.startsWith("持倉")
    ?`<span class="tag-pill" style="background:var(--dark);color:#fff">${s}</span>`
    :s==="訊號待進場"?`<span class="tag-pill">${s}</span>`:`<span style="color:var(--muted)">${s}</span>`;
  return `<div class="sec-title" style="margin-top:0">標的收藏 · Watchlist（共 ${PULSE.rows.length} 個）</div>
  <div class="note" style="margin:0 0 12px">加密貨幣 ${counts.crypto||0} · 股票 ${counts.stock||0} · 外匯 ${counts.fx||0} · 貴金屬 ${counts.metal||0}。${pulseSourceNote()}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
    <div class="toggle">${filters.map(([id,label])=>`<button class="${PULSE.filterCls===id?'active':''}" onclick="pulseSetFilter('${id}')">${label}</button>`).join("")}</div>
    <input id="pulseSearch" type="search" placeholder="搜尋標的…" value="${PULSE.query.replace(/"/g,"&quot;")}"
      oninput="pulseSetQuery(this.value)"
      style="flex:1;min-width:140px;border:1px solid var(--border);border-radius:999px;padding:8px 14px;background:var(--card);color:var(--text);font:inherit;font-size:13px">
  </div>
  <div style="overflow-x:auto"><table><tr><th>標的</th><th>類別</th><th>現價</th><th>24h</th><th>狀態</th><th>評分 多/空</th><th>盤勢</th><th>來源</th></tr>
  ${rows.map(r=>`<tr><td><b>${r.sym}</b>${PULSE_NAMES[r.sym]?" "+PULSE_NAMES[r.sym]:""}</td><td>${PULSE_CLS_LABEL[r.cls]}</td>
    <td>${pulseFmtPrice(r.last)}</td>
    <td class="${r.chg24==null?'':r.chg24>=0?'up':'down'}">${r.chg24==null?"—":(r.chg24>=0?"+":"")+(r.chg24*100).toFixed(2)+"%"}</td>
    <td>${stateBadge(r.state)}</td><td>${r.scoreL} / ${r.scoreS}</td><td>${r.regime}</td><td>${r.source}</td></tr>`).join("")}
  </table></div>
  ${rows.length?"":`<div class="empty">沒有符合篩選的標的</div>`}
  <div class="note">評分為目前已收盤 1H K 線的多/空即時分數；訊號需核心條件與門檻同時成立才觸發，分數高不必然開單。</div>`;
}
function pulseSetFilter(id){PULSE.filterCls=id;renderPanel();}
function pulseSetQuery(v){PULSE.query=v;
  const el=document.getElementById("panel"); if(el)el.innerHTML="<h2>標的收藏</h2>"+pulseWatchlistHTML();
  const inp=document.getElementById("pulseSearch");
  if(inp){inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length);}}
function pulseBacktestHTML(){
  const rows=[
    ["加密貨幣","1H","57.9%","840 筆","2020–2026 長歷史，測試期 57.1% 不衰退"],
    ["股票","15m / 1H","68.6% / 54.5%","35 / 121 筆","15m 僅近 85 天小樣本，不宣稱達標"],
    ["外匯","1H","54.8%","948 筆","近 2 年資料，測試期衰退至 50.2%"],
    ["貴金屬","1H","54.5%","569 筆","穩健版預設，測試期 51.4%"]
  ];
  return `<div class="sec-title" style="margin-top:0">回測摘要 · Backtest Summary（不扣成本）</div>
  <div style="overflow-x:auto"><table><tr><th>類別</th><th>時區</th><th>勝率</th><th>筆數</th><th>說明</th></tr>
  ${rows.map(r=>`<tr><td><b>${r[0]}</b></td><td>${r[1]}</td><td>${r[2]}</td><td>${r[3]}</td><td style="text-align:left">${r[4]}</td></tr>`).join("")}
  </table></div>
  <div class="note">四類皆未穩健達成 60% 勝率目標，期望值為正但勝率請以 53–58% 預期。含成本後平均每筆 R 約減半（加密）至小幅下降（其餘類別）。回測為歷史模擬，不代表未來績效；股票/外匯/貴金屬日內資料長度有限，結論可信度低於加密貨幣。</div>`;
}
function pulseAboutHTML(){
  return `<p class="body">日內短單策略，以 1 小時 K 線為基準判斷訊號，持單不超過 24 小時。先判斷盤勢（趨勢或震盪、波動狀態與大方向是否一致），再以評分制決定是否進場：趨勢盤等突破點火，震盪盤等回踩價值區收回。停利與停損距離相同（固定 1RR），逾時自動出場。多空雙向，股票、加密貨幣、外匯、貴金屬四類標的各有專屬的交易時段與參數預設。</p>
  <div class="note">本頁僅說明策略概念，不公開參數與門檻。所有持倉與紀錄皆為公開行情計算的理論模型，非實際帳戶數據。</div>
  ${pulseBacktestHTML()}`;
}
function pulseOverviewHTML(){
  if(!PULSE.loaded)return `<div class="empty">正在載入行情並計算訊號…（加密貨幣與貴金屬先顯示，股票/外匯隨後補上）</div>`;
  const byCls={}; for(const p of PULSE.open)byCls[p.cls]=(byCls[p.cls]||0)+1;
  const top=PULSE.rows.slice().sort((a,b)=>Math.max(b.scoreL,b.scoreS)-Math.max(a.scoreL,a.scoreS)).slice(0,6);
  return `<div class="sec-title" style="margin-top:0">目前持倉 · Open Positions（${PULSE.open.length} 筆）</div>
  ${PULSE.open.length?PULSE.open.map(pulseOpenCard).join(""):`<div class="empty">目前沒有標的在持倉中，四類共 ${PULSE.rows.length} 個標的監控中</div>`}
  <div class="sec-title">評分最高標的 · Top Scores</div>
  <div style="overflow-x:auto"><table><tr><th>標的</th><th>類別</th><th>現價</th><th>24h</th><th>狀態</th><th>評分 多/空</th><th>盤勢</th></tr>
  ${top.map(r=>`<tr><td><b>${r.sym}</b></td><td>${PULSE_CLS_LABEL[r.cls]}</td><td>${pulseFmtPrice(r.last)}</td>
    <td class="${r.chg24==null?'':r.chg24>=0?'up':'down'}">${r.chg24==null?"—":(r.chg24>=0?"+":"")+(r.chg24*100).toFixed(2)+"%"}</td>
    <td>${r.state}</td><td>${r.scoreL} / ${r.scoreS}</td><td>${r.regime}</td></tr>`).join("")}</table></div>
  <div class="note">${pulseSourceNote()}理論模型持倉，非實際帳戶。</div>`;
}
if(typeof module!=="undefined"&&module.exports){
  module.exports={pulseFeatures,pulseSignals,pulseSimulate,pulseBenchSigns,PULSE_PRESETS,PULSE_SYMBOLS};
}
