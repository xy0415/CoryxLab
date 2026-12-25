/* 波段脈衝 Swing Pulse 2RR — CoryxLab 第三套策略
   1H 中波段暫定極值機率模型：極值機率達高信心門檻時逆勢進場，
   收盤進場、停損放訊號 K 棒針尖、停利 2RR、無持有上限、同一波段只進一次。
   加密貨幣與貴金屬/商品（XAU/XAG/XPT/XPD/CL/NG）：瀏覽器即時抓 OKX 公開 1H K 線計算。
   美股：讀 snapshot.json 的 pulse 快照（Yahoo 1H，排程更新）。
   所有持倉皆為公開數據計算的理論模型，非實際帳戶。 */
"use strict";

/* ---------- 標的收藏（共 200） ---------- */
const PULSE_SYMBOLS = {
  stock: ["SPY","QQQ","DIA","IWM","NVDA","TSLA","AAPL","MSFT","AMZN","META","GOOGL","GOOG","AMD","AVGO","COST","NFLX","PLTR","COIN","MSTR","MU","CRM","ORCL","JPM","V","MA","UNH","BRK-B","LLY","WMT","XOM","PG","JNJ","HD","ABBV","BAC","CVX","KO","PEP","MRK","ADBE","CSCO","ACN","MCD","ABT","DHR","LIN","TMO","WFC","DIS","VZ","CMCSA","PFE","NKE","INTC","QCOM","TXN","AMGN","HON","IBM","GE","CAT","BA","GS","MS","BLK","SCHW","AXP","C","SPGI","BKNG","ADI","LRCX","KLAC","AMAT","PANW","CRWD","SNPS","CDNS","MELI","SHOP","UBER","ABNB","DASH","RBLX","HOOD","APP","ARM","SMCI","MRVL","ANET","DELL","WDC","STX","MPWR","TTD","ZS","DDOG","NET","MDB","SNOW"],
  crypto: ["BTC", "ETH", "SOL", "XRP", "DOGE", "BNB", "ADA", "TRX", "LINK", "AVAX", "DOT", "LTC", "BCH", "NEAR", "UNI", "ATOM", "FIL", "APT", "ARB", "OP", "INJ", "SUI", "ETC", "XLM", "HBAR", "ICP", "SKY", "ALGO", "GRT", "AAVE", "RENDER", "SNX", "CRV", "LDO", "IMX", "STX", "LPT", "FET", "TAO", "WLD", "SEI", "TIA", "JUP", "PYTH", "JTO", "ONDO", "ENA", "PENDLE", "ETHFI", "ZEC", "DASH", "ENS", "CHZ", "FLOW", "XTZ", "OKB", "HYPE", "PEPE", "SHIB", "BONK", "WIF", "FLOKI", "PENGU", "PUMP", "TRUMP", "VIRTUAL", "FARTCOIN", "SPX", "POPCAT", "MEW", "TURBO", "BOME", "NEIRO", "NEO", "IOTA", "ACT", "ZIL", "MOODENG", "SATS", "ORDI", "NOT", "STRK", "ZK", "ONE", "BLUR", "DYDX", "GMX", "CELO", "MAGIC", "GALA", "SAND", "MANA", "AXS", "APE"],
  metal: ["XAU","XAG","XPT","XPD","CL","NG"]
};
const PULSE_NAMES = {XAU:"黃金",XAG:"白銀",XPT:"鉑金",XPD:"鈀金",CL:"原油",NG:"天然氣"};
const PULSE_CLS_LABEL = {crypto:"加密貨幣",stock:"美股",metal:"貴金屬/商品"};
const PULSE_LIVE = PULSE_SYMBOLS.crypto.concat(PULSE_SYMBOLS.metal); // OKX live
const PULSE_PROB_THR = 0.85;
const PULSE_K = 3.0; // medium preset seal reversal, in ATR
const PULSE_MU = [1.9561,1.7759,0.6010,0.2608,0.8322,0.3627,-0.1043,0.2642,0.1895,0.2357,1.4382,0.7659,1.3737,5.6824,0.9843,0.2741,0.1365,-0.9025,-0.2880,0.0409];
const PULSE_SD = [1.9660,1.1379,0.1028,0.4391,0.2584,0.2214,0.5701,0.4409,0.3919,0.2127,1.2742,0.4645,0.7360,2.2833,0.6344,0.1158,0.7843,1.1975,0.4386,0.0579];
const PULSE_W = [0.0017,0.2609,-0.0255,-0.0056,0.2610,-0.0154,0.1844,0.0152,0.1118,0.0359,-0.2044,0.0459,0.3719,0.0041,0.0095,0.1421,-0.1506,-0.0018,0.1543,-0.0834];
const PULSE_BIAS = -0.1819;
const PULSE_BACKTEST = {"rows": [{"label": "美股", "symbols": 100, "n": 175, "win": 0.3657, "tp_rate": 0.3657, "avg_r": 0.417, "pf": 1.583, "hold_h_med": 217, "note": "Yahoo 1H 近 2 年"}, {"label": "加密貨幣", "symbols": 94, "n": 175, "win": 0.2457, "tp_rate": 0.2457, "avg_r": -0.044, "pf": 0.943, "hold_h_med": 108, "note": "OKX 永續 1H 近 2 年"}, {"label": "貴金屬/商品", "symbols": 6, "n": 27, "win": 0.3704, "tp_rate": 0.3704, "avg_r": 0.464, "pf": 1.726, "hold_h_med": 8, "note": "OKX 永續 1H 近 2 年"}, {"label": "整體", "symbols": 200, "n": 377, "win": 0.3103, "tp_rate": 0.3103, "avg_r": 0.206, "pf": 1.28, "hold_h_med": 146, "note": "三類合計"}], "note": "規則：1H 中波段暫定極值機率達高信心門檻、且方向與中期趨勢一致時收盤逆勢進場（上升趨勢只抄波段低點、下降趨勢只摸波段高點），停損放訊號 K 棒針尖外並留波動緩衝，停利 3RR，無持有上限，同一波段只進一次。成本：加密往返 0.14%、美股 0.04%、貴金屬/商品 0.012%（占價格比例，換算為 R 扣除）。搜尋期（2026-06-26 前）242 筆 PF 1.24，測試期 135 筆 PF 1.35；加密貨幣單獨 PF 0.94，獲利主要來自美股與貴金屬/商品。回測為歷史模擬，不代表未來績效。"};

/* ---------- 引擎（與 Python engine.py 對照） ---------- */
function pulseEma(a,n){const k=2/(n+1);let e=a[0];return a.map(v=>e=v*k+e*(1-k));}
function pulseRma(a,n){
  const out=new Array(a.length).fill(NaN);
  if(a.length<n)return out;
  let s=0;for(let i=0;i<n;i++)s+=a[i];
  out[n-1]=s/n;
  for(let i=n;i<a.length;i++)out[i]=a[i]/n+out[i-1]*(1-1/n);
  return out;
}
function pulseProbabilities(candles){
  const n=candles.length,t=[],o=[],h=[],l=[],c=[],v=[];
  for(const x of candles){t.push(x[0]);o.push(x[1]);h.push(x[2]);l.push(x[3]);c.push(x[4]);v.push(x[5]||0);}
  const tr=c.map((_,i)=>i===0?h[0]-l[0]:Math.max(h[i]-l[i],Math.abs(h[i]-c[i-1]),Math.abs(l[i]-c[i-1])));
  const atr=pulseRma(tr,14);
  const atrS=atr.map(x=>Math.max(isNaN(x)?1e-12:x,1e-12));
  const e20=pulseEma(c,20),e50=pulseEma(c,50);
  const gain=pulseRma(c.map((_,i)=>i===0?0:Math.max(c[i]-c[i-1],0)),14);
  const loss=pulseRma(c.map((_,i)=>i===0?0:Math.max(c[i-1]-c[i],0)),14);
  const rsi=c.map((_,i)=>100-100/(1+gain[i]/Math.max(loss[i],1e-12)));
  const sma=(a,m)=>a.map((_,i)=>{if(i<m-1)return NaN;let s=0;for(let j=i-m+1;j<=i;j++)s+=a[j];return s/m;});
  const basis=sma(c,20);
  const dev=c.map((_,i)=>{if(i<19)return NaN;const m=basis[i];let s=0;
    for(let j=i-19;j<=i;j++)s+=(c[j]-m)**2;return Math.sqrt(s/19);});
  const pctb=c.map((_,i)=>(c[i]-(basis[i]-2*dev[i]))/Math.max(4*dev[i],1e-12));
  const bbw=c.map((_,i)=>4*dev[i]/Math.max(basis[i],1e-12));
  const bbwMa=sma(bbw,200);
  const bbwRatio=bbw.map((x,i)=>bbwMa[i]?x/bbwMa[i]:1);
  const rng=h.map((_,i)=>Math.max(h[i]-l[i],1e-12));
  const upWick=h.map((_,i)=>(h[i]-Math.max(o[i],c[i]))/rng[i]);
  const dnWick=l.map((_,i)=>(Math.min(o[i],c[i])-l[i])/rng[i]);
  const clv=c.map((_,i)=>((c[i]-l[i])-(h[i]-c[i]))/rng[i]);
  const volMa=sma(v,20);
  const volRatio=v.map((_,i)=>volMa[i]>0?Math.min(v[i]/volMa[i],4)/2:0.5);
  const roc5=c.map((_,i)=>i>=5?c[i]-c[i-5]:0);
  const roc5Prev=roc5.map((_,i)=>i>=5?roc5[i-5]:0);
  const donHi=h.map((_,i)=>i<49?NaN:Math.max(...h.slice(i-49,i+1)));
  const donLo=l.map((_,i)=>i<49?NaN:Math.min(...l.slice(i-49,i+1)));
  const pdm=h.map((_,i)=>{if(!i)return 0;const up=h[i]-h[i-1],dn=l[i-1]-l[i];
    return up>dn&&up>0?up:0;});
  const mdm=l.map((_,i)=>{if(!i)return 0;const up=h[i]-h[i-1],dn=l[i-1]-l[i];
    return dn>up&&dn>0?dn:0;});
  const trS=pulseRma(tr,14);
  const pdi=pulseRma(pdm,14).map((x,i)=>100*x/Math.max(trS[i],1e-12));
  const mdi=pulseRma(mdm,14).map((x,i)=>100*x/Math.max(trS[i],1e-12));
  const dx=pdi.map((x,i)=>100*Math.abs(x-mdi[i])/Math.max(x+mdi[i],1e-12));
  const adx=pulseRma(dx.map(x=>isNaN(x)?0:x),14);
  const emaSlope=e50.map((x,i)=>(x-e50[Math.max(0,i-10)])/atrS[i]);
  const breakHi=h.map((_,i)=>i<50?0:Math.max(-2,Math.min(2,(h[i]-Math.max(...h.slice(i-50,i)))/atrS[i])));
  const breakLo=l.map((_,i)=>i<50?0:Math.max(-2,Math.min(2,(Math.min(...l.slice(i-50,i))-l[i])/atrS[i])));
  const rsiDivH=rsi.map((x,i)=>Math.max(...rsi.slice(Math.max(0,i-19),i+1))/100-x/100);
  const rsiDivL=rsi.map((x,i)=>x/100-Math.min(...rsi.slice(Math.max(0,i-19),i+1))/100);
  const upRun=new Array(n).fill(0),dnRun=new Array(n).fill(0);
  for(let i=1;i<n;i++){
    upRun[i]=c[i]>c[i-1]?upRun[i-1]+1:0;
    dnRun[i]=c[i]<c[i-1]?dnRun[i-1]+1:0;
  }
  function prob(sgn,i){
    const f=sgn>0?[
      (h[i]-e50[i])/atrS[i],(h[i]-e20[i])/atrS[i],rsi[i]/100,
      i>0&&rsi[i-1]>rsi[i]?1:0,pctb[i],upWick[i],-clv[i],c[i]<o[i]?1:0,
      roc5[i]<roc5Prev[i]&&roc5Prev[i]>0?1:0,Math.min(upRun[i],8)/8,
      Math.min((donHi[i]-h[i])/atrS[i],3),volRatio[i],rng[i]/atrS[i],
      Math.min((h[i]-donLo[i])/atrS[i],10),bbwRatio[i],adx[i]/100,
      emaSlope[i],breakHi[i],(o[i]-c[i])/rng[i],rsiDivH[i]]
    :[
      (e50[i]-l[i])/atrS[i],(e20[i]-l[i])/atrS[i],(100-rsi[i])/100,
      i>0&&rsi[i-1]<rsi[i]?1:0,1-pctb[i],dnWick[i],clv[i],c[i]>o[i]?1:0,
      roc5[i]>roc5Prev[i]&&roc5Prev[i]<0?1:0,Math.min(dnRun[i],8)/8,
      Math.min((l[i]-donLo[i])/atrS[i],3),volRatio[i],rng[i]/atrS[i],
      Math.min((donHi[i]-l[i])/atrS[i],10),bbwRatio[i],adx[i]/100,
      -emaSlope[i],breakLo[i],(c[i]-o[i])/rng[i],rsiDivL[i]];
    let z=PULSE_BIAS;
    for(let k=0;k<20;k++){
      const fv=isNaN(f[k])?0:f[k];
      z+=PULSE_W[k]*(fv-PULSE_MU[k])/PULSE_SD[k];
    }
    return 1/(1+Math.exp(-Math.max(-30,Math.min(30,z))));
  }
  const probH=c.map((_,i)=>prob(1,i)),probL=c.map((_,i)=>prob(-1,i));
  const ema100=[];{const k=2/101;let e=c[0];for(let i=0;i<c.length;i++){e=i===0?c[0]:c[i]*k+e*(1-k);ema100.push(e);}}
  return {t,o,h,l,c,atr,probH,probL,ema100};
}
function pulseSimulate(candles,cls,sym){
  const d=pulseProbabilities(candles);
  const {t,o,h,l,c,atr,probH,probL,ema100}=d;
  const n=c.length,trades=[];
  let trend=0,extI=-1,extP=NaN,extProb=0,extAtr=NaN;
  let hiI=-1,loI=-1,hiP=NaN,loP=NaN,enteredLeg=false,pos=null;
  for(let i=0;i<n;i++){
    if(i<=260||isNaN(atr[i]))continue;
    if(pos&&i>pos.entryI){
      let exitP=null,reason=null;
      if(pos.side>0){
        if(l[i]<=pos.sl){exitP=Math.min(o[i],pos.sl);reason="SL";}
        else if(h[i]>=pos.tp){exitP=Math.max(o[i],pos.tp);reason="TP";}
      }else{
        if(h[i]>=pos.sl){exitP=Math.max(o[i],pos.sl);reason="SL";}
        else if(l[i]<=pos.tp){exitP=Math.min(o[i],pos.tp);reason="TP";}
      }
      if(exitP!==null){
        trades.push({sym,cls,side:pos.side,entryTime:pos.entryTime,entry:pos.entry,
          exitTime:t[i],exit:exitP,reason,prob:pos.prob,
          R:pos.side*(exitP-pos.entry)/pos.dist});
        pos=null;
      }
    }
    let newExt=false;
    if(trend===0){
      if(isNaN(hiP)||h[i]>hiP){hiP=h[i];hiI=i;}
      if(isNaN(loP)||l[i]<loP){loP=l[i];loI=i;}
      if(hiP-loP>=PULSE_K*atr[i]){
        if(hiI>loI){trend=1;extI=hiI;extP=hiP;extProb=probH[i];extAtr=atr[i];}
        else{trend=-1;extI=loI;extP=loP;extProb=probL[i];extAtr=atr[i];}
        enteredLeg=false;newExt=(extI===i);
      }
    }else{
      if((trend>0&&h[i]>extP)||(trend<0&&l[i]<extP)){
        extI=i;extP=trend>0?h[i]:l[i];
        extProb=trend>0?probH[i]:probL[i];extAtr=atr[i];newExt=true;
      }
      const reversal=trend>0?extP-l[i]:h[i]-extP;
      if(!newExt&&reversal>=PULSE_K*extAtr){
        trend=-trend;extI=i;extP=trend>0?h[i]:l[i];
        extProb=trend>0?probH[i]:probL[i];extAtr=atr[i];
        enteredLeg=false;newExt=true;
      }
    }
    if(newExt&&trend!==0&&!pos&&!enteredLeg&&extProb>PULSE_PROB_THR){
      const side=-trend,entry=c[i];
      if((side>0&&entry>ema100[i])||(side<0&&entry<ema100[i])){
        const sl=extP-side*1.25*extAtr,dist=Math.abs(entry-sl);
        if(dist>0){
        pos={sym,cls,side,entryI:i,entryTime:t[i],entry,sl,
             tp:entry+side*3*dist,dist,prob:extProb};
        enteredLeg=true;
        }
      }
    }
  }
  const last=n-1;
  return {trades,openPos:pos,lastClose:c[last],lastTime:t[last],
    trend,extP,extProb,probH:probH[last],probL:probL[last]};
}

/* ---------- 載入 ---------- */
const PULSE={loaded:false,loading:false,error:null,rows:[],open:[],closed:[],
  cryptoAt:null,snapAt:null,snapSource:"",filterCls:"all",query:"",errors:[],
  liveData:null,snapData:null,pendingLive:false,pendingSnap:false,
  cacheAt:null,fromCache:false};
const PULSE_CACHE_KEY="coryxlab-swingpulse-v1";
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
  }catch(e){/* best-effort */}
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
  }catch(e){/* ignore */}
}
async function pulseFetchOKX(sym){
  // 2 pages x 300 = ~599 closed bars: 260 warmup + simulation window.
  // (3 pages x 100 symbols burst-tripped OKX rate limits in the browser.)
  let rows=[],after=null;
  for(let pg=0;pg<2;pg++){
    let url=`https://www.okx.com/api/v5/market/history-candles?instId=${sym}-USDT-SWAP&bar=1H&limit=300`;
    if(after)url+=`&after=${after}`;
    const r=await fetch(url);
    if(r.status===429)throw new Error("OKX 429");
    if(!r.ok)throw new Error("OKX "+r.status);
    const j=await r.json();const data=j.data||[];
    if(!data.length)break;
    rows=rows.concat(data);after=data[data.length-1][0];
  }
  return rows.filter(x=>x[8]==="1").reverse()
    .map(x=>[+x[0],+x[1],+x[2],+x[3],+x[4],+x[5]]);
}
async function pulseFetchOKXRetry(sym){
  let lastErr;
  for(const wait of [0,1500,3500,7000]){
    if(wait)await new Promise(r=>setTimeout(r,wait));
    try{return await pulseFetchOKX(sym);}
    catch(e){lastErr=e;}
  }
  throw lastErr;
}
async function pulsePool(items,limit,fn){
  const out=new Array(items.length);let idx=0;
  async function worker(){while(idx<items.length){const k=idx++;
    out[k]=await fn(items[k]).catch(e=>({error:String(e&&e.message||e),sym:items[k]}));}}
  await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));
  return out;
}
function pulseRow(cls,sym,sim,last,chg24,updated,source){
  return {cls,sym,last,chg24,probH:sim.probH,probL:sim.probL,
    extProb:sim.extProb,trend:sim.trend,
    state:sim.openPos?(sim.openPos.side>0?"持倉多":"持倉空"):"等待訊號",
    updated,source};
}
async function pulseLoadLive(){
  const errors=[];
  const [res,tickers]=await Promise.all([
    pulsePool(PULSE_LIVE,5,async sym=>({sym,candles:await pulseFetchOKXRetry(sym)})),
    fetch("https://www.okx.com/api/v5/market/tickers?instType=SWAP")
      .then(r=>r.json()).catch(()=>null)
  ]);
  const tickMap={};
  if(tickers&&tickers.data)for(const x of tickers.data)tickMap[x.instId]=x;
  const rows=[],open=[],closed=[];
  for(const r of res){
    const cls=PULSE_SYMBOLS.metal.includes(r.sym)?"metal":"crypto";
    if(r.error||!r.candles||r.candles.length<450){
      errors.push(PULSE_CLS_LABEL[cls]+" "+(r.sym||"")+" 載入失敗");continue;}
    const sim=pulseSimulate(r.candles,cls,r.sym);
    const tk=tickMap[r.sym+"-USDT-SWAP"];
    const last=tk?+tk.last:sim.lastClose;
    const chg24=tk&&+tk.open24h>0?last/+tk.open24h-1:null;
    rows.push(pulseRow(cls,r.sym,sim,last,chg24,sim.lastTime,"OKX 即時"));
    if(sim.openPos)open.push(Object.assign({},sim.openPos,{last,source:"OKX 即時"}));
    closed.push(...sim.trades);
  }
  PULSE.cryptoAt=Date.now();
  return {rows,open,closed,errors};
}
async function pulseLoadSnap(){
  const errors=[],rows=[],open=[],closed=[];
  const snap=await fetch("snapshot.json").then(r=>r.ok?r.json():null).catch(()=>null);
  const pulseSnap=snap&&snap.pulse;
  if(!pulseSnap||!pulseSnap.symbols||!pulseSnap.symbols.stock){
    errors.push("美股快照尚未產生或載入失敗");
    return {rows,open,closed,errors};
  }
  PULSE.snapAt=pulseSnap.updated;PULSE.snapSource=pulseSnap.source||"";
  const group=pulseSnap.symbols.stock;
  for(const sym of PULSE_SYMBOLS.stock){
    const item=group[sym];
    if(!item||!item.candles||item.candles.length<450){
      errors.push("美股 "+sym+" 快照缺失");continue;}
    const sim=pulseSimulate(item.candles,"stock",sym);
    const last=item.last!=null?item.last:sim.lastClose;
    const ref=item.candles.filter(x=>x[0]<=sim.lastTime-24*3600*1000).pop();
    const chg24=ref?last/ref[4]-1:null;
    rows.push(pulseRow("stock",sym,sim,last,chg24,
      item.updated||pulseSnap.updated,"快照"));
    if(sim.openPos)open.push(Object.assign({},sim.openPos,{last,source:"快照"}));
    closed.push(...sim.trades);
  }
  return {rows,open,closed,errors};
}
async function pulseLoad(){
  if(PULSE.loading)return;PULSE.loading=true;
  pulseHydrateCache();
  if(PULSE.loaded)pulseRender();
  PULSE.pendingLive=true;PULSE.pendingSnap=true;
  const liveP=pulseLoadLive().then(d=>{
      PULSE.liveData=d;PULSE.pendingLive=false;
      pulseCombine();PULSE.fromCache=false;pulseRender();
    }).catch(e=>{
      PULSE.pendingLive=false;
      PULSE.liveData={rows:[],open:[],closed:[],
        errors:["OKX 即時載入失敗："+(e&&e.message||e)]};
      pulseCombine();pulseRender();
    });
  const snapP=pulseLoadSnap().then(d=>{
      PULSE.snapData=d;PULSE.pendingSnap=false;
      pulseCombine();if(!PULSE.pendingLive)PULSE.fromCache=false;pulseRender();
    }).catch(e=>{
      PULSE.pendingSnap=false;
      PULSE.snapData={rows:[],open:[],closed:[],
        errors:["快照載入失敗："+(e&&e.message||e)]};
      pulseCombine();pulseRender();
    });
  await Promise.all([liveP,snapP]);
  PULSE.loading=false;PULSE.error=null;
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
  if(mins<48*60)return Math.floor(mins/60)+" 小時 "+(mins%60)+" 分";
  return Math.floor(mins/1440)+" 天 "+Math.floor(mins%1440/60)+" 小時";
}
function pulseSourceNote(){
  const parts=[];
  if(PULSE.fromCache&&PULSE.cacheAt)parts.push("顯示上次結果（"+pulseFmtTime(PULSE.cacheAt)+"），背景更新中");
  if(PULSE.pendingLive)parts.push("加密貨幣與貴金屬/商品即時數據載入中");
  if(PULSE.pendingSnap)parts.push("美股快照載入中");
  if(PULSE.cryptoAt)parts.push("加密貨幣與貴金屬/商品：OKX 公開 1H K 線瀏覽器即時計算（"+pulseFmtTime(PULSE.cryptoAt)+" 更新）");
  if(PULSE.snapAt)parts.push("美股："+(PULSE.snapSource||"Yahoo 1H 快照")+"，快照時間 "+pulseFmtTime(PULSE.snapAt));
  if(PULSE.errors.length)parts.push("⚠ "+PULSE.errors.slice(0,4).join("；")+(PULSE.errors.length>4?" 等":""));
  return parts.join("。")+(parts.length?"。":"");
}
function pulseOpenCard(p){
  const short=p.side<0,price=p.last;
  const rNow=p.side*(price-p.entry)/p.dist;
  const pctNow=p.side*(price-p.entry)/p.entry*100;
  const lo=Math.min(p.sl,p.tp),hi=Math.max(p.sl,p.tp);
  const pct=v=>((v-lo)/(hi-lo)*100).toFixed(1);
  const curPct=Math.max(0,Math.min(100,pct(price)));
  const name=PULSE_NAMES[p.sym]?` ${PULSE_NAMES[p.sym]}`:"";
  return `<div class="posdash" style="margin-bottom:14px">
    <div class="posdash-head"><span class="posdash-sym">${p.sym}${name}</span>
      <span class="posdash-badge">${PULSE_CLS_LABEL[p.cls]} · ${short?"空":"多"}單 · 理論模型</span>
      <span class="tag-pill">${p.source}</span>
      <span class="tag-pill">訊號機率 ${(p.prob*100).toFixed(0)}%</span></div>
    <div class="posdash-pnl ${rNow>=0?'up':'down'}">${rNow>=0?'+':''}${rNow.toFixed(2)}R <small>未實現 · ${pctNow>=0?'+':''}${pctNow.toFixed(2)}%</small></div>
    <div class="posdash-hold">進場 ${pulseFmtTime(p.entryTime)} · 持單 ${pulseHoldText(p.entryTime)} · 停利 2RR · 無持有上限</div>
    <div class="posdash-grid">
      <div><div class="label">進場價 Entry</div><div class="value">${pulseFmtPrice(p.entry)}</div></div>
      <div><div class="label">現價 Current</div><div class="value">${pulseFmtPrice(price)}</div></div>
      <div><div class="label">停損 Stop Loss（針尖）</div><div class="value down">${pulseFmtPrice(p.sl)}</div></div>
      <div><div class="label">停利 Take Profit（2RR）</div><div class="value up">${pulseFmtPrice(p.tp)}</div></div>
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
  const reason={TP:"停利 2RR",SL:"停損"};
  return `<div style="overflow-x:auto"><table><tr><th>標的</th><th>類別</th><th>方向</th><th>訊號機率</th><th>進場</th><th>進場價</th><th>出場</th><th>出場價</th><th>結果</th><th>R</th></tr>
  ${list.map(r=>`<tr><td><b>${r.sym}</b></td><td>${PULSE_CLS_LABEL[r.cls]}</td><td>${r.side>0?"多":"空"}</td>
    <td>${(r.prob*100).toFixed(0)}%</td>
    <td>${pulseFmtTime(r.entryTime)}</td><td>${pulseFmtPrice(r.entry)}</td>
    <td>${pulseFmtTime(r.exitTime)}</td><td>${pulseFmtPrice(r.exit)}</td>
    <td>${reason[r.reason]||r.reason}</td>
    <td class="${r.R>=0?'up':'down'}">${r.R>=0?'+':''}${r.R.toFixed(2)}</td></tr>`).join("")}</table></div>`;
}
function pulseSignalsHTML(){
  if(!PULSE.loaded)return `<div class="empty">正在載入行情並計算訊號…（加密貨幣與貴金屬/商品先顯示，美股隨後補上）</div>`;
  const head=`<div class="sec-title" style="margin-top:0">目前持倉 · Open Positions（${PULSE.open.length} 筆）</div>
    <div class="note" style="margin:0 0 14px">理論模型依策略邏輯以公開行情模擬開單，非實際帳戶持倉。${pulseSourceNote()}</div>`;
  const openHTML=PULSE.open.length?PULSE.open.map(pulseOpenCard).join("")
    :`<div class="empty">目前沒有標的在持倉中<br>共 ${PULSE.rows.length} 個標的監控中，訊號觸發後會出現在這裡</div>`;
  return head+openHTML+
    `<div class="sec-title">最近已平倉訊號 · Recent Closed</div>`+pulseClosedTable(PULSE.closed)+
    `<div class="note">紀錄由公開行情依策略邏輯模擬產生（近端模擬窗），非實際帳戶成交；未扣手續費與滑價。</div>`;
}
function pulseWatchlistHTML(){
  if(!PULSE.loaded)return `<div class="empty">正在載入行情並計算訊號…（加密貨幣與貴金屬/商品先顯示，美股隨後補上）</div>`;
  const counts={};for(const r of PULSE.rows)counts[r.cls]=(counts[r.cls]||0)+1;
  const filters=[["all","全部"],["stock","美股"],["crypto","加密貨幣"],["metal","貴金屬/商品"]];
  const q=PULSE.query.trim().toUpperCase();
  const rows=PULSE.rows.filter(r=>(PULSE.filterCls==="all"||r.cls===PULSE.filterCls)&&
    (!q||r.sym.includes(q)||(PULSE_NAMES[r.sym]||"").includes(q)));
  const stateBadge=s=>s.startsWith("持倉")
    ?`<span class="tag-pill" style="background:var(--dark);color:#fff">${s}</span>`
    :`<span style="color:var(--muted)">${s}</span>`;
  return `<div class="sec-title" style="margin-top:0">標的收藏 · Watchlist（共 ${PULSE.rows.length} 個）</div>
  <div class="note" style="margin:0 0 12px">美股 ${counts.stock||0} · 加密貨幣 ${counts.crypto||0} · 貴金屬/商品 ${counts.metal||0}。${pulseSourceNote()}</div>
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
    <div class="toggle">${filters.map(([id,label])=>`<button class="${PULSE.filterCls===id?'active':''}" onclick="pulseSetFilter('${id}')">${label}</button>`).join("")}</div>
    <input id="pulseSearch" type="search" placeholder="搜尋標的…" value="${PULSE.query.replace(/"/g,"&quot;")}"
      oninput="pulseSetQuery(this.value)"
      style="flex:1;min-width:140px;border:1px solid var(--border);border-radius:999px;padding:8px 14px;background:var(--card);color:var(--text);font:inherit;font-size:13px">
  </div>
  <div style="overflow-x:auto"><table><tr><th>標的</th><th>類別</th><th>現價</th><th>24h</th><th>狀態</th><th>追蹤極值</th><th>極值機率</th><th>來源</th></tr>
  ${rows.map(r=>`<tr><td><b>${r.sym}</b>${PULSE_NAMES[r.sym]?" "+PULSE_NAMES[r.sym]:""}</td><td>${PULSE_CLS_LABEL[r.cls]}</td>
    <td>${pulseFmtPrice(r.last)}</td>
    <td class="${r.chg24==null?'':r.chg24>=0?'up':'down'}">${r.chg24==null?"—":(r.chg24>=0?"+":"")+(r.chg24*100).toFixed(2)+"%"}</td>
    <td>${stateBadge(r.state)}</td>
    <td>${r.trend>0?"波段高點":r.trend<0?"波段低點":"暖機中"}</td>
    <td>${(r.extProb*100).toFixed(0)}%</td><td>${r.source}</td></tr>`).join("")}
  </table></div>
  ${rows.length?"":`<div class="empty">沒有符合篩選的標的</div>`}
  <div class="note">極值機率為目前追蹤中暫定波段極值成為最終波段點的模型機率；機率達高信心門檻且為新極值時才觸發逆勢進場。</div>`;
}
function pulseSetFilter(id){PULSE.filterCls=id;renderPanel();}
function pulseSetQuery(v){PULSE.query=v;
  const el=document.getElementById("panel");if(el)el.innerHTML="<h2>標的收藏</h2>"+pulseWatchlistHTML();
  const inp=document.getElementById("pulseSearch");
  if(inp){inp.focus();inp.setSelectionRange(inp.value.length,inp.value.length);}}
function pulseBacktestHTML(){
  const b=PULSE_BACKTEST;
  if(!b)return `<div class="empty">回測資料整理中</div>`;
  const pct1=v=>v==null?"—":(v*100).toFixed(1)+"%";
  const rows=b.rows.map(r=>`<tr><td><b>${r.label}</b></td><td>${r.symbols}</td>
    <td>${r.n}</td><td>${pct1(r.win)}</td><td>${pct1(r.tp_rate)}</td>
    <td class="${r.avg_r>=0?'up':'down'}">${r.avg_r>=0?'+':''}${r.avg_r.toFixed(3)}</td>
    <td>${r.pf==null?"—":r.pf.toFixed(2)}</td><td>${r.hold_h_med} 小時</td>
    <td style="text-align:left">${r.note}</td></tr>`).join("");
  return `<div class="sec-title" style="margin-top:0">回測摘要 · Backtest Summary（含成本）</div>
  <div style="overflow-x:auto"><table><tr><th>類別</th><th>標的數</th><th>筆數</th><th>勝率</th><th>停利率</th><th>平均 R</th><th>獲利因子</th><th>持有中位數</th><th>說明</th></tr>
  ${rows}</table></div>
  <div class="note">${b.note}</div>`;
}
function pulseAboutHTML(){
  return `<p class="body">波段極值逆勢策略，以 1 小時 K 線、中波段靈敏度追蹤暫定波段高低點。模型即時估計目前極值成為最終波段點的機率；機率達高信心門檻時，於該根 K 棒收盤逆勢進場（高點做空、低點做多）。停損放在訊號 K 棒的針尖，停利為停損距離的兩倍（2RR），不設持有時間上限，同一波段只進一次。監控美股、加密貨幣與貴金屬/商品共 200 個標的。</p>
  <div class="note">本頁僅說明策略概念，不公開模型參數。所有持倉與紀錄皆為公開行情計算的理論模型，非實際帳戶數據。</div>
  ${pulseBacktestHTML()}`;
}
function pulseOverviewHTML(){
  if(!PULSE.loaded)return `<div class="empty">正在載入行情並計算訊號…（加密貨幣與貴金屬/商品先顯示，美股隨後補上）</div>`;
  const top=PULSE.rows.slice().sort((a,b)=>b.extProb-a.extProb).slice(0,8);
  return `<div class="sec-title" style="margin-top:0">目前持倉 · Open Positions（${PULSE.open.length} 筆）</div>
  ${PULSE.open.length?PULSE.open.map(pulseOpenCard).join("")
    :`<div class="empty">目前沒有標的在持倉中，共 ${PULSE.rows.length} 個標的監控中</div>`}
  <div class="sec-title">極值機率最高標的 · Highest Extreme Probability</div>
  <div style="overflow-x:auto"><table><tr><th>標的</th><th>類別</th><th>現價</th><th>24h</th><th>狀態</th><th>追蹤極值</th><th>極值機率</th></tr>
  ${top.map(r=>`<tr><td><b>${r.sym}</b></td><td>${PULSE_CLS_LABEL[r.cls]}</td><td>${pulseFmtPrice(r.last)}</td>
    <td class="${r.chg24==null?'':r.chg24>=0?'up':'down'}">${r.chg24==null?"—":(r.chg24>=0?"+":"")+(r.chg24*100).toFixed(2)+"%"}</td>
    <td>${r.state}</td><td>${r.trend>0?"波段高點":r.trend<0?"波段低點":"暖機中"}</td>
    <td>${(r.extProb*100).toFixed(0)}%</td></tr>`).join("")}</table></div>
  <div class="note">${pulseSourceNote()}理論模型持倉，非實際帳戶。</div>`;
}
if(typeof module!=="undefined"&&module.exports){
  module.exports={pulseProbabilities,pulseSimulate,PULSE_SYMBOLS};
}
