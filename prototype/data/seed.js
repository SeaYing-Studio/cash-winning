/* 示例数据：预置几张票、开奖结果、查询结果与扫码记录，便于打开即有内容可看 */
window.SEED = {
  tickets: [
    {id:'t1',gameCode:'ssq',period:'2024150',numbers:{front:[1,5,12,18,23,30],back:[9]},amount:2,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:'2026-12-18 20:15',note:''},
    {id:'t2',gameCode:'ssq',period:'2024150',numbers:{front:[2,7,11,19,25,33],back:[3]},amount:2,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:'2026-12-18 20:18',note:''},
    {id:'t3',gameCode:'dlt',period:'24150',numbers:{front:[2,9,15,23,31],back:[4,10]},amount:2,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:'2026-12-19 09:30',note:''},
    {id:'t4',gameCode:'ssq',period:'2024149',numbers:{front:[3,8,14,20,27,32],back:[11]},amount:2,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:'2026-12-16 19:05',note:''},
    {id:'t5',gameCode:'fc3d',period:'2024345',numbers:{front:[4,7,2],back:[]},amount:2,inputType:'手动',barcodeRaw:'',scanDecode:'',createdAt:'2026-12-20 18:40',note:''}
  ],
  draws: [
    {id:'d1',gameCode:'ssq',period:'2024150',numbers:{front:[1,5,12,18,23,30],back:[9]},createdAt:'2026-12-19 21:30'},
    {id:'d2',gameCode:'ssq',period:'2024149',numbers:{front:[3,8,14,20,27,16],back:[11]},createdAt:'2026-12-17 21:30'},
    {id:'d3',gameCode:'dlt',period:'24150',numbers:{front:[2,9,15,23,31],back:[4,10]},createdAt:'2026-12-20 21:30'},
    {id:'d4',gameCode:'fc3d',period:'2024345',numbers:{front:[4,7,2],back:[]},createdAt:'2026-12-21 21:20'}
  ],
  queries: [
    {id:'q1',ticketId:'t1',gameCode:'ssq',period:'2024150',drawNumbers:{front:[1,5,12,18,23,30],back:[9]},hit:'红球 6/6 · 蓝球 1/1',level:'一等奖',prize:'浮动',queriedAt:'2026-12-19 22:00'},
    {id:'q2',ticketId:'t2',gameCode:'ssq',period:'2024150',drawNumbers:{front:[1,5,12,18,23,30],back:[9]},hit:'红球 0/6 · 蓝球 0/1',level:'未中奖',prize:0,queriedAt:'2026-12-19 22:01'},
    {id:'q3',ticketId:'t3',gameCode:'dlt',period:'24150',drawNumbers:{front:[2,9,15,23,31],back:[4,10]},hit:'前区 5/5 · 后区 2/2',level:'一等奖',prize:'浮动',queriedAt:'2026-12-20 22:10'},
    {id:'q4',ticketId:'t4',gameCode:'ssq',period:'2024149',drawNumbers:{front:[3,8,14,20,27,16],back:[11]},hit:'红球 5/6 · 蓝球 1/1',level:'三等奖',prize:3000,queriedAt:'2026-12-17 22:05'},
    {id:'q5',ticketId:'t5',gameCode:'fc3d',period:'2024345',drawNumbers:{front:[4,7,2],back:[]},hit:'位置全对',level:'直选',prize:1040,queriedAt:'2026-12-21 21:25'}
  ],
  scans: [],
  lucky: [
    {id:'l1',val:7,note:'示例',createdAt:'2026-12-22 09:10'},
    {id:'l2',val:23,note:'',createdAt:'2026-12-22 09:11'}
  ]
};

/* 扫码演示码串（用于点击体验解码，非真实票数据） */
window.DEMO_CODES = [
  {label:'体彩序列号(40位)',code:'1234567890123456789012345678901234567890'},
  {label:'福彩特征码',code:'FC2024150001234567890123'},
  {label:'即开票物流码',code:'0690123456789012'},
  {label:'Code128示例',code:'A1B2C3D4E5'},
  {label:'未知码串',code:'abc-xyz-123'}
];

/* 基本走势图演示数据：额外补 20 期双色球历史开奖（确定性生成，仅原型演示，非真实开奖结果） */
(function(){
  let p=2024148;
  for(let i=0;i<20;i++){
    const f=[];
    while(f.length<6){const n=1+((i*7+f.length*11+i*f.length*3)%33);if(!f.includes(n))f.push(n)}
    f.sort((a,b)=>a-b);
    window.SEED.draws.push({id:'sd'+(20-i),gameCode:'ssq',period:String(p--),numbers:{front:f,back:[1+((i*5+3)%16)]},createdAt:'2026-12-01 21:30'});
  }
})();
