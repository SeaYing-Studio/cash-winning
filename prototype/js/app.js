/* 应用层：页面渲染与交互 */
(function(){
  const {GAMES,match,fmtNums,decodeCode}=window.Engine;
  const {WEATHER_OPTIONS,MOOD_OPTIONS,DEFAULT_RULES,LUCKY_MIN,LUCKY_MAX,LUCKY_SEPARATOR,autoFactors,generateLucky,buildTrend}=window.Lucky;
  const {THEME_PRESETS,findPreset,customTheme,cssVars}=window.Themes;
  const {load,save,uid,now,clone}=window.Store;

  let DB=load();
  let page='dashboard';
  let curGame='ssq',selF=[],selB=[],entryPeriod='',entryAmount='2',entryResult=null;
  /* 本次录入会话：一次可连续录入多组（相同期号）；走势图随机生成的候选行 */
  let sessionTickets=[],trendPick=null;
  let drawGame='ssq',drawSelF=[],drawSelB=[],drawPeriod='',editDrawId=null;
  let periodMode='auto',drawMonth='';
  /* 已存开奖数据：显示行数可设置，默认 10 条；偏好存在浏览器本地 */
  const DRAW_PAGE_KEY='lotto_draw_pagesize_v1';
  let drawPageSize=Number(localStorage.getItem(DRAW_PAGE_KEY))||10,drawPage=1;
  let scanDecodeResult=null;
  let expandedTicketId=null;
  let luckyRulesDraft=null,luckyResult=null,luckyPicked=[];
  const THEME_KEY='lotto_theme_v1';

  function persist(){save(DB)}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
  function gameName(g){return GAMES[g]?GAMES[g].name:g}
  /** 期号选填：留空时以「前后加标识」的当前日期代替，明确区别于官方真实期号 */
  function autoPeriod(){
    const d=new Date();
    return '#'+d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0')+'#';
  }
  function getDraw(g,p){return DB.draws.find(d=>d.gameCode===g&&d.period===p)}
  function getTicket(id){return DB.tickets.find(t=>t.id===id)}
  function prizeText(p){return p&&p!==0?(typeof p==='number'?'¥'+p:'浮动'):'—'}

  function go(p){
    page=p;
    document.querySelectorAll('.page').forEach(x=>x.classList.remove('active'));
    const el=document.getElementById('page-'+p);if(el)el.classList.add('active');
    document.querySelectorAll('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.page===p));
    document.querySelectorAll('.top-nav span').forEach(x=>x.classList.toggle('on',x.dataset.page===p));
    render();
  }
  document.querySelectorAll('[data-page]').forEach(el=>el.addEventListener('click',()=>go(el.dataset.page)));

  function openModal(title,body){
    document.getElementById('modalTitle').textContent=title;
    document.getElementById('modalBody').innerHTML=body;
    document.getElementById('mask').classList.add('show');
  }
  function closeModal(){document.getElementById('mask').classList.remove('show')}
  window.openModal=openModal;window.closeModal=closeModal;window.go=go;

  /* ---------- 工作台 ---------- */
  function renderDashboard(){
    const wins=DB.queries.filter(q=>q.prize&&q.prize!==0).length;
    const cash=DB.queries.reduce((s,q)=>s+(typeof q.prize==='number'?q.prize:0),0);
    const kpis=[
      {c:'c1',lb:'累计录入票数',num:DB.tickets.length,sub:'张票已保存',ic:'i-db'},
      {c:'c2',lb:'查询次数',num:DB.queries.length,sub:'次匹配留痕',ic:'i-search'},
      {c:'c3',lb:'中奖票数',num:wins,sub:'次命中奖级',ic:'i-check'},
      {c:'c4',lb:'已中固定奖金',num:'¥'+cash,sub:'不含浮动奖',ic:'i-chart'}
    ];
    document.getElementById('kpis').innerHTML=kpis.map(k=>`<div class="stat ${k.c}"><div class="lb">${k.lb}</div><div class="num">${k.num}</div><div class="sub">${k.sub}</div><div class="ic"><svg class="ic20"><use href="#${k.ic}"/></svg></div></div>`).join('');
    const steps=[['① 选彩种录号码','点选/扫码解码'],['② 保存为一张票','录入即留痕'],['③ 匹配开奖号','按奖级规则'],['④ 查看历次结果','可多次查询']];
    document.getElementById('flow').innerHTML=steps.map((s,i)=>`<div class="flow-step ${i===0?'hot':''}"><div class="fn">${s[0]}</div><div class="fi">${s[1]}</div>${i<steps.length-1?'<span class="arrow">›</span>':''}</div>`).join('');
    const rows=DB.tickets.slice(0,5).map(t=>{
      const q=DB.queries.find(x=>x.ticketId===t.id);
      return `<tr><td>${gameName(t.gameCode)}</td><td>${esc(t.period)}</td><td class="mono">${fmtNums(t.numbers.front)}${t.numbers.back&&t.numbers.back.length?' / '+fmtNums(t.numbers.back):''}</td><td>${q?`<span class="badge ${q.prize&&q.prize!==0?'b-win':'b-gray'}">${esc(q.level)}</span>`:'<span class="badge b-gray">未查询</span>'}</td><td class="meta">${esc(t.createdAt)}</td></tr>`;
    }).join('');
    document.getElementById('recentTickets').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>结果</th><th>录入时间</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="meta">暂无数据</td></tr>'}</tbody>`;
  }

  /* ---------- 扫码解码台 ---------- */
  function renderScan(){
    document.getElementById('demoChips').innerHTML=window.DEMO_CODES.map((d,i)=>`<span class="chip" onclick="fillDemo(${i})">${esc(d.label)}</span>`).join('');
    document.getElementById('scanCount').textContent=DB.scans.length+' 条记录';
    const r=DB.scans.slice(0,8).map(s=>`<tr><td class="mono">${esc(s.rawCode.length>30?s.rawCode.slice(0,30)+'…':s.rawCode)}</td><td>${esc(s.codeType)}</td><td><span class="badge ${s.decodedType==='未识别'?'b-gray':'b-info'}">${esc(s.decodedType)}</span></td><td class="meta">${esc(s.scannedAt)}</td></tr>`).join('');
    document.getElementById('scanTable').innerHTML=`<thead><tr><th>原始码串</th><th>码制判别</th><th>解码类型</th><th>时间</th></tr></thead><tbody>${r||'<tr><td colspan="4" class="meta">暂无扫码记录，试试上方演示码</td></tr>'}</tbody>`;
    const box=document.getElementById('scanResult');
    if(!scanDecodeResult){box.innerHTML='<div class="alert a-info">点击演示码或输入码串后点「解析码串」。解码结果只作为票号留痕，<b>不是投注号码</b>。</div>';return}
    const d=scanDecodeResult;
    box.innerHTML=`<div class="decode-box">
      <div class="card-t">解码结果</div>
      <div class="meta">原始码串（长度 ${d.rawLength}）</div>
      <div class="raw">${esc(d.code)}</div>
      <div class="kv"><div class="k">码制判别</div><div class="v">${esc(d.codeType)}</div><div class="k">解码类型</div><div class="v"><span class="badge ${d.decodedType==='未识别'?'b-gray':'b-info'}">${esc(d.decodedType)}</span></div><div class="k">说明</div><div class="v">${esc(d.note)}</div></div>
      <div class="alert a-warn" style="margin-top:10px">官方未公开票面编码规范，解码只能得到票号/序列号/特征码。<b>投注号码仍需手动录入</b>（二期可做拍照 OCR 识别）。</div>
      <button class="btn btn-p" onclick="go('entry')">去录入号码 →</button>
    </div>`;
  }
  function doScan(){
    const v=document.getElementById('scanInput').value;
    const d=decodeCode(v);
    if(!d.ok){openModal('解析失败',`<p>${esc(d.msg)}</p>`);return}
    scanDecodeResult=d;
    DB.scans.unshift({id:uid(),rawCode:d.code,codeType:d.codeType,decodedType:d.decodedType,decodedText:d.code,scannedAt:now()});
    persist();renderScan();
  }
  function fillDemo(i){document.getElementById('scanInput').value=window.DEMO_CODES[i].code;doScan()}
  function openCamera(){
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){openModal('不支持','当前浏览器不支持摄像头调用，请使用 Chrome/Edge，或直接用扫码枪/粘贴码串。');return}
    const v=document.getElementById('cam');
    v.style.display='block';
    navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}).then(s=>{
      v.srcObject=s;
      if('BarcodeDetector' in window){
        const bd=new BarcodeDetector();
        const tick=()=>{
          if(v.readyState>=2){
            bd.detect(v).then(codes=>{
              if(codes.length){document.getElementById('scanInput').value=codes[0].rawValue;doScan();s.getTracks().forEach(t=>t.stop());v.style.display='none'}
              else requestAnimationFrame(tick);
            }).catch(()=>requestAnimationFrame(tick));
          }else requestAnimationFrame(tick);
        };tick();
      }else{
        openModal('摄像头已开启','当前浏览器不支持 BarcodeDetector 自动识别，请手动抄录码串粘贴到输入框，或使用扫码枪。');
      }
    }).catch(()=>openModal('无法访问摄像头','请检查摄像头权限，或直接使用扫码枪/粘贴码串。'));
  }
  window.doScan=doScan;window.fillDemo=fillDemo;window.openCamera=openCamera;

  /* ---------- 号码录入 ---------- */
  function ball(v,cfg,arr,hit,onclick){
    const sel=arr.includes(v);
    const cls=['ball',cfg.cls,sel?'sel':'',hit!=null?(hit?'hit':'miss'):''].filter(Boolean).join(' ');
    return `<div class="${cls}" onclick="${onclick}">${v}</div>`;
  }
  function renderBalls(el,cfg,arr,hits,fn){
    const total=cfg.max-cfg.min+1;
    const wrap=document.getElementById(el);
    // 前区号码默认一行铺开，随容器宽度自适应折行（不再固定三行 grid）
    wrap.style.display='flex';
    wrap.style.gridTemplateColumns='';
    let h='';
    for(let i=cfg.min;i<=cfg.max;i++){
      const idx=arr.indexOf(i);
      const hit=(hits&&idx>=0)?hits[idx]:null;
      h+=ball(i,cfg,arr,hit,fn+"("+i+")");
    }
    wrap.innerHTML=h;
  }
  // 结果展示用球：中选球实心、未中球半透明，无外圈；mine=我的号码，draw=开奖号
  function showBalls(cfg,nums,hitFlags){
    return (nums||[]).map((n,i)=>{
      const state=hitFlags?(hitFlags[i]?'hit':'miss'):'plain';
      const title=hitFlags?(hitFlags[i]?'中选':'未中'):'';
      return `<div class="ball show ${cfg.cls} ${state}" title="${title}">${n}</div>`;
    }).join('');
  }
  function getHit(q){
    const t=getTicket(q.ticketId);
    if(!t)return {my:{front:[],back:[]},hitF:[],hitB:[]};
    const m=match(t,{numbers:q.drawNumbers});
    return {my:t.numbers,hitF:m.hitF,hitB:m.hitB};
  }
  function renderEntry(){
    /* 把录入期号状态同步回输入框：保存后保留期号，换彩种/清空时同步清空 */
    const ep=document.getElementById('entryPeriod');if(ep)ep.value=entryPeriod;
    document.getElementById('gameTabs').innerHTML=Object.keys(GAMES).map(k=>`<div class="game ${k===curGame?'on':''}" onclick="pickGame('${k}')">${GAMES[k].name}</div>`).join('');
    const g=GAMES[curGame];
    document.getElementById('frontLabel').textContent=g.front.label+'（选 '+g.front.n+' 个）';
    renderBalls('frontBalls',g.front,selF,null,'selFront');
    if(g.back){
      document.getElementById('backArea').style.display='';
      document.getElementById('backLabel').textContent=g.back.label+'（选 '+g.back.n+' 个）';
      renderBalls('backBalls',g.back,selB,null,'selBack');
    }else document.getElementById('backArea').style.display='none';
    document.getElementById('pickedHint').textContent='已选：'+g.front.label+' '+(selF.length?fmtNums(selF):'—')+(g.back?' ｜ '+g.back.label+' '+(selB.length?fmtNums(selB):'—'):'');
    const lv=g.levels.map(l=>`${l.name} ${l.c} → ${typeof l.amt==='number'?'¥'+l.amt:l.amt}`).join('；');
    document.getElementById('gameInfo').innerHTML=`<div class="k">号码构成</div><div class="v">${g.front.label} ${g.front.n} 个${g.back?' + '+g.back.label+' '+g.back.n+' 个':''}</div><div class="k">号码范围</div><div class="v">${g.front.min}–${g.front.max}${g.back?' / '+g.back.min+'–'+g.back.max:''}</div><div class="k">奖级规则</div><div class="v">${lv}</div>`;
    const box=document.getElementById('entryResult');
    if(!entryResult){box.innerHTML='';renderSession();return}
    const r=entryResult;
    box.innerHTML=`<div class="result ${r.prize&&r.prize!==0?'win':''}"><div class="meta">开奖号码：${fmtNums(r.draw.front)}${r.draw.back&&r.draw.back.length?' / '+fmtNums(r.draw.back):''}</div><div style="margin-top:6px" class="meta">命中：${esc(r.m.hit)}</div><div class="lv">${esc(r.m.level)}</div><div class="amt">${prizeText(r.m.prize)}</div><div class="meta">查询时间 ${esc(r.at)} · 仅供参考，以官方公布为准</div></div>`;
    renderBalls('frontBalls',g.front,selF,r.m.hitF,'selFront');
    if(g.back)renderBalls('backBalls',g.back,selB,r.m.hitB,'selBack');
    renderSession();
  }
  function syncEntryInputs(){
    const p=document.getElementById('entryPeriod'),a=document.getElementById('entryAmount');
    if(p)entryPeriod=p.value;if(a)entryAmount=a.value;
  }
  function pickGame(k){curGame=k;selF=[];selB=[];entryResult=null;entryPeriod='';renderEntry()}
  function selFront(v){syncEntryInputs();toggleNum(selF,v,GAMES[curGame].front,'front');renderEntry()}
  function selBack(v){syncEntryInputs();toggleNum(selB,v,GAMES[curGame].back,'back');renderEntry()}
  function toggleNum(arr,v,cfg,label){
    const i=arr.indexOf(v);
    if(i>=0)arr.splice(i,1);
    else if(arr.length<cfg.n)arr.push(v);
    else{openModal('超出数量',`<p>${cfg.label}最多选 ${cfg.n} 个。</p>`);return}
  }
  /** 清空只重置号码与金额，保留本次录入的期号，便于连续录入同期的多组号码 */
  function clearEntry(){selF=[];selB=[];entryAmount='2';entryResult=null;renderEntry()}
  function readEntry(){
    syncEntryInputs();
    const g=GAMES[curGame];
    if(selF.length!==g.front.n){openModal('提示',`${g.front.label}需选 ${g.front.n} 个，当前 ${selF.length} 个`);return null}
    if(g.back&&selB.length!==g.back.n){openModal('提示',`${g.back.label}需选 ${g.back.n} 个，当前 ${selB.length} 个`);return null}
    return {period:entryPeriod.trim()||autoPeriod(),amount:entryAmount};
  }
  function makeTicket(v){return {id:uid(),gameCode:curGame,period:v.period,numbers:{front:[...selF],back:[...selB]},amount:v.amount,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:now(),note:''}}
  function rememberSession(t){sessionTickets.unshift(t);renderSession()}
  function saveTicket(){
    const v=readEntry();if(!v)return;
    const t=makeTicket(v);DB.tickets.unshift(t);persist();rememberSession(t);entryPeriod=v.period;clearEntry();
  }
  function saveAndQuery(){
    const v=readEntry();if(!v)return;
    const d=getDraw(curGame,v.period);
    if(!d){openModal('暂无开奖数据','<p>该期开奖数据尚未录入；也可保存后用下方记录的「查询」按钮选择任意历史期号比对。</p>');return}
    const t=makeTicket(v);DB.tickets.unshift(t);rememberSession(t);
    const m=match(t,d);
    DB.queries.unshift({id:uid(),ticketId:t.id,gameCode:curGame,period:v.period,drawNumbers:d.numbers,hit:m.hit,level:m.level,prize:m.prize,queriedAt:now()});
    persist();entryResult={m,draw:d.numbers,at:now()};entryPeriod=v.period;selF=[];selB=[];renderEntry();
  }
  /* 本次录入记录：页面下方展示，行内「查询」按钮与历次录入页一致 */
  function renderSession(){
    const c=document.getElementById('sessionCount'),tb=document.getElementById('sessionTable');
    if(!tb)return;
    if(c)c.textContent=sessionTickets.length+' 组 · 期号已保留，可继续录入下一组';
    const rows=sessionTickets.map(t=>{
      const g=GAMES[t.gameCode],q=DB.queries.find(x=>x.ticketId===t.id);
      const myBalls='<div class="balls tight">'+showBalls(g.front,t.numbers.front)+(g.back?showBalls(g.back,t.numbers.back):'')+'</div>';
      return `<tr><td>${gameName(t.gameCode)}</td><td class="mono">${esc(t.period)}</td><td class="nums-cell">${myBalls}</td><td>¥${esc(t.amount)}</td><td class="meta">${esc(t.createdAt)}</td><td>${q?`<span class="badge ${q.prize&&q.prize!==0?'b-win':'b-gray'}">${esc(q.level)}</span>`:'<span class="meta">未查询</span>'}</td><td><button class="btn btn-sm" onclick="openQueryDialog('${t.id}')">查询</button></td></tr>`;
    }).join('');
    tb.innerHTML='<thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>金额</th><th>录入时间</th><th>最近结果</th><th>操作</th></tr></thead><tbody>'+(rows||'<tr><td colspan="7" class="meta">本次尚未录入。保存一组后，这里会显示记录并保留期号，可继续录入同期的多组号码。</td></tr>')+'</tbody>';
  }
  window.pickGame=pickGame;window.selFront=selFront;window.selBack=selBack;window.clearEntry=clearEntry;window.saveTicket=saveTicket;window.saveAndQuery=saveAndQuery;window.renderSession=renderSession;

  /* ---------- 开奖数据 ---------- */
  function renderDraws(){
    document.getElementById('drawGame').innerHTML=Object.keys(GAMES).map(k=>`<option value="${k}" ${k===drawGame?'selected':''}>${GAMES[k].name}</option>`).join('');
    document.querySelectorAll('#periodMode span').forEach(s=>s.classList.toggle('on',s.dataset.mode===periodMode));
    document.getElementById('periodAuto').style.display=periodMode==='auto'?'':'none';
    document.getElementById('periodManual').style.display=periodMode==='manual'?'':'none';
    if(periodMode==='auto'){
      renderMonthOptions();renderPeriodOptions();renderWeekChips();
    }else{
      const mi=document.getElementById('drawPeriodManual');if(mi)mi.value=drawPeriod;
    }
    const g=GAMES[drawGame];
    document.getElementById('drawFrontLabel').textContent=g.front.label;
    renderBalls('drawFrontBalls',g.front,drawSelF,null,'selDrawFront');
    if(g.back){document.getElementById('drawBackArea').style.display='';document.getElementById('drawBackLabel').textContent=g.back.label;renderBalls('drawBackBalls',g.back,drawSelB,null,'selDrawBack')}
    else document.getElementById('drawBackArea').style.display='none';
    document.getElementById('drawFormTitle').textContent=editDrawId?'编辑开奖数据':'添加开奖数据';
    // 期号提示：本地有数据→已回填；无数据→说明原型不联网、需手工录入
    const hint=document.getElementById('drawHint');
    if(hint){
      const p=drawPeriod.trim();
      if(editDrawId){
        hint.className='draw-hint loaded';hint.style.display='';
        hint.textContent='已找到本地开奖数据，号码已回填（选中态）。可直接修改后保存。';
      }else if(p){
        hint.className='draw-hint';hint.style.display='';
        hint.textContent=`本地暂无「${p}」的开奖数据。原型不联网；正式版点击上方「获取本期开奖结果」即可从官网抓取该期正式号码并自动回填。`;
      }else{
        hint.className='draw-hint empty';hint.style.display='';
        hint.textContent='请先选择或输入期号，再点选开奖号码。';
      }
    }
    const pageSize=drawPageSize||0;
    const pages=pageSize?Math.max(1,Math.ceil(DB.draws.length/pageSize)):1;
    if(drawPage>pages)drawPage=pages;
    const start=pageSize?(drawPage-1)*pageSize:0;
    const visible=pageSize?DB.draws.slice(start,start+pageSize):DB.draws;
    const rows=visible.map(d=>`<tr><td>${gameName(d.gameCode)}</td><td>${esc(d.period)}</td><td class="mono">${fmtNums(d.numbers.front)}${d.numbers.back&&d.numbers.back.length?' / '+fmtNums(d.numbers.back):''}</td><td class="meta">${esc(d.createdAt)}${d.notice?'<div class="src-line"><span class="badge b-info">含通报</span><span>'+esc(d.drawDate||'')+(d.drawDate?' 开奖':'')+'</span></div>':''}</td><td><button class="btn btn-sm" onclick="viewNotice('${d.id}')">通报</button> <button class="btn btn-sm" onclick="editDraw('${d.id}')">编辑</button> <button class="btn btn-sm" onclick="delDraw('${d.id}')">删除</button></td></tr>`).join('');
    document.getElementById('drawCount').textContent='共 '+DB.draws.length+' 期';
    document.getElementById('drawPageSize').value=String(drawPageSize);
    document.getElementById('drawPageInfo').textContent=drawPage+' / '+pages+' 页';
    document.getElementById('drawPagePrev').disabled=drawPage<=1;
    document.getElementById('drawPageNext').disabled=drawPage>=pages;
    document.getElementById('drawTable').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>开奖号码</th><th>录入时间</th><th>操作</th></tr></thead><tbody>${rows||'<tr><td colspan="5" class="meta">暂无数据</td></tr>'}</tbody>`;
    renderNotice();
  }

  function onDrawPageSize(){
    drawPageSize=Number(document.getElementById('drawPageSize').value)||10;
    localStorage.setItem(DRAW_PAGE_KEY,String(drawPageSize));
    drawPage=1;renderDraws();
  }
  function drawPageTo(delta){
    const pages=drawPageSize?Math.max(1,Math.ceil(DB.draws.length/drawPageSize)):1;
    drawPage=Math.max(1,Math.min(pages,drawPage+delta));renderDraws();
  }
  window.onDrawPageSize=onDrawPageSize;window.drawPageTo=drawPageTo;

  /* ---------- V0.8 开奖日期与中奖结果通报（原型为示例版式，正式版由官网抓取） ---------- */
  function numOf(s){return Number(String(s==null?'':s).replace(/[^\d.-]/g,''))}
  function fmtAmount(s){if(s==null||s==='')return '—';const n=numOf(s);return Number.isFinite(n)&&n>0?n.toLocaleString('zh-CN'):'—'}
  function fmtCount(s){if(s==null||s==='')return '—';const n=numOf(s);return Number.isFinite(n)?n.toLocaleString('zh-CN'):'—'}
  function renderNotice(){
    const box=document.getElementById('noticeCard');if(!box)return;
    const p=drawPeriod.trim();
    const d=DB.draws.find(x=>x.gameCode===drawGame&&x.period===p);
    const n=d&&d.notice;
    const head=`<div class="card-h"><div class="card-t">开奖日期与中奖结果通报</div><div class="card-sub">${d?esc(gameName(drawGame))+' 第 '+esc(d.period)+' 期 · '+(d.source?esc(d.source):'示例数据'):'选择期号后展示'}</div></div>`;
    if(!d){box.innerHTML=head+'<div class="notice-empty">请先在上方选择或输入期号，且该期开奖数据已录入；也可点击下方「已存开奖数据」任一期的「通报」按钮直接查看。</div>';return}
    if(!n){box.innerHTML=head+`<div class="notice-empty">第 ${esc(d.period)} 期暂无官方中奖结果通报（该期可能来自手工录入或第三方转载补齐）。原型不联网；正式版点击上方「获取本期开奖结果」即可从官网同步该期开奖日期、销售额、奖池与各奖级中奖情况。</div>`;return}
    const meta=`<div class="notice-meta">
      <div class="notice-item"><span class="k">开奖日期</span><span class="v">${esc(n.drawDate||'—')}${n.weekday?'<span class="wk">周'+esc(n.weekday)+'</span>':''}</span></div>
      <div class="notice-item"><span class="k">本期销售额</span><span class="v">${n.sales?fmtAmount(n.sales)+' 元':'—'}</span></div>
      <div class="notice-item"><span class="k">奖池余额</span><span class="v">${n.poolBalance&&numOf(n.poolBalance)>0?fmtAmount(n.poolBalance)+' 元':'—'}</span></div>
      <div class="notice-item"><span class="k">官方公告</span><span class="v">${n.noticeUrl?'<a href="'+esc(n.noticeUrl)+'" target="_blank" rel="noopener">'+esc(n.noticeLabel||'查看官方公告')+' ↗</a>':'—'}</span></div>
    </div>`;
    let tbl='';
    if(n.prizeLevels&&n.prizeLevels.length){
      tbl='<div class="tbl-wrap"><table><thead><tr><th>奖级</th><th>中奖注数</th><th>单注奖金（元）</th><th>该奖级奖金总额（元）</th></tr></thead><tbody>'+
        n.prizeLevels.map(x=>`<tr><td>${esc(x.level)}</td><td class="mono">${fmtCount(x.count)}</td><td class="mono">${fmtAmount(x.amount)}</td><td class="mono">${fmtAmount(x.total)}</td></tr>`).join('')+'</tbody></table></div>';
    }else tbl='<div class="notice-empty">该期官网未公布分奖级明细（福彩3D 等数字型玩法常见），可点上方「官方公告」查看原文。</div>';
    const note=n.note?`<div class="notice-note"><b>官方说明：</b>${esc(n.note)}</div>`:'';
    box.innerHTML=head+meta+tbl+note+'<div class="hint">原型为示例数据（取自官网某期公开开奖结果），仅用于展示版式；正式版由后端随「获取本期开奖结果 / 同步最近 N 期」从官网接口抓取并存入本机 Oracle。金额单位为元，仅供参考，最终以官方公告为准。</div>';
  }
  function viewNotice(id){
    const d=DB.draws.find(x=>x.id===id);if(!d)return;
    editDraw(id);
    const box=document.getElementById('noticeCard');if(box)box.scrollIntoView({behavior:'smooth',block:'start'});
  }
  window.viewNotice=viewNotice;
  function syncDrawPeriod(){
    const el=document.getElementById(periodMode==='auto'?'drawPeriodSel':'drawPeriodManual');
    if(el)drawPeriod=el.value;
    const h=document.getElementById('drawPeriod');if(h)h.value=drawPeriod;
  }
  function setPeriodInput(p){
    drawPeriod=p;
    const h=document.getElementById('drawPeriod');if(h)h.value=p;
    const el=document.getElementById(periodMode==='auto'?'drawPeriodSel':'drawPeriodManual');if(el)el.value=p;
  }
  const DRAW_RULES={
    ssq:{days:[2,4,0],fmt:'full'},                 // 双色球：周二/四/日
    dlt:{days:[1,3,6],fmt:'short'},                 // 大乐透：周一/三/六，期号两位年份
    fc3d:{days:[0,1,2,3,4,5,6],fmt:'full'},         // 3D：每天
    pl3:{days:[0,1,2,3,4,5,6],fmt:'short'}          // 排列三：每天，官方期号为 2 位年份+3 位期序
  };
  // 按开奖日推算某段日期内的期号（规则推算值，非官方真实期号）
  function periodsInRange(from,to){
    const rule=DRAW_RULES[drawGame]||DRAW_RULES.ssq;
    const y=from.getFullYear();
    let seq=0;
    const d0=new Date(y,0,1);
    while(d0<from){if(rule.days.includes(d0.getDay()))seq++;d0.setDate(d0.getDate()+1)}
    const out=[];const d=new Date(from);
    while(d<=to){
      if(rule.days.includes(d.getDay())){
        seq++;const num=String(seq).padStart(3,'0');
        out.push(rule.fmt==='short'?String(d.getFullYear()).slice(2)+num:String(d.getFullYear())+num);
      }
      d.setDate(d.getDate()+1);
    }
    return out;
  }
  function renderMonthOptions(){
    const now=new Date(),months=[];
    for(let i=0;i<3;i++){
      const d=new Date(now.getFullYear(),now.getMonth()-i,1);
      months.push({key:d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0'),label:d.getFullYear()+'年'+(d.getMonth()+1)+'月'});
    }
    if(!drawMonth||!months.some(m=>m.key===drawMonth))drawMonth=months[0].key;
    document.getElementById('drawMonth').innerHTML=months.map(m=>`<option value="${m.key}" ${m.key===drawMonth?'selected':''}>${m.label}</option>`).join('');
  }
  function renderPeriodOptions(){
    const [y,m]=drawMonth.split('-').map(Number);
    const list=periodsInRange(new Date(y,m-1,1),new Date(y,m,0));
    document.getElementById('drawPeriodSel').innerHTML='<option value="">请选择期号</option>'+list.map(p=>`<option value="${esc(p)}" ${p===drawPeriod?'selected':''}>${esc(p)}</option>`).join('');
  }
  function renderWeekChips(){
    const now=new Date();now.setHours(0,0,0,0);
    const wd=(now.getDay()+6)%7;                       // 周一=0 ... 周日=6
    const mon=new Date(now.getTime()-wd*864e5);mon.setHours(0,0,0,0);
    const sun=new Date(mon.getTime()+6*864e5);
    const list=periodsInRange(mon,sun);
    document.getElementById('drawPeriodChips').innerHTML=list.length
      ? '<span class="meta">本周开奖期号：</span>'+list.map(p=>`<span class="chip ${p===drawPeriod.trim()?'on':''}" onclick="pickDrawPeriod('${esc(p)}')">${esc(p)}</span>`).join('')
      : '<span class="meta">本周该彩种无开奖期号</span>';
  }
  function setPeriodMode(mode){
    syncDrawPeriod();
    periodMode=mode;
    if(mode==='auto'){
      const [y,m]=drawMonth.split('-').map(Number);
      const list=periodsInRange(new Date(y,m-1,1),new Date(y,m,0));
      if(list.length&&list.indexOf(drawPeriod)<0)setPeriodInput('');
    }
    renderDraws();
  }
  function onDrawMonthChange(){
    drawMonth=document.getElementById('drawMonth').value;
    setPeriodInput('');
    renderDraws();
  }
  // 选中/输入有效期号后，自动把该期开奖号回填为"被选中"样式
  function onDrawPeriodInput(){
    syncDrawPeriod();
    const p=drawPeriod.trim();
    const d=p?DB.draws.find(x=>x.gameCode===drawGame&&x.period===p):null;
    if(d){
      editDrawId=d.id;
      drawSelF=[...d.numbers.front];
      drawSelB=[...(d.numbers.back||[])];
    }else{
      editDrawId=null;drawSelF=[];drawSelB=[];
    }
    renderDraws();
  }
  function pickDrawPeriod(p){
    setPeriodInput(p);
    onDrawPeriodInput();
  }
  function drawGameChange(){
    drawGame=document.getElementById('drawGame').value;
    drawSelF=[];drawSelB=[];editDrawId=null;
    setPeriodInput('');
    renderDraws();
  }
  function selDrawFront(v){syncDrawPeriod();toggleNum(drawSelF,v,GAMES[drawGame].front,'front');renderDraws()}
  function selDrawBack(v){syncDrawPeriod();toggleNum(drawSelB,v,GAMES[drawGame].back,'back');renderDraws()}
  function resetDrawForm(){
    drawSelF=[];drawSelB=[];editDrawId=null;
    setPeriodInput('');
    renderDraws();
  }
  function saveDraw(){
    syncDrawPeriod();
    const g=GAMES[drawGame];
    if(!drawPeriod.trim()){openModal('提示','请填写期号');return}
    if(drawSelF.length!==g.front.n){openModal('提示',`${g.front.label}需 ${g.front.n} 个`);return}
    if(g.back&&drawSelB.length!==g.back.n){openModal('提示',`${g.back.label}需 ${g.back.n} 个`);return}
    if(DB.draws.find(d=>d.gameCode===drawGame&&d.period===drawPeriod.trim()&&d.id!==editDrawId)){openModal('提示','该彩种该期已有开奖数据，请直接编辑');return}
    if(editDrawId){const d=DB.draws.find(x=>x.id===editDrawId);if(d){d.period=drawPeriod.trim();d.numbers={front:[...drawSelF],back:[...drawSelB]}}}
    else DB.draws.unshift({id:uid(),gameCode:drawGame,period:drawPeriod.trim(),numbers:{front:[...drawSelF],back:[...drawSelB]},createdAt:now()});
    persist();resetDrawForm();
  }
  function editDraw(id){
    const d=DB.draws.find(x=>x.id===id);if(!d)return;
    editDrawId=id;drawGame=d.gameCode;
    if(periodMode==='auto'){
      const now=new Date();
      const start=new Date(now.getFullYear(),now.getMonth()-2,1);
      const end=new Date(now.getFullYear(),now.getMonth()+1,0);
      if(periodsInRange(start,end).indexOf(d.period)<0)periodMode='manual';
    }
    setPeriodInput(d.period);
    drawSelF=[...d.numbers.front];drawSelB=[...(d.numbers.back||[])];
    document.getElementById('drawGame').value=drawGame;
    renderDraws();
  }
  function delDraw(id){if(!confirm('删除这条开奖数据？'))return;DB.draws=DB.draws.filter(d=>d.id!==id);persist();renderDraws()}
  window.drawGameChange=drawGameChange;window.selDrawFront=selDrawFront;window.selDrawBack=selDrawBack;window.onDrawPeriodInput=onDrawPeriodInput;window.pickDrawPeriod=pickDrawPeriod;window.setPeriodMode=setPeriodMode;window.onDrawMonthChange=onDrawMonthChange;window.resetDrawForm=resetDrawForm;window.saveDraw=saveDraw;window.editDraw=editDraw;window.delDraw=delDraw;

  /* ---------- V0.5 联网抓取设计（原型只展示说明，正式版由后端实现） ---------- */
  function fetchHint(text,cls){
    const h=document.getElementById('fetchHint');
    if(h){h.className='draw-hint '+(cls||'');h.textContent=text}
  }
  function protoFetchCurrent(){
    const p=drawPeriod.trim();
    if(!p){fetchHint('请先选择或输入期号，再点击「获取本期开奖结果」。','');openModal('提示','<p>请先选择或输入期号。</p>');return}
    const g=GAMES[drawGame],src=(drawGame==='ssq'||drawGame==='fc3d')?'中国福彩网':'中国体彩网';
    fetchHint(`正式版将向${src}请求 ${g.name} 第 ${p} 期的正式开奖号码，校验后写入本机 Oracle 并自动回填下方号码球。`,'loaded');
    openModal('正式版 · 获取本期开奖结果',`<p>彩种：<b>${g.name}</b>　期号：<b>${esc(p)}</b></p><p>正式版由本机 Node 后端请求 <b>${src}</b> 的官网前端 JSON 接口，读取该期正式开奖号码，按彩种规则校验数量与范围后写入 T_DRAW（记录来源、官方开奖日期、抓取时间），并自动回填下方号码球为选中态。</p><p>体彩接口不支持按期号过滤，按期抓取会在官方最近 100 期中定位；若官方未发布该期，会明确提示「未查到」。</p><p>官网内部接口非开放 API，仅限个人本机、用户手动触发的低频查询，不做后台定时抓取。结果仅供参考，以官方公布为准。</p>`);
  }
  function protoFetchRecent(){
    const n=document.getElementById('fetchCount')?document.getElementById('fetchCount').value:'10';
    const g=GAMES[drawGame];
    fetchHint(`正式版将同步 ${g.name} 最近 ${n} 期的官方开奖结果（用户手动触发，单次上限 100 期）。`,'loaded');
    openModal('正式版 · 批量同步',`<p>将抓取 <b>${g.name}</b> 最近 <b>${n}</b> 期的官方开奖结果，逐期校验后写入 T_DRAW，返回官方真实期号列表（不再依赖推算期号）。</p><p>请求串行、最小间隔 300ms，单次上限 100 期；失败自动重试一次并记入抓取日志 T_FETCH_LOG。</p>`);
  }
  function protoCheckSources(){
    fetchHint('正式版会分别向福彩/体彩官网各请求 1 期，检测数据源连通性并显示结果。','loaded');
    openModal('正式版 · 数据源检测','<p>分别对中国福彩网（双色球/福彩3D）与中国体彩网（大乐透/排列三）做一次轻量请求，返回「可用/不可用」与官方最新期号样例。</p><p>检测结果与每次抓取动作都会写入 T_FETCH_LOG，可在「设置与备份」页查看。</p>');
  }
  window.protoFetchCurrent=protoFetchCurrent;window.protoFetchRecent=protoFetchRecent;window.protoCheckSources=protoCheckSources;

  /* ---------- V0.6 基本走势图（原型基于本地 draws 计算，不联网） ---------- */
  const SINA_LOTTO={ssq:'ssq',fc3d:'3d',dlt:'dlt',pl3:'p3'};
  function pad2(n){return String(n).padStart(2,'0')}
  function trendCell(c,cls,sep){
    const k=cls==='digit'?'digit':cls;
    return `<td class="${c.cont?'tb-cont ':''}${sep?'sep':''}">${c.hit?`<span class="tb-ball ${k}">${pad2(c.n)}</span>`:`<span class="tb-omit">${c.omit}</span>`}</td>`;
  }
  /* 期号正反排序：正序（旧→新）时连号改为「与上方相邻（更新）一期同号」 */
  function trendRows(t,sort){
    const rows=t.rows.slice();
    if(sort!=='asc')return rows;
    const rev=rows.reverse();
    return rev.map((r,j)=>{
      const newer=rev[j-1],fh=new Set(newer?newer.front:[]),bh=new Set(newer?newer.back:[]);
      return Object.assign({},r,{
        fCells:r.fCells.map(c=>Object.assign({},c,{cont:c.hit&&fh.has(c.n)})),
        bCells:r.bCells.map(c=>Object.assign({},c,{cont:c.hit&&bh.has(c.n)}))
      });
    });
  }
  /* 按当前走势图数据，取出现次数（历史概率）最高的一组数字 */
  function trendPredict(){
    const gs=document.getElementById('trendGame'),ls=document.getElementById('trendLimit');
    const game=gs.value||'ssq',limit=Number(ls.value)||30;
    const t=buildTrend({gameCode:game,draws:DB.draws,limit});
    if(!t.rows.length){trendHint('该彩种暂无开奖数据，请先同步后再随机生成。');return}
    const g=GAMES[game];
    const rank=(arr,need)=>{
      const sorted=arr.slice().sort((a,b)=>b.appear-a.appear||a.n-b.n).filter(x=>x.appear>0);
      const cut=sorted[need-1]?sorted[need-1].appear:0;
      const top=sorted.slice(0,need),tie=sorted.slice(need).filter(x=>cut>0&&x.appear===cut);
      return {cand:top.concat(tie).map(x=>x.n),top:top.map(x=>x.n),ambiguous:tie.length>0,cut:cut};
    };
    const f=rank(t.statF,g.front.n),b=g.back?rank(t.statB,g.back.n):{cand:[],top:[],ambiguous:false,cut:0};
    trendPick={game:game,front:f.cand,back:b.cand,pickedF:f.ambiguous?[]:f.top.slice(),pickedB:b.ambiguous?[]:b.top.slice(),ambiguousF:f.ambiguous,ambiguousB:b.ambiguous,cutF:f.cut,cutB:b.cut};
    trendHint(`已按近 ${t.total} 期出现次数生成候选：${g.front.label} ${f.cand.length} 个`+(f.ambiguous?'（同频次并列，闪烁待选）':'')+(g.back?`、${g.back.label} ${b.cand.length} 个`+(b.ambiguous?'（并列待选）':''):'')+'。在最近一期下方新增的候选行点选到规则数量，再点「保存至历次录入」。','loaded');
    renderTrend();
  }
  function togglePredict(area,n){
    if(!trendPick)return;
    const g=GAMES[document.getElementById('trendGame').value];
    const arr=area==='f'?trendPick.pickedF:trendPick.pickedB;
    const need=area==='f'?g.front.n:(g.back?g.back.n:0);
    const i=arr.indexOf(n);
    if(i>=0)arr.splice(i,1);
    else if(arr.length<need)arr.push(n);
    else{openModal('超出数量',`<p>最多选 ${need} 个，请先取消一个再选。</p>`);return}
    arr.sort((a,b)=>a-b);renderTrend();
  }
  function predictOk(){
    if(!trendPick)return false;
    const g=GAMES[document.getElementById('trendGame').value];
    return trendPick.pickedF.length===g.front.n&&(!g.back||trendPick.pickedB.length===g.back.n);
  }
  function savePredict(){
    if(!trendPick)return;
    if(!predictOk()){openModal('提示','<p>请先把候选号码点选到该彩种规则要求的前区/后区数量，再保存。</p>');return}
    const game=document.getElementById('trendGame').value,per=autoPeriod();
    const t={id:uid(),gameCode:game,period:per,numbers:{front:trendPick.pickedF.slice(),back:trendPick.pickedB.slice()},amount:'2',inputType:'走势推荐',barcodeRaw:'',scanDecode:'',createdAt:now(),note:''};
    DB.tickets.unshift(t);persist();trendPick=null;
    trendHint('已保存到「历次录入」，期号记为 '+per+'（日期标识，非真实期号），可用查询窗口与任意一期比对。','loaded');
    renderTrend();
    openModal('已保存',`<p>该组号码已保存至「历次录入」，期号 ${esc(per)} 为日期标识而非真实期号。</p>`);
  }
  function cancelPredict(){trendPick=null;renderTrend()}
  /* 鼠标移动时横纵行列同时高亮，清晰指示当前单元格 */
  function trendLeave(){
    document.querySelectorAll('table.trend td.hi-row,table.trend td.hi-col,table.trend td.hi-cell').forEach(x=>x.classList.remove('hi-row','hi-col','hi-cell'));
  }
  function trendHover(e){
    const td=e.target.closest?e.target.closest('td'):null;if(!td)return;
    const table=td.closest('table.trend');if(!table||table.classList.contains('stat-tbl'))return;
    const tbody=table.tBodies[0];if(!tbody||!tbody.contains(td))return;
    trendLeave();
    const col=td.cellIndex;
    Array.prototype.forEach.call(td.parentElement.querySelectorAll('td'),x=>x.classList.add('hi-row'));
    Array.prototype.forEach.call(tbody.querySelectorAll('tr'),r=>{const c=r.cells[col];if(c)c.classList.add('hi-col')});
    td.classList.add('hi-cell');
  }
  function predictRowHtml(t,g){
    const p=trendPick;if(!p)return '';
    const appear=(area,n)=>{const a=area==='f'?t.statF:t.statB,x=a.find(s=>s.n===n);return x?x.appear:0};
    const ball=(n,area,cls,sel,amb)=>`<span class="tb-ball predict-ball ${cls} ${sel?'on':''} ${amb?'flash':''}" title="出现 ${appear(area,n)} 次，点击选择/取消" onclick="togglePredict('${area}',${n})">${pad2(n)}</span>`;
    let h='<tr class="predict-row"><td class="period predict-label">随机生成<span class="predict-tag">候选</span></td>';
    h+='<td class="nums predict-act"><div class="predict-count">已选 '+p.pickedF.length+'/'+g.front.n+(g.back?' + '+p.pickedB.length+'/'+g.back.n:'')+'</div>';
    h+='<div class="predict-btns"><button class="btn btn-p btn-sm" '+(predictOk()?'':'disabled')+' onclick="savePredict()">保存至历次录入</button> <button class="btn btn-sm" onclick="cancelPredict()">取消</button></div></td>';
    h+=t.colsF.map(n=>`<td>${p.front.indexOf(n)>=0?ball(n,'f',g.front.cls,p.pickedF.indexOf(n)>=0,p.ambiguousF):'<span class="tb-omit">·</span>'}</td>`).join('');
    h+=t.colsB.map((n,i)=>`<td class="${i===0?'sep':''}">${p.back.indexOf(n)>=0?ball(n,'b',g.back.cls,p.pickedB.indexOf(n)>=0,p.ambiguousB):'<span class="tb-omit">·</span>'}</td>`).join('');
    const odd=p.pickedF.filter(x=>x%2===1).length;
    h+='<td>'+(p.pickedF.length?p.pickedF.reduce((a,b)=>a+b,0):'—')+'</td><td>'+(p.pickedF.length?odd+':'+(p.pickedF.length-odd):'—')+'</td></tr>';
    return h;
  }
  function renderTrend(){
    const gs=document.getElementById('trendGame'),ls=document.getElementById('trendLimit'),ss=document.getElementById('trendSort');
    if(!gs.options.length)gs.innerHTML=Object.keys(GAMES).map(k=>`<option value="${k}">${GAMES[k].name}</option>`).join('');
    const game=gs.value||'ssq',limit=Number(ls.value)||30,sort=ss?ss.value:'desc';
    if(trendPick&&trendPick.game!==game)trendPick=null;
    const g=GAMES[game];
    const t=buildTrend({gameCode:game,draws:DB.draws,limit});
    document.getElementById('trendTitle').textContent=g.name+' · 基本走势';
    document.getElementById('trendSub').textContent=`近 ${t.total} 期 · ${g.front.label} ${g.front.min}–${g.front.max}${g.back?' / '+g.back.label+' '+g.back.min+'–'+g.back.max:''}`;
    let h='<thead><tr><th rowspan="2">期号</th><th rowspan="2">开奖号码</th>';
    h+=`<th class="area-f" colspan="${t.colsF.length}">${g.front.label}分布（${g.front.min}–${g.front.max}）</th>`;
    if(t.colsB.length)h+=`<th class="area-b" colspan="${t.colsB.length}">${g.back.label}分布（${g.back.min}–${g.back.max}）</th>`;
    h+='<th colspan="2">形态</th></tr><tr>';
    h+=t.colsF.map(n=>`<th>${pad2(n)}</th>`).join('');
    h+=t.colsB.map(n=>`<th>${pad2(n)}</th>`).join('');
    h+='<th>和值</th><th>奇:偶</th></tr></thead><tbody>';
    if(!t.rows.length)h+='<tr><td colspan="'+(4+t.colsF.length+t.colsB.length)+'" class="meta">该彩种暂无开奖数据。正式版可在上方「同步官方最近 N 期」或「从新浪补齐」后查看走势。</td></tr>';
    const rows=trendRows(t,sort),at=sort==='asc'?rows.length:1;
    for(let i=0;i<rows.length;i++){
      if(i===at&&trendPick)h+=predictRowHtml(t,g);
      const r=rows[i];
      h+=`<tr><td class="period">${esc(r.period)}</td><td class="nums">${fmtNums(r.front)}${r.back.length?' / '+fmtNums(r.back):''}</td>`;
      h+=r.fCells.map(c=>trendCell(c,g.front.cls,false)).join('');
      h+=r.bCells.map((c,i2)=>trendCell(c,g.back.cls,i2===0)).join('');
      h+=`<td>${r.sum}</td><td>${r.odd}:${r.front.length-r.odd}</td></tr>`;
    }
    if(at>=rows.length&&trendPick)h+=predictRowHtml(t,g);
    h+='</tbody>';
    document.getElementById('trendTable').innerHTML=h;
    // 统计表
    const rowsDef=[['出现次数','appear'],['平均遗漏','avgOmit'],['最大遗漏','maxOmit'],['当前遗漏','curOmit']];
    let s='<thead><tr><th>统计项</th>'+t.colsF.map(n=>`<th>${pad2(n)}</th>`).join('')+t.colsB.map(n=>`<th>${pad2(n)}</th>`).join('')+'</tr></thead><tbody>';
    for(const [lb,k] of rowsDef){
      s+='<tr><td class="stat-lb">'+lb+'</td>'+t.statF.map(x=>`<td>${x[k]}</td>`).join('')+t.statB.map(x=>`<td>${x[k]}</td>`).join('')+'</tr>';
    }
    document.getElementById('trendStat').innerHTML=s+'</tbody>';
  }
  window.trendPredict=trendPredict;window.togglePredict=togglePredict;window.savePredict=savePredict;window.cancelPredict=cancelPredict;window.trendHover=trendHover;window.trendLeave=trendLeave;
  function trendHint(text,cls){const h=document.getElementById('trendHint');if(h){h.className='draw-hint '+(cls||'');h.textContent=text}}
  function protoTrendSync(){
    trendHint(`正式版将从中国福彩网 / 中国体彩网同步 ${GAMES[document.getElementById('trendGame').value].name} 最近 ${document.getElementById('trendLimit').value} 期官方开奖结果，写入本机 Oracle 后走势图自动刷新。`,'loaded');
    openModal('正式版 · 同步官方最近 N 期','<p>由本机 Node 后端请求官网前端 JSON 接口，逐期校验号码后写入 T_DRAW（记录来源、官方开奖日期、抓取时间），走势图基于本机数据重新计算。</p><p>用户手动触发，单次上限 100 期；官网内部接口非开放 API，仅限个人本机低频查询。</p>');
  }
  function protoTrendSina(){
    trendHint('正式版将解析新浪彩票「基本走势图」页面内嵌的近 100 期开奖数据，只新增本地缺失的期号，标注来源 SINA(转载)，官方源结果始终优先。','loaded');
    openModal('正式版 · 新浪走势页补齐','<p>参考页面：<span class="mono">lotto.sina.cn/viewlt/trend?lottoType=ssq&actionType=chzs&type=50</span></p><p>四彩种映射（实测）：双色球 ssq、福彩3D 3d、大乐透 dlt、排列三 p3。页面含一段 SEO 文本，内嵌近 100 期开奖号码，解析后按彩种规则校验，只补齐本地缺失期号。</p><p>这是<b>第三方转载页面，非官方数据源</b>，仅供观察历史走势；官方结果以中国福彩网 / 中国体彩网为准。</p>');
  }
  function protoTrendOpen(){
    const game=document.getElementById('trendGame').value;
    const u='https://lotto.sina.cn/viewlt/trend?lottoType='+SINA_LOTTO[game]+'&actionType=chzs&type=50';
    trendHint('已在新窗口打开第三方新浪走势图页面（'+GAMES[game].name+'），仅作对照，本工具不依赖该页面展示数据。','loaded');
    window.open(u,'_blank','noopener');
  }
  window.renderTrend=renderTrend;window.protoTrendSync=protoTrendSync;window.protoTrendSina=protoTrendSina;window.protoTrendOpen=protoTrendOpen;

  /* ---------- V0.6 我的幸运号码 ---------- */
  function ruleDraft(){if(!luckyRulesDraft)luckyRulesDraft=clone(DB.luckyRules||DEFAULT_RULES);return luckyRulesDraft}
  function renderLuckyRules(){
    const box=document.getElementById('luckyRules');if(!box)return;
    const list=ruleDraft(),f=autoFactors();
    box.innerHTML=list.map((r,i)=>{
      const isAuto=r.type==='auto';
      let valHtml;
      if(isAuto){const v={date:f.date,lunar:f.lunar,weekday:f.weekday}[r.key]??'—';valHtml=`<span class="rt">自动 ${v}</span>`}
      else if(r.key==='weather')valHtml=`<select class="inp rv" onchange="onLuckyRuleChange(${i},'value',this.value)">`+WEATHER_OPTIONS.map(o=>`<option value="${o.v}" ${String(o.v)===String(r.value)?'selected':''}>${o.label}</option>`).join('')+'</select>';
      else if(r.key==='mood')valHtml=`<select class="inp rv" onchange="onLuckyRuleChange(${i},'value',this.value)">`+MOOD_OPTIONS.map(o=>`<option value="${o.v}" ${String(o.v)===String(r.value)?'selected':''}>${o.label}</option>`).join('')+'</select>';
      else valHtml=`<input class="inp rv" value="${esc(r.value)}" placeholder="数值" oninput="onLuckyRuleChange(${i},'value',this.value)">`;
      return `<div class="rule-row ${r.enabled===false?'off':''}">
        <input type="checkbox" ${r.enabled!==false?'checked':''} onchange="onLuckyRuleChange(${i},'enabled',this.checked)" title="启用/停用">
        <span class="rn">${esc(r.name)}</span><span class="rt">${isAuto?'auto':'manual'}</span>${valHtml}
        <input class="inp rw" type="number" min="0" max="10" step="1" title="整数倍 0–10" value="${r.weight}" onchange="onLuckyRuleChange(${i},'weight',this.value)"><span class="rm">倍</span>
        <span class="rk" onclick="delLuckyRule(${i})" title="删除">×</span></div>`;
    }).join('')||'<div class="meta">暂无规则，点「+ 自定义规则」添加。</div>';
  }
  function onLuckyRuleChange(i,field,v){
    const list=ruleDraft();if(!list[i])return;
    list[i][field]=field==='enabled'?!!v:(field==='weight'?Math.max(0,Math.min(10,Math.round(Number(v)||0))):v);
    if(field==='enabled')renderLuckyRules();
  }
  function addLuckyRule(){
    ruleDraft().push({key:'custom'+Date.now().toString(36),name:'自定义规则',type:'manual',value:'1',weight:1,enabled:true});
    renderLuckyRules();
  }
  function delLuckyRule(i){ruleDraft().splice(i,1);renderLuckyRules()}
  function saveLuckyRules(){DB.luckyRules=clone(ruleDraft());luckyRulesDraft=null;persist();renderLucky();openModal('已保存','<p>随机规则已保存，下次生成即按新规则参与。</p>')}
  function resetLuckyRules(){DB.luckyRules=clone(DEFAULT_RULES);luckyRulesDraft=null;persist();renderLucky();openModal('已恢复','<p>已恢复默认规则（今天的日期 / 农历 / 星期 / 天气 / 心情 / 本次种子数）。</p>')}
  /* 点选为主：1–40 网格，可多选，批量保存 */
  function renderLuckyPick(){
    const box=document.getElementById('luckyPick');if(!box)return;
    const saved=new Set(DB.lucky.map(x=>x.val));
    box.innerHTML=Array.from({length:LUCKY_MAX-LUCKY_MIN+1},(_,i)=>{
      const n=LUCKY_MIN+i;
      const cls=(luckyPicked.includes(n)?'on ':'');
      return `<div class="ball ${cls}${saved.has(n)?'saved':''}" title="${saved.has(n)?'已入库':'点击选择'}" onclick="toggleLuckyPick(${n})">${n}</div>`;
    }).join('');
    const c=document.getElementById('luckyPickCount');if(c)c.textContent='已选 '+luckyPicked.length+' 个';
  }
  function toggleLuckyPick(n){const i=luckyPicked.indexOf(n);if(i>=0)luckyPicked.splice(i,1);else luckyPicked.push(n);renderLuckyPick()}
  function clearLuckyPick(){luckyPicked=[];renderLuckyPick()}
  function saveLuckyPick(){
    if(!luckyPicked.length){openModal('提示','<p>请先在 1–40 中点选数字，再点「保存所选」。</p>');return}
    const note=document.getElementById('luckyNote').value.trim();
    const exists=new Set(DB.lucky.map(x=>x.val));let added=0;
    for(const v of luckyPicked.slice().sort((a,b)=>a-b)){if(exists.has(v))continue;DB.lucky.push({id:uid(),val:v,note,createdAt:now()});exists.add(v);added++}
    DB.lucky.sort((a,b)=>a.val-b.val);luckyPicked=[];persist();renderLucky();
    openModal('已保存',`<p>新增 ${added} 个幸运数字${added<1?'（所选均已存在）':''}。</p>`);
  }
  function addLucky(){
    const raw=document.getElementById('luckyInput').value.trim(),note=document.getElementById('luckyNote').value.trim();
    const vals=raw.split(LUCKY_SEPARATOR).filter(Boolean).map(Number);
    if(!vals.length||vals.some(v=>!Number.isInteger(v)||v<LUCKY_MIN||v>LUCKY_MAX)){openModal('提示',`<p>请输入 ${LUCKY_MIN}–${LUCKY_MAX} 的整数，多个数字可用逗号、分号、顿号或空格分隔。</p>`);return}
    const exists=new Set(DB.lucky.map(x=>x.val));let added=0;
    for(const v of vals){if(exists.has(v))continue;DB.lucky.push({id:uid(),val:v,note,createdAt:now()});exists.add(v);added++}
    DB.lucky.sort((a,b)=>a.val-b.val);
    persist();document.getElementById('luckyInput').value='';renderLucky();
    openModal('已保存',`<p>新增 ${added} 个幸运数字${added<vals.length?`（${vals.length-added} 个已存在，跳过）`:''}。</p>`);
  }
  function delLucky(id){DB.lucky=DB.lucky.filter(x=>x.id!==id);persist();renderLucky()}
  function renderLuckyResult(){
    const box=document.getElementById('luckyResult');if(!box)return;
    if(!luckyResult){box.innerHTML='';return}
    const r=luckyResult,g=GAMES[r.gameCode];
    let h=`<div class="gen-factors"><b>本次随机因子</b>　${esc(r.factors.text)}<div class="meta">候选池（幸运数字 ∩ ${g.front.label}范围）：${r.pool.front.length?r.pool.front.join(', '):'无'}${g.back?` ｜ ${g.back.label}：${r.pool.back.length?r.pool.back.join(', '):'无'}`:''} · 随机种子 ${r.seed} · ${esc(r.note)}</div></div>`;
    h+='<div class="gen-grid">'+r.groups.map((x,i)=>`<div class="gen-card"><div class="gh"><span>第 ${x.no} 组</span><button class="btn btn-sm" onclick="saveLuckyAsTicket(${i})">存为一张票</button></div><div class="balls">${showBalls(g.front,x.front)}${g.back?showBalls(g.back,x.back):''}</div></div>`).join('')+'</div>';
    box.innerHTML=h;
  }
  function onLuckyGameChange(){luckyResult=null;renderLuckyResult()}
  function doLuckyGenerate(){
    const game=document.getElementById('luckyGame').value;
    const p=document.getElementById('luckyPeriod').value.trim();
    const count=Number(document.getElementById('luckyCountSel').value)||5;
    luckyResult=generateLucky({gameCode:game,period:p,count,luckyNumbers:DB.lucky.map(x=>x.val),rules:DB.luckyRules});
    DB.luckyGens.unshift({id:uid(),gameCode:game,period:p,count:luckyResult.groups.length,factors:luckyResult.factors.text,seed:luckyResult.seed,groups:luckyResult.groups.map(x=>({front:x.front,back:x.back})),createdAt:now()});
    persist();renderLuckyResult();renderLucky();
  }
  function saveLuckyAsTicket(i){
    const r=luckyResult;if(!r)return;
    const p=document.getElementById('luckyPeriod').value.trim();
    if(!p){openModal('提示','<p>请先填写期号，再保存为一张票。</p>');return}
    const x=r.groups[i];
    DB.tickets.unshift({id:uid(),gameCode:r.gameCode,period:p,numbers:{front:[...x.front],back:[...x.back]},amount:'2',inputType:'幸运生成',barcodeRaw:'',scanDecode:'',createdAt:now(),note:'幸运号码随机生成 第'+(i+1)+'组'});
    persist();openModal('已保存',`<p>第 ${i+1} 组号码已保存到「历次录入」。</p>`);
  }
  function renderLucky(){
    const gs=document.getElementById('luckyGame');
    if(!gs.options.length)gs.innerHTML=Object.keys(GAMES).map(k=>`<option value="${k}">${GAMES[k].name}</option>`).join('');
    renderLuckyPick();
    document.getElementById('luckyCount').textContent=DB.lucky.length+' 个数字';
    document.getElementById('luckyList').innerHTML=DB.lucky.length
      ? DB.lucky.map(x=>`<span class="lucky-chip"><b>${x.val}</b>${x.note?`<small>${esc(x.note)}</small>`:''}<span class="lk-x" onclick="delLucky('${x.id}')">×</span></span>`).join('')
      : '<span class="meta">暂无幸运数字，点选或输入后保存。</span>';
    renderLuckyRules();
    const f=autoFactors();
    document.getElementById('luckyFactorBox').innerHTML=`<b>今日自动因子</b>　${f.dateLabel}（日 ${f.date}） · ${f.lunarLabel}（${f.lunar}） · ${f.weekdayLabel}（${f.weekday}）<div class="meta">自动因子与手动规则值共同决定本次随机种子；点「保存规则」后生效。</div>`;
    const rows=DB.luckyGens.slice(0,8).map(x=>`<tr class="gen-row" title="双击查看该次生成的详细保存号码" ondblclick="viewLuckyGen('${x.id}')"><td>${gameName(x.gameCode)}</td><td>${esc(x.period||'—')}</td><td>${x.count} 组</td><td class="meta">${esc(x.factors)}</td><td class="meta">${esc(x.createdAt)}</td></tr>`).join('');
    document.getElementById('luckyGenCount').textContent=DB.luckyGens.length+' 次 · 双击行查看详细保存号码';
    document.getElementById('luckyGenTable').innerHTML='<thead><tr><th>彩种</th><th>期号</th><th>组数</th><th>规则因子</th><th>生成时间</th></tr></thead><tbody>'+(rows||'<tr><td colspan="5" class="meta">暂无生成记录</td></tr>')+'</tbody>';
  }
  function viewLuckyGen(id){
    const x=DB.luckyGens.find(g=>g.id===id);if(!x)return;
    const g=GAMES[x.gameCode]||{front:{cls:'digit',label:'前区'},back:null};
    const groups=Array.isArray(x.groups)?x.groups:[];
    const cards=groups.map((gr,i)=>`<div class="gen-card"><div class="gh"><span>第 ${i+1} 组</span><span class="meta">${esc(g.front.label)}${g.back?' + '+esc(g.back.label):''}</span></div><div class="balls">${showBalls(g.front,gr.front)}${g.back?showBalls(g.back,gr.back):''}</div></div>`).join('');
    const body=`<p>彩种：<b>${esc(gameName(x.gameCode))}</b>　期号：<b>${esc(x.period||'—')}</b>　共 <b>${x.count}</b> 组</p>`+
      `<p class="meta" style="line-height:1.7">规则因子：${esc(x.factors||'—')}<br>随机种子 ${esc(x.seed)}　生成时间 ${esc(x.createdAt)}</p>`+
      (groups.length?`<div class="gen-detail">${cards}</div>`:'<p class="meta">该次生成未保存号码明细（旧记录）。</p>');
    openModal('生成留痕 · 详细保存号码',body);
  }
  window.viewLuckyGen=viewLuckyGen;
  window.onLuckyRuleChange=onLuckyRuleChange;window.addLuckyRule=addLuckyRule;window.delLuckyRule=delLuckyRule;window.saveLuckyRules=saveLuckyRules;window.resetLuckyRules=resetLuckyRules;
  window.addLucky=addLucky;window.delLucky=delLucky;window.doLuckyGenerate=doLuckyGenerate;window.saveLuckyAsTicket=saveLuckyAsTicket;window.onLuckyGameChange=onLuckyGameChange;
  window.toggleLuckyPick=toggleLuckyPick;window.clearLuckyPick=clearLuckyPick;window.saveLuckyPick=saveLuckyPick;

  /* ---------- 历次录入 ---------- */
  function renderTickets(){
    const fg=document.getElementById('filterGame'),fp=document.getElementById('filterPeriod');
    if(fg&&!fg.options.length){fg.innerHTML='<option value="">全部彩种</option>'+Object.keys(GAMES).map(k=>`<option value="${k}">${GAMES[k].name}</option>`).join('')}
    const gf=fg?fg.value:'',pf=fp?fp.value.trim():'';
    const list=DB.tickets.filter(t=>(!gf||t.gameCode===gf)&&(!pf||t.period.indexOf(pf)>=0));
    const rows=list.map(t=>{
      const g=GAMES[t.gameCode];
      const qs=DB.queries.filter(q=>q.ticketId===t.id),last=qs[0];
      const myBalls='<div class="balls tight">'+showBalls(g.front,t.numbers.front)+(g.back?showBalls(g.back,t.numbers.back):'')+'</div>';
      let detail='';
      if(expandedTicketId===t.id&&last){
        const m=match(t,{numbers:last.drawNumbers});
        const mine='<div class="balls tight">'+showBalls(g.front,t.numbers.front,m.hitF)+(g.back?showBalls(g.back,t.numbers.back,m.hitB):'')+'</div>';
        const draw='<div class="balls tight">'+showBalls(g.front,last.drawNumbers.front,m.hitF)+(g.back?showBalls(g.back,last.drawNumbers.back,m.hitB):'')+'</div>';
        detail=`<tr class="detail-row"><td colspan="8"><div class="ticket-detail">
          <div class="td-block flex1"><div class="td-title">我的号码 <span class="td-tip">实心 = 中选 · 半透明 = 未中</span></div>${mine}</div>
          <div class="td-block flex1"><div class="td-title">当期开奖号</div>${draw}</div>
          <div class="td-block td-result"><div class="td-title">本次结果</div><div class="td-level">${esc(last.level)}</div><div class="td-prize">${prizeText(last.prize)}</div><div class="meta">${esc(last.hit)} · ${esc(last.queriedAt)}</div></div>
        </div></td></tr>`;
      }
      return `<tr><td>${gameName(t.gameCode)}</td><td>${esc(t.period)}</td><td class="nums-cell">${myBalls}</td><td>¥${esc(t.amount)}</td><td>${esc(t.inputType)}</td><td class="meta">${esc(t.createdAt)}</td><td>${last?`<span class="badge ${last.prize&&last.prize!==0?'b-win':'b-gray'}">${esc(last.level)}</span>`:'<span class="meta">未查询</span>'}</td><td><button class="btn btn-sm" onclick="requery('${t.id}')">查询</button> <button class="btn btn-sm" onclick="delTicket('${t.id}')">删除</button></td></tr>${detail}`;
    }).join('');
    document.getElementById('ticketTable').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>金额</th><th>录入方式</th><th>录入时间</th><th>最近结果</th><th>操作</th></tr></thead><tbody>${rows||'<tr><td colspan="8" class="meta">暂无录入记录</td></tr>'}</tbody>`;
  }
  /* 查询小窗口：录入的号码只是一组常用数据，可与任意历史期号比对 */
  function openQueryDialog(id){
    const t=getTicket(id);if(!t)return;
    const options=DB.draws.filter(d=>d.gameCode===t.gameCode).map(d=>d.period)
      .slice().sort((a,b)=>String(b).localeCompare(String(a),undefined,{numeric:true}));
    const period=options.indexOf(t.period)>=0?t.period:(options[0]||'');
    const g=GAMES[t.gameCode];
    const balls='<div class="balls tight">'+showBalls(g.front,t.numbers.front)+(g.back?showBalls(g.back,t.numbers.back):'')+'</div>';
    const body='<div class="qdlg"><div class="qdlg-num"><span class="meta">本组号码</span>'+balls+'</div>'+
      '<label class="fl">选择要比对的开奖期号</label>'+
      '<select class="inp" id="queryDlgPeriod">'+options.map(p=>`<option value="${esc(p)}" ${p===period?'selected':''}>${esc(p)}</option>`).join('')+'</select>'+
      '<div class="qdlg-tip">默认是录入的期号（须为已有的有效期号）。录入的号码只是一组常用数据，可与任意一期开奖结果比对，原记录不变；结果写入「查询结果」留痕。</div>'+
      (options.length?'':'<div class="alert a-warn">该彩种暂无开奖数据，请先到「开奖数据」页添加。</div>')+
      `<div class="qdlg-actions"><button class="btn btn-p" onclick="doQueryDialog('${id}')">开始比对</button> <button class="btn" onclick="closeModal()">取消</button></div></div>`;
    openModal('查询 · 选择比对期号',body);
  }
  function doQueryDialog(id){
    const t=getTicket(id);if(!t)return;
    const el=document.getElementById('queryDlgPeriod'),p=el?el.value:'';
    if(!p){openModal('暂无开奖数据','<p>该彩种暂无开奖数据，请先到「开奖数据」页添加。</p>');return}
    const d=getDraw(t.gameCode,p);
    if(!d){openModal('暂无开奖数据','<p>所选期号暂无开奖数据。</p>');return}
    const m=match(t,d);
    DB.queries.unshift({id:uid(),ticketId:t.id,gameCode:t.gameCode,period:p,drawNumbers:d.numbers,hit:m.hit,level:m.level,prize:m.prize,queriedAt:now()});
    persist();expandedTicketId=id;renderTickets();renderSession();
    openModal('比对完成',`<p>与第 <b>${esc(p)}</b> 期开奖号比对：<b>${esc(m.level)}</b> · ${prizeText(m.prize)}</p><p class="meta">${esc(m.hit)}；结果已留痕，可在「查询结果」页查看。</p>`);
  }
  function requery(id){openQueryDialog(id)}
  function delTicket(id){if(!confirm('删除这张票？相关查询结果也会一并删除'))return;DB.tickets=DB.tickets.filter(t=>t.id!==id);DB.queries=DB.queries.filter(q=>q.ticketId!==id);if(expandedTicketId===id)expandedTicketId=null;persist();renderTickets()}
  window.requery=requery;window.openQueryDialog=openQueryDialog;window.doQueryDialog=doQueryDialog;window.delTicket=delTicket;window.renderTickets=renderTickets;

  /* ---------- 查询结果 ---------- */
  function renderQueries(){
    const rows=DB.queries.map(q=>{
      const g=GAMES[q.gameCode];
      const {my,hitF,hitB}=getHit(q);
      const mine='<div class="balls tight">'+showBalls(g.front,my.front,hitF)+(g.back?showBalls(g.back,my.back,hitB):'')+'</div>';
      const draw='<div class="balls tight">'+showBalls(g.front,q.drawNumbers.front,hitF)+(g.back?showBalls(g.back,q.drawNumbers.back,hitB):'')+'</div>';
      return `<tr><td>${gameName(q.gameCode)}</td><td>${esc(q.period)}</td><td class="nums-cell qcell">${mine}</td><td class="nums-cell qcell">${draw}</td><td class="meta">${esc(q.hit)}</td><td><span class="badge ${q.prize&&q.prize!==0?'b-win':'b-gray'}">${esc(q.level)}</span></td><td>${prizeText(q.prize)}</td><td class="meta">${esc(q.queriedAt)}</td></tr>`;
    }).join('');
    document.getElementById('queryCount').textContent=DB.queries.length+' 条';
    document.getElementById('queryTable').innerHTML=`<thead><tr><th>彩种</th><th>期号</th><th>我的号码</th><th>开奖号码</th><th>命中情况</th><th>奖级</th><th>奖金</th><th>查询时间</th></tr></thead><tbody>${rows||'<tr><td colspan="8" class="meta">暂无查询记录</td></tr>'}</tbody>`;
  }

  /* ---------- 统计 ---------- */
  function bars(el,data){
    const max=Math.max(1,...data.map(d=>d.v));
    document.getElementById(el).innerHTML=data.map(d=>`<div class="bar-row"><span class="bl">${esc(d.k)}</span><div class="bar-track"><div class="bar-fill" style="width:${(d.v/max*100).toFixed(1)}%"></div></div><span class="bar-val">${d.v}</span></div>`).join('')||'<div class="meta">暂无数据</div>';
  }
  function renderStats(){
    const wins=DB.queries.filter(q=>q.prize&&q.prize!==0).length;
    const amount=DB.tickets.reduce((s,t)=>s+(parseFloat(t.amount)||0),0);
    const cash=DB.queries.reduce((s,q)=>s+(typeof q.prize==='number'?q.prize:0),0);
    const cards=[{c:'c1',lb:'累计录入',num:DB.tickets.length,sub:'张票',ic:'i-db'},{c:'c2',lb:'累计投入',num:'¥'+amount,sub:'元',ic:'i-in'},{c:'c3',lb:'中奖次数',num:wins,sub:'次',ic:'i-check'},{c:'c4',lb:'固定奖金',num:'¥'+cash,sub:'元（不含浮动）',ic:'i-chart'}];
    document.getElementById('statCards').innerHTML=cards.map(k=>`<div class="stat ${k.c}"><div class="lb">${k.lb}</div><div class="num">${k.num}</div><div class="sub">${k.sub}</div><div class="ic"><svg class="ic20"><use href="#${k.ic}"/></svg></div></div>`).join('');
    const byGame={};DB.tickets.forEach(t=>{byGame[t.gameCode]=(byGame[t.gameCode]||0)+1});
    const prizeBy={};DB.queries.forEach(q=>{if(typeof q.prize==='number')prizeBy[q.gameCode]=(prizeBy[q.gameCode]||0)+q.prize});
    bars('gameBars',Object.keys(byGame).map(k=>({k:gameName(k),v:byGame[k]})));
    bars('prizeBars',Object.keys(prizeBy).map(k=>({k:gameName(k),v:prizeBy[k]})));
  }

  /* ---------- 设置 ---------- */
  function exportData(){
    const blob=new Blob([JSON.stringify(DB,null,2)],{type:'application/json'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='lotto-backup-'+now().slice(0,10)+'.json';a.click();URL.revokeObjectURL(a.href);
  }
  function importData(el){
    const f=el.files[0];if(!f)return;
    const r=new FileReader();
    r.onload=()=>{try{const d=JSON.parse(r.result);if(!d.tickets||!d.draws||!d.queries)throw 0;DB=d;if(!DB.scans)DB.scans=[];if(!DB.lucky)DB.lucky=[];if(!DB.luckyRules)DB.luckyRules=clone(DEFAULT_RULES);if(!DB.luckyGens)DB.luckyGens=[];luckyRulesDraft=null;luckyResult=null;luckyPicked=[];persist();alert('导入成功');render()}catch(e){alert('文件格式不正确')}};
    r.readAsText(f);el.value='';
  }
  function resetData(){if(!confirm('恢复示例数据会清空当前所有记录，确定？'))return;DB=clone(window.SEED);DB.scans=[];if(!DB.lucky)DB.lucky=[];DB.luckyRules=clone(DEFAULT_RULES);DB.luckyGens=[];luckyRulesDraft=null;luckyResult=null;luckyPicked=[];persist();render()}
  window.exportData=exportData;window.importData=importData;window.resetData=resetData;

  /* ---------- V0.7 界面风格切换 ---------- */
  function readTheme(){try{return JSON.parse(localStorage.getItem(THEME_KEY)||'null')}catch(e){return null}}
  function themeIdFromUrl(){const u=new URLSearchParams(location.search).get('theme');return u&&THEME_PRESETS.some(t=>t.id===u)?u:null}
  function writeTheme(v){try{localStorage.setItem(THEME_KEY,JSON.stringify(v))}catch(e){}}
  function setThemeVars(t){const v=cssVars(t);for(const k in v)document.documentElement.style.setProperty(k,v[k]);document.documentElement.setAttribute('data-theme',t.id)}
  function clearThemeVars(){const v=cssVars(findPreset('festive'));for(const k in v)document.documentElement.style.removeProperty(k);document.documentElement.removeAttribute('data-theme')}
  function themeColors(){return {primary:document.getElementById('thPrimary').value,bg:document.getElementById('thBg').value,card:document.getElementById('thCard').value}}
  function renderTheme(){
    const grid=document.getElementById('themeGrid');if(!grid)return;
    const s=readTheme(),active=themeIdFromUrl()||(s&&s.custom?'custom':(s&&s.preset||'festive'));
    grid.innerHTML=THEME_PRESETS.map(t=>`<div class="theme-card ${active===t.id?'on':''}" onclick="pickTheme('${t.id}')"><div class="theme-sw"><i style="background:${t.bg}"></i><i style="background:${t.card}"></i><i class="p" style="background:${t.primary}"></i></div><div class="theme-name">${t.name}${active===t.id?'<em>使用中</em>':''}</div><div class="theme-desc">${t.desc}</div></div>`).join('');
    const cur=document.getElementById('themeCurrent');if(cur)cur.textContent='当前：'+(active==='custom'?'自定义配色':findPreset(active).name);
    const pv=document.getElementById('thPreview');
    if(pv){const c=s&&s.custom?s.custom:{primary:'#D83B5B',bg:'#FFF6F8',card:'#FFFFFF'};pv.innerHTML=`<span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${c.primary}"></span><span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${c.bg};border:1px solid var(--border)"></span>主色 · 背景 · 卡片`}
  }
  function pickTheme(id){setThemeVars(findPreset(id));writeTheme({preset:id});renderTheme()}
  function previewCustomTheme(){
    const c=themeColors();setThemeVars(customTheme(c));
    const pv=document.getElementById('thPreview');
    if(pv)pv.innerHTML=`<span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${c.primary}"></span><span style="display:inline-block;width:12px;height:12px;border-radius:2px;background:${c.bg};border:1px solid var(--border)"></span>预览中 · 未保存`;
  }
  function applyCustomTheme(){const c=themeColors();setThemeVars(customTheme(c));writeTheme({custom:c});renderTheme();openModal('已应用','<p>自定义配色已应用并保存在浏览器本地。</p>')}
  function resetTheme(){clearThemeVars();try{localStorage.removeItem(THEME_KEY)}catch(e){}renderTheme();openModal('已恢复','<p>界面风格已恢复默认（喜庆浅粉）。</p>')}
  function initTheme(){
    const u=themeIdFromUrl();if(u){setThemeVars(findPreset(u));writeTheme({preset:u});return}
    const s=readTheme();if(s&&s.custom)setThemeVars(customTheme(s.custom));else if(s&&s.preset&&s.preset!=='festive')setThemeVars(findPreset(s.preset))
  }
  window.pickTheme=pickTheme;window.previewCustomTheme=previewCustomTheme;window.applyCustomTheme=applyCustomTheme;window.resetTheme=resetTheme;

  function render(){
    if(page==='dashboard')renderDashboard();
    else if(page==='scan')renderScan();
    else if(page==='entry')renderEntry();
    else if(page==='draws')renderDraws();
    else if(page==='trend')renderTrend();
    else if(page==='lucky')renderLucky();
    else if(page==='tickets')renderTickets();
    else if(page==='queries')renderQueries();
    else if(page==='stats')renderStats();
    renderTheme();
  }

  // 支持 #trend / #lucky / #system 或 ?page=trend 直达页，方便分享与核对设计稿
  const initPage=(location.hash||'').replace(/^#/,'')||new URLSearchParams(location.search).get('page')||'dashboard';
  initTheme();
  go(document.getElementById('page-'+initPage)?initPage:'dashboard');
})();
