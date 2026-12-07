/* FluidGallery clickable mockup. Simulates the app only: made-up people, places and photos. */
'use strict';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let SEED=20261207;const rnd=()=>{SEED=(SEED*16807)%2147483647;return(SEED-1)/2147483646};
const pick=a=>a[Math.floor(rnd()*a.length)], ri=(a,b)=>a+Math.floor(rnd()*(b-a+1));
const fmtN=n=>n.toLocaleString('en-US');
const fmtB=b=>b>=1e9?(b/1e9).toFixed(1)+' GB':b>=1e6?(b/1e6).toFixed(1)+' MB':Math.round(b/1e3)+' KB';
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONL=['January','February','March','April','May','June','July','August','September','October','November','December'];
const DOW=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const dayNum=d=>Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/864e5);
const fromDay=n=>{const u=new Date(n*864e5);return new Date(u.getUTCFullYear(),u.getUTCMonth(),u.getUTCDate())};
const fdate=d=>`${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
const ftime=d=>d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
const fdur=s=>{s=Math.round(s);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};

/* ---------- icons (hand-drawn, 24px grid) ---------- */
const P={
 photos:'<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
 album:'<rect x="3" y="6" width="18" height="15" rx="3"/><path d="M6 3h12"/>',
 people:'<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.4 0 4 1.5 4.6 4"/>',
 tag:'<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9Z"/><circle cx="8" cy="8" r="1.5"/>',
 pin:'<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z"/><circle cx="12" cy="9" r="2.5"/>',
 similar:'<rect x="3" y="7" width="12" height="12" rx="2"/><path d="M8 4h10a2 2 0 0 1 2 2v10"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
 eyeoff:'<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-3 4M6.6 6.6C4.4 8 2.8 10.2 2 12c1 2.5 5 7 10 7a9.8 9.8 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
 eye:'<path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12Z"/><circle cx="12" cy="12" r="3"/>',
 trash:'<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
 cloud:'<path d="M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 18Z"/>',
 cloudok:'<path d="M7 18a4.5 4.5 0 0 1-.5-9 6 6 0 0 1 11.5 1.5A3.8 3.8 0 0 1 17.5 18Z"/><path d="m9.5 13 2 2 3.5-4"/>',
 devices:'<rect x="2" y="4" width="14" height="10" rx="2"/><path d="M6 18h6"/><rect x="17" y="8" width="5" height="12" rx="1.5"/>',
 convert:'<path d="M4 8h13l-3-3M20 16H7l3 3"/>',
 shield:'<path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.6-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
 lock:'<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
 share:'<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
 heart:'<path d="M12 20s-7.5-4.6-9.2-9.3C1.6 7.3 4 4 7.3 4c2 0 3.6 1.1 4.7 2.7C13.1 5.1 14.7 4 16.7 4 20 4 22.4 7.3 21.2 10.7 19.5 15.4 12 20 12 20Z"/>',
 edit:'<path d="M4 20h4L19 9l-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',
 x:'<path d="M6 6l12 12M18 6 6 18"/>',
 left:'<path d="m15 6-6 6 6 6"/>',right:'<path d="m9 6 6 6-6 6"/>',
 play:'<path d="M7 5v14l12-7Z" fill="currentColor"/>',pause:'<path d="M7 5h3v14H7zM14 5h3v14h-3z" fill="currentColor"/>',
 menu:'<path d="M4 7h16M4 12h16M4 17h16"/>',plus:'<path d="M12 5v14M5 12h14"/>',
 check:'<path d="m5 12 5 5 9-10"/>',more:'<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
 camera:'<path d="M3 8a2 2 0 0 1 2-2h2l2-2h6l2 2h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><circle cx="12" cy="13" r="3.5"/>',
 film:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
 scissors:'<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.1 8.1 20 20M8.1 15.9 20 4"/>',
 crop:'<path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"/>',
 sliders:'<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
 wand:'<path d="m15 4 1 2 2 1-2 1-1 2-1-2-2-1 2-1ZM4 20 14 10"/><path d="M19 13l.5 1 1 .5-1 .5-.5 1-.5-1-1-.5 1-.5Z"/>',
 text:'<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',layers:'<path d="m12 3 9 5-9 5-9-5Z"/><path d="m3 13 9 5 9-5"/>',
 brush:'<path d="M18 3 9 12l3 3 9-9a2.1 2.1 0 0 0-3-3Z"/><path d="M9 12c-3 0-5 2-5 5 0 1.5-1 3-2 3 4 1 9 0 10-5"/>',
 sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8Z"/>',
 eraser:'<path d="m7 21-4-4L14 6l6 6-9 9Z"/><path d="M11 21h10"/>',
 undo:'<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',redo:'<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
 download:'<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',upload:'<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>',
 qr:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 17h4v4"/>',
 wifi:'<path d="M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19.5" r="1"/>',
 plane:'<path d="M10 14 3 12l1-2 7 1 4-7h2l-2 8 5 1 1-2h1.5l-.5 4.5L20 20h-1.5l-1-2-5 1 2 4h-2l-4-5Z"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M17 6l3 3M14 9l2 2"/>',
 frame:'<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><circle cx="12" cy="12" r="3"/>',
 live:'<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5" stroke-dasharray="2 2"/><circle cx="12" cy="12" r="9.5"/>',
 zoomin:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6M11 8v6"/>',zoomout:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M8 11h6"/>',
 merge:'<path d="M6 3v4a5 5 0 0 0 5 5h2a5 5 0 0 1 5 5v4M18 3v4a5 5 0 0 1-5 5"/>',split:'<path d="M12 21v-7l-6-6V3M12 14l6-6V3M3 6l3-3 3 3M15 6l3-3 3 3"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
 folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
 server:'<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.01M7 16.5h.01"/>',
 refresh:'<path d="M20 11a8 8 0 0 0-14.6-4.4L4 8M4 4v4h4M4 13a8 8 0 0 0 14.6 4.4L20 16M20 20v-4h-4"/>',
 bolt:'<path d="M13 2 4 14h7l-1 8 9-12h-7Z"/>',scope:'<path d="M3 20h18M5 20V10M9 20V6M13 20v-8M17 20V4M21 20v-6"/>',
 copy:'<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
 link:'<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
 move:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/><path d="M10 13h6M13 10l3 3-3 3"/>',
 db:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
 speed:'<path d="M12 14l4-4"/><path d="M3.5 18a9 9 0 1 1 17 0"/>',
 skipb:'<path d="M18 6v12L9 12ZM6 6v12"/>',skipf:'<path d="M6 6v12l9-6ZM18 6v12"/>',
 fb:'<path d="M15 6v12l-7-6Z" fill="currentColor"/><path d="M18 6v12"/>',ff:'<path d="M9 6v12l7-6Z" fill="currentColor"/><path d="M6 6v12"/>',
 vol:'<path d="M4 9v6h4l5 4V5L8 9Z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/>',
 full:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',loop:'<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
 palette:'<circle cx="12" cy="12" r="9"/><circle cx="8" cy="10" r="1.2"/><circle cx="12" cy="7.5" r="1.2"/><circle cx="16" cy="10" r="1.2"/><path d="M12 21c-1.5 0-2-1-2-2 0-1.5 1-2 2.5-2H15a3 3 0 0 0 3-3"/>',
 kbd:'<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
 update:'<path d="M12 3v10M8 9l4 4 4-4"/><path d="M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
 star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
 gif:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 10H8v4h2v-2M13 10v4M16 14v-4h2M16 12h1.5"/>'
};
const ic=(n,sz)=>`<svg class="i" viewBox="0 0 24 24" ${sz?`style="width:${sz}px;height:${sz}px"`:''} aria-hidden="true">${P[n]||''}</svg>`;
const logo=sz=>`<svg viewBox="0 0 100 100" width="${sz}" height="${sz}" role="img" aria-label="FluidGallery"><use href="#logo"/></svg>`;

/* ---------- made-up data ---------- */
const PEOPLE=[
 {n:'Maya Okafor',skin:'#8d5a3b',shirt:'#d94f4f'},{n:'Theo Brandt',skin:'#f0c9a6',shirt:'#2f5d8a'},
 {n:'Priya Nair',skin:'#b07a52',shirt:'#e0a526'},{n:'Jonah Reyes',skin:'#c99067',shirt:'#3a8f5c'},
 {n:'Lena Vos',skin:'#f3d3bd',shirt:'#7a4fb5'},{n:'Sam Iwata',skin:'#e2b48f',shirt:'#1f8a9a'},
 {n:'Ava Lindqvist',skin:'#f6dccb',shirt:'#d46aa0'},{n:'Rui Costa',skin:'#a86e47',shirt:'#43464d'}];
const PLACES=[
 {n:'Home',lat:39.74,lon:-104.99},{n:'Lisbon, Portugal',lat:38.72,lon:-9.14},{n:'Kyoto, Japan',lat:35.01,lon:135.77},
 {n:'Reykjavík, Iceland',lat:64.15,lon:-21.94},{n:'Cape Town, South Africa',lat:-33.92,lon:18.42},{n:'Vancouver, Canada',lat:49.28,lon:-123.12},
 {n:'Moab, Utah',lat:38.57,lon:-109.55},{n:'Brooklyn, New York',lat:40.68,lon:-73.94},{n:'Lake Tahoe',lat:39.1,lon:-120.03},{n:'Mexico City',lat:19.43,lon:-99.13}];
const CAMS=[
 {y:2014,c:'Galaxy S5',l:'4.8 mm f/2.2'},{y:2016,c:'Pixel',l:'4.7 mm f/2.0'},{y:2018,c:'Galaxy S9',l:'4.3 mm f/1.5'},
 {y:2019,c:'Fujifilm X-T3',l:'XF 23mm f/1.4'},{y:2020,c:'Pixel 5',l:'4.4 mm f/1.7'},{y:2021,c:'Sony α7 IV',l:'FE 35mm f/1.8'},
 {y:2022,c:'iPhone 13 Pro',l:'5.7 mm f/1.5'},{y:2023,c:'Pixel 8 Pro',l:'6.9 mm f/1.7'},{y:2024,c:'Galaxy S24 Ultra',l:'6.3 mm f/1.7'}];
const KINDS=['sunset','beach','mountain','city','forest','snow','portrait','food','pet','doc','car','flowers'];
const TAGS={sunset:['Sky','Sunset'],beach:['Beach','Sea'],mountain:['Mountains','Hiking'],city:['City','Night'],forest:['Trees','Hiking'],snow:['Snow','Winter'],
 portrait:['People','Portraits'],food:['Food'],pet:['Dogs','Pets'],doc:['Documents','Receipts'],car:['Cars','Road trips'],flowers:['Flowers','Plants']};
const THEMES={'Home':['portrait','food','pet','doc','flowers','portrait','pet'],'Lisbon, Portugal':['city','food','sunset','beach','portrait'],
 'Kyoto, Japan':['city','forest','food','portrait','flowers'],'Reykjavík, Iceland':['snow','mountain','car','sunset'],'Cape Town, South Africa':['beach','mountain','sunset','food'],
 'Vancouver, Canada':['forest','city','beach','portrait'],'Moab, Utah':['mountain','car','sunset'],'Brooklyn, New York':['city','food','portrait'],
 'Lake Tahoe':['snow','mountain','beach','portrait'],'Mexico City':['city','food','flowers','portrait']};
const TODAY=new Date(2026,11,6,18,30);

function camFor(d,k){if(k==='doc'&&rnd()<.5)return{c:'Screenshot',l:'—'};let best=CAMS[0];for(const c of CAMS)if(c.y<=d.getFullYear()&&rnd()<.8)best=c;return best}
function makeItems(){
  const out=[];let t=new Date(2014,2,8).getTime();let id=1;let simG=1;
  while(t<TODAY.getTime()){
    const yr=new Date(t).getFullYear();const dens=yr<2017?.55:yr<2021?.8:1.15;
    t+=(-Math.log(1-rnd())*5.2/dens)*864e5;
    if(t>TODAY.getTime())break;
    const travel=rnd()<.16;const place=travel?pick(PLACES.slice(1)):PLACES[0];
    const n=travel?ri(5,22):ri(1,6);const span=travel?ri(1,5):1;
    for(let i=0;i<n;i++){
      const d=new Date(t+Math.floor(rnd()*span)*864e5);d.setHours(ri(7,22),ri(0,59),ri(0,59));
      if(d>TODAY)continue;
      const k=pick(THEMES[place.n]);const cam=camFor(d,k);
      let type='photo';const r=rnd();
      if(cam.c==='Screenshot')type='shot';else if(r<.08)type='video';else if(r<.13&&d.getFullYear()>=2021)type='live';else if(r<.15)type='gif';else if(r<.17&&/Sony|Fuji/.test(cam.c))type='raw';
      const fmt={photo:/iPhone/.test(cam.c)?'HEIC':'JPEG',video:/iPhone/.test(cam.c)?'MOV':'MP4',live:'HEIC + MOV',gif:'GIF',raw:'ARW',shot:'PNG'}[type];
      const big=d.getFullYear()>=2021;
      const it={id:id++,d,k,h:Math.floor(rnd()*360),type,fmt,cam:cam.c,lens:cam.l,place,
        p:k==='portrait'?[Math.floor(rnd()*8)].concat(rnd()<.35?[Math.floor(rnd()*8)]:[]):[],
        w:type==='video'?(big?3840:1920):big?4080:3024,h:type==='video'?(big?2160:1080):big?3072:2268,
        iso:pick([50,64,100,125,200,400,800,1600,3200]),fnum:pick([1.4,1.7,1.8,2,2.2,2.8,4,5.6,8]),ss:pick(['1/4000','1/1000','1/250','1/120','1/60','1/30','1/8']),fl:pick([13,24,26,35,50,77,120]),
        dur:type==='video'?ri(4,190):type==='live'?3:type==='gif'?ri(2,6):0,
        meta:cam.c!=='Screenshot',gps:cam.c!=='Screenshot'&&rnd()<.85,fav:rnd()<.04,hidden:false,
        local:true,copies:0,sim:0};
      it.size=type==='video'?it.dur*(big?6.2e6:2.1e6):type==='raw'?2.6e7:type==='gif'?ri(800,6000)*1e3:ri(1800,6400)*1e3;
      out.push(it);
    }
  }
  out.sort((a,b)=>b.d-a.d);
  // backup copies: older items safely on 2 copies, recent ones still uploading
  out.forEach((it,i)=>{const age=(TODAY-it.d)/864e5;it.copies=age>40?2:age>9?1:0;it.local=age<400||rnd()<.25});
  // similar bursts: consecutive same-kind shots taken within 2 minutes
  for(let i=0;i<out.length-1;i++){const a=out[i],b=out[i+1];if(a.k===b.k&&a.type==='photo'&&b.type==='photo'&&Math.abs(a.d-b.d)<36e5*6&&rnd()<.5){if(!a.sim)a.sim=simG++;b.sim=a.sim;b.h=(a.h+ri(-12,12)+360)%360}}
  return out;
}
let ITEMS=makeItems();
const DECOY=(()=>{const s=SEED;SEED=99;const o=[];for(let i=0;i<48;i++){const d=new Date(2026,ri(0,10),ri(1,28),ri(9,20));o.push({id:90000+i,d,k:pick(['food','flowers','pet','sunset']),h:ri(0,359),type:'photo',fmt:'JPEG',cam:'Pixel 8 Pro',lens:'6.9 mm f/1.7',place:PLACES[0],p:[],w:4080,h:3072,iso:100,fnum:1.7,ss:'1/120',fl:24,dur:0,meta:true,gps:false,fav:false,hidden:false,local:true,copies:0,sim:0,size:3e6})}o.sort((a,b)=>b.d-a.d);SEED=s;return o})();
function initAlbums(){
  const by=(f,n)=>ITEMS.filter(f).slice(0,n).map(i=>i.id);
  return [
   {id:1,name:'Kyoto 2023',ids:by(i=>i.place.n==='Kyoto, Japan')},
   {id:2,name:'Iceland road trip',ids:by(i=>i.place.n==='Reykjavík, Iceland')},
   {id:3,name:'Best of Maya',ids:by(i=>i.p.includes(0),60)},
   {id:4,name:'Food we made',ids:by(i=>i.k==='food'&&i.place.n==='Home',80)},
   {id:5,name:'Biscuit the dog',ids:by(i=>i.k==='pet')},
   {id:6,name:'Receipts and documents',ids:by(i=>i.k==='doc')},
   {id:7,name:'Lisbon',ids:by(i=>i.place.n==='Lisbon, Portugal')},
   {id:8,name:'Lisbon (Priya’s photos)',ids:by(i=>i.place.n==='Lisbon, Portugal'&&i.cam!=='Screenshot',20).reverse(),shared:true}
  ];
}
let ALBUMS=initAlbums();
// a few hidden photos
ITEMS.filter(i=>i.k==='portrait').slice(3,40).forEach((i,n)=>{if(n%3===0)i.hidden=true});

/* ---------- scenes: every "photo" is drawn with CSS gradients ---------- */
function bg(it){
  const h=it.h,k=it.k;
  switch(k){
   case 'sunset':return `radial-gradient(circle at ${30+h%40}% 62%,#ffe6a3 0 7%,rgba(255,210,120,.6) 8%,transparent 22%),linear-gradient(180deg,hsl(${(h%40)+260} 45% 30%),hsl(${h%30+10} 85% 62%) 55%,hsl(${h%30} 60% 35%) 62%,hsl(250 40% 14%))`;
   case 'beach':return `radial-gradient(circle at 80% 18%,#fff8d6 0 5%,transparent 6%),linear-gradient(180deg,hsl(${195+h%20} 75% 72%) 0 48%,hsl(${185+h%20} 70% 42%) 48% 66%,#e9d3a3 66%)`;
   case 'mountain':return `linear-gradient(140deg,transparent 52%,hsl(${120+h%60} 22% 32%) 52.3%),linear-gradient(220deg,transparent 46%,hsl(${130+h%60} 18% 42%) 46.3%),linear-gradient(180deg,hsl(${200+h%25} 70% 78%),hsl(${190+h%25} 60% 92%))`;
   case 'city':return `repeating-linear-gradient(90deg,transparent 0 8px,rgba(0,0,0,.35) 8px 10px),repeating-linear-gradient(0deg,rgba(255,215,120,.65) 0 3px,transparent 3px 9px) 0 55%/100% 45% no-repeat,linear-gradient(180deg,hsl(${230+h%30} 50% 12%),hsl(${260+h%40} 45% 28%) 55%,#0d0f16 55%)`;
   case 'forest':return `repeating-linear-gradient(90deg,transparent 0 14%,rgba(40,25,10,.55) 14% 16%),radial-gradient(ellipse at 50% 30%,hsl(${90+h%50} 45% 50%),hsl(${110+h%40} 40% 22%))`;
   case 'snow':return `linear-gradient(160deg,transparent 58%,#f4f8ff 58.3%),linear-gradient(200deg,transparent 50%,#dfe8f5 50.3%),linear-gradient(180deg,hsl(${205+h%15} 45% 70%),#eef4fb)`;
   case 'portrait':{const pp=PEOPLE[it.p[0]||0];return `radial-gradient(circle at 50% 40%,${pp.skin} 0 17%,transparent 17.5%),radial-gradient(ellipse 34% 30% at 50% 100%,${pp.shirt} 0 99%,transparent 100%),linear-gradient(160deg,hsl(${h} 35% 78%),hsl(${(h+40)%360} 30% 58%))`}
   case 'food':return `radial-gradient(circle at 50% 52%,hsl(${h%50+10} 70% 50%) 0 16%,#fafafa 16.5% 31%,#e8e8e8 31.5% 33%,transparent 33.5%),linear-gradient(135deg,hsl(${25+h%20} 35% 45%),hsl(${20+h%20} 40% 30%))`;
   case 'pet':return `radial-gradient(circle at 37% 30%,#8a5a2b 0 8%,transparent 8.5%),radial-gradient(circle at 63% 30%,#8a5a2b 0 8%,transparent 8.5%),radial-gradient(circle at 50% 48%,#c8925a 0 22%,transparent 22.5%),linear-gradient(180deg,hsl(${100+h%60} 40% 70%),hsl(${90+h%60} 35% 45%))`;
   case 'doc':return `repeating-linear-gradient(180deg,transparent 0 14px,#d6d9de 14px 17px) 18% 22%/64% 60% no-repeat,linear-gradient(#1f2329 0 0) 18% 12%/40% 5% no-repeat,linear-gradient(180deg,#fdfdfd,#f1f2f4)`;
   case 'car':return `radial-gradient(circle at 34% 72%,#111 0 5%,transparent 5.5%),radial-gradient(circle at 66% 72%,#111 0 5%,transparent 5.5%),radial-gradient(ellipse 30% 12% at 50% 63%,hsl(${h} 70% 45%) 0 99%,transparent 100%),linear-gradient(180deg,hsl(${200+h%20} 55% 75%) 0 60%,#4a4d52 60%)`;
   case 'flowers':return `radial-gradient(circle at 25% 35%,hsl(${h} 80% 62%) 0 7%,transparent 7.5%),radial-gradient(circle at 62% 28%,hsl(${(h+50)%360} 80% 64%) 0 9%,transparent 9.5%),radial-gradient(circle at 48% 62%,hsl(${(h+300)%360} 75% 60%) 0 10%,transparent 10.5%),radial-gradient(circle at 78% 66%,hsl(${(h+20)%360} 80% 66%) 0 6%,transparent 6.5%),linear-gradient(180deg,hsl(110 35% 40%),hsl(120 40% 24%))`;
  }
  return `linear-gradient(hsl(${h} 50% 60%),hsl(${h} 50% 30%))`;
}
const ph=it=>`<div class="ph" style="background:${bg(it)}"></div>`;

/* ---------- state ---------- */
const S={view:'library',scale:'month',sel:new Set(),selMode:false,plat:'linux',phone:false,theme:'system',demo:'normal',
  decoy:false,wiped:false,vaultOpen:false,query:'',album:null,person:null,thing:null,place:null,
  albumSel:new Set(),
  priv:{stripNew:false,stripLevel:'location',autoHide:false,stripBefore:'',offline:false,lockStart:true,lockAfter:'1 min',decoy:true,panic:true,erase10:false,bio:true,blockShots:true,shareStrip:true},
  bk:{min:2,autoFree:true,keepPreview:true,wifi:true,charging:false,verify:'checksum'},
  upd:{auto:'daily',mode:'notify',channel:'stable',state:'idle',last:'Today, 9:14 AM'},
  ai:{faces:true,objects:true,similar:true,bgremove:true},
  devices:[
   {id:1,name:'Home NAS',type:'server',conn:'LAN',seen:'Just now',ok:true},
   {id:2,name:'Dan’s laptop',type:'laptop',conn:'VPN (Tailscale)',seen:'2 h ago',ok:true},
   {id:3,name:'Pixel tablet',type:'tablet',conn:'LAN',seen:'3 days ago',ok:true}],
  dests:[
   {id:1,name:'Home NAS (FluidGallery server)',kind:'server',sched:'On every new photo · Wi-Fi only',last:'4 min ago',ok:true,count:ITEMS.filter(i=>i.copies>=1).length},
   {id:2,name:'Backblaze B2 (S3)',kind:'s3',sched:'Daily at 2:00 AM',last:'Today, 2:00 AM',ok:true,count:ITEMS.filter(i=>i.copies>=2).length},
   {id:3,name:'Nextcloud (WebDAV)',kind:'webdav',sched:'Weekly, Sunday 3:00 AM',last:'Paused',ok:null,count:0}],
  pin:{tries:0,lockUntil:0}
};
const PLAT={linux:{n:'Linux',inst:'AppImage',upd:'AppImageUpdate (delta)'},windows:{n:'Windows',inst:'winget',upd:'winget upgrade FluidGallery'},android:{n:'Android',inst:'GitHub APK',upd:'Download APK → verify → system installer'},web:{n:'Web (PWA)',inst:'Installed web app',upd:'Service worker: “Update ready, reload”'}};
function visibleItems(){
  if(S.wiped||S.demo==='empty')return [];
  if(S.decoy)return DECOY;
  return ITEMS.filter(i=>!i.hidden);
}
/* ---------- shell ---------- */
const NAV=[
 ['library','Library','photos'],['explore','Search','search'],['albums','Albums','album'],
 '-Collections',['people','People and pets','people'],['things','Things','tag'],['places','Places','pin'],['similar','Similar photos','similar'],['metadata','Metadata','db'],
 '-Private',['hidden','Hidden','eyeoff'],['trash','Recently deleted','trash'],
 '-Tools',['backup','Backup and free up space','cloudok'],['devices','Devices and transfer','devices'],['converter','Converter','convert'],['privacy','Privacy and security','shield'],['settings','Settings','gear']];
const TITLES={library:'Library',explore:'Search',albums:'Albums',people:'People and pets',things:'Things',places:'Places',similar:'Similar photos',metadata:'Metadata',hidden:'Hidden',trash:'Recently deleted',backup:'Backup and free up space',devices:'Devices and transfer',converter:'Converter',privacy:'Privacy and security',settings:'Settings'};
function shell(){
  const app=$('#app');
  const counts={library:visibleItems().length,hidden:S.decoy?0:ITEMS.filter(i=>i.hidden).length,albums:ALBUMS.length,trash:S.decoy?0:12};
  app.innerHTML=`
  <aside class="side" id="side">
    <div class="brand">${logo(32)}<span>FluidGallery</span></div>
    <nav class="nav">${NAV.map(n=>typeof n==='string'?`<h4>${n.slice(1)}</h4>`:`<a data-go="${n[0]}" class="${S.view===n[0]?'on':''}">${ic(n[2])}<span>${n[1]}</span>${counts[n[0]]!=null?`<span class="n">${fmtN(counts[n[0]])}</span>`:''}</a>`).join('')}</nav>
    <button class="offline-pill ${S.priv.offline?'on':''}" id="killsw" style="width:calc(100% - 16px)">${ic('plane')}<span style="flex:1;text-align:left"><b>${S.priv.offline?'Offline mode is on':'Offline mode'}</b><br><small class="muted">${S.priv.offline?'No network at all':'Kill switch: block all network'}</small></span><span class="sw ${S.priv.offline?'on':''}"></span></button>
    <button class="offline-pill" id="locknow" style="width:calc(100% - 16px)">${ic('lock')}<span style="flex:1;text-align:left"><b>Lock now</b><br><small class="muted">Ctrl+L</small></span></button>
  </aside>
  <header class="top">
    <button class="ib menu-btn" id="menuBtn" aria-label="Menu">${ic('menu')}</button>
    <div><h1 id="ttl">${TITLES[S.view]||''}</h1></div><div class="sub" id="sub"></div>
    <div class="grow"></div>
    <label class="search">${ic('search')}<input id="q" placeholder="Search people, places, things, cameras…" value="${esc(S.query)}" aria-label="Search"></label>
    <button class="ib" id="selBtn" title="Select (S)" aria-label="Select">${ic('check')}</button>
    <button class="ib hide-sm" id="importBtn" title="Import" aria-label="Import">${ic('upload')}</button>
    <button class="ib" id="palBtn" title="Command palette (Ctrl+K)" aria-label="Command palette">${ic('kbd')}</button>
  </header>
  <main id="main"></main>
  <nav class="tabs">${[['library','Library','photos'],['albums','Albums','album'],['explore','Search','search'],['backup','Backup','cloudok'],['menu','More','menu']].map(t=>`<a data-go="${t[0]}" class="${S.view===t[0]?'on':''}">${ic(t[2])}${t[1]}</a>`).join('')}</nav>
  <div id="toasts"></div>`;
  route();
}
function go(v){S.view=v;S.selMode=false;S.sel.clear();if(v!=='albums')S.album=null;if(v!=='people')S.person=null;if(v!=='things')S.thing=null;if(v!=='places')S.place=null;$$('.nav a,.tabs a').forEach(a=>a.classList.toggle('on',a.dataset.go===v));$('#side').classList.remove('open');$('#ttl').textContent=TITLES[v]||'';route();try{history.replaceState(null,'','#'+v)}catch(e){}}
function route(){
  const m=$('#main');m.scrollTop=0;$('#sub').textContent='';
  const f={library:vLibrary,explore:vExplore,albums:vAlbums,people:vPeople,things:vThings,places:vPlaces,similar:vSimilar,metadata:vMeta,hidden:vHidden,trash:vTrash,backup:vBackup,devices:vDevices,converter:vConverter,privacy:vPrivacy,settings:vSettings}[S.view]||vLibrary;
  f(m);selbar();
}
function toast(msg,act,fn){const t=document.createElement('div');t.className='toast';t.innerHTML=`<span>${msg}</span>${act?`<button>${act}</button>`:''}`;if(act)t.querySelector('button').onclick=()=>{fn();t.remove()};$('#toasts').append(t);setTimeout(()=>t.remove(),4200)}

/* ---------- library with time scales ---------- */
const SCALES=[['decade','Decades',30],['year','Years',40],['half','6 months',52],['quarter','3 months',64],['month','Months',112],['2w','2 weeks',124],['week','Week',134],['5d','5 days',142],['3d','3 days',150],['day','Days',170]];
function gkey(sc,d){
  const y=d.getFullYear(),m=d.getMonth();
  if(sc==='decade'){const k=Math.floor(y/10)*10;return[k,k+'s']}
  if(sc==='year')return[y,String(y)];
  if(sc==='half'){const h=m<6?0:1;return[y*2+h,h?`Jul – Dec ${y}`:`Jan – Jun ${y}`]}
  if(sc==='quarter'){const q=Math.floor(m/3);return[y*4+q,`${MON[q*3]} – ${MON[q*3+2]} ${y}`]}
  if(sc==='month')return[y*12+m,`${MONL[m]} ${y}`];
  if(sc==='day'){const n=dayNum(d);return[n,`${DOW[d.getDay()]}, ${fdate(d)}`]}
  const len={'2w':14,week:7,'5d':5,'3d':3}[sc];const off=(sc==='2w'||sc==='week')?3:0;
  const b=Math.floor((dayNum(d)+off)/len);const s=fromDay(b*len-off),e=fromDay(b*len-off+len-1);
  const lab=s.getFullYear()!==e.getFullYear()?`${fdate(s)} – ${fdate(e)}`:s.getMonth()!==e.getMonth()?`${MON[s.getMonth()]} ${s.getDate()} – ${MON[e.getMonth()]} ${e.getDate()}, ${e.getFullYear()}`:`${MON[s.getMonth()]} ${s.getDate()} – ${e.getDate()}, ${e.getFullYear()}`;
  return[b,lab];
}
function groups(items,sc){const out=[];let cur=null;for(const it of items){const[k,l]=gkey(sc,it.d);if(!cur||cur.k!==k){cur={k,l,items:[]};out.push(cur)}cur.items.push(it)}return out}
function tile(it){
  const badge=it.type==='video'?`${ic('play',12)}${fdur(it.dur)}`:it.type==='gif'?'GIF':it.type==='raw'?'RAW':'';
  const tl=it.type==='live'?'LIVE':'';
  const cloud=!it.local?`<span class="cloud" title="On your backups only, preview kept here">${ic('cloud')}</span>`:'';
  return `<div class="t ${S.sel.has(it.id)?'sel':''}" data-id="${it.id}" tabindex="0" role="button" aria-label="${esc(it.k)} photo, ${fdate(it.d)}">${ph(it)}${tl?`<span class="tl">${tl}</span>`:''}${badge?`<span class="bd">${badge}</span>`:''}${cloud}<span class="ck"></span></div>`;
}
function gridHTML(items,sc,opts={}){
  const gs=groups(items,sc);const ts=(SCALES.find(s=>s[0]===sc)||[0,0,150])[2];
  const coarse=['decade','year','half','quarter'].includes(sc);
  return `<div class="${coarse?'coarse':''}" style="--ts:${ts}px">${gs.map(g=>{
    const all=g.items.every(i=>S.sel.has(i.id));
    const places=[...new Set(g.items.map(i=>i.place.n))].filter(p=>p!=='Home').slice(0,2).join(' · ');
    return `<section class="grp" data-k="${g.k}"><div class="gh"><b>${esc(g.l)}</b><span>${fmtN(g.items.length)} item${g.items.length>1?'s':''}${places?' · '+esc(places):''}</span><button class="ck selall ${all?'on':''}" data-gsel="${g.k}" title="Select all ${g.items.length} in ${esc(g.l)}" aria-label="Select all in ${esc(g.l)}"></button></div><div class="grid">${g.items.map(tile).join('')}</div></section>`}).join('')}</div>`;
}
let CURITEMS=[];
function bindGrid(root,items,sc){
  CURITEMS=items;
  const gs=sc?groups(items,sc):null;
  root.onclick=e=>{
    const gb=e.target.closest('[data-gsel]');
    if(gb&&gs){const g=gs.find(x=>String(x.k)===gb.dataset.gsel);const all=g.items.every(i=>S.sel.has(i.id));g.items.forEach(i=>all?S.sel.delete(i.id):S.sel.add(i.id));S.selMode=S.sel.size>0;refreshSel(root);return}
    const t=e.target.closest('.t');if(!t)return;const id=+t.dataset.id;
    if(S.selMode||e.shiftKey||e.ctrlKey||e.metaKey||e.target.closest('.ck')){
      if(e.shiftKey&&LASTSEL){const ids=items.map(i=>i.id);let a=ids.indexOf(LASTSEL),b=ids.indexOf(id);if(a>b)[a,b]=[b,a];for(let i=a;i<=b;i++)S.sel.add(ids[i])}
      else S.sel.has(id)?S.sel.delete(id):S.sel.add(id);
      LASTSEL=id;S.selMode=S.sel.size>0;refreshSel(root);return}
    openItem(id,items);
  };
  root.onkeydown=e=>{if(e.key==='Enter'&&e.target.classList.contains('t'))e.target.click()};
  let lp;root.onpointerdown=e=>{const t=e.target.closest('.t');if(!t||e.pointerType==='mouse')return;lp=setTimeout(()=>{S.selMode=true;S.sel.add(+t.dataset.id);refreshSel(root)},450)};
  root.onpointerup=root.onpointercancel=()=>clearTimeout(lp);
}
let LASTSEL=null;
function refreshSel(root){
  $$('.t',root).forEach(t=>t.classList.toggle('sel',S.sel.has(+t.dataset.id)));
  $$('[data-gsel]',root).forEach(b=>{const sec=b.closest('.grp');const ids=$$('.t',sec).map(t=>+t.dataset.id);b.classList.toggle('on',ids.length&&ids.every(i=>S.sel.has(i)))});
  $('#main').classList.toggle('selmode',S.selMode);selbar();
}
function selbar(){
  $('.selbar')?.remove();if(!S.sel.size)return;
  const n=S.sel.size;const bar=document.createElement('div');bar.className='selbar';
  const bytes=[...S.sel].reduce((a,id)=>a+(byId(id)?.size||0),0);
  bar.innerHTML=`<b>${fmtN(n)} selected · ${fmtB(bytes)}</b>
   <button data-a="share">${ic('share')}Share to…</button><button data-a="album">${ic('album')}Add to album</button><button data-a="send">${ic('devices')}Send to device</button>
   <button data-a="hide">${ic('eyeoff')}Hide</button><button data-a="strip">${ic('shield')}Remove metadata</button><button data-a="convert">${ic('convert')}Convert</button>
   <button data-a="move">${ic('move')}Move to folder</button><button data-a="backup">${ic('cloudok')}Back up now</button><button data-a="del">${ic('trash')}Delete</button>
   <button data-a="clear" aria-label="Clear selection">${ic('x')}</button>`;
  bar.onclick=e=>{const a=e.target.closest('button')?.dataset.a;if(!a)return;selAction(a)};
  $('#app').append(bar);
}
const byId=id=>ITEMS.find(i=>i.id===id)||DECOY.find(i=>i.id===id);
function selAction(a){
  const ids=[...S.sel];const n=ids.length;
  if(a==='clear'){S.sel.clear();S.selMode=false;route();return}
  if(a==='share')return mShare(ids);
  if(a==='album')return mAddAlbum(ids);
  if(a==='send')return mSend(ids);
  if(a==='strip')return mStrip(ids);
  if(a==='convert'){CONVQ=ids.slice(0,40);go('converter');return}
  if(a==='hide'){ids.forEach(id=>{const i=byId(id);if(i)i.hidden=true});S.sel.clear();S.selMode=false;shell();toast(`${n} hidden. They’re in Hidden, behind your lock.`,'Undo',()=>{ids.forEach(id=>byId(id).hidden=false);shell()});return}
  if(a==='move')return mMove(ids);
  if(a==='backup'){toast(`Backing up ${n} items to 2 destinations…`);return}
  if(a==='del'){const gone=ids.map(byId);ITEMS=ITEMS.filter(i=>!S.sel.has(i.id));S.sel.clear();S.selMode=false;shell();toast(`${n} moved to Recently deleted (kept 30 days)`,'Undo',()=>{ITEMS=ITEMS.concat(gone).sort((a,b)=>b.d-a.d);shell()})}
}

function vLibrary(m){
  const items=visibleItems();
  $('#sub').textContent=S.decoy?'':items.length?`${fmtN(items.length)} items · ${fmtB(items.reduce((a,i)=>a+i.size,0))}`:'';
  if(S.demo==='loading')return m.innerHTML=`<div class="pad"><div class="banner info">${ic('refresh')}<div style="flex:1"><b>Finding your photos…</b><div class="muted">Indexing 4,182 of 11,630 · faces and things are found on this device only</div><div class="bar" style="margin-top:8px"><i style="width:36%"></i></div></div></div><div class="grid" style="--ts:140px">${Array.from({length:30},()=>'<div class="t skel"></div>').join('')}</div></div>`;
  if(!items.length)return m.innerHTML=emptyLib();
  const err=S.demo==='error'?`<div class="banner err">${ic('info')}<div style="flex:1"><b>Can’t reach Home NAS</b><div class="muted">Backups are queued (214 items). They’ll send by themselves when it’s back. Nothing is deleted from this device until a backup is confirmed.</div></div><button class="btn sm" data-go2="backup">Details</button></div>`:'';
  const off=S.priv.offline?`<div class="banner warn">${ic('plane')}<div style="flex:1"><b>Offline mode is on.</b> FluidGallery won’t touch the network: no backups, sync, sharing links or update checks.</div><button class="btn sm" id="offOff">Turn off</button></div>`:'';
  m.innerHTML=`<div class="scalebar" role="toolbar" aria-label="Group by time">${SCALES.map(s=>`<button class="chip ${S.scale===s[0]?'on':''}" data-sc="${s[0]}">${s[1]}</button>`).join('')}<span style="flex:1"></span><button class="chip acc" id="rangeBtn">${ic('calendar',14)} Select a date range</button></div>
  <div class="pad" style="padding-top:12px">${err}${off}${S.decoy?'':memories()}${gridHTML(items,S.scale)}</div>`;
  $$('[data-sc]',m).forEach(b=>b.onclick=()=>{S.scale=b.dataset.sc;vLibrary(m);selbar()});
  $('#rangeBtn',m).onclick=()=>mRange(items);
  $('#offOff',m)?.addEventListener('click',()=>{S.priv.offline=false;shell()});
  $('[data-go2]',m)?.addEventListener('click',()=>go('backup'));
  bindGrid($('.pad',m),items,S.scale);
  m.onwheel=e=>{if(!e.ctrlKey)return;e.preventDefault();const i=SCALES.findIndex(s=>s[0]===S.scale);const j=Math.max(0,Math.min(SCALES.length-1,i+(e.deltaY>0?-1:1)));if(j!==i){S.scale=SCALES[j][0];vLibrary(m)}};
}
function memories(){
  const yrs=[1,3,6];const mem=yrs.map(y=>ITEMS.find(i=>i.d.getFullYear()===2026-y&&i.d.getMonth()===11&&!i.hidden)).filter(Boolean);
  if(!mem.length)return'';
  return `<div class="sec-h" style="margin-top:4px"><h2>On this day</h2><span class="muted">Made on this device</span></div><div class="simgrp" style="margin-bottom:18px">${mem.map(i=>`<div class="t" data-id="${i.id}" style="width:200px;aspect-ratio:4/3;border-radius:14px">${ph(i)}<span class="tl" style="font-size:12px">${2026-i.d.getFullYear()} year${2026-i.d.getFullYear()>1?"s":""} ago</span></div>`).join('')}</div>`;
}
function emptyLib(){
  if(S.wiped)return `<div class="empty"><div class="art" style="display:grid;place-items:center;color:var(--danger)">${ic('trash',72)}</div><h2>Nothing here</h2><p class="muted">This library is empty. (Mockup: the panic PIN erased the demo. Use Reset demo.)</p></div>`;
  const and=S.plat==='android';
  return `<div class="empty"><div class="art">${logo(120)}</div><h2>Welcome to FluidGallery</h2><p class="muted">Private by default: no account, nothing leaves this device unless you set up a backup or share something.</p>
  ${and?`<button class="btn pri" style="margin:6px auto">${ic('photos')} Allow access to photos and videos</button><p class="muted" style="font-size:13px">Android asks once. You can pick “All photos” or only some albums.</p>`:`<button class="btn pri" style="margin:6px auto">${ic('folder')} Choose folders to include</button><p class="muted" style="font-size:13px">For example Pictures, DCIM from a phone, or a drive. Files stay where they are.</p>`}
  <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px"><button class="btn ghost" data-go2="devices">${ic('devices')} Receive from another device</button><button class="btn ghost" data-go2="backup">${ic('download')} Restore a backup</button></div></div>`;
}

/* ---------- open item ---------- */
function openItem(id,list){const it=byId(id);if(!it)return;if(it.type==='video'||it.type==='gif')return openPlayer(it,list);openViewer(it,list||CURITEMS)}

/* ---------- search ---------- */
function matches(it,q){q=q.toLowerCase().trim();if(!q)return true;
  return q.split(/\s+/).every(w=>{const ppl=it.p.map(p=>PEOPLE[p].n.toLowerCase()).join(' ');
   return TAGS[it.k].join(' ').toLowerCase().includes(w)||it.place.n.toLowerCase().includes(w)||it.cam.toLowerCase().includes(w)||ppl.includes(w)||String(it.d.getFullYear())===w||MONL[it.d.getMonth()].toLowerCase().startsWith(w)||it.type.startsWith(w)||it.fmt.toLowerCase().includes(w)})}
function vExplore(m){
  const q=S.query;const items=visibleItems();
  if(q){const res=items.filter(i=>matches(i,q));
    $('#sub').textContent=`${fmtN(res.length)} results for “${q}”`;
    m.innerHTML=`<div class="scalebar">${['Videos','Live','GIF','RAW','Screenshot','2024','Kyoto','Maya','Dogs','Sony'].map(s=>`<button class="chip" data-q="${s}">${s}</button>`).join('')}</div><div class="pad">${res.length?gridHTML(res,'month'):`<div class="empty"><h2>No matches</h2><p class="muted">Try a person, a place, a thing like “car”, a camera like “Pixel”, a year, or a type like “video”.</p></div>`}</div>`;
    bindGrid($('.pad',m),res,'month');
  }else{
    const kinds=[['Videos','video','film'],['Live photos','live','live'],['GIFs','gif','gif'],['RAW','raw','camera'],['Screenshots','shot','frame'],['Favorites','fav','heart']];
    m.innerHTML=`<div class="pad"><label class="search" style="display:flex;width:100%;height:48px;margin-bottom:8px">${ic('search')}<input id="q2" placeholder="Try “Maya beach 2023” or “Sony at night”"></label>
     <p class="muted" style="font-size:13px;margin:0 0 6px">Search runs on this device. Faces and things are recognized offline.</p>
     <div class="sec-h"><h2>People and pets</h2><span class="grow"></span><button class="btn sm" data-go2="people">See all</button></div>
     <div class="faces">${PEOPLE.slice(0,6).map((p,i)=>`<div class="face" data-q="${p.n.split(' ')[0]}"><div class="cv">${ph({k:'portrait',p:[i],h:i*40})}</div><b style="font-size:13px">${p.n.split(' ')[0]}</b></div>`).join('')}</div>
     <div class="sec-h"><h2>Things</h2></div><div class="cards">${Object.keys(TAGS).slice(0,8).map(k=>{const s=items.find(i=>i.k===k)||{k,h:0,p:[]};return `<div class="album" data-q="${TAGS[k][0]}"><div class="cv">${ph(s)}</div><b>${TAGS[k][0]}</b><small>${fmtN(items.filter(i=>i.k===k).length)}</small></div>`}).join('')}</div>
     <div class="sec-h"><h2>Media types</h2></div><div class="cards">${kinds.map(k=>`<button class="card" style="display:flex;gap:10px;align-items:center;text-align:left" data-q="${k[1]==='fav'?'':k[1]}">${ic(k[2])}<span><b>${k[0]}</b><br><small class="muted">${fmtN(items.filter(i=>k[1]==='fav'?i.fav:i.type===k[1]).length)}</small></span></button>`).join('')}</div></div>`;
    const qi=$('#q2',m);qi.onkeydown=e=>{if(e.key==='Enter'){S.query=qi.value;$('#q').value=qi.value;vExplore(m)}};
  }
  $$('[data-q]',m).forEach(b=>b.onclick=()=>{S.query=b.dataset.q;$('#q').value=S.query;vExplore(m)});
  $$('[data-go2]',m).forEach(b=>b.onclick=()=>go(b.dataset.go2));
}

/* ---------- albums: combine, separate, share ---------- */
function vAlbums(m){
  if(S.album)return vAlbum(m);
  const smart=[['Screenshots','doc','Type is screenshot'],['Sony α7 IV','city','Camera is Sony α7 IV'],['Trips 2023','mountain','Place is not Home · 2023'],['Has location','beach','GPS present (to clean up)']];
  const sel=S.albumSel;
  m.innerHTML=`<div class="pad">
   <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"><button class="btn pri" id="newAl">${ic('plus')} New album</button>
   <button class="btn" id="combAl" ${sel.size<2?'disabled':''}>${ic('merge')} Combine ${sel.size>=2?sel.size+' albums':''}</button>
   <button class="btn" id="splitAl" ${sel.size!==1?'disabled':''}>${ic('split')} Separate</button>
   <button class="btn" id="shareAl" ${sel.size!==1?'disabled':''}>${ic('link')} Share with people</button>
   <span class="muted" style="align-self:center;font-size:13px">${sel.size?'':'Tick albums to combine, separate or share them.'}</span></div>
   <div class="cards">${ALBUMS.filter(a=>!a.shared).map(a=>{const c=byId(a.ids[0]);return `<div class="album ${sel.has(a.id)?'sel':''}" data-al="${a.id}"><div class="cv">${c?ph(c):''}<button class="ck ${sel.has(a.id)?'on':''}" data-alck="${a.id}" aria-label="Select album"></button></div><b>${esc(a.name)}</b><small>${fmtN(a.ids.length)} items</small></div>`}).join('')}</div>
   <div class="sec-h"><h2>Auto-organized</h2><span class="muted">Smart albums from metadata rules</span><span class="grow"></span><button class="btn sm" data-go2="metadata">Edit rules</button></div>
   <div class="cards">${smart.map(s=>{const c=ITEMS.find(i=>i.k===s[1]);return `<div class="album"><div class="cv">${ph(c)}</div><b>${s[0]}</b><small>${s[2]}</small></div>`}).join('')}</div>
   <div class="sec-h"><h2>Shared with you</h2></div>
   <div class="cards">${ALBUMS.filter(a=>a.shared).map(a=>`<div class="album" data-al="${a.id}"><div class="cv">${ph(byId(a.ids[0]))}</div><b>${esc(a.name)}</b><small>From Priya · end-to-end encrypted</small></div>`).join('')}</div></div>`;
  $$('[data-alck]',m).forEach(b=>b.onclick=e=>{e.stopPropagation();const id=+b.dataset.alck;sel.has(id)?sel.delete(id):sel.add(id);vAlbums(m)});
  $$('[data-al]',m).forEach(b=>b.onclick=()=>{if(sel.size){const id=+b.dataset.al;sel.has(id)?sel.delete(id):sel.add(id);return vAlbums(m)}S.album=+b.dataset.al;vAlbums(m)});
  $('#newAl',m).onclick=()=>{const id=Date.now();ALBUMS.unshift({id,name:'New album',ids:[]});toast('Album created. Select photos in Library and choose Add to album.');vAlbums(m)};
  $('#combAl',m).onclick=()=>mCombine();
  $('#splitAl',m).onclick=()=>mSplit(ALBUMS.find(a=>a.id===[...sel][0]));
  $('#shareAl',m).onclick=()=>mShareAlbum(ALBUMS.find(a=>a.id===[...sel][0]));
  $$('[data-go2]',m).forEach(b=>b.onclick=()=>go(b.dataset.go2));
}
function vAlbum(m){
  const a=ALBUMS.find(x=>x.id===S.album);const items=a.ids.map(byId).filter(Boolean);
  $('#ttl').textContent=a.name;$('#sub').textContent=`${items.length} items`;
  m.innerHTML=`<div class="pad"><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"><button class="btn" id="back">${ic('left')} Albums</button><span class="grow" style="flex:1"></span>
  <button class="btn" id="aShare">${ic('link')} Share with people</button><button class="btn" id="aSplit">${ic('split')} Separate</button><button class="btn" id="aMany">${ic('share')} Send to apps</button></div>
  ${items.length?gridHTML(items,'day'):`<div class="empty"><h2>This album is empty</h2><p class="muted">Select photos in Library, then choose Add to album.</p></div>`}</div>`;
  $('#back',m).onclick=()=>{S.album=null;$('#ttl').textContent='Albums';vAlbums(m)};
  $('#aShare',m).onclick=()=>mShareAlbum(a);$('#aSplit',m).onclick=()=>mSplit(a);$('#aMany',m).onclick=()=>mShare(a.ids);
  bindGrid($('.pad',m),items,'day');
}

/* ---------- people, things, places, similar ---------- */
function vPeople(m){
  if(S.person!=null){const items=visibleItems().filter(i=>i.p.includes(S.person));$('#ttl').textContent=PEOPLE[S.person].n;
    m.innerHTML=`<div class="pad"><button class="btn" id="back" style="margin-bottom:16px">${ic('left')} People</button>${gridHTML(items,'month')}</div>`;$('#back',m).onclick=()=>go('people');bindGrid($('.pad',m),items,'month');return}
  const items=visibleItems();
  m.innerHTML=`<div class="pad"><div class="banner info">${ic('shield')}<div style="flex:1">Faces are found and grouped <b>on this device</b>. Nothing is uploaded, and you can turn it off in Settings → Smart features.</div></div>
  <div class="faces">${PEOPLE.map((p,i)=>`<div class="face" data-p="${i}"><div class="cv">${ph({k:'portrait',p:[i],h:i*40})}</div><b style="font-size:14px">${p.n}</b><br><small class="muted">${items.filter(x=>x.p.includes(i)).length} photos</small></div>`).join('')}
  <div class="face"><div class="cv" style="display:grid;place-items:center;background:var(--bg2)">${ic('plus',36)}</div><b style="font-size:14px">12 unnamed</b><br><small class="muted">Add names</small></div></div>
  <div class="sec-h"><h2>Pets</h2></div><div class="faces"><div class="face" data-thing="pet"><div class="cv">${ph({k:'pet',h:30,p:[]})}</div><b>Biscuit</b><br><small class="muted">${items.filter(i=>i.k==='pet').length} photos</small></div></div>
  <p class="muted" style="font-size:13px;margin-top:20px">Is someone shown twice? Open one and choose “Merge with…”.</p></div>`;
  $$('[data-p]',m).forEach(b=>b.onclick=()=>{S.person=+b.dataset.p;vPeople(m)});
  $$('[data-thing]',m).forEach(b=>b.onclick=()=>{go('things');S.thing='pet';vThings($('#main'))});
}
function vThings(m){
  const items=visibleItems();
  if(S.thing){const res=items.filter(i=>i.k===S.thing);$('#ttl').textContent=TAGS[S.thing][0];m.innerHTML=`<div class="pad"><button class="btn" id="back" style="margin-bottom:16px">${ic('left')} Things</button>${gridHTML(res,'month')}</div>`;$('#back',m).onclick=()=>go('things');bindGrid($('.pad',m),res,'month');return}
  m.innerHTML=`<div class="pad"><p class="muted" style="margin-top:0">Recognized on this device: people, pets, cars, food, documents, landscapes and more.</p><div class="cards">${Object.keys(TAGS).map(k=>{const s=items.find(i=>i.k===k);return s?`<div class="album" data-k="${k}"><div class="cv">${ph(s)}</div><b>${TAGS[k][0]}</b><small>${fmtN(items.filter(i=>i.k===k).length)} · also “${TAGS[k][1]}”</small></div>`:''}).join('')}</div></div>`;
  $$('[data-k]',m).forEach(b=>b.onclick=()=>{S.thing=b.dataset.k;vThings(m)});
}
function vPlaces(m){
  const items=visibleItems().filter(i=>i.gps);
  if(S.place){const res=items.filter(i=>i.place.n===S.place);$('#ttl').textContent=S.place;m.innerHTML=`<div class="pad"><button class="btn" id="back" style="margin-bottom:16px">${ic('left')} Places</button>${gridHTML(res,'day')}</div>`;$('#back',m).onclick=()=>go('places');bindGrid($('.pad',m),res,'day');return}
  const W=1000,Hh=460;const pt=p=>[((p.lon+180)/360)*W,((90-p.lat)/180)*Hh];
  m.innerHTML=`<div class="pad"><div class="panel" style="padding:0"><svg viewBox="0 0 ${W} ${Hh}" style="display:block;width:100%;background:light-dark(#dcecf5,#0f2230)">
   <path d="M80 120c60-40 160-50 230-20s40 90 10 120-70 40-60 90-50 40-90 10-110-110-90-200ZM330 300c30-10 60 20 50 70s-20 70-50 60-30-80 0-130ZM470 90c80-30 260-40 380 10s40 90-30 110-120 0-160 40-110 10-150-30-120-100-40-130ZM500 230c40-10 70 30 60 90s-40 60-60 30-40-110 0-120ZM800 330c30-10 70 0 70 30s-50 30-70 10Z" fill="light-dark(#f4f1e6,#1d2a22)" stroke="light-dark(#cbc4ae,#2b3a30)"/>
   ${PLACES.map(p=>{const c=items.filter(i=>i.place.n===p.n).length;if(!c)return'';const[x,y]=pt(p);const r=Math.min(28,8+Math.sqrt(c));return `<g data-pl="${esc(p.n)}" style="cursor:pointer"><circle cx="${x}" cy="${y}" r="${r}" fill="#0b62f5" fill-opacity=".85" stroke="#fff" stroke-width="3"/><text x="${x}" y="${y+4}" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">${c}</text></g>`}).join('')}</svg></div>
   <div class="panel">${PLACES.map(p=>{const c=items.filter(i=>i.place.n===p.n).length;return c?`<div class="row" data-pl="${esc(p.n)}" style="cursor:pointer">${ic('pin')}<div class="tx"><b>${esc(p.n)}</b><small>${c} photos with location</small></div>${ic('right')}</div>`:''}).join('')}</div>
   <p class="muted" style="font-size:13px">Map tiles are drawn offline. Remove locations from any photo in Metadata or Privacy and security.</p></div>`;
  $$('[data-pl]',m).forEach(b=>b.onclick=()=>{S.place=b.dataset.pl;vPlaces(m)});
}
function vSimilar(m){
  const items=visibleItems();const gs={};items.forEach(i=>{if(i.sim)(gs[i.sim]=gs[i.sim]||[]).push(i)});
  const list=Object.values(gs).filter(g=>g.length>1).slice(0,30);
  const free=list.reduce((a,g)=>a+g.slice(1).reduce((b,i)=>b+i.size,0),0);
  m.innerHTML=`<div class="pad"><div class="banner info">${ic('similar')}<div style="flex:1"><b>${list.length} groups of similar photos.</b> The sharpest, best-lit one is picked to keep (green). Keeping the best in every group frees about <b>${fmtB(free)}</b>.</div><button class="btn pri sm" id="keepAll">Keep best in all</button></div>
  ${list.map((g,gi)=>`<div class="panel"><h3>${fdate(g[0].d)} · ${g.length} similar<span style="flex:1"></span><button class="btn sm" data-keep="${gi}">Keep best, delete ${g.length-1}</button><button class="btn sm ghost" data-stack="${gi}">Stack</button></h3><div class="simgrp" style="padding:10px">${g.map((i,j)=>`<div class="t ${j===0?'best':''}" data-id="${i.id}">${ph(i)}${j===0?'<span class="tl" style="background:#1f9d55">Best</span>':''}</div>`).join('')}</div></div>`).join('')}</div>`;
  $$('[data-keep]',m).forEach(b=>b.onclick=()=>{b.closest('.panel').querySelectorAll('.t:not(.best)').forEach(t=>t.classList.add('del'));b.textContent='Moved to Recently deleted';b.disabled=true});
  $$('[data-stack]',m).forEach(b=>b.onclick=()=>{toast('Stacked: shows as one photo in Library, tap to expand')});
  $('#keepAll',m).onclick=()=>{$$('.simgrp .t:not(.best)',m).forEach(t=>t.classList.add('del'));toast(`${fmtB(free)} moved to Recently deleted`,'Undo',()=>$$('.t.del',m).forEach(t=>t.classList.remove('del')))};
  $$('.simgrp .t',m).forEach(t=>t.onclick=()=>openItem(+t.dataset.id,items));
}

/* ---------- metadata explorer + organize rules ---------- */
let MF={cam:'',fmt:'',gps:'',page:1};
function vMeta(m){
  const all=visibleItems();
  const res=all.filter(i=>(!MF.cam||i.cam===MF.cam)&&(!MF.fmt||i.fmt===MF.fmt)&&(!MF.gps||(MF.gps==='yes'?i.gps:!i.gps)));
  const cams=[...new Set(all.map(i=>i.cam))],fmts=[...new Set(all.map(i=>i.fmt))];
  const rows=res.slice(0,MF.page*120);
  $('#sub').textContent=`${fmtN(res.length)} of ${fmtN(all.length)}`;
  m.innerHTML=`<div class="pad">
   <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px">
    <select class="inp" style="width:auto" id="fCam"><option value="">Any camera (${cams.length})</option>${cams.map(c=>`<option ${MF.cam===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
    <select class="inp" style="width:auto" id="fFmt"><option value="">Any format</option>${fmts.map(c=>`<option ${MF.fmt===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
    <div class="seg" id="fGps">${[['','All'],['yes','Has location'],['no','No location']].map(o=>`<button data-v="${o[0]}" class="${MF.gps===o[0]?'on':''}">${o[1]}</button>`).join('')}</div>
    <span style="flex:1"></span><button class="btn" id="mStrip">${ic('shield')} Remove metadata from these ${fmtN(res.length)}</button><button class="btn" id="mCsv">${ic('download')} Export CSV / JSON</button></div>
   <div class="panel" style="overflow:auto"><table style="width:100%;border-collapse:collapse;font-size:13px;white-space:nowrap" id="mt">
    <thead><tr style="text-align:left;color:var(--ink2)">${['','Taken','Camera','Lens','ISO','Aperture','Shutter','Focal','Size','Dimensions','Format','Location','Copies'].map(h=>`<th style="padding:10px 12px;border-bottom:1px solid var(--line)">${h}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(i=>`<tr data-id="${i.id}" style="cursor:pointer;border-bottom:1px solid var(--line)"><td style="padding:4px 12px"><div style="width:36px;height:36px;border-radius:6px;position:relative;overflow:hidden">${ph(i)}</div></td><td>${fdate(i.d)} ${ftime(i.d)}</td><td>${esc(i.cam)}</td><td>${i.meta?esc(i.lens):'—'}</td><td style="text-align:right">${i.meta?i.iso:'—'}</td><td>${i.meta?'f/'+i.fnum:'—'}</td><td>${i.meta?i.ss:'—'}</td><td style="text-align:right">${i.meta?i.fl+' mm':'—'}</td><td style="text-align:right">${fmtB(i.size)}</td><td>${i.w}×${i.h}</td><td>${i.fmt}</td><td>${i.gps?esc(i.place.n):'<span class="muted">none</span>'}</td><td>${i.copies}</td></tr>`).join('')}</tbody></table></div>
   ${rows.length<res.length?`<button class="btn" id="more" style="margin:0 auto;display:flex">Show more (${fmtN(res.length-rows.length)} left)</button>`:''}
   <div class="sec-h"><h2>Auto-organize by metadata</h2><span class="grow"></span><button class="btn sm pri" id="runRules">Run now</button></div>
   <div class="panel">
    <div class="row">${ic('folder')}<div class="tx"><b>Folder layout on disk</b><small>Moves files into folders from their info. Preview before anything moves.</small></div><input class="inp" style="max-width:260px" value="{year}/{month} {place}"></div>
    ${[['Camera is Sony α7 IV','Album “Sony”',214],['Type is screenshot','Album “Screenshots”',all.filter(i=>i.type==='shot').length],['Place is Kyoto, Japan and year is 2023','Album “Kyoto 2023”',41],['Has a person: Maya Okafor','Album “Best of Maya”',all.filter(i=>i.p.includes(0)).length],['Is a document or receipt','Album “Receipts and documents” and hide from Library',all.filter(i=>i.k==='doc').length]].map(r=>`<div class="row"><span class="sw on"></span><div class="tx"><b>If ${r[0]}</b><small>then ${r[1]} · ${r[2]} match</small></div><button class="ib" aria-label="Edit rule">${ic('edit')}</button></div>`).join('')}
    <div class="row"><button class="btn sm">${ic('plus')} Add a rule</button><small class="muted">Rules use any field: date, camera, lens, place, person, thing, format, size, software.</small></div></div></div>`;
  $('#fCam',m).onchange=e=>{MF.cam=e.target.value;MF.page=1;vMeta(m)};$('#fFmt',m).onchange=e=>{MF.fmt=e.target.value;MF.page=1;vMeta(m)};
  $$('#fGps button',m).forEach(b=>b.onclick=()=>{MF.gps=b.dataset.v;vMeta(m)});
  $('#more',m)?.addEventListener('click',()=>{MF.page++;vMeta(m)});
  $('#mStrip',m).onclick=()=>mStrip(res.map(i=>i.id));
  $('#mCsv',m).onclick=()=>toast('Saved metadata.csv and metadata.json (mockup)');
  $('#runRules',m).onclick=()=>toast('Organized 1,284 items into 5 albums. Undo is available for 1 hour.','Undo',()=>{});
  $$('#mt tbody tr',m).forEach(r=>r.onclick=()=>openItem(+r.dataset.id,res));
}

/* ---------- hidden, trash ---------- */
function vHidden(m){
  if(S.decoy){m.innerHTML=`<div class="empty"><div class="art" style="display:grid;place-items:center;color:var(--ink2)">${ic('eyeoff',64)}</div><h2>No hidden photos</h2></div>`;return}
  if(!S.vaultOpen){m.innerHTML=`<div class="empty"><div class="art" style="display:grid;place-items:center;color:var(--acc)">${ic('lock',64)}</div><h2>Hidden is locked</h2><p class="muted">Hidden photos never show in Library, Search, memories or other apps’ photo pickers.</p><button class="btn pri" id="unl" style="margin:auto">Unlock</button></div>`;$('#unl',m).onclick=()=>lockScreen('vault');return}
  const items=ITEMS.filter(i=>i.hidden);
  m.innerHTML=`<div class="pad"><div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><span class="tag acc">${ic('lock',14)} Unlocked · locks again when you leave</span><span style="flex:1"></span><button class="btn sm" id="relock">${ic('lock')} Lock</button></div>
  <div class="panel"><div class="row"><span class="sw ${S.priv.autoHide?'on':''}" id="ah"></span><div class="tx"><b>Make new photos invisible instantly</b><small>Every new photo or video goes straight to Hidden, and is removed from the system gallery.</small></div></div></div>
  ${items.length?gridHTML(items,'month'):'<div class="empty"><h2>Nothing hidden yet</h2></div>'}</div>`;
  $('#relock',m).onclick=()=>{S.vaultOpen=false;vHidden(m)};
  $('#ah',m).onclick=()=>{S.priv.autoHide=!S.priv.autoHide;vHidden(m);toast(S.priv.autoHide?'New photos will go straight to Hidden':'New photos show in Library again')};
  bindGrid($('.pad',m),items,'month');
}
function vTrash(m){
  const items=S.decoy?[]:ITEMS.slice(30,42);
  m.innerHTML=`<div class="pad"><div class="banner info">${ic('trash')}<div style="flex:1">Items are deleted for good after 30 days. Copies on your backups follow your backup rules.</div><button class="btn sm">Restore all</button><button class="btn sm dan" id="empty">Delete all now</button></div>${items.length?`<div class="grid">${items.map(i=>tile(i).replace('</div>',`</div>`)).join('')}</div>`:'<div class="empty"><h2>Nothing deleted recently</h2></div>'}</div>`;
  $('#empty',m).onclick=()=>confirmBox('Delete 12 items for good?','They can’t be brought back from this device. Copies on your backups are not touched.','Delete for good',()=>toast('Deleted'));
}
/* ---------- backup and free up space ---------- */
const sw=(on,id,extra='')=>`<button class="sw ${on?'on':''}" id="${id}" role="switch" aria-checked="${on}" ${extra}></button>`;
function vBackup(m){
  const all=ITEMS;const B=S.bk;
  const safe=all.filter(i=>i.copies>=B.min&&i.local);const freeB=safe.reduce((a,i)=>a+i.size,0);
  const waiting=all.filter(i=>i.copies<B.min).length;
  const err=S.demo==='error';
  m.innerHTML=`<div class="pad">
  ${S.priv.offline?`<div class="banner warn">${ic('plane')}<div style="flex:1"><b>Offline mode is on</b>, so backups are paused. They’ll catch up when you turn it off.</div></div>`:''}
  ${err?`<div class="banner err">${ic('info')}<div style="flex:1"><b>Home NAS hasn’t answered for 3 hours.</b> 214 items are queued and will send by themselves. Last error: connection refused (192.168.1.40:8787). Retrying with backoff, next try in 4 min.</div><button class="btn sm" id="retry">Try now</button></div>`:''}
  <div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin-bottom:16px">
   <div class="card"><div class="muted" style="font-size:13px">Backed up on ${B.min}+ places</div><div style="font-size:30px;font-weight:700">${fmtN(all.length-waiting)}</div><div class="bar"><i style="width:${Math.round((all.length-waiting)/all.length*100)}%"></i></div><small class="muted">${fmtN(waiting)} still waiting</small></div>
   <div class="card"><div class="muted" style="font-size:13px">Can be freed from this device</div><div style="font-size:30px;font-weight:700">${fmtB(freeB)}</div><small class="muted">${fmtN(safe.length)} items confirmed on ${B.min} copies</small><br><button class="btn pri sm" id="freeNow" style="margin-top:8px">Free up ${fmtB(freeB)}</button></div>
   <div class="card"><div class="muted" style="font-size:13px">Next backup</div><div style="font-size:22px;font-weight:700;margin:6px 0">When a photo is taken</div><small class="muted">Last success: ${err?'3 hours ago':'4 min ago'} · Wi-Fi only</small></div></div>

  <div class="panel"><h3>${ic('shield')} Auto-delete from this device after backup</h3>
   <div class="row">${sw(B.autoFree,'bAuto')}<div class="tx"><b>Remove from this device once safely backed up</b><small>Only after each copy is confirmed by checksum on the destination. Never before.</small></div></div>
   <div class="row"><div class="tx"><b>Minimum confirmed copies</b><small>How many destinations must hold a verified copy first</small></div><div class="stepper"><button class="ib" id="mMinus" aria-label="Fewer">−</button><b id="minN">${B.min}</b><button class="ib" id="mPlus" aria-label="More">+</button></div></div>
   <div class="row">${sw(B.keepPreview,'bPrev')}<div class="tx"><b>Keep them visible here</b><small>A small preview stays in your Library (about 60 KB each); the full file streams from a backup when you open it.</small></div></div>
   <div class="row"><div class="tx"><b>Wait before removing</b><small>A safety window to change your mind</small></div><select class="inp" style="width:auto"><option>7 days</option><option>Right away</option><option>30 days</option></select></div>
  </div>

  <div class="panel"><h3>${ic('cloudok')} Destinations<span style="flex:1"></span><button class="btn sm pri" id="addDest">${ic('plus')} Add</button></h3>
   ${S.dests.map(d=>{const st=d.id===1&&err?'<span class="tag dan">Can’t reach</span>':d.ok?'<span class="tag ok">OK</span>':'<span class="tag">Paused</span>';return `<div class="row">${ic(d.kind==='server'?'server':d.kind==='s3'?'cloud':'folder')}<div class="tx"><b>${esc(d.name)}</b><small>${esc(d.sched)} · last: ${esc(d.id===1&&err?'3 hours ago':d.last)} · ${fmtN(d.count)} items · encrypted end-to-end</small></div>${st}<button class="btn sm ghost" data-test="${d.id}">Test</button></div>`}).join('')}
  </div>

  <div class="panel"><h3>${ic('calendar')} Schedule and conditions</h3>
   <div class="row"><div class="tx"><b>Backblaze B2 schedule</b><small>Every N minutes, hours, days, weeks or months, on save, or a cron expression</small></div><select class="inp" style="width:auto"><option>Daily at 2:00 AM</option><option>Every 6 hours</option><option>On every new photo</option><option>Weekly</option><option>Custom cron…</option></select></div>
   <div class="row">${sw(B.wifi,'bWifi')}<div class="tx"><b>Only on Wi-Fi</b></div></div>
   <div class="row">${sw(B.charging,'bChg')}<div class="tx"><b>Only while charging</b></div></div>
   <div class="row"><div class="tx"><b>Keep</b><small>Retention on each destination</small></div><select class="inp" style="width:auto"><option>Everything, forever</option><option>Daily for 7 days, weekly for 4, monthly for 12</option><option>Last 30 versions</option></select></div>
   <div class="row">${sw(true,'bEnc','disabled')}<div class="tx"><b>Encrypt backups</b><small>XChaCha20-Poly1305, keys never leave your devices. You can turn this off per destination.</small></div></div>
  </div>
  <div class="panel"><h3>${ic('refresh')} History</h3>${['Today 6:21 PM · Home NAS · 3 new items · 9.2 MB','Today 2:00 AM · Backblaze B2 · 41 items · 288 MB','Yesterday 6:02 PM · Home NAS · 12 items','Dec 4 · Backblaze B2 · skipped, nothing changed'].map(h=>`<div class="row"><span class="dot ok">✓</span><div class="tx">${h}</div></div>`).join('')}
   <div class="row"><button class="btn sm">${ic('download')} Restore…</button><small class="muted">Checks integrity first and offers a dry run.</small></div></div></div>`;
  const B2=S.bk;
  $('#bAuto',m).onclick=()=>{B2.autoFree=!B2.autoFree;vBackup(m)};$('#bPrev',m).onclick=()=>{B2.keepPreview=!B2.keepPreview;vBackup(m)};
  $('#bWifi',m).onclick=()=>{B2.wifi=!B2.wifi;vBackup(m)};$('#bChg',m).onclick=()=>{B2.charging=!B2.charging;vBackup(m)};
  $('#mMinus',m).onclick=()=>{B2.min=Math.max(1,B2.min-1);vBackup(m)};$('#mPlus',m).onclick=()=>{B2.min=Math.min(3,B2.min+1);vBackup(m);if(B2.min===3)toast('3 copies needs 3 destinations. Add one, or nothing will be freed.')};
  $('#freeNow',m).onclick=()=>confirmBox(`Free up ${fmtB(freeB)}?`,`${fmtN(safe.length)} items are confirmed on ${B.min} backups. They’ll be removed from this device${B.keepPreview?' but stay visible as previews':''}. You can bring any of them back from a backup.`,'Free up space',()=>{safe.forEach(i=>i.local=false);toast(`${fmtB(freeB)} freed. Cloud icons show what lives on backups only.`);vBackup(m)});
  $$('[data-test]',m).forEach(b=>b.onclick=()=>mTest(S.dests.find(d=>d.id===+b.dataset.test).name,err&&b.dataset.test==='1'));
  $('#addDest',m).onclick=()=>mAddDest();
  $('#retry',m)?.addEventListener('click',()=>toast('Still can’t reach Home NAS. Next try in 8 min.'));
}

/* ---------- devices, linking, transfer ---------- */
function vDevices(m){
  m.innerHTML=`<div class="pad">
  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px"><button class="btn pri" id="link">${ic('qr')} Link a device</button><button class="btn" id="sendSel">${ic('upload')} Send photos</button><button class="btn" id="recv">${ic('download')} Receive</button></div>
  <div class="panel"><h3>${ic('devices')} Linked devices</h3>
  ${S.devices.map(d=>`<div class="row">${ic(d.type==='server'?'server':'devices')}<div class="tx"><b>${esc(d.name)}</b><small>${d.type} · ${d.conn} · last seen ${d.seen}</small></div><span class="tag ok">Connected</span><button class="btn sm ghost" data-t="${d.id}">Test connection</button><button class="ib" data-ren="${d.id}" aria-label="Rename">${ic('edit')}</button><button class="btn sm ghost" data-rev="${d.id}">Revoke</button></div>`).join('')||'<div class="row muted">No linked devices yet.</div>'}
  ${S.devices.length?`<div class="row"><span class="tx"></span><button class="btn sm dan" id="revAll">Revoke all</button></div>`:''}</div>
  <div class="panel"><h3>${ic('server')} FluidGallery server (Home NAS)</h3>
   <div class="row"><div class="tx"><b>Version 0.1.0 · up 12 days</b><small>Docker on Synology · uses 24 MB of RAM idle · stores only encrypted data it can’t read</small></div><span class="tag ok">Healthy</span></div>
   <div class="row"><div class="tx"><b>Hosts the web version</b><small>https://photos.home.example · sign-in with password + two-step code</small></div><button class="btn sm ghost" id="openAdmin">Admin page</button><button class="btn sm ghost" id="totp">Two-step sign-in</button></div>
   <div class="row"><div class="tx"><b>Runs scheduled backups and sync</b><small>Queue: 0 waiting · last job 4 min ago</small></div></div></div>
  <div class="panel"><h3>${ic('wifi')} How linking works</h3><div class="row"><div class="tx"><small>Open FluidGallery on the other device → Settings → Link a device → Find nearby, Scan QR code or type it in → check the 6-digit code matches → Test → done. Every link is TLS 1.3 with the device’s certificate pinned, and each device gets its own key you can revoke.</small></div></div></div></div>`;
  $('#link',m).onclick=()=>mLink();
  $('#sendSel',m).onclick=()=>{if(!S.sel.size)toast('Select photos in Library first, then choose Send to device');else mSend([...S.sel])};
  $('#recv',m).onclick=()=>mRecv();
  $$('[data-t]',m).forEach(b=>b.onclick=()=>mTest(S.devices.find(d=>d.id===+b.dataset.t).name));
  $$('[data-rev]',m).forEach(b=>b.onclick=()=>{const d=S.devices.find(x=>x.id===+b.dataset.rev);confirmBox(`Revoke ${d.name}?`,'It loses access right away and its key is rotated out. Photos already on it stay there.','Revoke',()=>{S.devices=S.devices.filter(x=>x!==d);vDevices(m);toast(`${d.name} revoked`)})});
  $$('[data-ren]',m).forEach(b=>b.onclick=()=>{const d=S.devices.find(x=>x.id===+b.dataset.ren);promptBox('Rename device',d.name,v=>{d.name=v;vDevices(m)})});
  $('#revAll',m)?.addEventListener('click',()=>confirmBox('Revoke all devices?','Every linked device loses access immediately.','Revoke all',()=>{S.devices=[];vDevices(m)}));
  $('#totp',m).onclick=()=>mTotp();$('#openAdmin',m).onclick=()=>toast('Opens the server’s admin page in your browser (mockup)');
}

/* ---------- converter ---------- */
let CONVQ=[];
function vConverter(m){
  const q=CONVQ.map(byId).filter(Boolean);
  const hasV=q.some(i=>i.type==='video'),hasI=q.some(i=>i.type!=='video');
  m.innerHTML=`<div class="pad">
  <label class="card" style="display:grid;place-items:center;text-align:center;border-style:dashed;padding:30px;cursor:pointer;margin-bottom:16px">${ic('upload',36)}<b style="margin-top:8px">Drop photos or videos here, or choose files</b><small class="muted">Or select items in Library and choose Convert. Everything runs on this device.</small><input type="file" multiple accept="image/*,video/*" id="cf" class="sr"></label>
  <div class="cards" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))">
   <div class="panel" style="margin:0"><h3>${ic('photos')} Images</h3><div style="padding:16px">
    <div class="field"><label>Convert to</label><div class="seg" id="imgFmt">${['JPEG','PNG','WebP','AVIF','JPEG XL','HEIC','TIFF','GIF'].map((f,i)=>`<button class="${i===0?'on':''}">${f}</button>`).join('')}</div></div>
    <div class="field"><label>Quality <span id="qv">85</span></label><input type="range" min="40" max="100" value="85" id="qr"></div>
    <div class="field"><label>Size</label><select class="inp"><option>Keep original size</option><option>Long edge 3840 px</option><option>Long edge 2048 px</option><option>Long edge 1080 px</option><option>Custom…</option></select></div></div></div>
   <div class="panel" style="margin:0"><h3>${ic('film')} Videos and GIFs</h3><div style="padding:16px">
    <div class="field"><label>Convert to</label><div class="seg" id="vidFmt">${['MP4 (H.264)','MP4 (H.265)','WebM (AV1)','MOV','GIF','Audio only'].map((f,i)=>`<button class="${i===0?'on':''}">${f}</button>`).join('')}</div></div>
    <div class="field"><label>Resolution</label><select class="inp"><option>Keep</option><option>4K</option><option>1080p</option><option>720p</option></select></div>
    <div class="field"><label>Frame rate</label><select class="inp"><option>Keep</option><option>60</option><option>30</option><option>24</option></select></div></div></div>
   <div class="panel" style="margin:0"><h3>${ic('shield')} Options</h3>
    <div class="row">${sw(true,'cStrip')}<div class="tx"><b>Remove metadata</b><small>Location, camera and dates</small></div></div>
    <div class="row">${sw(true,'cKeep')}<div class="tx"><b>Keep the originals</b></div></div>
    <div class="row"><div class="tx"><b>Save to</b></div><select class="inp" style="width:auto"><option>Next to original</option><option>A new album</option><option>Choose a folder…</option></select></div></div></div>
  <div class="sec-h"><h2>Queue</h2><span class="muted">${q.length?`${q.length} items · ${hasI?'images':''}${hasI&&hasV?' and ':''}${hasV?'videos':''}`:''}</span><span class="grow"></span><button class="btn pri" id="go" ${q.length?'':'disabled'}>${ic('convert')} Convert ${q.length||''}</button></div>
  <div class="panel" id="cq">${q.length?q.slice(0,12).map(i=>`<div class="row"><div style="width:44px;height:44px;border-radius:8px;position:relative;overflow:hidden">${ph(i)}</div><div class="tx"><b>${fdate(i.d)} · ${i.fmt} → ${i.type==='video'?'MP4':'JPEG'}</b><small>${fmtB(i.size)} → about ${fmtB(i.size*.55)}</small><div class="bar" style="margin-top:6px"><i style="width:0"></i></div></div></div>`).join('')+(q.length>12?`<div class="row muted">and ${q.length-12} more</div>`:''):'<div class="row muted">Nothing queued yet.</div>'}</div></div>`;
  $$('.seg',m).forEach(s=>s.onclick=e=>{const b=e.target.closest('button');if(!b)return;$$('button',s).forEach(x=>x.classList.toggle('on',x===b))});
  $('#qr',m).oninput=e=>$('#qv',m).textContent=e.target.value;
  $$('.sw',m).forEach(s=>s.onclick=()=>s.classList.toggle('on'));
  $('#cf',m).onchange=e=>{CONVQ=ITEMS.slice(0,Math.min(8,e.target.files.length||3)).map(i=>i.id);vConverter(m);toast(`${e.target.files.length} files added (shown with sample thumbnails)`)};
  $('#go',m).onclick=()=>{let p=0;const bars=$$('#cq .bar i',m);const t=setInterval(()=>{p+=7;bars.forEach((b,j)=>b.style.width=Math.min(100,p-j*6)+'%');if(p>100+bars.length*6){clearInterval(t);toast(`Converted ${q.length} items. Saved ${fmtB(q.reduce((a,i)=>a+i.size*.45,0))}.`);CONVQ=[]}},120)};
}

/* ---------- privacy and security ---------- */
function vPrivacy(m){
  const p=S.priv;const withMeta=ITEMS.filter(i=>i.meta||i.gps).length;
  m.innerHTML=`<div class="pad">
  <div class="panel"><h3>${ic('shield')} Metadata</h3>
   <div class="row">${sw(p.stripNew,'pNew')}<div class="tx"><b>Remove metadata from new photos instantly</b><small>As soon as a photo or video is taken or saved</small></div></div>
   <div class="row" style="${p.stripNew?'':'opacity:.5'}"><div class="tx"><b>What to remove</b></div><div class="seg" id="pLvl">${[['location','Location only'],['most','All but date'],['all','Everything']].map(o=>`<button data-v="${o[0]}" class="${p.stripLevel===o[0]?'on':''}">${o[1]}</button>`).join('')}</div></div>
   <div class="row"><div class="tx"><b>Remove metadata from photos taken before…</b><small>For example everything older than a year</small></div><input type="date" class="inp" style="width:auto" id="pBefore" value="${p.stripBefore}"><button class="btn sm" id="pBeforeGo">Remove</button></div>
   <div class="row"><div class="tx"><b>Remove metadata from every photo on this device</b><small>${fmtN(withMeta)} items still have camera or location info</small></div><button class="btn sm dan" id="pAll">Remove from all</button></div>
   <div class="row">${sw(p.shareStrip,'pShare')}<div class="tx"><b>Always remove location when sharing</b></div></div></div>
  <div class="panel"><h3>${ic('eyeoff')} Hiding</h3>
   <div class="row">${sw(p.autoHide,'pHide')}<div class="tx"><b>Make new photos invisible instantly</b><small>New photos go straight to Hidden and out of the system gallery</small></div></div>
   <div class="row">${sw(p.blockShots,'pShots')}<div class="tx"><b>Block screenshots and hide in recent apps</b></div></div></div>
  <div class="panel"><h3>${ic('lock')} Lock</h3>
   <div class="row"><div class="tx"><b>Unlock with</b><small>PIN: 4 to 12 digits · Password: 12 to 64 characters</small></div><button class="btn sm" id="pChange">Change PIN or password</button></div>
   <div class="row">${sw(p.lockStart,'pStart')}<div class="tx"><b>Lock when the app opens</b></div></div>
   <div class="row"><div class="tx"><b>Lock after leaving the app</b></div><select class="inp" style="width:auto" id="pAfter">${['Immediately','1 min','5 min','15 min','Never'].map(o=>`<option ${p.lockAfter===o?'selected':''}>${o}</option>`).join('')}</select></div>
   <div class="row">${sw(p.bio,'pBio')}<div class="tx"><b>${S.plat==='windows'?'Windows Hello':S.plat==='android'?'Fingerprint or face unlock':'Biometric unlock'}</b><small>On top of your PIN or password</small></div></div>
   <div class="row">${sw(p.erase10,'pErase')}<div class="tx"><b>Erase app data after 10 wrong tries</b><small>Off by default. Warns from the 7th try. Your backups are not touched.</small></div></div></div>
  <div class="panel"><h3>${ic('key')} Decoy and panic</h3>
   <div class="row">${sw(p.decoy,'pDecoy')}<div class="tx"><b>Decoy PIN</b><small>Opens a harmless library of photos you pick. Hidden, albums and backups look empty.</small></div><button class="btn sm ghost">Choose decoy photos</button></div>
   <div class="row">${sw(p.panic,'pPanic')}<div class="tx"><b>Panic PIN</b><small>Typing it erases every photo and video on this device and destroys the keys, instantly and silently. Choose whether backups survive.</small></div><select class="inp" style="width:auto"><option>Keep my backups</option><option>Also revoke this device on backups</option></select></div></div>
  <div class="panel"><h3>${ic('plane')} Network</h3>
   <div class="row">${sw(p.offline,'pOff')}<div class="tx"><b>Offline mode (kill switch)</b><small>Blocks every connection: backups, sync, sharing links, map tiles and update checks. Nearby transfers too.</small></div></div>
   <div class="row"><div class="tx"><b>No tracking</b><small>No analytics or ads. Crash reports only if you send one. Update checks send no personal data.</small></div><span class="tag ok">Always</span></div></div></div>`;
  const t=(id,k,msg)=>$(id,m).onclick=()=>{p[k]=!p[k];if(k==='offline')return shell();vPrivacy(m);if(msg)toast(msg(p[k]))};
  t('#pNew','stripNew',v=>v?'New photos will have their metadata removed':'New photos keep their metadata');t('#pHide','autoHide',v=>v?'New photos go straight to Hidden':'New photos show in Library');
  t('#pShots','blockShots');t('#pStart','lockStart');t('#pBio','bio');t('#pDecoy','decoy');t('#pPanic','panic');t('#pShare','shareStrip');t('#pOff','offline');
  $('#pErase',m).onclick=()=>{if(!p.erase10)confirmBox('Erase after 10 wrong tries?','Anyone can wipe this app by guessing wrong 10 times. Backups are not touched.','Turn on',()=>{p.erase10=true;vPrivacy(m)});else{p.erase10=false;vPrivacy(m)}};
  $$('#pLvl button',m).forEach(b=>b.onclick=()=>{p.stripLevel=b.dataset.v;vPrivacy(m)});
  $('#pAfter',m).onchange=e=>p.lockAfter=e.target.value;
  $('#pBefore',m).onchange=e=>p.stripBefore=e.target.value;
  $('#pBeforeGo',m).onclick=()=>{if(!p.stripBefore)return toast('Pick a date first');const d=new Date(p.stripBefore+'T00:00');mStrip(ITEMS.filter(i=>i.d<d).map(i=>i.id))};
  $('#pAll',m).onclick=()=>mStrip(ITEMS.map(i=>i.id));
  $('#pChange',m).onclick=()=>mSetSecret();
}

/* ---------- settings ---------- */
function vSettings(m){
  const u=S.upd,pl=PLAT[S.plat];
  m.innerHTML=`<div class="pad">
  <div class="panel"><h3>${ic('palette')} Appearance</h3>
   <div class="row"><div class="tx"><b>Theme</b></div><div class="seg" id="thm">${['system','light','dark'].map(t=>`<button data-v="${t}" class="${S.theme===t?'on':''}">${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div></div>
   <div class="row"><div class="tx"><b>Language</b><small>More languages are on the way</small></div><select class="inp" style="width:auto"><option>English</option></select></div>
   <div class="row"><div class="tx"><b>Keyboard shortcuts</b></div><button class="btn sm" id="keys">Show</button></div></div>
  <div class="panel"><h3>${ic('sparkle')} Smart features (on this device)</h3>
   ${[['faces','Find faces and group people','YuNet + face embeddings · 4 MB'],['objects','Recognize things (cars, pets, food, documents…)','MobileNet-class model · 6 MB'],['similar','Find similar photos','Perceptual hashes · built in'],['bgremove','Remove backgrounds and select subjects','Segmentation model · 9 MB, downloaded when first used']].map(a=>`<div class="row">${sw(S.ai[a[0]],'ai_'+a[0])}<div class="tx"><b>${a[1]}</b><small>${a[2]}</small></div></div>`).join('')}
   <div class="row"><div class="tx"><small>Models run offline and never upload photos. Indexing pauses on low battery.</small></div></div></div>
  <div class="panel"><h3>${ic('folder')} Library</h3>
   <div class="row"><div class="tx"><b>${S.plat==='android'?'Folders shown':'Watched folders'}</b><small>${S.plat==='android'?'Camera, Screenshots, Downloads, WhatsApp Images':'~/Pictures · /mnt/photos/DCIM'}</small></div><button class="btn sm">Change</button></div>
   <div class="row"><div class="tx"><b>Live photos</b><small>Keep the photo and its short video together</small></div><span class="tag ok">On</span></div>
   <div class="row"><div class="tx"><b>Profiles</b><small>Separate libraries and locks, for example Personal and Work</small></div><button class="btn sm">Manage</button></div></div>
  <div class="panel" id="about"><h3>${logo(22)} About and updates</h3>
   <div class="row"><div class="tx"><b>FluidGallery 0.1.0</b><small>Installed from: ${pl.inst} · ${pl.n} · last checked ${u.last}</small></div><button class="btn sm" id="chk">${ic('refresh')} Check for updates</button></div>
   <div id="updBox"></div>
   <div class="row"><div class="tx"><b>Check automatically</b></div><div class="seg" id="uAuto">${[['daily','Daily'],['weekly','Weekly'],['manual','Manual only']].map(o=>`<button data-v="${o[0]}" class="${u.auto===o[0]?'on':''}">${o[1]}</button>`).join('')}</div></div>
   <div class="row"><div class="tx"><b>When an update is found</b></div><div class="seg" id="uMode">${[['notify','Notify me'],['download','Download, then ask']].map(o=>`<button data-v="${o[0]}" class="${u.mode===o[0]?'on':''}">${o[1]}</button>`).join('')}</div></div>
   <div class="row"><div class="tx"><b>Channel</b><small>Beta gets pre-releases first</small></div><div class="seg" id="uCh">${[['stable','Stable'],['beta','Beta']].map(o=>`<button data-v="${o[0]}" class="${u.channel===o[0]?'on':''}">${o[1]}</button>`).join('')}</div></div>
   <div class="row"><div class="tx"><b>How it updates here</b><small>${pl.upd}</small></div></div>
   <div class="row">${ic('shield')}<div class="tx"><b style="color:var(--ok)">Matches the official FluidGallery key</b><small>Release key fingerprint (mockup value): 7F3A 19C2 0B4E 8D61 A5F0 &nbsp;2C9B 44E7 1D08 63AA 5B12</small></div><button class="btn sm ghost" id="cpFp">${ic('copy')} Copy</button></div>
   <div class="row"><div class="tx"><b>Diagnostics</b><small>Version, platform and settings, without photos, names, places or keys</small></div><button class="btn sm" id="diag">${ic('copy')} Copy diagnostics</button></div></div></div>`;
  $$('#thm button',m).forEach(b=>b.onclick=()=>{setTheme(b.dataset.v);vSettings(m)});
  const segs=(id,k)=>$$(id+' button',m).forEach(b=>b.onclick=()=>{u[k]=b.dataset.v;vSettings(m)});segs('#uAuto','auto');segs('#uMode','mode');segs('#uCh','channel');
  Object.keys(S.ai).forEach(k=>$('#ai_'+k,m).onclick=()=>{S.ai[k]=!S.ai[k];vSettings(m)});
  $('#keys',m).onclick=()=>mKeys();
  $('#cpFp',m).onclick=()=>copy('7F3A19C20B4E8D61A5F02C9B44E71D0863AA5B12','Fingerprint copied');
  $('#diag',m).onclick=()=>copy('FluidGallery 0.1.0 · '+pl.n+' · mockup','Diagnostics copied (no private data)');
  $('#chk',m).onclick=()=>checkUpdate(m);
}
function checkUpdate(m){
  const box=$('#updBox',m);
  if(S.priv.offline){box.innerHTML=`<div class="row"><div class="tx"><b>Offline mode is on</b><small>Turn it off to check for updates.</small></div></div>`;return}
  box.innerHTML=`<div class="row"><span class="dot run"></span><div class="tx">Checking GitHub Releases…</div></div>`;
  setTimeout(()=>{S.upd.last='Just now';box.innerHTML=`<div class="row" style="align-items:flex-start">${ic('update')}<div class="tx"><b>FluidGallery 0.2.0 is available</b><small>Released Dec 5 · 7.8 MB${S.plat==='linux'?' (delta: 1.9 MB)':''}</small><ul style="margin:6px 0 0;padding-left:18px;font-size:13px"><li>feat: split a video into parts in one step</li><li>feat: decade view loads 3× faster</li><li>fix: HEIC live photos lost their motion after rotate</li></ul></div><button class="btn pri sm" id="updNow">Update now</button></div>`;
   $('#updNow',m).onclick=()=>{const steps=['Backing up your library database','Downloading 0.2.0','Checking SHA256SUMS and its signature','Installing',S.plat==='web'?'Update ready':'Restarting'];let i=0;
    const draw=()=>{box.innerHTML=`<div class="row"><ul class="steps" style="flex:1">${steps.map((s,j)=>`<li><span class="dot ${j<i?'ok':j===i?'run':''}">${j<i?'✓':''}</span>${s}${j===2&&j<i?' · <b style="color:var(--ok)">signature matches the official key</b>':''}</li>`).join('')}</ul></div>`};
    draw();const t=setInterval(()=>{i++;draw();if(i>=steps.length){clearInterval(t);box.innerHTML+=`<div class="row"><div class="tx"><b>${S.plat==='web'?'Update ready':'Updated to 0.2.0'}</b><small>If anything had failed, the previous version and your data would be restored automatically.</small></div><button class="btn pri sm" onclick="this.closest('.row').remove()">${S.plat==='web'?'Reload':'Done'}</button></div>`}},700)}},900);
}
function setTheme(t){S.theme=t;if(t==='system')document.documentElement.removeAttribute('data-theme');else document.documentElement.dataset.theme=t}
function copy(txt,msg){try{navigator.clipboard.writeText(txt).then(()=>toast(msg),()=>toast(msg))}catch(e){toast(msg)}}
/* ---------- overlays ---------- */
function overlay(cls,html){closeOv();const o=document.createElement('div');o.className='ov '+cls;o.id='ov';o.innerHTML=html;$('#app').append(o);return o}
function closeOv(){if(PL)PL.stop();$('#ov')?.remove()}

/* ---------- photo viewer ---------- */
let VW=null;
function openViewer(it,list){
  VW={it,list:list&&list.length?list:[it],zoom:1,info:!S.phone&&window.innerWidth>1000};
  drawViewer();
}
function drawViewer(){
  const it=VW.it,ar=it.w/it.h;
  const o=overlay('viewer',`<div class="vbar"><button class="ib" id="vClose" aria-label="Close">${ic('left')}</button><div class="ttl"><b>${fdate(it.d)}</b><small>${ftime(it.d)} · ${esc(it.place.n)}</small></div>
   <button class="ib" id="vFav" aria-label="Favorite" style="${it.fav?'color:#ff5a7a':''}">${ic('heart')}</button><button class="ib" id="vShare" aria-label="Share">${ic('share')}</button><button class="ib" id="vEdit" aria-label="Edit (E)">${ic('edit')}</button>
   <button class="ib" id="vZo" aria-label="Zoom out">${ic('zoomout')}</button><button class="ib" id="vZi" aria-label="Zoom in">${ic('zoomin')}</button><button class="ib" id="vCap" title="Save what you see as a new photo (upscaled)" aria-label="Capture view">${ic('frame')}</button>
   <button class="ib" id="vHide" aria-label="Hide">${ic('eyeoff')}</button><button class="ib" id="vDel" aria-label="Delete">${ic('trash')}</button><button class="ib ${VW.info?'on':''}" id="vInfo" aria-label="Info (I)">${ic('info')}</button></div>
   <div class="vbody"><div class="vstage" id="vStage"><div class="vimg" id="vImg" style="aspect-ratio:${ar};height:${ar>1.2?'auto':'100%'};width:${ar>1.2?'min(100%,1200px)':'auto'};transform:scale(${VW.zoom});transition:transform .2s">${ph(it)}</div>
    ${it.type==='live'?`<div class="live-pill" id="live">${ic('live',14)} LIVE <small style="font-weight:500;opacity:.8">hold to play</small></div>`:''}
    ${!it.local?`<div class="live-pill" style="top:auto;bottom:12px">${ic('cloud',14)} Full quality streaming from Home NAS</div>`:''}
    <button class="vnav l" id="vPrev" aria-label="Previous">${ic('left')}</button><button class="vnav r" id="vNext" aria-label="Next">${ic('right')}</button></div>
    ${VW.info?infoPanel(it):''}</div>`);
  $('#vClose',o).onclick=closeOv;
  $('#vInfo',o).onclick=()=>{VW.info=!VW.info;drawViewer()};
  $('#vPrev',o).onclick=()=>stepViewer(-1);$('#vNext',o).onclick=()=>stepViewer(1);
  $('#vEdit',o).onclick=()=>openEditor(it);
  $('#vShare',o).onclick=()=>mShare([it.id]);
  $('#vFav',o).onclick=()=>{it.fav=!it.fav;drawViewer()};
  $('#vZi',o).onclick=()=>{VW.zoom=Math.min(4,VW.zoom*1.5);$('#vImg',o).style.transform=`scale(${VW.zoom})`};
  $('#vZo',o).onclick=()=>{VW.zoom=Math.max(1,VW.zoom/1.5);$('#vImg',o).style.transform=`scale(${VW.zoom})`};
  $('#vCap',o).onclick=()=>captureStill(it,VW.zoom>1?`zoomed ${VW.zoom.toFixed(1)}×`:'full view');
  $('#vHide',o).onclick=()=>{it.hidden=true;closeOv();shell();toast('Hidden','Undo',()=>{it.hidden=false;shell()})};
  $('#vDel',o).onclick=()=>{ITEMS=ITEMS.filter(i=>i!==it);closeOv();shell();toast('Moved to Recently deleted','Undo',()=>{ITEMS.push(it);ITEMS.sort((a,b)=>b.d-a.d);shell()})};
  const lv=$('#live',o);if(lv){const play=()=>{const im=$('#vImg',o);im.classList.remove('live-anim');void im.offsetWidth;im.classList.add('live-anim')};lv.onpointerdown=play;lv.onclick=play}
  $('#vStage',o).onwheel=e=>{e.preventDefault();VW.zoom=Math.max(1,Math.min(4,VW.zoom*(e.deltaY<0?1.15:1/1.15)));$('#vImg',o).style.transform=`scale(${VW.zoom})`};
  bindInfo(o,it);
}
function stepViewer(d){const L=VW.list;const i=L.indexOf(VW.it);const n=L[i+d];if(!n)return;if(n.type==='video'||n.type==='gif')return openPlayer(n,L);VW.it=n;VW.zoom=1;drawViewer()}
function infoPanel(it){
  const ppl=it.p.map(p=>PEOPLE[p].n);
  const dl=a=>`<dl>${a.filter(Boolean).map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  return `<aside class="info" id="info"><h3>Info<span style="flex:1"></span><button class="btn sm" id="iStrip">${ic('shield')} Remove metadata</button></h3>
   <div style="padding:0 16px 8px"><input class="inp" placeholder="Add a caption" aria-label="Caption"></div>
   ${ppl.length?`<h5>People</h5><div style="padding:0 16px 8px;display:flex;gap:6px;flex-wrap:wrap">${ppl.map(n=>`<span class="tag">${esc(n)}</span>`).join('')}</div>`:''}
   <h5>Things found</h5><div style="padding:0 16px 8px;display:flex;gap:6px;flex-wrap:wrap">${TAGS[it.k].map(t=>`<span class="tag">${t}</span>`).join('')}</div>
   ${it.gps?`<h5>Location</h5><div class="mapbox" aria-label="Map"></div>${dl([['Place',esc(it.place.n)],['GPS',`${it.place.lat.toFixed(4)}, ${it.place.lon.toFixed(4)}`],['Altitude',ri(5,1800)+' m']])}`:`<h5>Location</h5><dl><dt>GPS</dt><dd class="muted">None</dd></dl>`}
   <h5>Camera</h5>${it.meta?dl([['Make / model',esc(it.cam)],['Lens',esc(it.lens)],['Exposure',`${it.ss} s · f/${it.fnum} · ISO ${it.iso}`],['Focal length',`${it.fl} mm (35 mm eq.)`],['Flash','Off, did not fire'],['White balance','Auto'],['Metering','Center-weighted'],['Exposure bias','0 EV']]):'<dl><dt>Camera info</dt><dd class="muted">None (removed or screenshot)</dd></dl>'}
   <h5>File</h5>${dl([['Name',`IMG_${String(it.id).padStart(5,'0')}.${it.fmt.split(' ')[0].toLowerCase()}`],['Format',it.fmt],['Size',fmtB(it.size)],['Dimensions',`${it.w} × ${it.h} (${(it.w*it.h/1e6).toFixed(1)} MP)`],['Color','Display P3 · 10-bit'],it.dur?['Duration',fdur(it.dur)]:null,['Folder',S.plat==='windows'?'Pictures\\Camera':'/DCIM/Camera'],['SHA-256','9c1e…'+String(it.id*7919).slice(-6)]])}
   <h5>Dates</h5>${dl([['Taken',`${fdate(it.d)} ${ftime(it.d)}`],['Time zone','UTC−07:00'],['Digitized',fdate(it.d)],['Modified',fdate(it.d)],['Added to library',fdate(new Date(+it.d+864e5))]])}
   <h5>Software and extra</h5>${dl([['Software',it.cam==='Screenshot'?'System screenshot':it.cam+' camera app'],['XMP / IPTC','Rating 0 · no keywords'],it.type==='live'?['Live pair',`IMG_${it.id}.MOV · 3.0 s`]:null,['Unique ID',`${(it.id*2654435761>>>0).toString(16)}-…`]])}
   <h5>Backups</h5>${dl([['On this device',it.local?'Full file':'Preview only'],['Confirmed copies',`${it.copies} of ${S.bk.min} needed`],['Home NAS',it.copies>=1?'✓ verified':'Queued'],['Backblaze B2',it.copies>=2?'✓ verified':'Waiting']])}
   <div style="padding:8px 16px 20px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn sm" id="iEditMeta">${ic('edit')} Edit date or place</button><button class="btn sm" id="iCopy">${ic('copy')} Copy all as JSON</button></div></aside>`;
}
function bindInfo(o,it){
  $('#iStrip',o)?.addEventListener('click',()=>mStrip([it.id]));
  $('#iCopy',o)?.addEventListener('click',()=>copy(JSON.stringify({camera:it.cam,iso:it.iso,taken:it.d}),'Metadata copied as JSON'));
  $('#iEditMeta',o)?.addEventListener('click',()=>toast('Date, time zone and place can be edited for one or many photos (mockup)'));
}
function captureStill(it,what){
  const n={...it,id:Date.now(),d:new Date(TODAY),type:'photo',fmt:'PNG',w:it.w*2,h:it.h*2,copies:0,local:true,size:it.size*1.6,meta:false,gps:false};
  ITEMS.unshift(n);
  toast(`Saved a new ${n.w}×${n.h} photo from the ${what} (enhanced 2×, no metadata)`,'Open',()=>{closeOv();openViewer(n,[n])});
}

/* ---------- photo editor ---------- */
let ED=null;
const ADJ=[['exposure','Exposure',-100,100],['contrast','Contrast',-100,100],['highlights','Highlights',-100,100],['shadows','Shadows',-100,100],['saturation','Saturation',-100,100],['warmth','Warmth',-100,100],['tint','Tint',-100,100],['vignette','Vignette',0,100],['sharpen','Sharpen',0,100],['clarity','Clarity',-100,100],['noise','Noise reduction',0,100],['blur','Blur',0,20]];
const PRESETS=[['Original',''],['Vivid','saturate(1.4) contrast(1.1)'],['Warm','sepia(.25) saturate(1.2)'],['Cool','hue-rotate(-12deg) saturate(1.1)'],['Mono','grayscale(1) contrast(1.1)'],['Noir','grayscale(1) contrast(1.5) brightness(.9)'],['Fade','contrast(.85) brightness(1.08) saturate(.8)'],['Film','sepia(.18) contrast(1.15) saturate(.9)'],['Dramatic','contrast(1.35) saturate(1.15) brightness(.92)']];
const ETOOLS=[['adjust','Adjust','sliders'],['filters','Filters','palette'],['crop','Crop','crop'],['resize','Resize','full'],['layers','Layers','layers'],['text','Text','text'],['select','Select','wand'],['remove','Remove','eraser'],['draw','Draw','brush'],['effects','Effects','sparkle']];
function openEditor(it){
  ED={it,tool:'adjust',adj:Object.fromEntries(ADJ.map(a=>[a[0],0])),preset:0,layers:[],nobg:false,ants:false,crop:false,aspect:'Free',size:{w:it.w,h:it.h,lock:true},hist:[],fut:[],sel:null};
  drawEditor();
}
function edFilter(){const a=ED.adj;return `${PRESETS[ED.preset][1]} brightness(${1+a.exposure/200+a.shadows/600}) contrast(${1+a.contrast/200+a.clarity/400-a.highlights/800}) saturate(${1+a.saturation/100}) sepia(${Math.max(0,a.warmth)/250}) hue-rotate(${a.tint/4-Math.min(0,a.warmth)/10}deg) blur(${a.blur/4}px)`}
function snap(){ED.hist.push(JSON.stringify({adj:ED.adj,preset:ED.preset,layers:ED.layers,nobg:ED.nobg}));ED.fut=[];if(ED.hist.length>100)ED.hist.shift()}
function drawEditor(){
  const it=ED.it;
  const o=overlay('editor',`<div class="vbar"><button class="ib" id="eX" aria-label="Cancel">${ic('x')}</button><div class="ttl"><b>Edit</b><small>Non-destructive: the original is always kept</small></div>
   <button class="ib" id="eU" aria-label="Undo (Ctrl+Z)">${ic('undo')}</button><button class="ib" id="eR" aria-label="Redo">${ic('redo')}</button><button class="btn sm" id="eCmp" title="Hold to compare (\\)">Compare</button><button class="btn sm" id="eRevert">Revert</button><button class="btn sm" id="eCopy">Save as copy</button><button class="btn sm pri" id="eSave">Save</button></div>
   <div class="ewrap"><div class="etools">${ETOOLS.map(t=>`<button data-t="${t[0]}" class="${ED.tool===t[0]?'on':''}">${ic(t[2])}${t[1]}</button>`).join('')}</div>
   <div class="ecanvas" id="eCv"><div class="doc ${ED.nobg?'nobg':''}" id="doc" style="aspect-ratio:${ED.size.w}/${ED.size.h}">
     <div class="bgl" style="background:${bg(it.k==='portrait'?{...it,k:'mountain'}:it)};filter:${edFilter()}"></div>
     ${ED.it.k==='portrait'?`<div class="subj" style="--skin:${PEOPLE[it.p[0]||1].skin};--shirt:${PEOPLE[it.p[0]||1].shirt};filter:${edFilter()}"></div>`:''}
     <div class="vig" style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,${ED.adj.vignette/110}))"></div>
     ${ED.ants&&ED.it.k==='portrait'?'<div class="ants"></div>':''}
     ${ED.layers.map((l,i)=>l.t==='text'?`<div class="layer txt ${ED.sel===i?'sel':''}" data-l="${i}" style="left:${l.x}%;top:${l.y}%;color:${l.c};font-size:${l.s}px;opacity:${l.o}" contenteditable="true" spellcheck="false">${esc(l.v)}</div>`:`<div class="layer img ${ED.sel===i?'sel':''}" data-l="${i}" style="left:${l.x}%;top:${l.y}%;opacity:${l.o}">${ph(byId(l.id))}</div>`).join('')}
     ${ED.crop?'<div class="crop" id="crop"><i></i><i></i><i></i><i></i></div>':''}
   </div></div>
   <aside class="eside" id="eSide">${edSide()}</aside></div>`);
  $('#eX',o).onclick=()=>{closeOv();if(VW)drawViewer()};
  $$('[data-t]',o).forEach(b=>b.onclick=()=>{ED.tool=b.dataset.t;ED.crop=b.dataset.t==='crop';drawEditor()});
  $('#eU',o).onclick=undo;$('#eR',o).onclick=redo;
  const cmp=$('#eCmp',o);cmp.onpointerdown=()=>$$('#doc .bgl,#doc .subj',o).forEach(e=>e.style.filter='none');cmp.onpointerup=cmp.onpointerleave=()=>$$('#doc .bgl,#doc .subj',o).forEach(e=>e.style.filter=edFilter());
  $('#eRevert',o).onclick=()=>{snap();ED.adj=Object.fromEntries(ADJ.map(a=>[a[0],0]));ED.preset=0;ED.layers=[];ED.nobg=false;drawEditor();toast('Back to the original')};
  $('#eSave',o).onclick=()=>mExport(false);$('#eCopy',o).onclick=()=>mExport(true);
  bindSide(o);bindLayers(o);if(ED.crop)bindCrop(o);
}
function edSide(){
  const t=ED.tool;
  if(t==='adjust')return `<h4>Adjust</h4>${ADJ.map(a=>`<label class="sl">${a[1]}<span id="v_${a[0]}">${ED.adj[a[0]]}</span><input type="range" min="${a[2]}" max="${a[3]}" value="${ED.adj[a[0]]}" data-adj="${a[0]}"></label>`).join('')}<button class="btn sm" id="auto">${ic('wand')} Auto enhance</button> <button class="btn sm" id="curves">Curves and levels</button>`;
  if(t==='filters')return `<h4>Filters</h4><div class="presets">${PRESETS.map((p,i)=>`<button data-pr="${i}" class="${ED.preset===i?'on':''}"><span class="pv"><span class="ph" style="position:absolute;inset:0;background:${bg(ED.it)};filter:${p[1]}"></span></span>${p[0]}</button>`).join('')}</div><label class="sl" style="margin-top:14px">Strength<span>100</span><input type="range" value="100"></label>`;
  if(t==='crop')return `<h4>Crop and rotate</h4><div class="seg" id="asp" style="margin-bottom:12px">${['Free','Original','1:1','4:3','16:9','9:16','4:5'].map(a=>`<button class="${ED.aspect===a?'on':''}">${a}</button>`).join('')}</div><label class="sl">Straighten<span>0°</span><input type="range" min="-45" max="45" value="0"></label><label class="sl">Perspective<span>0</span><input type="range" min="-50" max="50" value="0"></label><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm">Rotate 90°</button><button class="btn sm">Flip ↔</button><button class="btn sm">Flip ↕</button><button class="btn sm pri" id="applyCrop">Apply crop</button></div><p style="font-size:12px;color:#888">Drag the box to move it, the bottom-right corner to resize.</p>`;
  if(t==='resize')return `<h4>Resize and stretch</h4><div class="field"><label>Width (px)</label><input class="inp" id="rw" value="${ED.size.w}" inputmode="numeric"></div><div class="field"><label>Height (px)</label><input class="inp" id="rh" value="${ED.size.h}" inputmode="numeric"></div><div class="seg" id="rmode" style="margin-bottom:10px"><button class="${ED.size.lock?'on':''}" data-v="lock">Keep proportions</button><button class="${ED.size.lock?'':'on'}" data-v="free">Stretch</button></div><label style="display:flex;gap:8px;align-items:center;font-size:13px;margin-bottom:10px"><input type="checkbox" checked> Smart stretch (protects faces and subjects)</label><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-pc="50">50%</button><button class="btn sm" data-pc="200">200% (AI upscale)</button><button class="btn sm pri" id="applyRs">Apply</button></div><p style="font-size:12px;color:#888">Canvas size: add space around the photo with a color, blur or AI fill.</p>`;
  if(t==='layers')return `<h4>Layers</h4><div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap"><button class="btn sm" id="addImg">${ic('plus')} Add a photo</button><button class="btn sm" id="addTxt">${ic('text')} Add text</button><button class="btn sm">Shape</button><button class="btn sm">Sticker</button></div>${[...ED.layers].map((l,i)=>({l,i})).reverse().map(({l,i})=>`<div class="lyr" data-ls="${i}"><span class="sw2">${l.t==='img'?ph(byId(l.id)):`<span style="display:grid;place-items:center;height:100%;background:#333;font-weight:800">T</span>`}</span><span style="flex:1">${l.t==='img'?'Photo':esc(l.v)}</span><select class="inp" style="height:30px;width:90px;font-size:12px"><option>Normal</option><option>Multiply</option><option>Screen</option><option>Overlay</option></select><button class="ib" data-ldel="${i}" aria-label="Delete layer">${ic('trash')}</button></div>`).join('')}<div class="lyr"><span class="sw2">${ph(ED.it)}</span><span style="flex:1">Subject</span></div><div class="lyr"><span class="sw2" style="${ED.nobg?'background:repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/8px 8px':''}">${ED.nobg?'':ph(ED.it)}</span><span style="flex:1">Background ${ED.nobg?'(removed)':''}</span></div>${ED.sel!=null&&ED.layers[ED.sel]?`<label class="sl">Opacity<span>${Math.round(ED.layers[ED.sel].o*100)}%</span><input type="range" min="0" max="100" value="${ED.layers[ED.sel].o*100}" id="lop"></label>`:''}`;
  if(t==='text')return `<h4>Text</h4><button class="btn sm pri" id="addTxt">${ic('plus')} Add text</button><div class="field" style="margin-top:12px"><label>Font</label><select class="inp"><option>Inter</option><option>Serif</option><option>Mono</option><option>Handwriting</option></select></div><div class="field"><label>Color</label><div style="display:flex;gap:6px">${['#ffffff','#111111','#ffd23f','#ff5a4e','#17b8c4','#0b62f5'].map(c=>`<button data-tc="${c}" style="width:30px;height:30px;border-radius:50%;background:${c};border:2px solid #555" aria-label="Color ${c}"></button>`).join('')}</div></div><label class="sl">Size<span></span><input type="range" min="12" max="120" value="38" id="tsz"></label><p style="font-size:12px;color:#888">Click text on the photo to type. Drag to move. Shadow, outline, curve and background box are in the full app.</p>`;
  if(t==='select')return `<h4>Select</h4><div style="display:grid;gap:6px"><button class="btn sm pri" id="selSubj">${ic('wand')} Select subject</button><button class="btn sm" id="selSky">Select sky</button><button class="btn sm" id="selBg">Select background</button><button class="btn sm">Select people</button><button class="btn sm">Magic wand</button><button class="btn sm">Lasso</button><button class="btn sm">Brush (add / subtract)</button></div><p style="font-size:12px;color:#888;margin-top:10px">${ED.ants?'Subject selected. Adjustments, filters and effects now apply to the selection. Invert with Ctrl+Shift+I.':'On-device segmentation finds people, pets and objects.'}</p>${ED.ants?'<button class="btn sm" id="selNone">Deselect</button>':''}`;
  if(t==='remove')return `<h4>Remove</h4><div style="display:grid;gap:6px"><button class="btn sm pri" id="rmBg">${ic('sparkle')} ${ED.nobg?'Restore background':'Remove background'}</button><button class="btn sm" id="rmObj">${ic('eraser')} Erase objects (brush over them)</button><button class="btn sm">Heal spots</button><button class="btn sm">Remove people in the background</button><button class="btn sm">Remove reflections</button></div>${ED.nobg?'<div class="field" style="margin-top:12px"><label>New background</label><div style="display:flex;gap:6px;flex-wrap:wrap"><button class="btn sm">Transparent</button><button class="btn sm">Color</button><button class="btn sm">Blur</button><button class="btn sm">Another photo</button></div></div>':''}<p style="font-size:12px;color:#888">Runs on this device. Exports transparent PNG or WebP.</p>`;
  if(t==='draw')return `<h4>Draw and mark up</h4><div class="seg" style="margin-bottom:10px"><button class="on">Pen</button><button>Marker</button><button>Highlighter</button><button>Arrow</button><button>Shapes</button></div><label class="sl">Brush size<span>8</span><input type="range" min="1" max="60" value="8"></label><button class="btn sm">${ic('eye')} Blur or pixelate to redact</button>`;
  return `<h4>Effects</h4><div style="display:grid;gap:6px">${['Portrait blur (depth)','Background blur','Glow','Film grain','Duotone','Light leaks','Pixelate','Motion blur','Tilt-shift','Sky replace'].map(e=>`<button class="btn sm" data-fx>${e}</button>`).join('')}</div>`;
}
function bindSide(o){
  const s=$('#eSide',o);
  $$('[data-adj]',s).forEach(r=>{r.onpointerdown=snap;r.oninput=()=>{ED.adj[r.dataset.adj]=+r.value;$('#v_'+r.dataset.adj,s).textContent=r.value;$$('#doc .bgl,#doc .subj',o).forEach(e=>e.style.filter=edFilter());$(".vig",o).style.background=`radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,${ED.adj.vignette/110}))`}});
  $('#auto',s)?.addEventListener('click',()=>{snap();Object.assign(ED.adj,{exposure:12,contrast:18,shadows:22,highlights:-15,saturation:14,clarity:10});drawEditor();toast('Auto enhance applied')});
  $$('[data-pr]',s).forEach(b=>b.onclick=()=>{snap();ED.preset=+b.dataset.pr;drawEditor()});
  $$('#asp button',s).forEach(b=>b.onclick=()=>{ED.aspect=b.textContent;const c=$('#crop',o);const m={'1:1':1,'4:3':4/3,'16:9':16/9,'9:16':9/16,'4:5':.8}[ED.aspect];$$('#asp button',s).forEach(x=>x.classList.toggle('on',x===b));if(c&&m){const d=$('#doc',o).getBoundingClientRect();const w=Math.min(d.width*.84,d.height*.84*m);c.style.inset='auto';c.style.left=(d.width-w)/2+'px';c.style.top=(d.height-w/m)/2+'px';c.style.width=w+'px';c.style.height=w/m+'px'}});
  $('#applyCrop',s)?.addEventListener('click',()=>{ED.crop=false;ED.tool='adjust';drawEditor();toast('Cropped (you can change it again any time)')});
  const rw=$('#rw',s),rh=$('#rh',s);
  if(rw){const ar=ED.size.w/ED.size.h;rw.oninput=()=>{if(ED.size.lock)rh.value=Math.round(rw.value/ar)};rh.oninput=()=>{if(ED.size.lock)rw.value=Math.round(rh.value*ar)};
   $$('#rmode button',s).forEach(b=>b.onclick=()=>{ED.size.lock=b.dataset.v==='lock';drawEditor()});
   $$('[data-pc]',s).forEach(b=>b.onclick=()=>{rw.value=Math.round(ED.size.w*b.dataset.pc/100);rh.value=Math.round(ED.size.h*b.dataset.pc/100)});
   $('#applyRs',s).onclick=()=>{ED.size.w=+rw.value||ED.size.w;ED.size.h=+rh.value||ED.size.h;drawEditor();toast(`Resized to ${ED.size.w} × ${ED.size.h}${ED.size.lock?'':' (stretched)'}`)}}
  $('#addImg',s)?.addEventListener('click',()=>{snap();ED.layers.push({t:'img',id:ITEMS[ri(0,200)].id,x:60,y:8,o:1});ED.sel=ED.layers.length-1;drawEditor()});
  $$('#addTxt',s).forEach(b=>b.onclick=()=>{snap();ED.layers.push({t:'text',v:'Lisbon, summer',x:10,y:10,c:'#ffffff',s:38,o:1});ED.sel=ED.layers.length-1;drawEditor()});
  $$('[data-ldel]',s).forEach(b=>b.onclick=()=>{snap();ED.layers.splice(+b.dataset.ldel,1);ED.sel=null;drawEditor()});
  $$('[data-ls]',s).forEach(b=>b.onclick=e=>{if(e.target.closest('button,select'))return;ED.sel=+b.dataset.ls;drawEditor()});
  $('#lop',s)?.addEventListener('input',e=>{ED.layers[ED.sel].o=e.target.value/100;$(`[data-l="${ED.sel}"]`,o).style.opacity=ED.layers[ED.sel].o});
  $$('[data-tc]',s).forEach(b=>b.onclick=()=>{const l=ED.layers[ED.sel];if(l&&l.t==='text'){snap();l.c=b.dataset.tc;drawEditor()}else toast('Add or pick a text layer first')});
  $('#tsz',s)?.addEventListener('input',e=>{const l=ED.layers[ED.sel];if(l&&l.t==='text'){l.s=+e.target.value;$(`[data-l="${ED.sel}"]`,o).style.fontSize=l.s+'px'}});
  $('#selSubj',s)?.addEventListener('click',()=>{if(ED.it.k!=='portrait')return toast('No clear subject found here. Try a photo with a person or pet.');ED.ants=true;drawEditor()});$('#selNone',s)?.addEventListener('click',()=>{ED.ants=false;drawEditor()});
  $('#selSky',s)?.addEventListener('click',()=>toast('Sky selected'));$('#selBg',s)?.addEventListener('click',()=>toast('Background selected'));
  $('#rmBg',s)?.addEventListener('click',()=>{if(ED.it.k!=='portrait'&&!ED.nobg)return toast('No clear subject found here. Try a photo with a person or pet.');snap();const was=ED.nobg;$('#rmBg',s).textContent='Finding the subject…';setTimeout(()=>{ED.nobg=!was;drawEditor();if(!was)toast('Background removed')},was?0:700)});
  $('#rmObj',s)?.addEventListener('click',()=>toast('Brush over what you want gone; it’s filled in from its surroundings'));
  $$('[data-fx]',s).forEach(b=>b.onclick=()=>{b.classList.toggle('pri');toast(b.textContent+(b.classList.contains('pri')?' on':' off'))});
}
function bindLayers(o){
  $$('.layer',o).forEach(el=>{
    el.onpointerdown=e=>{const i=+el.dataset.l;ED.sel=i;$$('.layer',o).forEach(x=>x.classList.toggle('sel',x===el));if(el.isContentEditable&&e.detail>1)return;
      const doc=$('#doc',o).getBoundingClientRect();const sx=e.clientX,sy=e.clientY,ox=ED.layers[i].x,oy=ED.layers[i].y;let moved=false;
      const mv=ev=>{moved=true;ED.layers[i].x=ox+(ev.clientX-sx)/doc.width*100;ED.layers[i].y=oy+(ev.clientY-sy)/doc.height*100;el.style.left=ED.layers[i].x+'%';el.style.top=ED.layers[i].y+'%'};
      const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);if(moved)snap()};addEventListener('pointermove',mv);addEventListener('pointerup',up)};
    if(el.isContentEditable)el.oninput=()=>{ED.layers[+el.dataset.l].v=el.textContent};
  });
}
function bindCrop(o){
  const c=$('#crop',o);c.onpointerdown=e=>{const doc=$('#doc',o).getBoundingClientRect();const r=c.getBoundingClientRect();const corner=e.target===c.children[3];const sx=e.clientX,sy=e.clientY;
    c.style.inset='auto';c.style.left=(r.left-doc.left)+'px';c.style.top=(r.top-doc.top)+'px';c.style.width=r.width+'px';c.style.height=r.height+'px';
    const L=r.left-doc.left,T=r.top-doc.top,W=r.width,H=r.height;
    const mv=ev=>{const dx=ev.clientX-sx,dy=ev.clientY-sy;if(corner){c.style.width=Math.max(40,Math.min(doc.width-L,W+dx))+'px';c.style.height=Math.max(40,Math.min(doc.height-T,H+dy))+'px'}else{c.style.left=Math.max(0,Math.min(doc.width-W,L+dx))+'px';c.style.top=Math.max(0,Math.min(doc.height-H,T+dy))+'px'}};
    const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up)};addEventListener('pointermove',mv);addEventListener('pointerup',up)}
}
function undo(){if(!ED.hist.length)return;ED.fut.push(JSON.stringify({adj:ED.adj,preset:ED.preset,layers:ED.layers,nobg:ED.nobg}));Object.assign(ED,JSON.parse(ED.hist.pop()));drawEditor()}
function redo(){if(!ED.fut.length)return;ED.hist.push(JSON.stringify({adj:ED.adj,preset:ED.preset,layers:ED.layers,nobg:ED.nobg}));Object.assign(ED,JSON.parse(ED.fut.pop()));drawEditor()}
function mExport(copy_){
  modal(`<header><h2>${copy_?'Save as a copy':'Save'}</h2></header><div class="body">
   <div class="field"><label>Format</label><div class="seg" data-pick>${['Keep (JPEG)','PNG','WebP','AVIF','JPEG XL',ED.nobg?'Transparent PNG':'TIFF'].map((f,i)=>`<button class="${i===0?'on':''}">${f}</button>`).join('')}</div></div>
   <div class="field"><label>Quality</label><input type="range" min="50" max="100" value="92"></div>
   <label class="row" style="padding:8px 0;border:0"><span class="sw on" data-tog></span><span class="tx"><b>Remove metadata</b><small>Location and camera info</small></span></label>
   <p class="muted" style="font-size:13px">${copy_?'A new photo is added next to the original.':'Edits are saved on top of the original. You can revert at any time, even after a backup.'}</p></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">${copy_?'Save copy':'Save'}</button></footer>`,o=>{$('#ok',o).onclick=()=>{closeModal();closeOv();toast(copy_?'Saved as a new photo':'Saved. Original kept.');if(VW)drawViewer()}});
}
/* ---------- video player (frame accurate) ---------- */
let PL=null;
function sceneColors(it){const h=it.h;return{sunset:[`hsl(${h%40+260} 45% 30%)`,`hsl(${h%30+10} 85% 62%)`,`hsl(250 40% 14%)`],beach:[`hsl(${195+h%20} 75% 72%)`,`hsl(${185+h%20} 70% 42%)`,'#e9d3a3'],mountain:[`hsl(${200+h%25} 70% 78%)`,`hsl(${190+h%25} 60% 92%)`,`hsl(${120+h%60} 22% 32%)`],city:[`hsl(${230+h%30} 50% 12%)`,`hsl(${260+h%40} 45% 28%)`,'#0d0f16'],forest:[`hsl(${90+h%50} 45% 50%)`,`hsl(${110+h%40} 40% 32%)`,`hsl(${110+h%40} 40% 18%)`],snow:[`hsl(${205+h%15} 45% 70%)`,'#eef4fb','#f4f8ff'],portrait:[`hsl(${h} 35% 78%)`,`hsl(${(h+40)%360} 30% 58%)`,`hsl(${(h+40)%360} 30% 40%)`],food:[`hsl(${25+h%20} 35% 45%)`,`hsl(${20+h%20} 40% 30%)`,'#3a2a20'],pet:[`hsl(${100+h%60} 40% 70%)`,`hsl(${90+h%60} 35% 45%)`,`hsl(${90+h%60} 35% 30%)`],doc:['#f1f2f4','#fdfdfd','#d6d9de'],car:[`hsl(${200+h%20} 55% 75%)`,`hsl(${200+h%20} 45% 85%)`,'#4a4d52'],flowers:['hsl(110 35% 40%)','hsl(120 40% 30%)','hsl(120 40% 20%)']}[it.k]}
function drawFrame(ctx,it,f,F){
  const W=ctx.canvas.width,H=ctx.canvas.height,c=sceneColors(it),t=f/F;
  const g=ctx.createLinearGradient(0,0,0,H);g.addColorStop(0,c[0]);g.addColorStop(.6,c[1]);g.addColorStop(.61,c[2]);g.addColorStop(1,c[2]);ctx.fillStyle=g;ctx.fillRect(0,0,W,H);
  ctx.fillStyle='rgba(255,240,200,.9)';ctx.beginPath();ctx.arc(W*(.2+.6*t),H*(.35-.15*Math.sin(t*Math.PI)),H*.07,0,7);ctx.fill();
  ctx.fillStyle='rgba(0,0,0,.25)';for(let i=0;i<6;i++){const x=((i*W/5)+(f*3))%(W+200)-100;ctx.fillRect(x,H*.6-40-i*6,60,40+i*6)}
  const bx=W*((t*1.4)%1),by=H*.6+H*.12*Math.abs(Math.sin(f/9));ctx.fillStyle='#ff5a4e';ctx.beginPath();ctx.arc(bx,by-H*.05,H*.045,0,7);ctx.fill();
  ctx.fillStyle='rgba(255,255,255,.85)';ctx.font=`600 ${Math.round(H*.03)}px Inter,sans-serif`;ctx.fillText(it.place.n,W*.03,H*.94);
}
function openPlayer(it,list){
  const fps=it.type==='gif'?15:it.w>=3840?60:30;const F=Math.max(1,Math.round(it.dur*fps));
  PL={it,list:list||[it],fps,F,f:0,playing:false,speed:1,a:null,b:null,scopes:false,vol:.8,raf:0,last:0,stop(){cancelAnimationFrame(this.raf);this.playing=false}};
  const o=overlay('player',`<div class="vbar"><button class="ib" id="pX" aria-label="Close">${ic('left')}</button><div class="ttl"><b>${fdate(it.d)} · ${it.type==='gif'?'GIF':'Video'}</b><small>${it.w}×${it.h} · ${fps} fps · ${it.type==='gif'?'GIF':it.w>=3840?'HEVC Main10 · HDR10 · 48 Mb/s':'H.264 High · 12 Mb/s'} · AAC 48 kHz</small></div>
   <button class="ib" id="pShare" aria-label="Share">${ic('share')}</button><button class="ib" id="pEdit" title="Edit video (E)" aria-label="Edit video">${ic('scissors')}</button><button class="ib" id="pCap" title="Save this frame as a photo (S)" aria-label="Capture frame">${ic('camera')}</button><button class="ib" id="pScope" title="Scopes and stream info" aria-label="Scopes">${ic('scope')}</button><button class="ib" id="pInfo" aria-label="Info">${ic('info')}</button></div>
   <div class="pstage"><canvas id="pc" width="1280" height="720" aria-label="Video"></canvas>
    <div class="scopes" id="scopes" hidden><b>Histogram (RGB)</b><canvas id="hist" width="256" height="90"></canvas><div style="margin-top:8px;display:grid;grid-template-columns:auto 1fr;gap:2px 10px;color:#bbb"><span>Frame type</span><b id="ftype">I</b><span>PTS</span><b id="pts">0</b><span>Color</span><b>BT.2020 PQ</b><span>Bitrate</span><b id="br">—</b><span>Dropped</span><b>0</b></div></div></div>
   <div class="pctl"><div class="wave">${Array.from({length:120},(_,i)=>`<i style="height:${8+Math.abs(Math.sin(i*1.7)*Math.cos(i*.31))*26}px"></i>`).join('')}</div>
    <div class="tline" id="tl"><div class="strip">${Array.from({length:14},(_,i)=>`<div style="background:${bg({...it,h:(it.h+i*4)%360})}"></div>`).join('')}</div><div class="ab" id="ab" hidden></div><div class="ph-head" id="head"></div></div>
    <div class="prow"><button class="ib" id="pPlay" aria-label="Play (Space)">${ic('play')}</button>
     <button class="ib" id="pFb" title="Back 1 frame (,)" aria-label="Back one frame">${ic('fb')}</button><button class="ib" id="pFf" title="Forward 1 frame (.)" aria-label="Forward one frame">${ic('ff')}</button>
     <span class="tc" id="tc">00:00:00:00</span><span class="tc" style="color:#999" id="fn">frame 0 / ${F}</span><span style="flex:1"></span>
     <div class="seg" id="spd">${[.1,.25,.5,1,1.5,2,4].map(s=>`<button data-s="${s}" class="${s===1?'on':''}">${s}×</button>`).join('')}</div>
     <button class="btn sm" id="pA" title="Set loop start ([)">A</button><button class="btn sm" id="pB" title="Set loop end (])">B</button><button class="ib" id="pLoop" aria-label="Clear loop">${ic('loop')}</button>
     <button class="ib" aria-label="Volume">${ic('vol')}</button><button class="ib" id="pFull" aria-label="Full screen (F)">${ic('full')}</button></div>
    <div style="font-size:12px;color:#888;margin-top:6px">Space play · , . one frame · Shift+, . ten frames · ← → 5 s · J K L · [ ] loop A–B · S save frame · E edit</div></div>`);
  const cv=$('#pc',o),ctx=cv.getContext('2d');
  const draw=()=>{drawFrame(ctx,it,PL.f,PL.F);const s=PL.f/fps;const hh=Math.floor(s/3600),mm=Math.floor(s/60)%60,ss=Math.floor(s)%60,ff=PL.f%fps;
    $('#tc',o).textContent=[hh,mm,ss,ff].map(x=>String(x).padStart(2,'0')).join(':');$('#fn',o).textContent=`frame ${PL.f} / ${PL.F}`;$('#head',o).style.left=(PL.f/PL.F*100)+'%';
    if(PL.scopes&&(!PL.playing||PL.f%3===0))hist(ctx,$('#hist',o).getContext('2d'));
    if(PL.scopes){$('#ftype',o).textContent=PL.f%fps===0?'I (keyframe)':PL.f%3===0?'P':'B';$('#pts',o).textContent=PL.f*Math.round(90000/fps);$('#br',o).textContent=(10+Math.abs(Math.sin(PL.f/7))*40).toFixed(1)+' Mb/s'}};
  const seek=f=>{PL.f=Math.max(0,Math.min(PL.F,Math.round(f)));draw()};
  const loop=ts=>{if(!PL||!PL.playing)return;const dt=(ts-PL.last)/1000;PL.last=ts;PL.acc=(PL.acc||0)+dt*fps*PL.speed;const step=Math.floor(PL.acc);if(step>0){PL.acc-=step;let nf=PL.f+step;const end=PL.b??PL.F;if(nf>=end)nf=PL.a??0;PL.f=nf;draw()}PL.raf=requestAnimationFrame(loop)};
  const play=p=>{PL.playing=p??!PL.playing;$('#pPlay',o).innerHTML=ic(PL.playing?'pause':'play');if(PL.playing){PL.last=performance.now();PL.raf=requestAnimationFrame(loop)}};
  PL.seek=seek;PL.play=play;PL.draw=draw;
  $('#pX',o).onclick=closeOv;$('#pPlay',o).onclick=()=>play();
  $('#pFb',o).onclick=()=>{play(false);seek(PL.f-1)};$('#pFf',o).onclick=()=>{play(false);seek(PL.f+1)};
  $$('#spd button',o).forEach(b=>b.onclick=()=>{PL.speed=+b.dataset.s;$$('#spd button',o).forEach(x=>x.classList.toggle('on',x===b))});
  const tl=$('#tl',o);const scrub=e=>{const r=tl.getBoundingClientRect();seek((e.clientX-r.left)/r.width*PL.F)};
  tl.onpointerdown=e=>{scrub(e);const mv=ev=>scrub(ev);const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up)};addEventListener('pointermove',mv);addEventListener('pointerup',up)};
  const ab=()=>{const el=$('#ab',o);if(PL.a==null){el.hidden=true;return}el.hidden=false;el.style.left=(PL.a/PL.F*100)+'%';el.style.width=(((PL.b??PL.F)-PL.a)/PL.F*100)+'%'};PL.ab=ab;
  $('#pA',o).onclick=()=>{PL.a=PL.f;if(PL.b!=null&&PL.b<=PL.a)PL.b=null;ab()};$('#pB',o).onclick=()=>{if(PL.a==null)PL.a=0;PL.b=Math.max(PL.f,PL.a+1);ab()};$('#pLoop',o).onclick=()=>{PL.a=PL.b=null;ab()};
  $('#pScope',o).onclick=()=>{PL.scopes=!PL.scopes;$('#scopes',o).hidden=!PL.scopes;$('#pScope',o).classList.toggle('on',PL.scopes);draw()};
  $('#pCap',o).onclick=()=>{play(false);captureStill(it,`frame ${PL.f} (${$('#tc',o).textContent})`)};
  $('#pEdit',o).onclick=()=>openVEditor(it);$('#pShare',o).onclick=()=>mShare([it.id]);
  $('#pInfo',o).onclick=()=>{const ex=$('#info',o);if(ex)return ex.remove();o.querySelector('.pstage').insertAdjacentHTML('beforeend',infoPanel(it).replace('class="info"','class="info" style="position:absolute;right:0;top:0;bottom:0"'));bindInfo(o,it)};
  $('#pFull',o).onclick=()=>{try{(o.requestFullscreen?o.requestFullscreen():null)?.catch?.(()=>{})}catch(e){}};
  draw();
}
function hist(src,dst){const W=src.canvas.width,H=src.canvas.height;const d=src.getImageData(0,0,W,H).data;const r=new Uint32Array(64),g=new Uint32Array(64),b=new Uint32Array(64);for(let i=0;i<d.length;i+=4*37){r[d[i]>>2]++;g[d[i+1]>>2]++;b[d[i+2]>>2]++}
  const mx=Math.max(...r,...g,...b)||1;dst.clearRect(0,0,256,90);dst.globalCompositeOperation='lighter';[[r,'#f33'],[g,'#3f3'],[b,'#36f']].forEach(([a,c])=>{dst.fillStyle=c;for(let i=0;i<64;i++){const h=a[i]/mx*88;dst.fillRect(i*4,90-h,4,h)}});dst.globalCompositeOperation='source-over'}

/* ---------- video editor: cut parts out, split into many ---------- */
let VE=null;
function openVEditor(it){
  if(PL)PL.stop();
  const dur=it.dur||12;VE={it,dur,t:0,segs:[{a:0,b:dur,cut:false}],sel:0,inP:null,outP:null,playing:false,texts:[{a:1,b:Math.min(4,dur),v:'Day one'}],music:true,raf:0,last:0};
  drawVE();
}
function veKeptLen(){return VE.segs.filter(s=>!s.cut).reduce((a,s)=>a+s.b-s.a,0)}
function drawVE(){
  const it=VE.it,D=VE.dur;
  const o=overlay('editor',`<div class="vbar"><button class="ib" id="vx" aria-label="Close">${ic('x')}</button><div class="ttl"><b>Edit video</b><small>${fdur(D)} original · ${fdur(veKeptLen())} after cuts · ${VE.segs.filter(s=>!s.cut).length} kept part(s)</small></div>
    <button class="btn sm" id="vexp1">${ic('download')} Export as one video</button><button class="btn sm pri" id="vexpN">${ic('split')} Export parts separately</button></div>
   <div class="ewrap" style="grid-template-columns:minmax(0,1fr) 280px"><div class="ecanvas" style="background:#000"><canvas id="vc" width="960" height="540" style="width:min(100%,900px);aspect-ratio:16/9"></canvas></div>
    <aside class="eside"><h4>Tools</h4><div style="display:grid;gap:6px">
     <button class="btn sm" id="tSplit">${ic('scissors')} Split at playhead (S)</button>
     <button class="btn sm" id="tCut">${ic('trash')} ${VE.segs[VE.sel]?.cut?'Keep this part':'Cut out selected part (Del)'}</button>
     <button class="btn sm" id="tIn">Set in point (I)</button><button class="btn sm" id="tOut">Set out point (O)</button>
     <button class="btn sm" id="tRange" ${VE.inP!=null&&VE.outP!=null?'':'disabled'}>Cut out in → out ${VE.inP!=null&&VE.outP!=null?`(${fdur(VE.outP-VE.inP)})`:''}</button>
     <button class="btn sm" id="tEvery">Split every… 15 s / 60 s / custom</button></div>
     <h4 style="margin-top:14px">Also</h4><div style="display:grid;gap:6px">${['Crop and rotate','Speed (0.1× to 16×, ramps)','Stabilize','Color and filters','Text and titles','Music and voiceover','Transitions','Reverse','Mute or replace audio','Remove background noise','Picture in picture','Export frames as photos'].map(x=>`<button class="btn sm" data-x>${x}</button>`).join('')}</div></aside></div>
   <div class="vtl"><div class="prow" style="margin-bottom:8px"><button class="ib" id="vp" style="color:#fff" aria-label="Play">${ic(VE.playing?'pause':'play')}</button><span class="tc" id="vt">${fdur(VE.t)}</span><span style="flex:1"></span><span style="font-size:12px;color:#888">Striped parts are cut out. Click a part to select it.</span></div>
    <div class="track" id="trk">${VE.segs.map((s,i)=>`<div class="seg-c ${s.cut?'cut':''} ${VE.sel===i?'sel':''}" data-i="${i}" style="left:${s.a/D*100}%;width:calc(${(s.b-s.a)/D*100}% - 2px)">${s.cut?'cut out':`Part ${VE.segs.filter((x,j)=>!x.cut&&j<=i).length}`} · ${fdur(s.b-s.a)}</div>`).join('')}
     ${VE.inP!=null?`<div style="position:absolute;top:0;bottom:0;left:${VE.inP/D*100}%;width:${((VE.outP??D)-VE.inP)/D*100}%;background:rgba(255,210,63,.25);border-left:2px solid #ffd23f;border-right:${VE.outP!=null?'2px solid #ffd23f':'0'};pointer-events:none"></div>`:''}
     <div class="ph-head" id="vhead" style="left:${VE.t/D*100}%;position:absolute;top:0;bottom:0;width:2px;background:#fff"></div></div>
    <div class="track txt" style="height:30px">${VE.texts.map(t=>`<div class="seg-c" style="left:${t.a/D*100}%;width:${(t.b-t.a)/D*100}%">${esc(t.v)}</div>`).join('')}</div>
    <div class="track aud" style="height:30px"><div class="seg-c" style="left:0;width:100%">Original sound</div></div></div>`);
  const cv=$('#vc',o),ctx=cv.getContext('2d');const fps=30;
  const draw=()=>{drawFrame(ctx,it,Math.round(VE.t*fps),Math.round(D*fps));const tx=VE.texts.find(t=>VE.t>=t.a&&VE.t<=t.b);if(tx){ctx.fillStyle='#fff';ctx.font='800 54px Inter,sans-serif';ctx.textAlign='center';ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=12;ctx.fillText(tx.v,480,110);ctx.shadowBlur=0;ctx.textAlign='left'}
    $('#vt',o).textContent=fdur(VE.t)+' / '+fdur(D);$('#vhead',o).style.left=(VE.t/D*100)+'%'};
  const loop=ts=>{if(!VE.playing)return;VE.t+=(ts-VE.last)/1000;VE.last=ts;const s=VE.segs.find(x=>VE.t>=x.a&&VE.t<x.b);if(s&&s.cut)VE.t=s.b;if(VE.t>=D){VE.t=0}draw();VE.raf=requestAnimationFrame(loop)};
  $('#vp',o).onclick=()=>{VE.playing=!VE.playing;$('#vp',o).innerHTML=ic(VE.playing?'pause':'play');if(VE.playing){VE.last=performance.now();VE.raf=requestAnimationFrame(loop)}};
  const trk=$('#trk',o);
  trk.onclick=e=>{const sg=e.target.closest('.seg-c');const r=trk.getBoundingClientRect();VE.t=Math.max(0,Math.min(D,(e.clientX-r.left)/r.width*D));if(sg)VE.sel=+sg.dataset.i;VE.playing=false;drawVE()};
  $('#vx',o).onclick=()=>{VE.playing=false;closeOv()};
  $('#tSplit',o).onclick=veSplit;$('#tCut',o).onclick=veCut;
  $('#tIn',o).onclick=()=>{VE.inP=VE.t;if(VE.outP!=null&&VE.outP<=VE.inP)VE.outP=null;drawVE()};$('#tOut',o).onclick=()=>{if(VE.inP==null)VE.inP=0;VE.outP=Math.max(VE.t,VE.inP+.5);drawVE()};
  $('#tRange',o).onclick=()=>{splitAt(VE.inP);splitAt(VE.outP);VE.segs.forEach(s=>{if(s.a>=VE.inP-1e-6&&s.b<=VE.outP+1e-6)s.cut=true});VE.inP=VE.outP=null;drawVE();toast('Part cut out. The rest joins up seamlessly.')};
  $('#tEvery',o).onclick=()=>{for(let t=15;t<D;t+=15)splitAt(t);drawVE();toast(`Split into ${VE.segs.length} parts of 15 s`)};
  $$('[data-x]',o).forEach(b=>b.onclick=()=>toast(b.textContent+' (in the full app)'));
  $('#vexp1',o).onclick=()=>veExport(false);$('#vexpN',o).onclick=()=>veExport(true);
  draw();
}
function splitAt(t){const i=VE.segs.findIndex(s=>t>s.a+.2&&t<s.b-.2);if(i<0)return false;const s=VE.segs[i];VE.segs.splice(i,1,{a:s.a,b:t,cut:s.cut},{a:t,b:s.b,cut:s.cut});return i}
function veSplit(){const i=splitAt(VE.t);if(i===false)return toast('Move the playhead inside a part to split it');VE.sel=i+1;drawVE()}
function veCut(){const s=VE.segs[VE.sel];if(!s)return;s.cut=!s.cut;if(VE.segs.every(x=>x.cut)){s.cut=false;return toast('At least one part has to stay')}drawVE()}
function veExport(sep){const kept=VE.segs.filter(s=>!s.cut);
  modal(`<header><h2>${sep?`Export ${kept.length} separate videos`:'Export one video'}</h2></header><div class="body">
  ${sep?kept.map((s,i)=>`<div class="row" style="padding:8px 0">${ic('film')}<div class="tx"><b>Part ${i+1}</b><small>${fdur(s.a)} – ${fdur(s.b)} · ${fdur(s.b-s.a)}</small></div></div>`).join(''):`<p>One video, ${fdur(veKeptLen())} long, with ${VE.segs.filter(s=>s.cut).length} part(s) cut out.</p>`}
  <div class="field"><label>Quality</label><div class="seg" data-pick><button class="on">Same as original</button><button>4K</button><button>1080p</button><button>720p</button><button>Small file</button></div></div>
  <div class="field"><label>Format</label><div class="seg" data-pick><button class="on">MP4 (H.264)</button><button>MP4 (H.265)</button><button>WebM (AV1)</button><button>GIF</button></div></div>
  <p class="muted" style="font-size:13px">Cuts on keyframes are lossless and instant; others re-encode only the few frames around the cut. The original video is kept.</p></div>
  <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Export</button></footer>`,o=>{$('#ok',o).onclick=()=>{closeModal();toast(sep?`Exported ${kept.length} videos to your Library`:'Exported 1 video to your Library')}})}
/* ---------- lock screen: PIN or password (FluidTV Launcher style) ---------- */
let LK=null;
function lockScreen(mode){
  LK={mode,kind:'pin',val:'',msg:'',bad:false};drawLock();
}
function drawLock(){
  const p=S.pin,now=Date.now(),wait=p.lockUntil>now?Math.ceil((p.lockUntil-now)/1000):0;
  const isPin=LK.kind==='pin';const n=LK.val.length;
  const counter=isPin?`${n} / 12 digits`:`${n} / 64 characters`;
  const o=overlay('lock',`<div style="width:100%;max-width:380px">${logo(64)}<h2>${LK.mode==='vault'?'Unlock Hidden':'FluidGallery is locked'}</h2>
   <div class="seg" id="lkKind" style="margin:10px auto"><button data-v="pin" class="${isPin?'on':''}">PIN</button><button data-v="pw" class="${isPin?'':'on'}">Password</button></div>
   ${isPin?`<div class="dots">${Array.from({length:Math.max(4,n)},(_,i)=>`<i class="${i<n?'f':''}"></i>`).join('')}</div>`:`<input class="inp" type="password" id="lkPw" placeholder="Password" autocomplete="current-password" style="margin:14px auto 6px;display:block" value="${esc(LK.val)}">`}
   <div class="msg">${counter}</div>
   <div class="msg ${LK.bad?'bad':''}" id="lkMsg">${wait?`Too many wrong tries. Try again in ${wait} s.`:esc(LK.msg)}</div>
   ${isPin?`<div class="pad3">${[1,2,3,4,5,6,7,8,9].map(d=>`<button data-d="${d}" ${wait?'disabled':''}>${d}</button>`).join('')}<button data-d="bk" aria-label="Delete">⌫</button><button data-d="0" ${wait?'disabled':''}>0</button><button data-d="ok" aria-label="Unlock" style="background:#0b62f5">${ic('check',26)}</button></div>`:`<button class="btn pri" id="lkGo" style="margin:10px auto" ${wait?'disabled':''}>Unlock</button>`}
   ${S.priv.bio&&!wait?`<div><button class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.3);margin-top:16px" id="lkBio">${ic('key')} ${S.plat==='windows'?'Use Windows Hello':'Use fingerprint'}</button></div>`:''}
   ${LK.mode==='vault'?`<div><button class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.3);margin-top:10px" id="lkCancel">Cancel</button></div>`:''}</div>`);
  $$('#lkKind button',o).forEach(b=>b.onclick=()=>{LK.kind=b.dataset.v;LK.val='';LK.msg='';drawLock()});
  $$('[data-d]',o).forEach(b=>b.onclick=()=>lockKey(b.dataset.d));
  const pw=$('#lkPw',o);if(pw){pw.focus();pw.oninput=()=>{LK.val=pw.value;$('.msg',o).textContent=`${LK.val.length} / 64 characters`};pw.onkeydown=e=>{if(e.key==='Enter')tryUnlock()}}
  $('#lkGo',o)?.addEventListener('click',tryUnlock);
  $('#lkBio',o)?.addEventListener('click',()=>unlockOk());
  $('#lkCancel',o)?.addEventListener('click',closeOv);
  if(wait)setTimeout(()=>{if(LK&&$('#ov.lock'))drawLock()},1000);
}
function lockKey(d){
  if(S.pin.lockUntil>Date.now())return;
  if(d==='bk')LK.val=LK.val.slice(0,-1);else if(d==='ok')return tryUnlock();else if(LK.val.length<12)LK.val+=d;
  LK.msg=LK.val.length&&LK.val.length<4?`${4-LK.val.length} more digit${4-LK.val.length>1?'s':''}`:'';LK.bad=false;drawLock();
}
function tryUnlock(){
  const v=LK.val,p=S.pin;
  if(LK.kind==='pin'&&v.length<4){LK.msg='At least 4 digits';LK.bad=true;return drawLock()}
  if(v==='2580'||v==='correct horse battery')return unlockOk();
  if(v==='1111'&&S.priv.decoy){p.tries=0;S.decoy=true;S.vaultOpen=false;closeOv();S.view='library';shell();return}
  if(v==='9999'&&S.priv.panic)return panicWipe();
  p.tries++;LK.val='';LK.bad=true;
  const left=10-p.tries;
  if(S.priv.erase10&&p.tries>=10)return panicWipe();
  if(p.tries>=5){const secs=Math.min(900,30*2**(p.tries-5));p.lockUntil=Date.now()+secs*1000}
  LK.msg=S.priv.erase10&&p.tries>=7?`Wrong. ${left} tries before FluidGallery erases its data.`:p.tries>=5?'':`Wrong ${LK.kind==='pin'?'PIN':'password'}. ${5-p.tries} tries left before a wait.`;
  drawLock();
}
function unlockOk(){S.pin.tries=0;S.pin.lockUntil=0;const m=LK.mode;LK=null;closeOv();if(m==='vault'){S.vaultOpen=true;go('hidden')}else{S.decoy=false;shell()}}
function panicWipe(){
  const o=overlay('lock',`<div><div style="width:64px;height:64px;margin:0 auto;border:4px solid rgba(255,255,255,.2);border-top-color:#fff;border-radius:50%;animation:spin 1s linear infinite"></div><p style="margin-top:16px;color:#9fb0d0">Opening…</p></div><style>@keyframes spin{to{transform:rotate(360deg)}}</style>`);
  setTimeout(()=>{S.wiped=true;S.decoy=false;S.pin.tries=0;closeOv();S.view='library';shell()},1600);
}

/* ---------- generic modal helpers ---------- */
function modal(html,bind,cls=''){closeModal();const s=document.createElement('div');s.className='scrim';s.id='scrim';s.innerHTML=`<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;$('#app').append(s);
  s.onclick=e=>{if(e.target===s||e.target.closest('[data-close]'))closeModal()};
  $$('[data-pick]',s).forEach(g=>g.onclick=e=>{const b=e.target.closest('button');if(b)$$('button',g).forEach(x=>x.classList.toggle('on',x===b))});
  $$('[data-tog]',s).forEach(t=>t.onclick=()=>t.classList.toggle('on'));
  if(bind)bind(s);setTimeout(()=>$('input,button:not([data-close])',s)?.focus(),30);return s}
function closeModal(){$('#scrim')?.remove()}
function confirmBox(title,body,ok,fn,danger=true){modal(`<header><h2>${title}</h2></header><div class="body"><p style="margin:0">${body}</p></div><footer><button class="btn" data-close>Cancel</button><button class="btn ${danger?'dan':'pri'}" id="ok">${ok}</button></footer>`,s=>$('#ok',s).onclick=()=>{closeModal();fn()})}
function promptBox(title,val,fn){modal(`<header><h2>${title}</h2></header><div class="body"><input class="inp" id="pv" value="${esc(val)}"></div><footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Save</button></footer>`,s=>{const f=()=>{const v=$('#pv',s).value.trim();if(v){closeModal();fn(v)}};$('#ok',s).onclick=f;$('#pv',s).onkeydown=e=>{if(e.key==='Enter')f()}})}

/* ---------- share to many apps at once ---------- */
const TARGETS=[['Messages','#1f9d55','share'],['Signal','#3a76f0','share'],['Telegram','#2aa3e0','share'],['Matrix','#111','share'],['Email','#e5484d','share'],['Nearby device','#0b62f5','wifi'],['Home NAS','#5b616b','server'],['Save to folder','#d98a00','folder'],['Copy link','#17b8c4','link'],['Instagram','#c13584','camera'],['FluidMessages','#7b4fe0','share'],['Print','#43464d','frame']];
function mShare(ids){
  const sel=new Set();
  modal(`<header><h2>Share ${ids.length} item${ids.length>1?'s':''}</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <p class="muted" style="margin-top:0">Pick as many places as you like. They all get it at once.</p>
   <div class="targets" id="tg">${TARGETS.map((t,i)=>`<button class="target" data-i="${i}"><span class="ic" style="background:${t[1]}">${ic(t[2],22)}</span>${t[0]}</button>`).join('')}</div>
   <div class="panel" style="margin-top:16px"><div class="row"><span class="sw ${S.priv.shareStrip?'on':''}" data-tog></span><div class="tx"><b>Remove location and camera info</b></div></div>
   <div class="row"><div class="tx"><b>Size</b></div><div class="seg" data-pick><button class="on">Original</button><button>Large</button><button>Small</button></div></div>
   <div class="row"><span class="sw on" data-tog></span><div class="tx"><b>Convert HEIC to JPEG for compatibility</b></div></div></div></div>
   <footer><span class="muted" id="cnt" style="margin-right:auto;align-self:center">Nothing picked yet</span><button class="btn" data-close>Cancel</button><button class="btn pri" id="go" disabled>Send</button></footer>`,s=>{
    $$('.target',s).forEach(b=>b.onclick=()=>{const i=+b.dataset.i;sel.has(i)?sel.delete(i):sel.add(i);b.classList.toggle('on');$('#cnt',s).textContent=sel.size?[...sel].map(i=>TARGETS[i][0]).join(', '):'Nothing picked yet';const g=$('#go',s);g.disabled=!sel.size;g.textContent=sel.size>1?`Send to ${sel.size} places`:'Send'});
    $('#go',s).onclick=()=>{if(S.priv.offline&&[...sel].some(i=>i!==7)){toast('Offline mode is on. Only “Save to folder” works.');return}closeModal();toast(`Sent ${ids.length} item${ids.length>1?'s':''} to ${sel.size} place${sel.size>1?'s':''}`)};
  });
}
function mAddAlbum(ids){modal(`<header><h2>Add ${ids.length} to album</h2></header><div class="body" style="padding:8px 0">${ALBUMS.filter(a=>!a.shared).map(a=>`<div class="row" data-a="${a.id}" style="cursor:pointer"><div style="width:44px;height:44px;border-radius:8px;position:relative;overflow:hidden">${byId(a.ids[0])?ph(byId(a.ids[0])):''}</div><div class="tx"><b>${esc(a.name)}</b><small>${a.ids.length} items</small></div></div>`).join('')}</div><footer><button class="btn" id="new">${ic('plus')} New album</button><button class="btn" data-close>Cancel</button></footer>`,s=>{
  $$('[data-a]',s).forEach(r=>r.onclick=()=>{const a=ALBUMS.find(x=>x.id===+r.dataset.a);a.ids=[...new Set(ids.concat(a.ids))];closeModal();S.sel.clear();S.selMode=false;route();toast(`Added to ${a.name}`)});
  $('#new',s).onclick=()=>promptBox('New album','Untitled album',v=>{ALBUMS.unshift({id:Date.now(),name:v,ids:[...ids]});S.sel.clear();route();toast(`Created ${v}`)})})}
function mSend(ids){
  modal(`<header><h2>Send ${ids.length} to a device</h2></header><div class="body" style="padding:8px 0">${S.devices.map(d=>`<div class="row" data-d="${d.id}" style="cursor:pointer">${ic(d.type==='server'?'server':'devices')}<div class="tx"><b>${esc(d.name)}</b><small>${d.conn} · end-to-end encrypted</small></div>${ic('right')}</div>`).join('')}<div class="row" id="nb" style="cursor:pointer">${ic('wifi')}<div class="tx"><b>A nearby device that isn’t linked</b><small>One-time transfer with a 6-digit code</small></div></div></div><footer><button class="btn" data-close>Cancel</button></footer>`,s=>{
    $$('[data-d]',s).forEach(r=>r.onclick=()=>{const d=S.devices.find(x=>x.id===+r.dataset.d);$('.body',s).innerHTML=`<div style="padding:18px"><b>Sending to ${esc(d.name)}…</b><div class="bar" style="margin:10px 0"><i id="sb" style="width:0"></i></div><small class="muted" id="st">Starting · originals, full quality, with Live photo motion</small></div>`;let p=0;const t=setInterval(()=>{p+=9;const b=$('#sb',s);if(!b)return clearInterval(t);b.style.width=Math.min(100,p)+'%';$('#st',s).textContent=`${Math.min(ids.length,Math.round(ids.length*p/100))} of ${ids.length} · ${d.conn}`;if(p>=100){clearInterval(t);closeModal();toast(`${ids.length} sent to ${d.name}, checksums verified`)}},150)});
    $('#nb',s).onclick=()=>{closeModal();mLink('nearby')};
  });
}
function mStrip(ids){
  const n=ids.length,its=ids.map(byId).filter(Boolean);const g=its.filter(i=>i.gps).length,c=its.filter(i=>i.meta).length;
  modal(`<header><h2>Remove metadata from ${fmtN(n)} item${n>1?'s':''}</h2></header><div class="body">
   <div class="panel"><div class="row">${ic('pin')}<div class="tx"><b>${fmtN(g)} have a location</b></div></div><div class="row">${ic('camera')}<div class="tx"><b>${fmtN(c)} have camera details</b><small>Make, model, lens, serial numbers, software</small></div></div><div class="row">${ic('calendar')}<div class="tx"><b>All have dates</b></div></div></div>
   <div class="field"><label>Remove</label><div class="seg" data-pick id="lvl"><button class="on">Location only</button><button>Everything but the date</button><button>Everything</button></div></div>
   <label class="row" style="padding:8px 0;border:0"><span class="sw" data-tog></span><span class="tx"><b>Keep the untouched originals in Hidden</b><small>Off means the change can’t be undone</small></span></label></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn dan" id="ok">Remove</button></footer>`,s=>{$('#ok',s).onclick=()=>{const lv=$('#lvl .on',s).textContent;$('.body',s).innerHTML=`<b>Removing… (${lv.toLowerCase()})</b><div class="bar" style="margin:12px 0"><i id="pb" style="width:0"></i></div>`;$('footer',s).remove();let p=0;const t=setInterval(()=>{p+=12;const b=$('#pb',s);if(!b)return clearInterval(t);b.style.width=Math.min(100,p)+'%';if(p>=100){clearInterval(t);its.forEach(i=>{i.gps=false;if(lv!=='Location only')i.meta=false});closeModal();toast(`Metadata removed from ${fmtN(n)} items`);if(VW&&$('#ov.viewer'))drawViewer();else route()}},110)}});
}
function mMove(ids){modal(`<header><h2>Move ${ids.length} to a folder</h2></header><div class="body" style="padding:8px 0">${['Pictures/Camera','Pictures/Trips','Pictures/Family','External drive/Photos archive','Home NAS/photos/inbox'].map(f=>`<div class="row" style="cursor:pointer" data-f="${f}">${ic('folder')}<div class="tx"><b>${f}</b></div></div>`).join('')}</div><footer><button class="btn">${ic('plus')} New folder</button><button class="btn" data-close>Cancel</button></footer>`,s=>$$('[data-f]',s).forEach(r=>r.onclick=()=>{closeModal();S.sel.clear();route();toast(`Moved ${ids.length} to ${r.dataset.f}`)}))}
function mRange(items){
  const spans=[['1 day',1],['3 days',3],['5 days',5],['1 week',7],['2 weeks',14],['1 month',30],['3 months',91],['6 months',182],['1 year',365],['10 years',3650]];
  const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  modal(`<header><h2>Select a date range</h2></header><div class="body">
   <div class="field"><label>Ending</label><input type="date" class="inp" id="rTo" value="${iso(TODAY)}"></div>
   <div class="field"><label>Going back</label><div class="seg" id="rSp">${spans.map((s,i)=>`<button data-d="${s[1]}" class="${i===3?'on':''}">${s[0]}</button>`).join('')}</div></div>
   <div class="field"><label>Starting (or pick any start date)</label><input type="date" class="inp" id="rFrom"></div>
   <div class="banner info" id="rRes" style="margin:0"></div></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Select</button></footer>`,s=>{
    const from=$('#rFrom',s),to=$('#rTo',s);
    const calc=()=>{const a=new Date(from.value+'T00:00'),b=new Date(to.value+'T23:59:59');const r=items.filter(i=>i.d>=a&&i.d<=b);$('#rRes',s).innerHTML=`${ic('calendar')}<b>${fmtN(r.length)} items</b>&nbsp;from ${fdate(a)} to ${fdate(b)} · ${fmtB(r.reduce((x,i)=>x+i.size,0))}`;return r};
    const setSpan=d=>{const b=new Date(to.value+'T00:00');from.value=iso(new Date(+b-(d-1)*864e5));calc()};
    $$('#rSp button',s).forEach(b=>b.onclick=()=>{$$('#rSp button',s).forEach(x=>x.classList.toggle('on',x===b));setSpan(+b.dataset.d)});
    from.onchange=()=>{$$('#rSp button',s).forEach(x=>x.classList.remove('on'));calc()};to.onchange=()=>{const on=$('#rSp .on',s);on?setSpan(+on.dataset.d):calc()};
    setSpan(7);
    $('#ok',s).onclick=()=>{const r=calc();r.forEach(i=>S.sel.add(i.id));S.selMode=true;closeModal();refreshSel($('#main'));toast(`${fmtN(r.length)} selected`)};
  });
}
function mCombine(){
  const als=[...S.albumSel].map(id=>ALBUMS.find(a=>a.id===id));const total=new Set(als.flatMap(a=>a.ids)).size;
  modal(`<header><h2>Combine ${als.length} albums</h2></header><div class="body"><p class="muted" style="margin-top:0">${als.map(a=>esc(a.name)).join(' + ')} → ${fmtN(total)} items (duplicates removed)</p>
   <div class="field"><label>New album name</label><input class="inp" id="cn" value="${esc(als.map(a=>a.name).join(' + ').slice(0,60))}"></div>
   <label class="row" style="padding:8px 0;border:0"><span class="sw on" data-tog id="keep"></span><span class="tx"><b>Keep the original albums</b></span></label></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Combine</button></footer>`,s=>$('#ok',s).onclick=()=>{const keep=$('#keep',s).classList.contains('on');const nm=$('#cn',s).value||'Combined';ALBUMS=ALBUMS.filter(a=>keep||!S.albumSel.has(a.id));ALBUMS.unshift({id:Date.now(),name:nm,ids:[...new Set(als.flatMap(a=>a.ids))]});S.albumSel.clear();closeModal();route();toast(`Created “${nm}” with ${fmtN(total)} items`)});
}
function mSplit(a){
  const items=a.ids.map(byId).filter(Boolean);
  const by={Month:i=>`${MONL[i.d.getMonth()]} ${i.d.getFullYear()}`,Year:i=>String(i.d.getFullYear()),Place:i=>i.place.n,Person:i=>i.p.length?PEOPLE[i.p[0]].n:'No one',Type:i=>i.type==='video'?'Videos':'Photos'};
  const preview=k=>{const m={};items.forEach(i=>{const g=by[k](i);m[g]=(m[g]||0)+1});return Object.entries(m)};
  modal(`<header><h2>Separate “${esc(a.name)}”</h2></header><div class="body"><div class="field"><label>Split by</label><div class="seg" id="sb">${Object.keys(by).map((k,i)=>`<button class="${i===0?'on':''}">${k}</button>`).join('')}<button>Pick photos myself</button></div></div><div class="panel" id="spv"></div>
   <label class="row" style="padding:8px 0;border:0"><span class="sw on" data-tog></span><span class="tx"><b>Keep “${esc(a.name)}” too</b></span></label></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Separate</button></footer>`,s=>{
    let cur='Month';const draw=()=>{const p=cur in by?preview(cur):[['Selected photos',0],['The rest',items.length]];$('#spv',s).innerHTML=p.slice(0,8).map(([g,n])=>`<div class="row">${ic('album')}<div class="tx"><b>${esc(a.name)} · ${esc(g)}</b><small>${n} items</small></div></div>`).join('')+(p.length>8?`<div class="row muted">and ${p.length-8} more albums</div>`:'');$('#ok',s).textContent=`Make ${p.length} albums`};
    $$('#sb button',s).forEach(b=>b.onclick=()=>{$$('#sb button',s).forEach(x=>x.classList.toggle('on',x===b));cur=b.textContent;draw()});draw();
    $('#ok',s).onclick=()=>{closeModal();toast(`Separated into new albums`);}
  });
}
function mShareAlbum(a){
  modal(`<header><h2>Share “${esc(a.name)}”</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <div class="field"><label>People (they don’t need FluidGallery)</label><input class="inp" placeholder="Name or email, or just make a link"></div>
   <div class="panel"><div class="row"><div class="tx"><b>Anyone with the link can</b></div><div class="seg" data-pick><button class="on">View</button><button>View and download</button><button>Add photos</button></div></div>
   <div class="row"><div class="tx"><b>Link expires</b></div><select class="inp" style="width:auto"><option>In 7 days</option><option>In 24 hours</option><option>In 30 days</option><option>Never</option></select></div>
   <div class="row"><span class="sw" data-tog></span><div class="tx"><b>Require a password</b></div></div>
   <div class="row"><span class="sw on" data-tog></span><div class="tx"><b>Remove location from shared copies</b></div></div>
   <div class="row"><div class="tx"><b>Hosted by</b><small>Your FluidGallery server. Photos are end-to-end encrypted; the key is in the link after #, so the server can’t see them.</small></div></div></div>
   <div class="field"><label>Link (made up for this mockup)</label><div style="display:flex;gap:8px"><input class="inp" readonly value="https://photos.home.example/s/k7Qm2v#Xr91-made-up-key"><button class="btn" id="cp">${ic('copy')} Copy</button></div></div></div>
   <footer><button class="btn" id="stop">Stop sharing</button><button class="btn pri" data-close>Done</button></footer>`,s=>{$('#cp',s).onclick=()=>copy('https://photos.home.example/s/k7Qm2v','Link copied');$('#stop',s).onclick=()=>{closeModal();toast('Link turned off. It stops working right away.')}});
}

/* ---------- device linking ---------- */
function qrHTML(){let h='';SEED=4242;for(let y=0;y<25;y++)for(let x=0;x<25;x++){const f=(x<7&&y<7)||(x>17&&y<7)||(x<7&&y>17);const ring=f&&((x%18===0||x%18===6||y%18===0||y%18===6)||((x%18>=2&&x%18<=4)&&(y%18>=2&&y%18<=4)));h+=`<i class="${f?(ring?'':'w'):(rnd()<.5?'':'w')}"></i>`}return h}
function mLink(tab='qr'){
  modal(`<header><h2>Link a device</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <div class="seg" id="lt" style="margin-bottom:14px"><button data-t="qr">Show QR code</button><button data-t="scan">Scan a QR code</button><button data-t="nearby">Find nearby</button><button data-t="type">Type it in</button></div><div id="lb"></div></div>`,s=>{
    const show=t=>{$$('#lt button',s).forEach(b=>b.classList.toggle('on',b.dataset.t===t));const lb=$('#lb',s);
      if(S.priv.offline){lb.innerHTML=`<div class="banner warn">${ic('plane')}<div>Can’t link while Offline mode is on. Turn it off in Privacy and security.</div></div>`;return}
      if(t==='qr')lb.innerHTML=`<p class="muted" style="margin-top:0">On the other device: Settings → Link a device → Scan a QR code.</p><div class="qr" aria-label="Sample QR code (not real)">${qrHTML()}</div><p style="text-align:center;font-size:13px" class="muted">Sample pattern for the mockup · valid 10 minutes, once · <span id="cd">9:59</span></p><div class="panel"><div class="row"><div class="tx"><small>Addresses: LAN 192.168.1.23:8787 · Tailscale 100.64.0.7:8787</small></div></div></div>`;
      if(t==='scan')lb.innerHTML=`<div style="aspect-ratio:1;max-width:280px;margin:0 auto;border-radius:20px;background:#111;display:grid;place-items:center;color:#fff;text-align:center;padding:20px"><div>${ic('camera',40)}<p style="font-size:13px;color:#bbb">Camera permission is asked only now.<br>Point it at the QR code on the other device.</p></div></div>`;
      if(t==='nearby'){lb.innerHTML=`<p class="muted" style="margin-top:0">Looking on this network (mDNS, _fluidgallery._tcp)…</p><div class="panel" id="found"><div class="row"><span class="dot run"></span><div class="tx">Searching…</div></div></div>`;
        setTimeout(()=>{const f=$('#found',s);if(!f)return;f.innerHTML=[['Home NAS','server','192.168.1.40'],['Living-room PC','devices','192.168.1.57'],['Ava’s phone','devices','192.168.1.81']].map(d=>`<div class="row" style="cursor:pointer" data-n="${d[0]}">${ic(d[1])}<div class="tx"><b>${d[0]}</b><small>${d[2]} · FluidGallery 0.1.0</small></div>${ic('right')}</div>`).join('');
          $$('[data-n]',f).forEach(r=>r.onclick=()=>{lb.innerHTML=`<p style="margin-top:0">Check that <b>${esc(r.dataset.n)}</b> shows the same code:</p><div class="match">482 913</div><p class="muted" style="font-size:13px">If the codes differ, choose “Not this one”. A device in the middle can’t fake the same code.</p><div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn" id="no">Not this one</button><button class="btn pri" id="yes">Codes match, connect</button></div>`;
            $('#no',s).onclick=()=>show('nearby');$('#yes',s).onclick=()=>{const nm=r.dataset.n;linkSteps(lb,nm,()=>{if(!S.devices.find(d=>d.name===nm))S.devices.push({id:Date.now(),name:nm,type:'laptop',conn:'LAN',seen:'Just now',ok:true});closeModal();if(S.view==='devices')route();toast(`${nm} linked`)})}})},900)}
      if(t==='type')lb.innerHTML=`<div class="field"><label>Address (any host and port)</label><input class="inp" placeholder="192.168.1.40:8787 or photos.example.com"></div><div class="field"><label>Pairing code</label><input class="inp" placeholder="6 letters, from the other device"></div><div class="field"><label>Certificate fingerprint (optional)</label><input class="inp" placeholder="SHA-256, spaces and colons are fine"></div><button class="btn pri" id="tl">Connect</button>`;
      $('#tl',s)?.addEventListener('click',()=>linkSteps($('#lb',s),'Typed device',()=>{closeModal();toast('Linked')}));
    };
    $$('#lt button',s).forEach(b=>b.onclick=()=>show(b.dataset.t));show(tab);
  });
}
function linkSteps(el,name,done){const st=['Reaching the device','TLS 1.3, certificate pinned (SHA-256 matches)','Exchanging device keys (X25519 + ML-KEM-768)','Test sync'];let i=0;
  const draw=()=>{el.innerHTML=`<ul class="steps">${st.map((s,j)=>`<li><span class="dot ${j<i?'ok':j===i?'run':''}">${j<i?'✓':''}</span>${s}</li>`).join('')}</ul>`};draw();
  const t=setInterval(()=>{i++;draw();if(i>=st.length){clearInterval(t);el.innerHTML+=`<p><b>${esc(name)}</b> is linked and has its own key. You can revoke it any time.</p><button class="btn pri" id="dn">Done</button>`;$('#dn',el.closest('.modal')).onclick=done}},600)}
function mTest(name,fail){modal(`<header><h2>Test connection: ${esc(name)}</h2></header><div class="body" id="tb"></div><footer><button class="btn pri" data-close>Close</button></footer>`,s=>{const st=['Find the address (LAN, then VPN, then domain)','Open a TLS 1.3 connection','Check the pinned certificate','Sign in with this device’s key','Send and read back a test item'];let i=0;const tb=$('#tb',s);
  const draw=()=>{tb.innerHTML=`<ul class="steps">${st.map((x,j)=>`<li><span class="dot ${fail&&j===0&&i>0?'bad':j<i?'ok':j===i?'run':''}">${fail&&j===0&&i>0?'!':j<i?'✓':''}</span>${x}</li>`).join('')}</ul>${fail&&i>0?'<div class="banner err">Nothing answered at 192.168.1.40:8787. Is the server on, and is this device on the same network or VPN?</div>':''}`};draw();
  const t=setInterval(()=>{i++;draw();if(fail||i>=st.length)clearInterval(t)},450)})}
function mRecv(){modal(`<header><h2>Receive photos</h2></header><div class="body" style="text-align:center"><div class="dot run" style="width:48px;height:48px;margin:10px auto"></div><p>Waiting for a device on this network…</p><div class="match">${ri(100,999)} ${ri(100,999)}</div><p class="muted" style="font-size:13px">The sender sees this code. Linked devices can send without it.</p></div><footer><button class="btn" data-close>Cancel</button></footer>`)}
function mAddDest(){
  const P2=[['FluidGallery server','server'],['Local folder or drive','folder'],['S3 / S3-compatible','cloud'],['Backblaze B2','cloud'],['Cloudflare R2','cloud'],['MinIO','cloud'],['Google Drive','cloud'],['OneDrive','cloud'],['Dropbox','cloud'],['WebDAV / Nextcloud','cloud'],['SFTP','server'],['FTP / FTPS','server'],['SMB / NFS','folder'],['HTTP(S) PUT or POST','link'],['Linked device','devices']];
  modal(`<header><h2>Add a backup destination</h2></header><div class="body"><div class="targets">${P2.map(p=>`<button class="target" data-p="${p[0]}"><span class="ic" style="background:var(--bg3);color:var(--ink)">${ic(p[1],22)}</span>${p[0]}</button>`).join('')}</div><div id="df"></div></div><footer><button class="btn" data-close>Cancel</button><button class="btn" id="tst" disabled>Test connection</button><button class="btn pri" id="ok" disabled>Add</button></footer>`,s=>{
   let cur='';$$('[data-p]',s).forEach(b=>b.onclick=()=>{cur=b.dataset.p;$$('[data-p]',s).forEach(x=>x.classList.toggle('on',x===b));$('#df',s).innerHTML=`<div style="margin-top:14px"><div class="field"><label>Host or endpoint</label><input class="inp" placeholder="${cur.includes('S3')||cur.includes('R2')||cur.includes('B2')?'s3.example.com, bucket and region':'host:port'}"></div><div class="field"><label>Account / key</label><input class="inp"></div><div class="field"><label>Secret</label><input class="inp" type="password"></div><div class="field"><label>Folder</label><input class="inp" value="fluidgallery/"></div></div>`;$('#tst',s).disabled=false;$('#ok',s).disabled=false});
   $('#tst',s).onclick=()=>toast('Connected, wrote and read back a test file');$('#ok',s).onclick=()=>{S.dests.push({id:Date.now(),name:cur,kind:'s3',sched:'Daily at 3:00 AM',last:'Never',ok:true,count:0});closeModal();route();toast(`${cur} added. First backup runs tonight.`)}});
}
function mSetSecret(){
  let kind='pin';const common=['password1234','123456789012','qwertyuiop12','iloveyou1234'];
  modal(`<header><h2>Change PIN or password</h2></header><div class="body"><div class="seg" id="sk" style="margin-bottom:14px"><button data-v="pin" class="on">PIN</button><button data-v="pw">Password</button></div>
   <div class="field"><label id="l1">New PIN</label><input class="inp" id="s1" type="password" inputmode="numeric" autocomplete="new-password"><small class="muted" id="c1">0 / 12 digits</small></div>
   <div class="field"><label>Type it again</label><input class="inp" id="s2" type="password" inputmode="numeric" autocomplete="new-password"><small class="muted" id="c2"></small></div>
   <div class="bar" id="strB" style="display:none"><i style="width:0"></i></div><p class="muted" style="font-size:13px">Your current one keeps working until you save. Changing it re-wraps your data key, so nothing is re-encrypted. Recovery words are offered next.</p></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok" disabled>Save</button></footer>`,s=>{
    const s1=$('#s1',s),s2=$('#s2',s);
    const check=()=>{const v=s1.value,w=s2.value;let ok=false,msg='';
      if(kind==='pin'){s1.value=v.replace(/\D/g,'').slice(0,12);s2.value=w.replace(/\D/g,'').slice(0,12);const n=s1.value.length;msg=`${n} / 12 digits${n<4?` · ${4-n} more digit${4-n>1?'s':''}`:''}`;ok=n>=4}
      else{const n=v.length;msg=`${n} / 64 characters${n<12?` · ${12-n} more character${12-n>1?'s':''}`:''}`;if(common.includes(v.toLowerCase())){msg+=' · too common, pick another';ok=false}else ok=n>=12&&n<=64;
        const sc=Math.min(100,n*4+(/[A-Z]/.test(v)?10:0)+(/\d/.test(v)?10:0)+(/[^\w]/.test(v)?15:0));const b=$('#strB i',s);b.style.width=sc+'%';b.style.background=sc<50?'var(--danger)':sc<75?'var(--warn)':'var(--ok)'}
      $('#c1',s).textContent=msg;const same=s1.value===s2.value;$('#c2',s).textContent=s2.value&&!same?'Doesn’t match yet':s2.value&&same?'Matches':'';$('#ok',s).disabled=!(ok&&same)};
    s1.oninput=s2.oninput=check;
    $$('#sk button',s).forEach(b=>b.onclick=()=>{kind=b.dataset.v;$$('#sk button',s).forEach(x=>x.classList.toggle('on',x===b));$('#l1',s).textContent=kind==='pin'?'New PIN':'New password';[s1,s2].forEach(i=>{i.value='';i.inputMode=kind==='pin'?'numeric':'text'});$('#strB',s).style.display=kind==='pin'?'none':'block';check()});
    $('#ok',s).onclick=()=>{closeModal();toast(`${kind==='pin'?'PIN':'Password'} saved`)};
  });
}
function mKeys(){const K=[['Ctrl K','Command palette'],['?','Keyboard shortcuts'],['Ctrl L','Lock now'],['S','Select mode'],['Ctrl + scroll','Zoom time scale'],['Shift + click','Select a range'],['← →','Previous / next photo'],['I','Info and metadata'],['E','Edit'],['Space','Play / pause'],[', .','One frame back / forward'],['J K L','Rewind / pause / forward'],['[ ]','Loop start / end'],['Ctrl Z','Undo in editor'],['\\','Compare with original'],['Esc','Close']];
  modal(`<header><h2>Keyboard shortcuts</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body"><div class="keys">${K.map(k=>`<div>${k[1]}<kbd>${k[0]}</kbd></div>`).join('')}</div></div>`)}
function palette(){
  const cmds=[...NAV.filter(n=>typeof n!=='string').map(n=>[`Go to ${n[1]}`,()=>go(n[0]),n[2]]),['Lock now',()=>lockScreen('app'),'lock'],['Toggle offline mode',()=>{S.priv.offline=!S.priv.offline;shell()},'plane'],['Select a date range',()=>{go('library');mRange(visibleItems())},'calendar'],['Link a device',()=>mLink(),'qr'],['Check for updates',()=>{go('settings');setTimeout(()=>$('#chk')?.click(),50)},'update'],['Remove metadata from all photos',()=>mStrip(ITEMS.map(i=>i.id)),'shield'],['Free up space',()=>go('backup'),'cloudok'],['Keyboard shortcuts',mKeys,'kbd']];
  modal(`<input id="pq" placeholder="Type a command or search…" aria-label="Command"><div id="pl"></div>`,s=>{
    let idx=0;const q=$('#pq',s);const draw=()=>{const f=cmds.filter(c=>c[0].toLowerCase().includes(q.value.toLowerCase()));idx=Math.min(idx,Math.max(0,f.length-1));$('#pl',s).innerHTML=f.map((c,i)=>`<div class="it ${i===idx?'on':''}" data-i="${cmds.indexOf(c)}">${ic(c[2])}${c[0]}</div>`).join('');$$('.it',s).forEach(e=>e.onclick=()=>{closeModal();cmds[+e.dataset.i][1]()});return f};
    q.oninput=()=>{idx=0;draw()};q.onkeydown=e=>{const f=draw();if(e.key==='ArrowDown'){idx=Math.min(f.length-1,idx+1);draw();e.preventDefault()}if(e.key==='ArrowUp'){idx=Math.max(0,idx-1);draw();e.preventDefault()}if(e.key==='Enter'&&f[idx]){closeModal();f[idx][1]()}};draw();
  },'pal');
}
function mTotp(){modal(`<header><h2>Two-step sign-in for the web and admin page</h2></header><div class="body"><p class="muted" style="margin-top:0">Scan with an authenticator app, or type the key.</p><div class="qr" style="width:160px;height:160px" aria-label="Sample QR code (not real)">${qrHTML()}</div><p style="text-align:center;font:600 15px ui-monospace,monospace">MADE UPXX SAMP LEKE Y234</p><div class="field"><label>6-digit code</label><input class="inp" inputmode="numeric" maxlength="6" placeholder="123 456"></div><p class="muted" style="font-size:13px">Next you get 10 one-time recovery codes. Linked devices use their own keys and never need codes.</p></div><footer><button class="btn" data-close>Skip for now</button><button class="btn pri" data-close>Turn on</button></footer>`)}

/* ---------- keyboard ---------- */
addEventListener('keydown',e=>{
  const tag=(e.target.tagName||'').toLowerCase();const typing=tag==='input'||tag==='textarea'||e.target.isContentEditable;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();return palette()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='l'){e.preventDefault();return lockScreen('app')}
  if(e.key==='Escape'){if($('#scrim'))return closeModal();if($('#ov.lock')&&LK&&LK.mode!=='vault')return;if($('#ov')){closeOv();return}if(S.sel.size){S.sel.clear();S.selMode=false;route()}return}
  if($('#scrim'))return;
  if($('#ov.lock')){if(LK&&LK.kind==='pin'){if(/^\d$/.test(e.key))lockKey(e.key);else if(e.key==='Backspace')lockKey('bk');else if(e.key==='Enter')lockKey('ok')}return}
  if(typing)return;
  if($('#ov.player')&&PL){const k=e.key;if(k===' '||k==='k'||k==='K'){e.preventDefault();PL.play()}else if(k===','||k==='<'){PL.play(false);PL.seek(PL.f-(e.shiftKey?10:1))}else if(k==='.'||k==='>'){PL.play(false);PL.seek(PL.f+(e.shiftKey?10:1))}else if(k==='ArrowLeft'||k==='j')PL.seek(PL.f-5*PL.fps);else if(k==='ArrowRight'||k==='l')PL.seek(PL.f+5*PL.fps);else if(k==='[')$('#pA').click();else if(k===']')$('#pB').click();else if(k==='s')$('#pCap').click();else if(k==='e')$('#pEdit').click();else if(k==='f')$('#pFull').click();else if(k==='i')$('#pInfo').click();return}
  if($('#ov.editor')&&VE&&$('#vc')){if(e.key==='s')veSplit();else if(e.key==='Delete'||e.key==='Backspace')veCut();else if(e.key==='i')$('#tIn').click();else if(e.key==='o')$('#tOut').click();else if(e.key===' '){e.preventDefault();$('#vp').click()}return}
  if($('#ov.editor')&&ED){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y')redo();return}
  if($('#ov.viewer')){if(e.key==='ArrowLeft')stepViewer(-1);else if(e.key==='ArrowRight')stepViewer(1);else if(e.key==='i')$('#vInfo').click();else if(e.key==='e')$('#vEdit').click();return}
  if(e.key==='?')return mKeys();
  if(e.key==='s'&&S.view==='library'){S.selMode=!S.selMode;if(!S.selMode)S.sel.clear();refreshSel($('#main'));toast(S.selMode?'Select mode: click photos or a date’s circle':'Select mode off')}
});

/* ---------- app-level clicks ---------- */
document.addEventListener('click',e=>{
  const g=e.target.closest('[data-go]');if(g&&$('#app').contains(g)){if(g.dataset.go==='menu'){$('#side').classList.toggle('open');return}go(g.dataset.go);return}
  const g2=e.target.closest('[data-go2]');if(g2&&!g2.onclick){go(g2.dataset.go2);return}
  if(e.target.closest('#menuBtn'))$('#side').classList.toggle('open');
  if(e.target.closest('#killsw')){S.priv.offline=!S.priv.offline;shell();toast(S.priv.offline?'Offline mode on: all network blocked':'Offline mode off')}
  if(e.target.closest('#locknow'))lockScreen('app');
  if(e.target.closest('#palBtn'))palette();
  if(e.target.closest('#selBtn')){if(S.view!=='library')go('library');S.selMode=!S.selMode;if(!S.selMode)S.sel.clear();refreshSel($('#main'))}
  if(e.target.closest('#importBtn'))toast('Import from a folder, a camera card, a phone over USB, or another app (mockup)');
  const memo=e.target.closest('.simgrp .t[data-id]');if(memo&&S.view==='library'){openItem(+memo.dataset.id,visibleItems())}
});
document.addEventListener('keydown',e=>{if(e.target.id==='q'&&e.key==='Enter'){S.query=e.target.value;go('explore')}});

/* ---------- mockup controls (review aid, not part of the app) ---------- */
function mkBtns(id,opts,cur,fn){const el=$(id);el.innerHTML=opts.map(o=>`<button data-v="${o[0]}" class="${cur===o[0]?'on':''}">${o[1]}</button>`).join('');el.onclick=e=>{const b=e.target.closest('button');if(!b)return;$$('button',el).forEach(x=>x.classList.toggle('on',x===b));fn(b.dataset.v)}}
function initMk(){
  mkBtns('#mkPlat',[['linux','Linux'],['windows','Windows'],['android','Android'],['web','Web']],S.plat,v=>{S.plat=v;const ph=v==='android';S.phone=ph;document.body.classList.toggle('phone',ph);mkBtns('#mkView',[['desktop','Desktop'],['phone','Phone']],ph?'phone':'desktop',setView);shell()});
  const setView=v=>{S.phone=v==='phone';document.body.classList.toggle('phone',S.phone)};
  mkBtns('#mkView',[['desktop','Desktop'],['phone','Phone']],'desktop',setView);
  mkBtns('#mkTheme',[['system','System'],['light','Light'],['dark','Dark']],S.theme,v=>setTheme(v));
  mkBtns('#mkState',[['normal','Normal'],['empty','Empty'],['loading','Loading'],['error','Error']],S.demo,v=>{S.demo=v;shell()});
  $('#mkReset').onclick=()=>{SEED=20261207;ITEMS=makeItems();ITEMS.filter(i=>i.k==='portrait').slice(3,40).forEach((i,n)=>{if(n%3===0)i.hidden=true});ALBUMS=initAlbums();Object.assign(S,{wiped:false,decoy:false,vaultOpen:false,demo:'normal'});S.pin={tries:0,lockUntil:0};S.priv.offline=false;closeOv();closeModal();mkBtns('#mkState',[['normal','Normal'],['empty','Empty'],['loading','Loading'],['error','Error']],'normal',v=>{S.demo=v;shell()});shell();toast('Demo reset')};
  $('#mkHelp').onclick=()=>mKeys();
}
initMk();
{const h=location.hash.slice(1);if(TITLES[h])S.view=h}
shell();
