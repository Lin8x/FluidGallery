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
 bell:'<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z"/>',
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
function markUploading(){ITEMS.slice(0,40).forEach((it,i)=>{it.up=it.copies<2&&i<6})}
markUploading();
function makeDests(){
  const s0=SEED;SEED=777;const out=[];
  const kinds=[['server','FluidGallery server','server'],['s3','S3','cloud'],['b2','Backblaze B2','cloud'],['r2','Cloudflare R2','cloud'],['wasabi','Wasabi','cloud'],['minio','MinIO','cloud'],['webdav','WebDAV / Nextcloud','folder'],['sftp','SFTP','server'],['smb','SMB share','folder'],['local','Local drive','folder'],['gdrive','Google Drive','cloud'],['onedrive','OneDrive','cloud'],['dropbox','Dropbox','cloud'],['device','Linked device','devices']];
  const groups=['Home','Offsite','Family','Cold storage','Work'];
  const names=['Home NAS','Attic Pi','Basement server','Parents’ NAS','Studio Synology','Lake house NAS','Office rack','B2 main bucket','B2 archive','R2 photos','Wasabi vault','MinIO lab','Nextcloud','Hetzner storage box','SFTP seedbox','USB drive A','USB drive B','Travel SSD','Google Drive','OneDrive','Dropbox','Sister’s NAS','Friend’s Pi','Colo server','Cold archive 1','Cold archive 2','Work share','Old laptop','Tablet archive','Media PC','Cabin Pi','S3 Glacier IR','S3 Frankfurt','S3 Oregon','Backup Pi 2','Backup Pi 3','R2 mirror','Wasabi mirror','NAS 2','NAS 3','Offsite box','Garage NAS'];
  const scheds=['On every new photo','Every 15 min','Hourly','Every 6 hours','Daily, 2:00 AM','Daily, 3:30 AM','Weekly, Sun 3:00 AM','Monthly, 1st, 4:00 AM'];
  names.forEach((n,i)=>{const k=i===0?kinds[0]:/B2/.test(n)?kinds[2]:/R2/.test(n)?kinds[3]:/Wasabi/.test(n)?kinds[4]:/MinIO/.test(n)?kinds[5]:/Nextcloud|Hetzner/.test(n)?kinds[6]:/SFTP|Colo/.test(n)?kinds[7]:/USB|SSD/.test(n)?kinds[9]:/Google/.test(n)?kinds[10]:/OneDrive/.test(n)?kinds[11]:/Dropbox/.test(n)?kinds[12]:/S3/.test(n)?kinds[1]:/Work share/.test(n)?kinds[8]:/laptop|Tablet|Media PC/.test(n)?kinds[13]:kinds[0];
    const st=i===0?'ok':rnd()<.08?'error':rnd()<.1?'paused':rnd()<.1?'warn':'ok';
    out.push({id:i+1,name:n,kind:k[0],kindName:k[1],icon:k[2],group:i<3?'Home':pick(groups),sched:i===0?'On every new photo':pick(scheds),status:st,
      addr:k[0]==='server'?`192.168.1.${ri(10,250)}:8787`:k[0]==='local'?'/media/backup':`${n.toLowerCase().replace(/[^a-z0-9]+/g,'-')}.example`,
      last:st==='error'?ri(2,9)+' hours ago':st==='paused'?'Paused':pick(['4 min ago','12 min ago','1 hour ago','Today, 2:00 AM','Yesterday']),
      count:st==='paused'?ri(0,3000):ri(3800,4519),used:ri(40,190),wifi:rnd()<.7,charging:rnd()<.2,enc:true,on:st!=='paused'})});
  SEED=s0;return out;
}
function makeDevices(){
  const s0=SEED;SEED=555;const out=[];
  const owners=['Dan','Maya','Theo','Priya','Jonah','Lena','Sam','Ava','Rui','Grandma','Office','Family'];
  const types=[['phone','Phone','devices'],['laptop','Laptop','devices'],['desktop','Desktop','devices'],['tablet','Tablet','devices'],['server','Server','server'],['tv','TV','frame']];
  const osn={phone:'Android 16',laptop:pick(['Windows 11','Linux']),desktop:'Linux',tablet:'Android 15',server:'Docker',tv:'Android TV'};
  for(let i=0;i<53;i++){const t=i<3?[types[4],types[1],types[3]][i]:pick(types);const own=i<3?'Dan':pick(owners);
    const nm=i===0?'Home NAS':i===1?'Dan’s laptop':i===2?'Pixel tablet':`${own}’s ${t[1].toLowerCase()}${rnd()<.3?' '+ri(2,4):''}`;
    const on=i<2||rnd()<.6;
    out.push({id:i+1,name:nm,type:t[0],typeName:t[1],icon:t[2],os:t[0]==='server'?'Docker':pick(['Android 16','Android 15','Windows 11','Linux','Web']),owner:own,
      conn:pick(['LAN','LAN','VPN (Tailscale)','VPN (WireGuard)','Internet (own domain)']),seen:on?pick(['Just now','2 min ago','1 hour ago']):pick(['3 days ago','2 weeks ago','5 hours ago']),
      ok:on,sync:pick(['Instantly','Every 15 min','Hourly','Daily','Manual']),send:true,recv:rnd()<.8,lib:rnd()<.4,target:t[0]==='server'||rnd()<.2})}
  SEED=s0;return out;
}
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
  bkInc:{photos:true,orig:true,live:true,raw:true,trash:true,albums:true,captions:true,fixes:true,stacks:true,people:true,things:true,index:true,hidden:true,decoy:false,settings:true,devices:true},bk:{min:2,autoFree:true,keepPreview:true,wifi:true,charging:false,verify:'checksum'},
  upd:{auto:'daily',mode:'notify',channel:'stable',state:'idle',last:'Today, 9:14 AM'},
  ai:{faces:true,objects:true,similar:true,bgremove:true},
  devices:makeDevices(),
  dests:makeDests(),
  bk2:{parallel:4,stagger:true,badges:true},
  decoyCfg:{keepNames:true,mode:'random',when:'since',people:[],things:['food','flowers','pet','sunset','beach','mountain'],places:['Home','Lisbon, Portugal','Kyoto, Japan'],from:'2023-01-01',to:'2026-12-06',count:48,shuffle:true,noFaces:true,noDocs:true,noGps:true,picked:new Set()},
  pins:{main:'2580',decoy:'1111',panic:'9999'},look:{preset:'fluid',acc:'#0b62f5',surf:'neutral',bgc:'#d9c7a8',oled:false,radius:14,you:false},ui:{bigText:false,reduceMotion:false,stayEdit:false},lo:{free:5,base:30,mult:2,max:900,eraseN:10},tor:false,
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
 '-Collections',['people','People and pets','people'],['things','Things','tag'],['places','Places','pin'],['similar','Clean up','similar'],['metadata','Metadata','db'],
 '-Private',['hidden','Hidden','eyeoff'],['trash','Recently deleted','trash'],
 '-Tools',['backup','Backup and free up space','cloudok'],['devices','Devices and transfer','devices'],['converter','Converter','convert'],['privacy','Privacy and security','shield'],['settings','Settings','gear'],['about','About and updates','info']];
const TITLES={library:'Library',explore:'Search',albums:'Albums',people:'People and pets',things:'Things',places:'Places',similar:'Clean up',dests:'Backup destinations',devlist:'Linked devices',servers:'Servers',decoy:'Decoy photos',metadata:'Metadata',hidden:'Hidden',trash:'Recently deleted',backup:'Backup and free up space',devices:'Devices and transfer',converter:'Converter',privacy:'Privacy and security',settings:'Settings',about:'About and updates'};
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
    <button class="ib hide-sm" id="palBtn" title="Command palette (Ctrl+K)" aria-label="Command palette">${ic('kbd')}</button>
  </header>
  <main id="main"></main>
  <nav class="tabs">${[['library','Library','photos'],['albums','Albums','album'],['explore','Search','search'],['backup','Backup','cloudok'],['menu','More','menu']].map(t=>`<a data-go="${t[0]}" class="${S.view===t[0]?'on':''}">${ic(t[2])}${t[1]}</a>`).join('')}</nav>
  <div id="toasts"></div>`;
  route();
}
function go(v){if(v!=='hidden')S.vaultOpen=false;S.view=v;S.sub='';if($('#toasts'))$('#toasts').innerHTML='';S.selMode=false;S.sel.clear();if(v!=='albums')S.album=null;if(v!=='people')S.person=null;if(v!=='things')S.thing=null;if(v!=='places')S.place=null;$$('.nav a,.tabs a').forEach(a=>a.classList.toggle('on',a.dataset.go===({dests:'backup',devlist:'devices',servers:'devices',decoy:'privacy'}[v]||v)));$('#side').classList.remove('open');$('#ttl').textContent=TITLES[v]||'';route();try{history.replaceState(null,'','#'+v)}catch(e){}}
function route(){
  $$('.libfloat').forEach(e=>e.remove());
  const m=$('#main');m.scrollTop=0;$('#sub').textContent='';
  const f={library:vLibrary,explore:vExplore,albums:vAlbums,people:vPeople,things:vThings,places:vPlaces,similar:vCleanup,dests:vDests,devlist:vDevList,servers:vServers,decoy:vDecoy,metadata:vMeta,hidden:vHidden,trash:vTrash,backup:vBackup,devices:vDevices,converter:vConverter,privacy:vPrivacy,settings:vSettings,about:vAbout}[S.view]||vLibrary;
  const sb=$('#selBtn');if(sb)sb.hidden=!['library','albums','people','things','places','hidden','trash','explore','metadata','similar'].includes(S.view);
  f(m);selbar();
}
function toast(msg,act,fn){const box=$('#toasts');if(!box)return;box.innerHTML="";const t=document.createElement('div');t.className='toast';t.innerHTML=`<span>${msg}</span>${act?`<button>${act}</button>`:''}`;if(act)t.querySelector('button').onclick=()=>{fn();t.remove()};$('#toasts').append(t);setTimeout(()=>t.remove(),3200)}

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
  const cloud=bkBadge(it);
  return `<div class="t ${S.sel.has(it.id)?'sel':''}" data-id="${it.id}" tabindex="0" role="button" aria-label="${esc(it.k)} photo, ${fdate(it.d)}">${ph(it)}${tl?`<span class="tl">${tl}</span>`:''}${badge?`<span class="bd">${badge}</span>`:''}${cloud}<span class="ck"></span></div>`;
}
function gridHTML(items,sc,opts={}){
  const gs=groups(items,sc);const ts=(SCALES.find(s=>s[0]===sc)||[0,0,150])[2];
  const coarse=['decade','year','half','quarter'].includes(sc);
  return `<div class="${coarse?'coarse':''}" style="--ts:${ts}px">${gs.map(g=>{
    const all=g.items.every(i=>S.sel.has(i.id));
    const places=[...new Set(g.items.map(i=>i.place.n))].filter(p=>p!=='Home').slice(0,2).join(' · ');
    return `<section class="grp" data-k="${g.k}" data-y="${g.items[0].d.getFullYear()}"><div class="gh"><b>${esc(g.l)}</b><span>${fmtN(g.items.length)} item${g.items.length>1?'s':''}${places?' · '+esc(places):''}</span><button class="ck selall ${all?'on':''}" data-gsel="${g.k}" title="Select all ${g.items.length} in ${esc(g.l)}" aria-label="Select all in ${esc(g.l)}"></button></div><div class="grid">${g.items.map(tile).join('')}</div></section>`}).join('')}</div>`;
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
  $('.selbar')?.remove();$('#app').classList.toggle('has-sel',S.sel.size>0);if(!S.sel.size)return;
  const n=S.sel.size;const bar=document.createElement('div');bar.className='selbar';
  const bytes=[...S.sel].reduce((a,id)=>a+(byId(id)?.size||0),0);
  bar.innerHTML=`<b>${fmtN(n)} selected · ${fmtB(bytes)}</b><span class="acts">
   <button data-a="share">${ic('share')}Share</button><button data-a="album">${ic('album')}Album</button><button data-a="send">${ic('devices')}Send</button>
   <button data-a="guest">${ic('eye')}Show only these</button><button data-a="hide">${ic('eyeoff')}Hide</button><button data-a="strip">${ic('shield')}Metadata</button><button data-a="convert">${ic('convert')}Convert</button>
   <button data-a="move">${ic('move')}Move</button><button data-a="backup">${ic('cloudok')}Back up</button><button data-a="del">${ic('trash')}Delete</button></span>
   <button data-a="clear" aria-label="Clear selection">${ic('x')}</button>`;
  bar.onclick=e=>{const a=e.target.closest('button')?.dataset.a;if(!a)return;selAction(a)};
  $('#app').append(bar);
}
const byId=id=>ITEMS.find(i=>i.id===id)||DECOY.find(i=>i.id===id);
function selAction(a){
  const ids=[...S.sel];const n=ids.length;
  if(a==='clear'){S.sel.clear();S.selMode=false;route();return}
  if(a==='share')return mShare(ids);
  if(a==='guest')return guestView(ids);
  if(a==='album')return mAddAlbum(ids);
  if(a==='send')return mSend(ids);
  if(a==='strip')return mStrip(ids);
  if(a==='convert'){CONVQ=ids.slice(0,40);go('converter');return}
  if(a==='hide'){ids.forEach(id=>{const i=byId(id);if(i)i.hidden=true});S.sel.clear();S.selMode=false;shell();toast(`${n} hidden. Moved into FluidGallery’s encrypted storage, so other apps can’t open them.`,'Undo',()=>{ids.forEach(id=>byId(id).hidden=false);shell()});return}
  if(a==='move')return mMove(ids);
  if(a==='backup'){toast(`Backing up ${n} items to 2 destinations…`);return}
  if(a==='del'){const gone=ids.map(byId);ITEMS=ITEMS.filter(i=>!S.sel.has(i.id));S.sel.clear();S.selMode=false;shell();toast(`${n} moved to Recently deleted (kept 30 days)`,'Undo',()=>{ITEMS=ITEMS.concat(gone).sort((a,b)=>b.d-a.d);shell()})}
}

function vLibrary(m){
  $$('.libfloat').forEach(e=>e.remove());
  const items=visibleItems();
  $('#sub').textContent=S.decoy?'':items.length?`${fmtN(items.length)} items · ${fmtB(items.reduce((a,i)=>a+i.size,0))}`:'';
  if(S.demo==='loading')return m.innerHTML=`<div class="pad"><div class="banner info">${ic('refresh')}<div style="flex:1"><b>Finding your photos…</b><div class="muted">Indexing 4,182 of 11,630 · faces and things are found on this device only</div><div class="bar" style="margin-top:8px"><i style="width:36%"></i></div></div></div><div class="grid" style="--ts:140px">${Array.from({length:30},()=>'<div class="t skel"></div>').join('')}</div></div>`;
  if(!items.length)return m.innerHTML=emptyLib();
  const err=S.demo==='error'?`<div class="banner err">${ic('info')}<div style="flex:1"><b>Can’t reach Home NAS</b><div class="muted">Backups are queued (214 items). They’ll send by themselves when it’s back. Nothing is deleted from this device until a backup is confirmed.</div></div><button class="btn sm" data-go2="backup">Details</button></div>`:'';
  const off=S.priv.offline?`<div class="banner warn">${ic('plane')}<div style="flex:1"><b>Offline mode is on.</b> FluidGallery won’t touch the network: no backups, sync, sharing links or update checks.</div><button class="btn sm" id="offOff">Turn off</button></div>`:'';
  const years=[...new Set(items.map(i=>i.d.getFullYear()))];
  m.innerHTML=`<div class="pad lib" style="padding-top:12px">${err}${off}${S.decoy?'':memories()}${gridHTML(items,S.scale)}</div>`;
  $('#app').insertAdjacentHTML('beforeend',`<div class="zoomcap libfloat" id="zcap" role="toolbar" aria-label="Zoom by time"><button class="ib" id="zOut" aria-label="Show more (zoom out)">${ic('zoomout')}</button><button class="zl" id="zLab" aria-haspopup="true">${SCALES.find(x=>x[0]===S.scale)[1]}</button><button class="ib" id="zIn" aria-label="Show less (zoom in)">${ic('zoomin')}</button></div>
  <nav class="scrub libfloat" aria-label="Jump to year">${years.map(y=>`<button data-y="${y}">${"’"+String(y).slice(2)}</button>`).join('')}</nav>`);
  const setSc=i=>{i=Math.max(0,Math.min(SCALES.length-1,i));if(SCALES[i][0]!==S.scale){S.scale=SCALES[i][0];vLibrary(m);selbar()}};
  const ci=()=>SCALES.findIndex(x=>x[0]===S.scale);
  $('#zOut').onclick=()=>setSc(ci()-1);$('#zIn').onclick=()=>setSc(ci()+1);
  $('#zLab').onclick=()=>scaleMenu(items,setSc);
  $$('.scrub [data-y]').forEach(b=>b.onclick=()=>{const g=$$('.grp',m).find(sec=>sec.dataset.y===b.dataset.y);if(g)m.scrollTo({top:g.offsetTop-8,behavior:'smooth'})});
  $('[data-go2]',m)?.addEventListener('click',()=>go('backup'));
  $('#offOff',m)?.addEventListener('click',()=>{S.priv.offline=false;shell()});
  bindGrid($('.pad',m),items,S.scale);
  m.onwheel=e=>{if(!e.ctrlKey)return;e.preventDefault();setSc(ci()+(e.deltaY>0?-1:1))};
  let pz=null;m.ontouchstart=e=>{if(e.touches.length===2)pz=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY)};m.ontouchmove=e=>{if(pz&&e.touches.length===2){const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);if(Math.abs(d-pz)>60){setSc(ci()+(d>pz?1:-1));pz=d}}};m.ontouchend=()=>pz=null;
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
    m.innerHTML=`<div class="chips">${['Videos','Live','GIF','RAW','Screenshot','2024','Kyoto','Maya','Dogs','Sony'].map(s=>`<button class="chip" data-q="${s}">${s}</button>`).join('')}</div><div class="pad">${res.length?gridHTML(res,'month'):`<div class="empty"><h2>No matches</h2><p class="muted">Try a person, a place, a thing like “car”, a camera like “Pixel”, a year, or a type like “video”.</p></div>`}</div>`;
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
    m.innerHTML=`<div class="pad"><button class="btn" id="back" style="margin-bottom:16px">${ic('left')} People</button>${gridHTML(items,'month')}</div>`;$('#back',m).onclick=()=>{S.person=null;go('people')};bindGrid($('.pad',m),items,'month');return}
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
  if(S.thing){const res=items.filter(i=>i.k===S.thing);$('#ttl').textContent=TAGS[S.thing][0];m.innerHTML=`<div class="pad"><button class="btn" id="back" style="margin-bottom:16px">${ic('left')} Things</button>${gridHTML(res,'month')}</div>`;$('#back',m).onclick=()=>{S.thing=null;go('things')};bindGrid($('.pad',m),res,'month');return}
  m.innerHTML=`<div class="pad"><p class="muted" style="margin-top:0">Recognized on this device: people, pets, cars, food, documents, landscapes and more.</p><div class="cards">${Object.keys(TAGS).map(k=>{const s=items.find(i=>i.k===k);return s?`<div class="album" data-k="${k}"><div class="cv">${ph(s)}</div><b>${TAGS[k][0]}</b><small>${fmtN(items.filter(i=>i.k===k).length)} · also “${TAGS[k][1]}”</small></div>`:''}).join('')}</div></div>`;
  $$('[data-k]',m).forEach(b=>b.onclick=()=>{S.thing=b.dataset.k;vThings(m)});
}
function vPlaces(m){
  const items=visibleItems().filter(i=>i.gps);
  if(S.place){const res=items.filter(i=>i.place.n===S.place);$('#ttl').textContent=S.place;m.innerHTML=`<div class="pad"><button class="btn" id="back" style="margin-bottom:16px">${ic('left')} Places</button>${gridHTML(res,'day')}</div>`;$('#back',m).onclick=()=>{S.place=null;go('places')};bindGrid($('.pad',m),res,'day');return}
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
  <div class="banner info">${ic('lock')}<div>Only FluidGallery can open these. They’re stored encrypted inside the app, not in the system gallery or any folder other apps can read.</div></div>
  <div class="panel"><div class="row"><span class="tx"><b>Make new photos invisible instantly</b><small>New photos and videos go straight to Hidden</small></span><span class="sw ${S.priv.autoHide?'on':''}" id="ah"></span></div></div>
  ${items.length?gridHTML(items,'month'):'<div class="empty"><h2>Nothing hidden yet</h2></div>'}</div>`;
  $('#relock',m).onclick=()=>{S.vaultOpen=false;vHidden(m)};
  $('#ah',m).onclick=()=>{S.priv.autoHide=!S.priv.autoHide;vHidden(m);toast(S.priv.autoHide?'New photos will go straight to Hidden':'New photos show in Library again')};
  bindGrid($('.pad',m),items,'month');
}
function vTrash(m){
  const items=S.decoy?[]:ITEMS.slice(30,42);
  m.innerHTML=`<div class="pad"><div class="banner info">${ic('trash')}<div style="flex:1">Items are deleted for good after 30 days. Copies on your backups follow your backup rules.</div><button class="btn sm" id="restAll">Restore all</button><button class="btn sm dan" id="empty">Delete all now</button></div>${items.length?`<div class="grid">${items.map(i=>tile(i).replace('</div>',`</div>`)).join('')}</div>`:'<div class="empty"><h2>Nothing deleted recently</h2></div>'}</div>`;
  $('#restAll',m)?.addEventListener('click',()=>toast(`${items.length} items restored to Library`));
  $$('.grid .t',m).forEach(t=>t.onclick=()=>{const it=byId(+t.dataset.id);modal(`<header><h2>Deleted ${fdate(it.d)}</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body"><div style="height:180px;border-radius:12px;overflow:hidden;position:relative">${ph(it)}</div><p class="muted" style="margin:10px 0 0">Deleted for good in ${12+(it.id%17)} days.</p></div><footer><button class="btn dan" id="tDel">Delete for good</button><button class="btn pri" id="tRes">${ic('undo')} Restore</button></footer>`,s=>{$('#tRes',s).onclick=()=>{closeModal();t.remove();toast('Restored to Library')};$('#tDel',s).onclick=()=>{closeModal();t.remove();toast('Deleted for good')}})});
  $('#empty',m).onclick=()=>confirmBox('Delete 12 items for good?','They can’t be brought back from this device. Copies on your backups are not touched.','Delete for good',()=>toast('Deleted'));
}

function scaleMenu(items,setSc){
  modal(`<header><h2>Show photos by</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body" style="padding:6px 0">${SCALES.map((x,i)=>`<button class="row nav-row" data-i="${i}"><span class="tx"><b>${x[1]}</b></span>${S.scale===x[0]?ic('check'):''}</button>`).join('')}</div><footer><span class="muted" style="margin-right:auto;font-size:13px;align-self:center">Tip: pinch, or Ctrl + scroll</span><button class="btn" id="rng">${ic('calendar')} Select a date range</button></footer>`,s=>{$$('[data-i]',s).forEach(b=>b.onclick=()=>{closeModal();setSc(+b.dataset.i)});$('#rng',s).onclick=()=>{closeModal();mRange(items)}});
}
/* ---------- settings-style building blocks ---------- */
const sw=(on,id,extra='')=>`<button class="sw ${on?'on':''}" id="${id}" role="switch" aria-checked="${on}" aria-label="Toggle" ${extra}></button>`;
const TILE={what:'#1f9d55',dan:'#e5484d',sens:'#d46aa0',tor:'#7b4fe0',import:'#0b62f5',appearance:'#7b4fe0',library:'#0b62f5',ai:'#d46aa0',privacy:'#1f9d55',lock:'#43464d',backup:'#17b8c4',devices:'#0b62f5',about:'#5b616b',meta:'#d98a00',hide:'#43464d',decoy:'#e5484d',net:'#d98a00',free:'#1f9d55',dest:'#17b8c4',sched:'#7b4fe0',hist:'#5b616b',server:'#43464d',lang:'#0b62f5',profiles:'#d46aa0'};
const tileIc=(k,icn)=>`<span class="tile" style="background:${TILE[k]||'#5b616b'}">${ic(icn,18)}</span>`;
const navRow=(sub,k,icn,title,small,right='')=>`<button class="row nav-row" data-sub="${sub}">${tileIc(k,icn)}<span class="tx"><b>${title}</b>${small?`<small>${small}</small>`:''}</span>${right}<span class="chev">${ic('right',18)}</span></button>`;
const swRow=(id,on,title,small,dis='')=>`<div class="row"><span class="tx"><b>${title}</b>${small?`<small>${small}</small>`:''}</span>${sw(on,id,dis)}</div>`;
const group=(title,rows,foot='')=>`<section class="grp-s">${title?`<h3 class="gt">${title}</h3>`:''}<div class="panel">${rows}</div>${foot?`<p class="gf">${foot}</p>`:''}</section>`;
const subHead=(title,backLabel)=>`<button class="btn ghost back" id="subBack">${ic('left')} ${backLabel}</button><h2 class="sub-t">${title}</h2>`;
function bindSub(m,render,parent){$$('[data-sub]',m).forEach(b=>b.onclick=()=>{const v=b.dataset.sub;if(v.startsWith('go:')){const [vv,ss]=v.slice(3).split('#');go(vv);if(ss){S.sub=ss;route();$('#main').scrollTop=0}return}S.sub=v;render(m);$('#main').scrollTop=0});$('#subBack',m)?.addEventListener('click',()=>{S.sub=parent||'';render(m)})}

/* ---------- backup and free up space ---------- */
function vBackup(m){
  const B=S.bk,all=ITEMS,err=S.demo==='error';
  const safe=all.filter(i=>i.copies>=B.min&&i.local);const freeB=safe.reduce((a,i)=>a+i.size,0);
  const waiting=all.filter(i=>i.copies<B.min).length;const pct=Math.round((all.length-waiting)/all.length*100);
  const sub=S.sub;let h='';
  if(!sub){
    h=`${S.priv.offline?`<div class="banner warn">${ic('plane')}<div><b>Offline mode is on</b>, so backups are paused. They catch up when you turn it off.</div></div>`:''}
    ${err?`<div class="banner err">${ic('info')}<div style="flex:1"><b>Can’t reach Home NAS.</b> 214 items are queued and will send by themselves. Next try in 4 min.</div><button class="btn sm" id="retry">Try now</button></div>`:''}
    <div class="hero"><div class="ring" style="--p:${pct}"><b>${pct}%</b></div><div class="tx"><h2>${err?'Backups are waiting':'Your library is backed up'}</h2><p class="muted">${fmtN(all.length-waiting)} of ${fmtN(all.length)} items are on ${B.min} or more places. ${fmtN(waiting)} waiting. Last backup ${err?'3 hours ago':'4 min ago'}.</p>
     <div class="hero-b"><button class="btn pri" id="freeNow">${ic('cloudok')} Free up ${fmtB(freeB)}</button><button class="btn" id="bkNow">${ic('refresh')} Back up now</button></div></div></div>
    ${group('',navRow('free','free','shield','Free up space automatically',B.autoFree?`On, after ${B.min} confirmed copies`:'Off')+navRow('go:dests','dest','cloudok','Destinations',`${S.dests.length} set up · ${S.dests.filter(d=>d.status==='ok').length} OK`,(()=>{const n=S.dests.filter(d=>d.status==='error'||d.status==='warn').length+(err?1:0);return n?`<span class="tag dan">${n} need attention</span>`:''})())+navRow('what','what','layers','What’s in your backups',bkIncSummary())+navRow('sched','sched','calendar','Schedule and conditions',B.wifi?'Wi-Fi only':'Any network')+navRow('hist','hist','refresh','History and restore','Last run 4 min ago'))}
    ${group('Symbols on your photos',`<div class="row">${LEGEND}</div>`+swRow('bBadges',S.bk2.badges,'Show backup status on thumbnails'),`“Waiting” means fewer than ${B.min} confirmed copies, the number set in Free up space.`)}`;
  }else if(sub==='free'){
    h=`${subHead('Free up space automatically','Backup')}
    ${group('',swRow('bAuto',B.autoFree,'Remove from this device once backed up','Only after every copy is checked by checksum on the destination.'))}
    ${group('Rules',`<div class="row"><span class="tx"><b>Confirmed copies needed</b><small>Destinations that must hold a verified copy</small></span><span class="stepper"><button class="ib" id="mMinus" aria-label="Fewer">−</button><b id="minN">${B.min}</b><button class="ib" id="mPlus" aria-label="More">+</button></span></div>
      <div class="row"><span class="tx"><b>Wait before removing</b><small>Time to change your mind</small></span><select class="inp sel"><option>7 days</option><option>Right away</option><option>30 days</option></select></div>`)}
    ${group('After removing',swRow('bPrev',B.keepPreview,'Keep previews on this device','A preview of every photo and the first frame of every video stay here, so you can always see what you have, even offline or when no backup can be reached. The full file streams from a backup when it can.')+`<div class="row"><span class="tx"><b>Preview size</b><small>About ${fmtN(Math.round(ITEMS.length*({s:.03,m:.25,l:.6}[B.prevSize||'m'])))} MB for your ${fmtN(ITEMS.length)} items</small></span><select class="inp sel" id="bPrevSz" ${B.keepPreview?'':'disabled'}>${[['s','Small (400 px)'],['m','Screen size (1600 px)'],['l','Large (2560 px)']].map(o=>`<option value="${o[0]}" ${(B.prevSize||'m')===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></div>`,'Photos that live only on backups show a small cloud on their thumbnail. Previews are encrypted like everything else, and hidden photos keep theirs inside the locked vault.')}`;
  }else if(sub==='dest'){
    h=`${subHead('Destinations','Backup')}${group('',S.dests.map(d=>{const bad=d.id===1&&err;return `<div class="row">${tileIc('dest',d.kind==='server'?'server':d.kind==='s3'?'cloud':'folder')}<span class="tx"><b>${esc(d.name)}</b><small>${esc(d.sched)} · ${fmtN(d.count)} items</small></span><span class="rgt">${bad?'<span class="tag dan">Can’t reach</span>':stTag(d.status)}<button class="btn sm ghost" data-test="${d.id}">Test</button></span></div>`}).join(''),'Every destination gets end-to-end encrypted copies. The server or cloud can’t see your photos.')}
    <button class="btn pri" id="addDest">${ic('plus')} Add a destination</button>`;
  }else if(sub==='sched'){
    h=`${subHead('Schedule and conditions','Backup')}
    ${group('When',`<div class="row"><span class="tx"><b>Default for new destinations</b><small>Daily, 02:00</small></span><button class="btn sm" id="bDefS">Change</button></div>`+navRow('go:dests','dest','calendar','Per destination',`${new Set(S.dests.map(d=>d.sched)).size} different schedules across ${S.dests.length}. Select several to change them together.`))}
    ${group('Load',`<div class="row"><span class="tx"><b>Upload to at most</b><small>Destinations at the same time</small></span><span class="stepper"><button class="ib" id="pMinus" aria-label="Fewer">−</button><b>${S.bk2.parallel}</b><button class="ib" id="pPlus" aria-label="More">+</button></span></div>`+swRow('bStag',S.bk2.stagger,'Spread start times','So 40 scheduled backups don’t all start at 02:00')+`<div class="row"><span class="tx"><b>Bandwidth limit</b></span><select class="inp sel"><option>No limit</option><option>5 MB/s</option><option>1 MB/s</option><option>Only at night</option></select></div>`)}
    ${group('Only when',swRow('bWifi',B.wifi,'On Wi-Fi')+swRow('bChg',B.charging,'Charging'))}
    ${group('Keep',`<div class="row"><span class="tx"><b>Old versions</b></span><select class="inp sel"><option>Everything</option><option>Daily 7, weekly 4, monthly 12</option><option>Last 30</option></select></div>`+swRow('bEnc',true,'Encrypt backups','XChaCha20-Poly1305. Keys never leave your devices.'))}`;
  }else if(sub==='what'){h=vBkWhat();
  }else if(sub==='hist'){
    h=`${subHead('History and restore','Backup')}${group('Recent runs',['Today 6:21 PM · Home NAS · 3 items','Today 2:00 AM · Backblaze B2 · 41 items','Yesterday 6:02 PM · Home NAS · 12 items','Dec 4 · Backblaze B2 · nothing changed, skipped'].map(x=>`<div class="row"><span class="dot ok">✓</span><span class="tx">${x}</span></div>`).join(''))}
    ${group('Restore',`<div class="row"><span class="tx"><b>Restore from a backup</b><small>Checks the backup first and offers a dry run</small></span><button class="btn sm" id="bRestore">Restore…</button></div>`)}`;
  }
  m.innerHTML=`<div class="pad narrow">${h}</div>`;
  bindSub(m,vBackup);if(sub==='what')bindBkWhat(m,()=>vBackup(m));$('#bRestore',m)?.addEventListener('click',()=>mRestore());
  const tg=(id,k)=>$(id,m)?.addEventListener('click',()=>{B[k]=!B[k];vBackup(m)});tg('#bAuto','autoFree');tg('#bPrev','keepPreview');$('#bPrevSz',m)?.addEventListener('change',e=>{B.prevSize=e.target.value;vBackup(m)});tg('#bWifi','wifi');tg('#bChg','charging');
  $('#bBadges',m)?.addEventListener('click',()=>{S.bk2.badges=!S.bk2.badges;vBackup(m)});$('#bStag',m)?.addEventListener('click',()=>{S.bk2.stagger=!S.bk2.stagger;vBackup(m)});
  $('#pMinus',m)?.addEventListener('click',()=>{S.bk2.parallel=Math.max(1,S.bk2.parallel-1);vBackup(m)});$('#pPlus',m)?.addEventListener('click',()=>{S.bk2.parallel=Math.min(16,S.bk2.parallel+1);vBackup(m)});
  $('#bDefS',m)?.addEventListener('click',()=>mSchedule([{name:'New destinations',sched:'Daily, 02:00'}],'dests'));
  $('#mMinus',m)?.addEventListener('click',()=>{B.min=Math.max(1,B.min-1);vBackup(m)});
  $('#mPlus',m)?.addEventListener('click',()=>{B.min=Math.min(3,B.min+1);vBackup(m);if(B.min===3)toast('3 copies needs 3 working destinations')});
  $('#freeNow',m)?.addEventListener('click',()=>confirmBox(`Free up ${fmtB(freeB)}?`,`${fmtN(safe.length)} items are confirmed on ${B.min} backups. They’ll leave this device${B.keepPreview?' but stay visible as previews':''}.`,'Free up space',()=>{safe.forEach(i=>i.local=false);toast(`${fmtB(freeB)} freed`);vBackup(m)},false));
  $('#bkNow',m)?.addEventListener('click',()=>toast('Backing up 33 items…'));
  $$('[data-test]',m).forEach(b=>b.onclick=()=>mTest(S.dests.find(d=>d.id===+b.dataset.test).name,err&&b.dataset.test==='1'));
  $('#addDest',m)?.addEventListener('click',mAddDest);
  $('#retry',m)?.addEventListener('click',()=>toast('Still can’t reach Home NAS'));
}

/* ---------- devices, linking, transfer ---------- */
function vDevices(m){
  const sub=S.sub;let h='';
  if(!sub){
    h=`<div class="actions3"><button class="act" id="link">${ic('qr',26)}<b>Link a device</b><small>QR, nearby or typed</small></button><button class="act" id="sendSel">${ic('upload',26)}<b>Send</b><small>To a linked device</small></button><button class="act" id="recv">${ic('download',26)}<b>Receive</b><small>From any device</small></button></div>
    ${miniList('devlist','Linked devices','devices')}
    ${miniList('servers','Servers','server')}
    ${group('',navRow('help','about','info','How linking works',''))}`;
  }else if(sub.startsWith('dev/')){
    const d=S.devices.find(x=>x.id===+sub.slice(4));if(!d){S.sub='';return vDevices(m)}
    h=`${subHead(esc(d.name),'Devices')}${group('',`<div class="row"><span class="tx"><b>Type</b></span><span class="muted">${d.type}</span></div><div class="row"><span class="tx"><b>Connection</b></span><span class="muted">${d.conn}</span></div><div class="row"><span class="tx"><b>Last seen</b></span><span class="muted">${d.seen}</span></div><div class="row"><span class="tx"><b>Security</b></span><span class="muted">Own key, TLS 1.3 pinned</span></div>`)}
    <div class="btnrow"><button class="btn" id="dTest">${ic('refresh')} Test connection</button><button class="btn" id="dRen">${ic('edit')} Rename</button><button class="btn dan" id="dRev">Revoke</button></div>`;
  }else if(sub==='server'){
    h=`${subHead('Home NAS','Devices')}${group('Status',`<div class="row"><span class="tx"><b>Version</b></span><span class="muted">0.1.0, up 12 days</span></div><div class="row"><span class="tx"><b>Memory</b></span><span class="muted">24 MB idle</span></div><div class="row"><span class="tx"><b>Queue</b></span><span class="muted">0 waiting</span></div>`,'The server stores only encrypted data it can’t read.')}
    ${group('Web version',`<div class="row"><span class="tx"><b>Address</b><small>https://photos.home.example</small></span></div><div class="row"><span class="tx"><b>Two-step sign-in</b><small>For the web version and admin page</small></span><button class="btn sm" id="totp">Set up</button></div><div class="row"><span class="tx"><b>Admin page</b></span><button class="btn sm" id="openAdmin">Open</button></div>`)}`;
  }else if(sub==='help'){
    h=`${subHead('How linking works','Devices')}<ol class="howto"><li>Open FluidGallery on the other device.</li><li>Go to Devices and transfer → Link a device.</li><li>Choose Find nearby, Scan a QR code, or type the address in.</li><li>Check that both screens show the same 6-digit code.</li><li>Test the connection. Done.</li></ol>${group('Security',`<div class="row"><span class="tx"><small>Every link uses TLS 1.3 with the device’s certificate pinned. Each device gets its own key, which you can revoke at any time. Find nearby uses UDP port 5353 and port 8787.</small></span></div>`)}`;
  }
  m.innerHTML=`<div class="pad narrow">${h}</div>`;
  bindSub(m,vDevices);
  $('#link',m)?.addEventListener('click',()=>mLink());
  $('#sendSel',m)?.addEventListener('click',()=>{if(!S.sel.size)toast('Select photos in Library, then choose Send to device');else mSend([...S.sel])});
  $('#recv',m)?.addEventListener('click',mRecv);
  if(sub.startsWith('dev/')){const d=S.devices.find(x=>x.id===+sub.slice(4));
    $('#dTest',m).onclick=()=>mTest(d.name);$('#dRen',m).onclick=()=>promptBox('Rename device',d.name,v=>{d.name=v;vDevices(m)});
    $('#dRev',m).onclick=()=>confirmBox(`Revoke ${d.name}?`,'It loses access right away and its key is rotated out. Photos already on it stay there.','Revoke',()=>{S.devices=S.devices.filter(x=>x!==d);S.sub='';vDevices(m);toast(`${d.name} revoked`)})}
  $('#totp',m)?.addEventListener('click',mTotp);$('#openAdmin',m)?.addEventListener('click',()=>toast('Opens the admin page in your browser'));
}

/* ---------- privacy and security ---------- */
function vPrivacy(m){
  const p=S.priv,sub=S.sub;const withMeta=ITEMS.filter(i=>i.meta||i.gps).length;
  const on=[p.stripNew,p.autoHide,p.lockStart,p.decoy,p.panic,p.shareStrip].filter(Boolean).length;
  let h='';
  if(!sub){
    h=`<div class="hero"><div class="ring" style="--p:${Math.round(on/6*100)}"><b>${on}/6</b></div><div class="tx"><h2>Privacy checkup</h2><p class="muted">${on} of 6 protections are on. ${fmtN(withMeta)} photos still carry camera or location info.</p></div></div>
    ${group('',navRow('meta','meta','shield','Metadata',p.stripNew?'Removed from new photos':'Kept on new photos')+navRow('hide','hide','eyeoff','Hidden photos',p.autoHide?'New photos hidden instantly':'Encrypted, only inside FluidGallery')+navRow('lock','lock','lock','App lock',`PIN, locks ${p.lockAfter==='Immediately'?'right away':'after '+p.lockAfter}`)+navRow('decoy','decoy','key','Decoy and panic PINs',[p.decoy&&'Decoy on',p.panic&&'Panic on'].filter(Boolean).join(', ')||'Off')+navRow('net','net','plane','Network and offline mode',p.offline?'Offline: all network blocked':'Online'))}
    ${group('',`<div class="row"><span class="tx"><b>No tracking, ever</b><small>No analytics or ads. Crash reports only if you send one.</small></span><span class="tag ok">Always</span></div>`)}`;
  }else if(sub==='meta'){
    h=`${subHead('Metadata','Privacy')}
    ${group('New photos',swRow('pNew',p.stripNew,'Remove metadata instantly','As soon as a photo or video is taken or saved')+`<div class="row ${p.stripNew?'':'dim'}"><span class="tx"><b>What to remove</b></span><select class="inp sel" id="pLvl">${[['location','Location only'],['most','All but the date'],['all','Everything']].map(o=>`<option value="${o[0]}" ${p.stripLevel===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></div>`)}
    ${group('Photos you already have',`<div class="row"><span class="tx"><b>Taken before a date</b><small>Pick a cutoff, for example a year ago</small></span><span class="rgt"><input type="date" class="inp sel" id="pBefore" value="${p.stripBefore}" aria-label="Cutoff date"><button class="btn sm" id="pBeforeGo">Remove</button></span></div><div class="row"><span class="tx"><b>Every photo on this device</b><small>${fmtN(withMeta)} still have camera or location info</small></span><button class="btn sm dan" id="pAll">Remove all</button></div>`)}
    ${group('Sharing',swRow('pShare',p.shareStrip,'Always remove location when sharing'))}`;
  }else if(sub==='hide'){
    h=`${subHead('Hidden photos','Privacy')}
    <div class="banner info">${ic('lock')}<div><b>Only FluidGallery, with your PIN or password, can open hidden photos.</b> Hiding moves the file into encrypted app storage and deletes the original, so other apps, file managers, USB, the SD card and cloud photo apps have nothing to open.</div></div>
    ${group('Always on',['Removed from the system gallery and every photo picker','Encrypted with its own key (XChaCha20-Poly1305)','No thumbnails left in the system cache','Not in Search, Memories, People, Places, widgets or share sheets','Not in system backups. FluidGallery backups hold encrypted copies only','Asks for your PIN or password every time Hidden opens'].map(x=>`<div class="row"><span class="dot ok">✓</span><span class="tx">${x}</span></div>`).join('')+`<div class="row"><span class="tx"><b>Run a leak check</b><small>Looks for any copy outside FluidGallery</small></span><button class="btn sm" id="pLeak">Check now</button></div>`)}
    ${group('',swRow('pHide',p.autoHide,'Make new photos invisible instantly','New photos and videos go straight into Hidden')+swRow('pShots',p.blockShots,'Block screenshots and hide from recent apps')+swRow('pHidBio',!!p.hidBio,'Allow fingerprint for Hidden','Off: Hidden always needs your PIN or password')+swRow('pSens',!!p.sens,'Suggest hiding sensitive photos','IDs, cards, passports, documents and screenshots of codes. Found on this device only.'))}
    ${group('',navRow('go:hidden','hide','eyeoff','Open Hidden',`${ITEMS.filter(i=>i.hidden).length} items`))}`;
  }else if(sub==='lock'){
    h=`${subHead('App lock','Privacy')}
    ${group('Unlock with',`<div class="row"><span class="tx"><b>PIN or password</b><small>PIN: 4 to 12 digits. Password: 12 to 64 characters.</small></span><button class="btn sm" id="pChange">Change</button></div>`+swRow('pBio',p.bio,S.plat==='windows'?'Windows Hello':S.plat==='android'?'Fingerprint or face':'Biometric unlock','On top of your PIN or password'))}
    ${group('When to lock',swRow('pStart',p.lockStart,'When the app opens')+`<div class="row"><span class="tx"><b>After leaving the app</b></span><select class="inp sel" id="pAfter">${['Immediately','1 min','5 min','15 min','Never'].map(o=>`<option ${p.lockAfter===o?'selected':''}>${o}</option>`).join('')}</select></div>`)}
    ${(()=>{const L=S.lo,sel=(id,opts,cur)=>`<select class="inp sel" id="${id}">${opts.map(o=>`<option value="${o[0]}" ${String(cur)===String(o[0])?'selected':''}>${o[1]}</option>`).join('')}</select>`;
      const prev=Array.from({length:6},(_,k)=>L.free+k).map(t=>`<span class="lo-step"><b>Wrong try ${t+1}</b> → wait ${fsec(loWait(t))}</span>`).join('');
      return group('Wrong tries',
       `<div class="row"><span class="tx"><b>Free tries</b><small>Wrong tries allowed before any waiting</small></span>${sel('loFree',[[3,'3'],[4,'4'],[5,'5'],[6,'6'],[8,'8'],[10,'10']],L.free)}</div>`+
       `<div class="row"><span class="tx"><b>First wait</b></span>${sel('loBase',[[5,'5 seconds'],[15,'15 seconds'],[30,'30 seconds'],[60,'1 minute'],[300,'5 minutes'],[900,'15 minutes']],L.base)}</div>`+
       `<div class="row"><span class="tx"><b>Each wrong try after that</b><small>How fast the wait grows</small></span>${sel('loMult',[[1,'Same wait'],[1.5,'1.5× longer'],[2,'Twice as long'],[3,'3× longer'],[5,'5× longer'],[10,'10× longer']],L.mult)}</div>`+
       `<div class="row"><span class="tx"><b>Longest wait</b></span>${sel('loMax',[[60,'1 minute'],[900,'15 minutes'],[3600,'1 hour'],[86400,'24 hours'],[0,'No limit']],L.max)}</div>`+
       `<div class="row lo-prev">${prev}</div>`+
       swRow('pErase',p.erase10,`Erase app data after ${L.eraseN} wrong tries`,'Off by default. Warns 3 tries before. Backups are not touched.')+
       (p.erase10?`<div class="row"><span class="tx"><b>Erase after</b></span>${sel('loErase',[[5,'5 tries'],[10,'10 tries'],[15,'15 tries'],[20,'20 tries'],[30,'30 tries']],L.eraseN)}</div>`:''),
       'Applies on every device with this lock: phone, TV, computer and web. The wait keeps counting if the app is closed or the device restarts. Settings, then Reset, puts these back to 5 free tries, 30 s, doubling, 15 min.')})()}`;
  }else if(sub==='decoy'){
    h=`${subHead('Decoy and panic PINs','Privacy')}
    ${group('Decoy PIN',swRow('pDecoy',p.decoy,'Use a decoy PIN','Opens a harmless library of photos you choose. Hidden, albums and backups look empty.')+swRow('pDecoyAlways',!!p.decoyAlways,'Always open in decoy mode','No PIN needed. FluidGallery opens straight to the decoy photos. To reach your real library, lock it and type your real PIN.')+(p.decoyAlways?`<div class="row"><span class="tx"><small>See what someone else would see</small></span><button class="btn sm" id="pDecoyTry">Open as decoy</button></div>`:'')+navRow('go:decoy','decoy','photos','Decoy photos',`${DECOY.length} photos · ${{random:'random safe photos',hand:'picked by hand',both:'picked plus random'}[S.decoyCfg.mode]}`)+`<div class="row"><span class="tx"><b>Decoy PIN</b><small>${'•'.repeat(S.pins.decoy.length)} · must differ from your PIN</small></span><button class="btn sm" id="chDecoy">Change</button></div>`)}
    ${group('Panic PIN',swRow('pPanic',p.panic,'Use a panic PIN','Typing it erases every photo and video on this device and destroys the keys, instantly and silently.')+`<div class="row"><span class="tx"><b>Panic PIN</b><small>${'•'.repeat(S.pins.panic.length)} · must differ from your other PINs</small></span><button class="btn sm" id="chPanic">Change</button></div><div class="row"><span class="tx"><b>Backups</b></span><select class="inp sel"><option>Keep them</option><option>Also revoke this device</option></select></div><div class="row"><span class="tx"><b>After wiping, show</b></span><select class="inp sel"><option>An empty gallery</option><option>The decoy library</option></select></div>`)}`;
  }else if(sub==='net'){
    h=`${subHead('Network and offline mode','Privacy')}${group('',swRow('pOff',p.offline,'Offline mode (kill switch)','Blocks every connection: backups, sync, sharing links, map tiles, update checks and nearby transfers.'))}
    ${group('Routing',swRow('pTor',S.tor,'Send internet traffic through Tor','For cloud backups and update checks. Slower. LAN sync stays direct.')+`<div class="row"><span class="tx"><b>Map tiles</b></span><select class="inp sel"><option>Download on demand</option><option>Offline map pack (120 MB)</option><option>No maps</option></select></div>`+swRow('pUpd',true,'Check for updates','Sends only the app version. Turn off to never contact GitHub.'))}
    ${group('Every connection FluidGallery made',NETLOG.map(r=>`<div class="row"><span class="tx"><b class="mono">${esc(r[1])}</b><small>${esc(r[0])} · ${esc(r[2])}</small></span><span class="muted">${esc(r[3])}</span></div>`).join(''),'Kept on this device for 30 days. Nothing else is ever contacted.')}`;
  }
  m.innerHTML=`<div class="pad narrow">${h}</div>`;
  bindSub(m,vPrivacy);
  const t=(id,k,msg)=>$(id,m)?.addEventListener('click',()=>{p[k]=!p[k];if(k==='offline'){const s=S.sub,v=S.view;shell();S.view=v;S.sub=s;return route()}vPrivacy(m);if(msg)toast(msg(p[k]))});
  t('#pNew','stripNew',v=>v?'New photos will have their metadata removed':'New photos keep their metadata');t('#pHide','autoHide',v=>v?'New photos go straight to Hidden':'New photos show in Library');
  t('#pShots','blockShots');t('#pStart','lockStart');t('#pBio','bio');t('#pDecoy','decoy');t('#pPanic','panic');t('#pShare','shareStrip');t('#pOff','offline');
  [['#loFree','free'],['#loBase','base'],['#loMult','mult'],['#loMax','max'],['#loErase','eraseN']].forEach(([id,k])=>$(id,m)?.addEventListener('change',e=>{S.lo[k]=+e.target.value;vPrivacy(m)}));
  $('#pErase',m)?.addEventListener('click',()=>{if(!p.erase10)confirmBox('Erase after 10 wrong tries?','Anyone could wipe this app by guessing wrong 10 times. Backups are not touched.','Turn on',()=>{p.erase10=true;vPrivacy(m)});else{p.erase10=false;vPrivacy(m)}});
  $('#pLvl',m)?.addEventListener('change',e=>p.stripLevel=e.target.value);
  $('#pAfter',m)?.addEventListener('change',e=>p.lockAfter=e.target.value);
  $('#pBefore',m)?.addEventListener('change',e=>p.stripBefore=e.target.value);
  $('#pBeforeGo',m)?.addEventListener('click',()=>{if(!p.stripBefore)return toast('Pick a date first');const d=new Date(p.stripBefore+'T00:00');mStrip(ITEMS.filter(i=>i.d<d).map(i=>i.id))});
  $('#pAll',m)?.addEventListener('click',()=>mStrip(ITEMS.map(i=>i.id)));
  $('#pChange',m)?.addEventListener('click',()=>mSetSecret('main'));
  $('#chDecoy',m)?.addEventListener('click',()=>mSetSecret('decoy'));$('#chPanic',m)?.addEventListener('click',()=>mSetSecret('panic'));
  $('#pSens',m)?.addEventListener('click',()=>{p.sens=!p.sens;vPrivacy(m);if(p.sens)toast('Found 23 photos that look like IDs or documents. Review them in Hidden suggestions.')});
  $('#pTor',m)?.addEventListener('click',()=>{S.tor=!S.tor;vPrivacy(m)});
  $('#pHidBio',m)?.addEventListener('click',()=>{p.hidBio=!p.hidBio;vPrivacy(m)});$('#pLeak',m)?.addEventListener('click',mLeak);
  $('#pDecoyAlways',m)?.addEventListener('click',()=>{p.decoyAlways=!p.decoyAlways;if(p.decoyAlways)p.decoy=true;vPrivacy(m);if(p.decoyAlways)toast('From now on FluidGallery opens to the decoy photos')});
  $('#pDecoyTry',m)?.addEventListener('click',()=>{S.decoy=true;S.vaultOpen=false;S.view='library';shell();toast('Decoy mode. Lock with Ctrl+L, then type your real PIN to get back')});
}

/* ---------- settings ---------- */
function vSettings(m){
  const sub=S.sub;let h='';
  if(!sub){
    h=`${group('General',navRow('appearance','appearance','palette','Appearance and themes',`${(LOOKS.find(l=>l[0]===S.look.preset)||['','Custom'])[1]} · ${S.theme==='system'?'matches system':S.theme}`)+navRow('library','library','folder','Library and folders',S.plat==='android'?'Camera, Screenshots and 2 more':'2 watched folders')+navRow('ai','ai','sparkle','Smart features','On this device only')+navRow('lang','lang','kbd','Language and shortcuts','English'))}
    ${group('Privacy and data',navRow('go:privacy','privacy','shield','Privacy and security','Lock, hidden, metadata, decoy')+navRow('go:backup','backup','cloudok','Backup and free up space','Up to date')+navRow('go:devices','devices','devices','Devices and transfer',`${S.devices.length} linked`))}
    ${group('',navRow('go:about','about','info','About and updates','FluidGallery 0.1.0'))}`;
  }else if(sub==='appearance'){
    h=`${subHead('Appearance','Settings')}${group('Light or dark',`<div class="row"><div class="seg wide" id="thm">${['system','light','dark'].map(t=>`<button data-v="${t}" class="${S.theme===t?'on':''}">${t==='system'?'Match system':t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div></div>`)}
    ${lookHTML()}
    ${group('Library',`<div class="row"><span class="tx"><b>Thumbnail shape</b></span><select class="inp sel"><option>Square</option><option>Original shape</option></select></div>`+swRow('sDates',true,'Show dates while scrolling')+swRow('sBadges',S.bk2.badges,'Show backup status on thumbnails','Cloud, checkmark, uploading and waiting symbols'))}
    ${group('Accessibility',swRow('sBig',S.ui.bigText,'Larger text')+swRow('sMotion',S.ui.reduceMotion,'Reduce motion','Also follows your system setting')+swRow('sCont',false,'Higher contrast'))}`;
  }else if(sub==='library'){
    h=`${subHead('Library and folders','Settings')}${group(S.plat==='android'?'Folders shown':'Watched folders',(S.plat==='android'?['Camera','Screenshots','Downloads','Messaging images']:['~/Pictures','/mnt/photos/DCIM']).map(f=>`<div class="row">${tileIc('library','folder')}<span class="tx"><b>${f}</b></span>${sw(true,'f'+f.replace(/\W/g,''))}</div>`).join('')+`<div class="row"><button class="btn sm">${ic('plus')} Add a folder</button></div>`)}
    ${group('Editing',swRow('sStayEd',S.ui.stayEdit,'Keep editing after saving','Off: saving or exporting closes the editor and shows the saved photo or video. On: you stay in the editor. After “Save as copy” you keep editing the new copy, and the original is left as it was.'))}
    ${group('Formats',swRow('sLive',true,'Keep Live photos together','The photo and its short video stay one item')+swRow('sRaw',true,'Pair RAW and JPEG','Shown as one item'))}
    ${group('Bring your photos in',[['Google Takeout','Reads the zip files and fixes dates from the JSON sidecars'],['iCloud export','Keeps Live photos paired'],['A folder or drive','Copies or just indexes in place'],['Another gallery app','Immich, PhotoPrism, Ente, digiKam exports']].map(x=>`<div class="row">${tileIc('import','download')}<span class="tx"><b>${x[0]}</b><small>${x[1]}</small></span><button class="btn sm" data-imp="${x[0]}">Import</button></div>`).join(''))}
    ${group('Take everything with you',`<div class="row"><span class="tx"><b>Export everything</b><small>Original files, plain folders by year, plus albums and edits as JSON. No lock-in.</small></span><button class="btn sm" id="expAll">Export</button></div>`)}
    ${group('',navRow('profiles','profiles','people','Profiles','Separate libraries and locks, like Personal and Work'))}`;
  }else if(sub==='ai'){
    h=`${subHead('Smart features','Settings')}${group('',[['faces','People and pets','Face detection and grouping · 4 MB'],['objects','Things','Cars, food, documents and more · 6 MB'],['similar','Similar photos','Built in'],['bgremove','Subject select and background removal','9 MB, downloaded when first used']].map(a=>swRow('ai_'+a[0],S.ai[a[0]],a[1],a[2])).join(''),'Everything runs on this device and nothing is uploaded. Indexing pauses on low battery.')}`;
  }else if(sub==='lang'){
    h=`${subHead('Language and shortcuts','Settings')}${group('',`<div class="row"><span class="tx"><b>Language</b><small>More languages are on the way</small></span><select class="inp sel"><option>English</option></select></div><button class="row nav-row" id="keys"><span class="tx"><b>Keyboard shortcuts</b></span><span class="chev">${ic('right',18)}</span></button>`)}`;
  }else if(sub==='profiles'){
    h=`${subHead('Profiles','Library and folders')}${group('',`<div class="row">${tileIc('profiles','people')}<span class="tx"><b>Personal</b><small>This profile</small></span><span class="tag ok">Active</span></div><div class="row"><button class="btn sm">${ic('plus')} Add a profile</button></div>`)}`;
  }
  m.innerHTML=`<div class="pad narrow">${h}</div>`;
  $('#sStayEd',m)?.addEventListener('click',()=>{S.ui.stayEdit=!S.ui.stayEdit;vSettings(m)});
  bindSub(m,vSettings,sub==='profiles'?'library':'');
  $$('#thm button',m).forEach(b=>b.onclick=()=>{setTheme(b.dataset.v);vSettings(m)});if(sub==='appearance')bindLook(m);
  Object.keys(S.ai).forEach(k=>$('#ai_'+k,m)?.addEventListener('click',()=>{S.ai[k]=!S.ai[k];vSettings(m)}));
  $('#sBadges',m)?.addEventListener('click',()=>{S.bk2.badges=!S.bk2.badges;vSettings(m)});
  $('#sBig',m)?.addEventListener('click',()=>{S.ui.bigText=!S.ui.bigText;$('#app').classList.toggle('big',S.ui.bigText);vSettings(m)});
  $('#sMotion',m)?.addEventListener('click',()=>{S.ui.reduceMotion=!S.ui.reduceMotion;$('#app').classList.toggle('still',S.ui.reduceMotion);vSettings(m)});
  $$('[data-imp]',m).forEach(b=>b.onclick=()=>toast(`${b.dataset.imp}: pick the files, then it runs in the background`));
  $('#expAll',m)?.addEventListener('click',()=>toast('Exporting 4,519 items to a folder you choose'));
  $$('.row .sw:not([id^=ai_]):not(#sBadges):not(#sBig):not(#sMotion):not(#lOled):not(#lYou)',m).forEach(s=>s.addEventListener('click',()=>s.classList.toggle('on')));
  $('#keys',m)?.addEventListener('click',mKeys);
}

/* ---------- about and updates (own page) ---------- */
function vAbout(m){
  const u=S.upd,pl=PLAT[S.plat];
  m.innerHTML=`<div class="pad narrow">
   <div class="about-h">${logo(84)}<h2>FluidGallery</h2><p class="muted">Version 0.1.0 · ${pl.n} · installed from ${pl.inst}</p></div>
   <div class="panel upd" id="updBox">${updIdle()}</div>
   ${group('Automatic updates',`<div class="row"><span class="tx"><b>Check</b></span><select class="inp sel" id="uAuto">${[['daily','Daily'],['weekly','Weekly'],['manual','Manual only']].map(o=>`<option value="${o[0]}" ${u.auto===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></div>
     <div class="row"><span class="tx"><b>When an update is found</b></span><select class="inp sel" id="uMode"><option value="notify" ${u.mode==='notify'?'selected':''}>Notify me</option><option value="download" ${u.mode==='download'?'selected':''}>Download, then ask</option></select></div>
     <div class="row"><span class="tx"><b>Channel</b><small>Beta gets pre-releases first</small></span><select class="inp sel" id="uCh"><option value="stable">Stable</option><option value="beta" ${u.channel==='beta'?'selected':''}>Beta</option></select></div>`,`On ${pl.n}, updates use: ${pl.upd}.`)}
   ${group('Is this the official app?',`<div class="row">${tileIc('privacy','shield')}<span class="tx"><b class="okt">Matches the official FluidGallery key</b><small class="mono">7F3A 19C2 0B4E 8D61 A5F0 2C9B 44E7 1D08 63AA 5B12</small></span><button class="btn sm ghost" id="cpFp">${ic('copy')} Copy</button></div>`,'Made-up fingerprint for the mockup. The real one is shown here and in docs/verify.md.')}
   ${group('Help',`<button class="row nav-row" id="diag"><span class="tx"><b>Copy diagnostics</b><small>Version, platform and settings. No photos, names, places or keys.</small></span>${ic('copy')}</button><a class="row nav-row" href="https://github.com/Lin8x/FluidGallery" target="_blank" rel="noopener"><span class="tx"><b>Source code</b><small>github.com/Lin8x/FluidGallery · Apache-2.0</small></span><span class="chev">${ic('right',18)}</span></a><button class="row nav-row" id="lic"><span class="tx"><b>Open-source licenses</b></span><span class="chev">${ic('right',18)}</span></button>`)}</div>`;
  const sel=(id,k)=>$(id,m).onchange=e=>u[k]=e.target.value;sel('#uAuto','auto');sel('#uMode','mode');sel('#uCh','channel');
  $('#cpFp',m).onclick=()=>copy('7F3A19C20B4E8D61A5F02C9B44E71D0863AA5B12','Fingerprint copied');
  $('#diag',m).onclick=()=>copy('FluidGallery 0.1.0 · '+pl.n,'Diagnostics copied, no private data');
  $('#lic',m).onclick=()=>toast('Lists every library and its license');
  bindUpd(m);
}
function updIdle(){return `<div class="row"><span class="tx"><b>${S.priv.offline?'Offline mode is on':'FluidGallery is up to date'}</b><small>${S.priv.offline?'Turn it off to check for updates':'Last checked '+S.upd.last}</small></span><button class="btn sm" id="chk" ${S.priv.offline?'disabled':''}>${ic('refresh')} Check now</button></div>`}
function bindUpd(m){$('#chk',m)?.addEventListener('click',()=>checkUpdate(m))}
function checkUpdate(m){
  const box=$('#updBox',m);
  box.innerHTML=`<div class="row"><span class="dot run"></span><span class="tx">Checking for updates…</span></div>`;
  setTimeout(()=>{S.upd.last='just now';box.innerHTML=`<div class="row" style="align-items:flex-start">${tileIc('about','update')}<span class="tx"><b>FluidGallery 0.2.0 is available</b><small>Released Dec 5 · 7.8 MB${S.plat==='linux'?' (1.9 MB delta)':''}</small><ul class="notes"><li>Split a video into parts in one step</li><li>Decade view loads 3× faster</li><li>Fixed: Live photos lost their motion after rotating</li></ul></span></div><div class="row"><button class="btn pri" id="updNow">Update now</button><button class="btn" id="later">Later</button></div>`;
   $('#later',m).onclick=()=>{box.innerHTML=updIdle();bindUpd(m)};
   $('#updNow',m).onclick=()=>{const steps=['Back up your library database','Download 0.2.0','Check the signature','Install',S.plat==='web'?'Ready to reload':'Restart'];let i=0;
    const draw=()=>{box.innerHTML=`<div class="row"><ul class="steps">${steps.map((s,j)=>`<li><span class="dot ${j<i?'ok':j===i?'run':''}">${j<i?'✓':''}</span>${s}${j===2&&j<i?' · <b class="okt">matches the official key</b>':''}</li>`).join('')}</ul></div>`};
    draw();const t=setInterval(()=>{i++;draw();if(i>=steps.length){clearInterval(t);box.innerHTML+=`<div class="row"><span class="tx"><b>${S.plat==='web'?'Update ready':'Updated to 0.2.0'}</b><small>If anything had failed, the old version and your data would be restored automatically.</small></span><button class="btn pri sm" id="updDone">${S.plat==='web'?'Reload':'Done'}</button></div>`;$('#updDone',m).onclick=()=>{box.innerHTML=updIdle();bindUpd(m)}}},700)}},900);
}
function setTheme(t){S.theme=t;if(t==='system')document.documentElement.removeAttribute('data-theme');else document.documentElement.dataset.theme=t}
function copy(txt,msg){try{navigator.clipboard.writeText(txt).then(()=>toast(msg),()=>toast(msg))}catch(e){toast(msg)}}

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

/* ---------- overlays ---------- */
function overlay(cls,html){closeOv();const o=document.createElement('div');$('#app').classList.add('ov-open');o.className='ov '+cls;o.id='ov';o.innerHTML=html;$('#app').append(o);return o}
function closeOv(){if(PL)PL.stop();$('#app').classList.remove('ov-open');$('#ov')?.remove()}

/* ---------- photo viewer ---------- */
let VW=null;
function openViewer(it,list){
  VW={it,list:list&&list.length?list:[it],zoom:1,info:VW?VW.info:false};
  drawViewer();
}
function drawViewer(){
  const it=VW.it,ar=it.w/it.h;
  const o=overlay('viewer'+(VW.info?' info-open':''),`<div class="vbar"><button class="ib" id="vClose" aria-label="Back">${ic('left')}</button><div class="ttl"><b>${fdate(it.d)}</b><small>${ftime(it.d)} · ${esc(it.place.n)}</small></div>
   <span class="vacts"><button class="ib" id="vFav" aria-label="Favorite" style="${it.fav?'color:#ff5a7a':''}">${ic('heart')}</button><button class="ib" id="vShare" aria-label="Share">${ic('share')}</button><button class="ib" id="vEdit" aria-label="Edit (E)">${ic('edit')}</button>
   <button class="ib" id="vZo" aria-label="Zoom out">${ic('zoomout')}</button><button class="ib" id="vZi" aria-label="Zoom in">${ic('zoomin')}</button><button class="ib" id="vCap" title="Save what you see as a new photo" aria-label="Save view as photo">${ic('frame')}</button>
   <button class="ib" id="vHide" aria-label="Hide">${ic('eyeoff')}</button><button class="ib" id="vDel" aria-label="Delete">${ic('trash')}</button></span><button class="ib ${VW.info?'on':''}" id="vInfo" aria-label="Info (I)">${ic('info')}</button></div>
   <div class="vbody"><div class="vstage" id="vStage"><div class="vimg" id="vImg" style="aspect-ratio:${ar};transform:scale(${VW.zoom});transition:transform .2s">${ph(it)}</div>
    ${it.type==='live'?`<button class="live-pill" id="live">${ic('live',14)} LIVE</button>`:''}
    ${!it.local?((S.priv.offline||S.demo==='error')?`<div class="live-pill prevpill" style="top:auto;bottom:12px">${ic('cloud',14)} <span><b>Saved preview</b> · ${S.priv.offline?'Offline mode is on':'Home NAS can’t be reached'}. Full quality loads when it’s back.</span></div>`:`<div class="live-pill" style="top:auto;bottom:12px">${ic('cloud',14)} Streaming full quality from Home NAS</div>`):''}
    <button class="vnav l" id="vPrev" aria-label="Previous">${ic('left')}</button><button class="vnav r" id="vNext" aria-label="Next">${ic('right')}</button></div>
    ${VW.info?infoPanel(it):''}</div>
   <div class="vbot"><button id="bShare">${ic('share')}<span>Share</span></button><button id="bEdit">${ic('edit')}<span>Edit</span></button><button id="bFav" style="${it.fav?'color:#ff5a7a':''}">${ic('heart')}<span>Favorite</span></button><button id="bHide">${ic('eyeoff')}<span>Hide</span></button><button id="bDel">${ic('trash')}<span>Delete</span></button></div>`);
  const on=(id,f)=>$(id,o)?.addEventListener('click',f);
  on('#vClose',closeOv);if(VW.guest)guestDeco(o);on('#vInfo',()=>{VW.info=!VW.info;drawViewer()});
  on('#vPrev',()=>stepViewer(-1));on('#vNext',()=>stepViewer(1));
  const edit=()=>openEditor(it),share=()=>mShare([it.id]),fav=()=>{it.fav=!it.fav;drawViewer()};
  const hide=()=>{it.hidden=true;closeOv();shell();toast('Hidden. Only FluidGallery can open it now.','Undo',()=>{it.hidden=false;shell()})};
  const del=()=>{ITEMS=ITEMS.filter(i=>i!==it);closeOv();shell();toast('Moved to Recently deleted','Undo',()=>{ITEMS.push(it);ITEMS.sort((a,b)=>b.d-a.d);shell()})};
  on('#vEdit',edit);on('#bEdit',edit);on('#vShare',share);on('#bShare',share);on('#vFav',fav);on('#bFav',fav);on('#vHide',hide);on('#bHide',hide);on('#vDel',del);on('#bDel',del);
  const z=f=>{VW.zoom=Math.max(1,Math.min(4,f));$('#vImg',o).style.transform=`scale(${VW.zoom})`};
  on('#vZi',()=>z(VW.zoom*1.5));on('#vZo',()=>z(VW.zoom/1.5));
  on('#vCap',()=>captureStill(it,VW.zoom>1?`zoomed ${VW.zoom.toFixed(1)}× view`:'full view'));
  const lv=$('#live',o);if(lv){const play=()=>{const im=$('#vImg',o);im.classList.remove('live-anim');void im.offsetWidth;im.classList.add('live-anim')};lv.onpointerdown=play;lv.onclick=play}
  $('#vStage',o).onwheel=e=>{e.preventDefault();z(VW.zoom*(e.deltaY<0?1.15:1/1.15))};
  let sx=null;$('#vStage',o).ontouchstart=e=>{sx=e.touches[0].clientX};$('#vStage',o).ontouchend=e=>{if(sx==null||VW.zoom>1)return;const dx=e.changedTouches[0].clientX-sx;if(Math.abs(dx)>50)stepViewer(dx<0?1:-1);sx=null};
  fitImg(o,ar);
  bindInfo(o,it);
}
function fitImg(o,ar){const st=$('#vStage',o),im=$('#vImg',o);if(!st||!im)return;const f=()=>{const r=st.getBoundingClientRect();const W=r.width-16,H=r.height-16;let w=W,h=W/ar;if(h>H){h=H;w=H*ar}im.style.width=w+'px';im.style.height=h+'px'};f();VW.ro?.disconnect();VW.ro=new ResizeObserver(f);VW.ro.observe(st)}
function stepViewer(d){const L=VW.list;const i=L.indexOf(VW.it);const n=L[i+d];if(!n)return;if(n.type==='video'||n.type==='gif')return openPlayer(n,L);VW.it=n;VW.zoom=1;drawViewer()}
function infoPanel(it){
  const ppl=it.p.map(p=>PEOPLE[p].n);const fname=`IMG_${String(it.id).padStart(5,'0')}.${it.fmt.split(' ')[0].toLowerCase()}`;
  const dl=a=>`<dl>${a.filter(Boolean).map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
  const all=[['Camera',it.meta?[['Make and model',esc(it.cam)],['Lens',esc(it.lens)],['Shutter',it.ss+' s'],['Aperture','f/'+it.fnum],['ISO',it.iso],['Focal length',it.fl+' mm'],['Flash','Did not fire'],['White balance','Auto'],['Metering','Center-weighted'],['Exposure bias','0 EV']]:[['Camera info','None']]],
   ['File',[['Name',fname],['Format',it.fmt],['Size',fmtB(it.size)],['Dimensions',`${it.w} × ${it.h}`],['Color','Display P3, 10-bit'],it.dur?['Duration',fdur(it.dur)]:null,['Folder',S.plat==='windows'?'Pictures\\Camera':'/DCIM/Camera'],['SHA-256','9c1e…'+String(it.id*7919).slice(-6)]]],
   ['Dates',[['Taken',`${fdate(it.d)}, ${ftime(it.d)}`],['Time zone','UTC−07:00'],['Modified',fdate(it.d)],['Added',fdate(new Date(+it.d+864e5))]]],
   ['Location',it.gps?[['Latitude',it.place.lat.toFixed(5)],['Longitude',it.place.lon.toFixed(5)],['Altitude',(it.id%1700+5)+' m']]:[['GPS','None']]],
   ['Other',[['Software',it.cam==='Screenshot'?'System screenshot':it.cam+' camera'],['XMP and IPTC','Rating 0, no keywords'],it.type==='live'?['Live pair',`IMG_${it.id}.MOV, 3.0 s`]:null]]];
  const nFields=all.reduce((a,g)=>a+g[1].filter(Boolean).length,0);
  return `<aside class="info" id="info" aria-label="Info">
   <div class="ih"><div><b>${DOW[it.d.getDay()]}, ${fdate(it.d)}</b><small>${ftime(it.d)} · UTC−07:00</small></div><button class="ib" id="iClose" aria-label="Close info">${ic('x')}</button></div>
   <input class="inp cap" placeholder="Add a caption" aria-label="Caption">
   <div class="icard">${ic('camera')}<div><b>${esc(it.cam)}</b>${it.meta?`<small>${esc(it.lens)}</small><div class="exif"><span>ISO ${it.iso}</span><span>${it.fl} mm</span><span>0 EV</span><span>f/${it.fnum}</span><span>${it.ss} s</span></div>`:'<small>No camera details</small>'}</div></div>
   <div class="icard">${ic('photos')}<div><b>${fname}</b><small>${(it.w*it.h/1e6).toFixed(1)} MP · ${it.w} × ${it.h} · ${fmtB(it.size)} · ${it.fmt}</small></div></div>
   ${it.gps?`<div class="icard map"><div class="mapbox"></div><div class="mp">${ic('pin')}<div><b>${esc(it.place.n)}</b><small>${it.place.lat.toFixed(4)}, ${it.place.lon.toFixed(4)}</small></div></div></div>`:`<div class="icard">${ic('pin')}<div><b>No location</b><small>Removed or never recorded</small></div></div>`}
   ${ppl.length||TAGS[it.k].length?`<div class="icard">${ic('people')}<div><b>In this photo</b><div class="chipsrow">${ppl.map(n=>`<span class="tag">${esc(n)}</span>`).join('')}${TAGS[it.k].map(t=>`<span class="tag">${t}</span>`).join('')}</div></div></div>`:''}
   <div class="icard">${ic(it.copies>=S.bk.min?'cloudok':'cloud')}<div><b>${it.copies>=S.bk.min?'Backed up':'Backup waiting'}</b><small>${it.copies} of ${S.bk.min} confirmed copies · ${it.local?'full file on this device':'preview on this device'}</small></div></div>
   <details class="allm"><summary>All metadata <span class="muted">(${nFields} fields)</span></summary>${all.map(g=>`<h5>${g[0]}</h5>${dl(g[1])}`).join('')}</details>
   <div class="iacts"><button class="btn sm" id="iStrip">${ic('shield')} Remove metadata</button><button class="btn sm" id="iEditMeta">${ic('edit')} Edit date or place</button><button class="btn sm" id="iCopy">${ic('copy')} Copy as JSON</button></div></aside>`;
}
function bindInfo(o,it){
  $('#iStrip',o)?.addEventListener('click',()=>mStrip([it.id]));
  $('#iCopy',o)?.addEventListener('click',()=>copy(JSON.stringify({camera:it.cam,iso:it.iso,taken:it.d}),'Metadata copied as JSON'));
  $('#iEditMeta',o)?.addEventListener('click',()=>toast('Date, time zone and place can be edited for one or many photos'));
  $('#iClose',o)?.addEventListener('click',()=>{if(VW&&$('#ov.viewer')){VW.info=false;drawViewer()}else $('#info',o)?.remove()});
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
   <span class="ur"><button class="ib" id="eU" title="Undo (Ctrl+Z)" aria-label="Undo" ${ED.hist.length?'':'disabled'}>${ic('undo')}</button><button class="ib" id="eR" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" ${ED.fut.length?'':'disabled'}>${ic('redo')}</button></span><button class="btn sm" id="eCmp" title="Hold to compare (\\)">Compare</button><button class="btn sm" id="eRevert">Revert</button><button class="btn sm" id="eCopy">Save as copy</button><button class="ib only-sm" id="eMore" aria-label="More options">${ic('menu')}</button><button class="btn sm pri" id="eSave">Save</button></div>
   <div class="ewrap"><div class="etools">${ETOOLS.map(t=>`<button data-t="${t[0]}" class="${ED.tool===t[0]?'on':''}">${ic(t[2])}${t[1]}</button>`).join('')}</div>
   <div class="ecanvas" id="eCv"><div class="doc ${ED.nobg?'nobg':''}" id="doc" style="aspect-ratio:${ED.size.w}/${ED.size.h}">
     <div class="bgl" style="background:${bg(it.k==='portrait'?{...it,k:'mountain'}:it)};filter:${edFilter()}"></div>
     ${ED.it.k==='portrait'?`<div class="subj" style="--skin:${PEOPLE[it.p[0]||1].skin};--shirt:${PEOPLE[it.p[0]||1].shirt};filter:${edFilter()}"></div>`:''}
     <div class="vig" style="position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,transparent 55%,rgba(0,0,0,${ED.adj.vignette/110}))"></div>
     ${ED.ants&&ED.it.k==='portrait'?'<div class="ants"></div>':''}
     ${ED.layers.map((l,i)=>l.t==='text'?`<div class="layer txt ${ED.sel===i?'sel':''}" data-l="${i}" style="left:${l.x}%;top:${l.y}%;color:${l.c};font-size:${l.s}px;opacity:${l.o}" contenteditable="true" spellcheck="false">${esc(l.v)}</div>`:`<div class="layer img ${ED.sel===i?'sel':''}" data-l="${i}" style="left:${l.x}%;top:${l.y}%;opacity:${l.o}">${ph(byId(l.id))}</div>`).join('')}
     ${ED.crop?'<div class="crop" id="crop"><i></i><i></i><i></i><i></i></div>':''}
   </div><button class="cmpfab only-sm" id="eCmp2">Hold to compare</button></div>
   <aside class="eside" id="eSide">${edSide()}</aside></div>`);
  $('#eX',o).onclick=()=>{closeOv();if(VW)drawViewer()};
  $$('[data-t]',o).forEach(b=>b.onclick=()=>{ED.tool=b.dataset.t;ED.crop=b.dataset.t==='crop';drawEditor()});
  $('#eU',o).onclick=undo;$('#eR',o).onclick=redo;
  [$('#eCmp',o),$('#eCmp2',o)].forEach(cmp=>{cmp.onpointerdown=()=>$$('#doc .bgl,#doc .subj',o).forEach(e=>e.style.filter='none');cmp.onpointerup=cmp.onpointerleave=()=>$$('#doc .bgl,#doc .subj',o).forEach(e=>e.style.filter=edFilter())});
  $('#eMore',o).onclick=()=>modal(`<header><h2>More</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body"><div class="panel"><button class="row nav-row" id="mCopy"><span class="tx"><b>Save as copy</b><small>Keeps this photo as it is</small></span></button><button class="row nav-row" id="mRev"><span class="tx"><b>Revert to original</b><small>Undo every edit</small></span></button><button class="row nav-row" id="mInfo"><span class="tx"><b>Compare</b><small>Hold the button on the photo to see the original</small></span></button></div></div>`,s=>{$('#mCopy',s).onclick=()=>{closeModal();mExport(true)};$('#mRev',s).onclick=()=>{closeModal();$('#eRevert',o).click()};$('#mInfo',s).onclick=closeModal});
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
/* after saving: leave the editor and show the saved result, unless "Keep editing after saving" is on */
function dupItem(it){const c={...it,id:Math.max(...ITEMS.map(i=>i.id))+1,d:new Date(),copies:0,local:true,edited:true};ITEMS.unshift(c);return c}
function afterSave(kind,copy,it){const tgt=copy?dupItem(it):it;
  if(S.ui.stayEdit){if(copy){if(kind==='photo')ED.it=tgt;else VE.it=tgt;setTimeout(()=>toast('Saved. You’re now editing the copy; the original is unchanged.'),900)}return}
  closeOv();if(kind==='photo')openViewer(tgt,copy?[tgt,...(VW&&VW.list||[])]:(VW&&VW.list)||[tgt]);else openPlayer(tgt,[tgt]);
  setTimeout(()=>toast(copy?'Showing the new copy. The original is unchanged.':'Showing the saved version. Revert any time from Info.'),900)}
function mExport(copy_){
  const it=ED.it,W=ED.size.w,H=ED.size.h;const st={copy:!!copy_,fmt:'JPEG',q:92,size:'orig',meta:'loc'};
  const FMT=[['JPEG','Most compatible'],['HEIC','Small, keeps HDR'],['AVIF','Smallest, newer apps'],['WebP','Good for the web'],['JPEG XL','Small and lossless-capable'],['PNG',ED.nobg?'Keeps transparency':'Lossless'],['TIFF','Lossless, for print']];
  const SZ=[['orig',`Original ${W}×${H}`,1],['2560','Large · 2560 px',2560/Math.max(W,H)],['1600','Medium · 1600 px',1600/Math.max(W,H)],['1080','Small · 1080 px',1080/Math.max(W,H)],['custom','Custom',null]];
  const est=()=>{const sc=(SZ.find(z=>z[0]===st.size)||SZ[0])[2]||.6;const px=W*H*Math.min(1,sc)**2;const bpp={JPEG:.35,HEIC:.18,AVIF:.14,WebP:.24,'JPEG XL':.2,PNG:1.6,TIFF:3}[st.fmt]*(st.fmt==='PNG'||st.fmt==='TIFF'?1:(.4+st.q/100));return fmtB(px*bpp)};
  modal(`<header><h2>Save edits</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <div class="choice" id="xMode"><button data-v="orig" class="${st.copy?'':'on'}">${ic('edit',22)}<b>Save to the original</b><small>The untouched original is kept, so you can revert any time</small></button><button data-v="copy" class="${st.copy?'on':''}">${ic('copy',22)}<b>Save as a copy</b><small>A new photo next to the original</small></button></div>
   <div class="field"><label>Format</label><div class="fmts" id="xFmt">${FMT.map(f=>`<button data-f="${f[0]}" class="${f[0]===st.fmt?'on':''}"><b>${f[0]}</b><small>${f[1]}</small></button>`).join('')}</div></div>
   <div class="field" id="xQ"><label>Quality <span class="muted" id="xQv">${st.q}</span></label><input type="range" min="50" max="100" value="${st.q}" id="xQr"></div>
   <div class="field"><label>Size</label><select class="inp" id="xSz">${SZ.map(z=>`<option value="${z[0]}">${z[1]}</option>`).join('')}</select><div class="vp-line" id="xCustom" hidden style="margin-top:8px"><input class="inp" value="${W}" inputmode="numeric" aria-label="Width" style="width:110px"><span class="muted">×</span><input class="inp" value="${H}" inputmode="numeric" aria-label="Height" style="width:110px"><span class="muted">px, keeps proportions</span></div></div>
   <div class="field"><label>Color</label><select class="inp"><option>Keep original (Display P3)</option><option>sRGB, best for sharing</option><option>Adobe RGB, for print</option></select></div>
   <div class="field"><label>Metadata</label><div class="seg" id="xMeta">${[['keep','Keep all'],['loc','Remove location'],['all','Remove all']].map(o=>`<button data-v="${o[0]}" class="${st.meta===o[0]?'on':''}">${o[1]}</button>`).join('')}</div></div>
   <details class="more"><summary>More options</summary>
    <div class="field" style="margin-top:10px"><label>File name</label><input class="inp" value="${esc((it.fname||'IMG_'+it.id).replace(/\.\w+$/,''))}${st.copy?'_edit':''}"></div>
    <div class="field"><label>Also</label><select class="inp"><option>Just save in FluidGallery</option><option>Also save to a folder…</option><option>Share right after saving</option></select></div>
    <label class="vp-row" style="color:inherit"><input type="checkbox"> Add a watermark</label></details>
   <p class="muted" style="font-size:13px;margin:12px 0 0">About <b id="xEst">${est()}</b>.</p></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Save</button></footer>`,o=>{
    const upd=()=>{$('#xEst',o).textContent=est();$('#xQ',o).style.display=['PNG','TIFF'].includes(st.fmt)?'none':'';$('#ok',o).textContent=st.copy?'Save copy':'Save'};
    $$('#xMode button',o).forEach(b=>b.onclick=()=>{st.copy=b.dataset.v==='copy';$$('#xMode button',o).forEach(x=>x.classList.toggle('on',x===b));upd()});
    $$('#xFmt button',o).forEach(b=>b.onclick=()=>{st.fmt=b.dataset.f;$$('#xFmt button',o).forEach(x=>x.classList.toggle('on',x===b));upd()});
    $('#xQr',o).oninput=e=>{st.q=+e.target.value;$('#xQv',o).textContent=st.q;upd()};
    $('#xSz',o).onchange=e=>{st.size=e.target.value;$('#xCustom',o).hidden=st.size!=='custom';upd()};
    $$('#xMeta button',o).forEach(b=>b.onclick=()=>{st.meta=b.dataset.v;$$('#xMeta button',o).forEach(x=>x.classList.toggle('on',x===b))});
    upd();
    $('#ok',o).onclick=()=>{closeModal();toast(st.copy?`Saved a copy as ${st.fmt}`:`Saved to the original as ${st.fmt}. Revert any time.`);afterSave('photo',st.copy,ED.it)}});
}
/* ================= v10: real drawing, erasing, selection and background removal in the photo editor ================= */
const BR={mode:'brush',type:'pen',size:14,opacity:100,flow:100,hard:85,smooth:35,spacing:10,blend:'source-over',color:'#ff4d4f',color2:'#ffffff',target:'draw',shape:'rect',shapeFill:false,recent:['#ff4d4f','#111111','#ffffff','#ffd23f','#0b62f5'],pressure:true,sel:'rect',selFeather:0,selMode:'new'};
const BTYPES=[['pen','Pen','Round, smooth'],['pencil','Pencil','Hard, thin edge'],['marker','Marker','Flat, see-through'],['highlight','Highlighter','Wide, multiplies'],['air','Airbrush','Soft spray'],['callig','Calligraphy','Angled nib'],['chalk','Chalk','Grainy texture'],['spray','Spray can','Speckled dots'],['redact','Redact','Pixelates under it']];
const BLENDS=[['source-over','Normal'],['multiply','Multiply'],['screen','Screen'],['overlay','Overlay'],['darken','Darken'],['lighten','Lighten'],['color-dodge','Dodge'],['color-burn','Burn'],['difference','Difference'],['hue','Hue'],['color','Color']];
const SWATCH=['#111111','#ffffff','#ff4d4f','#ff9f1a','#ffd23f','#3ecf6e','#17b8c4','#0b62f5','#7b4fe0','#d46aa0','#8d5a3b','#9aa1ab'];
var ED_BG_DEF={kind:'transparent',color:'#ffffff',subject:'auto',edge:'soft',feather:2,shift:0,shadow:false};
function edState(){return {adj:ED.adj,preset:ED.preset,layers:ED.layers,nobg:ED.nobg,paint:ED.paint||null,mask:ED.mask||null,selp:ED.selp||null,bgr:ED.bgr||null}}
snap=function(){ED.hist.push(JSON.stringify(edState()));ED.fut=[];if(ED.hist.length>60)ED.hist.shift()};
undo=function(){if(!ED.hist.length)return;ED.fut.push(JSON.stringify(edState()));Object.assign(ED,JSON.parse(ED.hist.pop()));drawEditor()};
redo=function(){if(!ED.fut.length)return;ED.hist.push(JSON.stringify(edState()));Object.assign(ED,JSON.parse(ED.fut.pop()));drawEditor()};
/* ---------- side panels ---------- */
const _edSide=edSide,_bindSide=bindSide,_drawEditor=drawEditor;
edSide=function(){const t=ED.tool;if(t==='draw')return paintSide();if(t==='select')return selSide();if(t==='remove')return removeSide();return _edSide()};
function colorUI(){return `<div class="pcolors"><div class="pcpair"><label class="pc1" style="background:${BR.color}" title="Main color"><input type="color" id="pC1" value="${BR.color}"></label><label class="pc2" style="background:${BR.color2}" title="Second color"><input type="color" id="pC2" value="${BR.color2}"></label><button class="ib" id="pSwap" title="Swap colors (X)" aria-label="Swap colors">⇄</button></div>
  <div class="psw">${SWATCH.map(c=>`<button data-sw="${c}" style="background:${c}" class="${BR.color===c?'on':''}" aria-label="Color ${c}"></button>`).join('')}</div>
  <div class="psw rec"><small>Recent</small>${BR.recent.slice(0,8).map(c=>`<button data-sw="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')}</div>
  <label class="sl">Hex<input class="inp" id="pHex" value="${BR.color}" style="max-width:110px;margin-left:auto"></label></div>`}
const slider=(id,label,min,max,v,unit='')=>`<label class="sl">${label}<span id="${id}V">${v}${unit}</span><input type="range" min="${min}" max="${max}" value="${v}" id="${id}"></label>`;
function paintSide(){const M=BR.mode;
  return `<h4>Draw</h4>
  <div class="pmodes">${[['brush','Brush','brush'],['erase','Eraser','eraser'],['shape','Shapes','frame'],['fill','Fill','palette'],['pick','Eyedropper','wand']].map(m=>`<button data-pm="${m[0]}" class="${M===m[0]?'on':''}">${ic(m[2])}<span>${m[1]}</span></button>`).join('')}</div>
  ${M==='brush'?`<div class="btypes">${BTYPES.map(b=>`<button data-bt="${b[0]}" class="${BR.type===b[0]?'on':''}"><i class="bprev ${b[0]}" style="--c:${BR.color}"></i><span><b>${b[1]}</b><small>${b[2]}</small></span></button>`).join('')}</div>`:''}
  ${M==='shape'?`<div class="seg wide" id="pShape" style="margin-bottom:8px">${[['line','Line'],['arrow','Arrow'],['rect','Box'],['ellipse','Circle']].map(s=>`<button data-v="${s[0]}" class="${BR.shape===s[0]?'on':''}">${s[1]}</button>`).join('')}</div><label class="vp-row" style="color:inherit;margin-bottom:8px"><input type="checkbox" id="pShFill" ${BR.shapeFill?'checked':''}> Fill with the second color</label>`:''}
  ${M==='erase'||M==='brush'?`<div class="seg wide" id="pTarget" style="margin-bottom:8px"><button data-v="draw" class="${BR.target==='draw'?'on':''}">Drawing layer</button><button data-v="photo" class="${BR.target==='photo'?'on':''}">Photo</button></div>${M==='erase'&&BR.target==='photo'?'<p class="pnote">Erasing the photo makes it see-through. Export as PNG, WebP or AVIF to keep that.</p>':''}`:''}
  ${M!=='pick'&&M!=='fill'?slider('pSize','Size',1,200,BR.size,' px')+slider('pOp','Opacity',1,100,BR.opacity,'%'):''}
  ${M==='brush'||M==='erase'?slider('pFlow','Flow',1,100,BR.flow,'%')+slider('pHard','Hardness',0,100,BR.hard,'%')+slider('pSmooth','Smoothing',0,95,BR.smooth,'%')+slider('pSpace','Spacing',1,100,BR.spacing,'%'):''}
  ${M==='brush'||M==='shape'||M==='fill'?`<label class="sl">Blend<select class="inp sel" id="pBlend" style="margin-left:auto">${BLENDS.map(b=>`<option value="${b[0]}" ${BR.blend===b[0]?'selected':''}>${b[1]}</option>`).join('')}</select></label>`:''}
  ${M==='brush'?`<label class="vp-row" style="color:inherit"><input type="checkbox" id="pPress" ${BR.pressure?'checked':''}> Pen pressure changes size</label>`:''}
  ${colorUI()}
  <div class="prow"><button class="btn sm" id="pClear">${ic('trash')} Clear drawing</button><button class="btn sm" id="pHideL">${ic(ED.paintHidden?'eye':'eyeoff')} ${ED.paintHidden?'Show':'Hide'} drawing</button></div>
  <p class="pnote">${S.tv?'Arrows move the cursor, OK puts the brush down or lifts it.':'Shortcuts: B brush, E eraser, U shapes, G fill, I eyedropper, [ and ] size, X swap colors.'} Drawing is its own layer, so the photo underneath is never changed.</p>`}
function selSide(){const has=!!ED.selp;
  return `<h4>Select</h4>
  <div class="pmodes">${[['rect','Box','frame'],['ellipse','Ellipse','similar'],['lasso','Lasso','brush'],['magic','Magic wand','wand']].map(m=>`<button data-sm="${m[0]}" class="${BR.sel===m[0]?'on':''}">${ic(m[2])}<span>${m[1]}</span></button>`).join('')}</div>
  <div class="seg wide" id="sMode" style="margin:6px 0 8px">${[['new','New'],['add','Add'],['sub','Subtract']].map(m=>`<button data-v="${m[0]}" class="${BR.selMode===m[0]?'on':''}">${m[1]}</button>`).join('')}</div>
  <div class="prow"><button class="btn sm" id="selSubj">${ic('sparkle')} Subject</button><button class="btn sm" id="selSky">Sky</button><button class="btn sm" id="selAll">All</button></div>
  ${slider('sFeather','Feather edge',0,40,BR.selFeather,' px')}
  <h4 style="margin-top:12px">With the selection</h4>
  <div class="prow"><button class="btn sm" id="sErase" ${has?'':'disabled'}>${ic('eraser')} Erase photo</button><button class="btn sm" id="sEraseD" ${has?'':'disabled'}>Erase drawing</button><button class="btn sm" id="sFill" ${has?'':'disabled'}>${ic('palette')} Fill</button><button class="btn sm" id="sInv" ${has?'':'disabled'}>Invert</button><button class="btn sm" id="sNone" ${has?'':'disabled'}>Deselect</button></div>
  <p class="pnote">${has?'Brushes, the eraser and fills only change what’s inside the selection.':'Drag on the photo to select. With Magic wand, click an area of similar color.'}</p>`}
function removeSide(){const R=ED.bgr||(ED.bgr={...ED_BG_DEF});
  return `<h4>Remove background</h4>
  <button class="btn sm pri" id="rmBg" style="width:100%">${ic('sparkle')} ${ED.nobg?'Restore background':'Remove background'}</button>
  <label class="sl">Subject<select class="inp sel" id="bgSubj" style="margin-left:auto">${[['auto','Find it for me'],['person','People'],['pet','Pets and animals'],['object','Objects and products'],['sel','My selection']].map(o=>`<option value="${o[0]}" ${R.subject===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></label>
  <label class="sl">Edges<select class="inp sel" id="bgEdge" style="margin-left:auto">${[['hard','Hard (products, logos)'],['soft','Soft'],['hair','Keep hair and fur detail']].map(o=>`<option value="${o[0]}" ${R.edge===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></label>
  ${slider('bgFea','Feather',0,30,R.feather,' px')}${slider('bgShift','Shrink or grow edge',-20,20,R.shift,' px')}
  <h4 style="margin-top:10px">New background</h4>
  <div class="seg wide" id="bgKind" style="margin-bottom:8px">${[['transparent','None'],['color','Color'],['blur','Blur'],['gradient','Gradient'],['photo','Photo']].map(o=>`<button data-v="${o[0]}" class="${R.kind===o[0]?'on':''}">${o[1]}</button>`).join('')}</div>
  ${R.kind==='color'||R.kind==='gradient'?`<label class="sl">Color<input type="color" id="bgCol" value="${R.color}" style="margin-left:auto"></label>`:''}
  ${R.kind==='photo'?`<button class="btn sm" id="bgPick">${ic('photos')} Choose a photo</button>`:''}
  <label class="vp-row" style="color:inherit;margin-top:6px"><input type="checkbox" id="bgShadow" ${R.shadow?'checked':''}> Add a soft shadow under the subject</label>
  <h4 style="margin-top:12px">Fix the edges by hand</h4>
  <div class="prow"><button class="btn sm" id="bgKeep">${ic('brush')} Brush to keep</button><button class="btn sm" id="bgDrop">${ic('eraser')} Brush to remove</button></div>
  <h4 style="margin-top:12px">Other removals</h4>
  <div class="prow"><button class="btn sm" id="rmObj">${ic('eraser')} Erase objects</button><button class="btn sm" id="rmSpot">Heal spots</button></div>
  <p class="pnote">Runs on this device. ${R.edge==='hair'?'Hair detail takes a little longer.':''}</p>
  <details class="more"><summary>Default settings for background removal</summary><label class="vp-row" style="color:inherit"><input type="checkbox" checked> Use these settings next time</label><label class="vp-row" style="color:inherit"><input type="checkbox" checked> Export cut-outs as PNG automatically</label><label class="vp-row" style="color:inherit"><input type="checkbox"> Also make a sticker (WebP with outline)</label></details>`}
bindSide=function(o){_bindSide(o);const s=$('#eSide',o)||o;
  const rr=()=>{$('#eSide',o).innerHTML=edSide();bindSide(o)};
  $$('[data-pm]',s).forEach(b=>b.onclick=()=>{BR.mode=b.dataset.pm;rr();pCursor()});
  $$('[data-bt]',s).forEach(b=>b.onclick=()=>{BR.type=b.dataset.bt;const pre={pencil:[3,100,100,0],marker:[22,80,100,90],highlight:[36,35,100,95],air:[60,30,15,0],callig:[16,100,100,20],chalk:[18,90,100,10],spray:[40,100,100,0],redact:[34,100,100,0],pen:[14,100,85,35]}[BR.type];if(pre)[BR.size,BR.opacity,BR.hard,BR.smooth]=pre;BR.mode='brush';rr()});
  $$('#pTarget button',s).forEach(b=>b.onclick=()=>{BR.target=b.dataset.v;rr()});
  $$('#pShape button',s).forEach(b=>b.onclick=()=>{BR.shape=b.dataset.v;rr()});
  $('#pShFill',s)?.addEventListener('change',e=>BR.shapeFill=e.target.checked);
  $('#pPress',s)?.addEventListener('change',e=>BR.pressure=e.target.checked);
  [['pSize','size',' px'],['pOp','opacity','%'],['pFlow','flow','%'],['pHard','hard','%'],['pSmooth','smooth','%'],['pSpace','spacing','%'],['sFeather','selFeather',' px']].forEach(([id,k,u])=>{const el=$('#'+id,s);if(el)el.oninput=()=>{BR[k]=+el.value;$('#'+id+'V',s).textContent=el.value+u;pCursor()}});
  $('#pBlend',s)?.addEventListener('change',e=>BR.blend=e.target.value);
  const setC=(c,second)=>{if(second)BR.color2=c;else{BR.color=c;BR.recent=[c,...BR.recent.filter(x=>x!==c)].slice(0,8)}rr()};
  $('#pC1',s)?.addEventListener('change',e=>setC(e.target.value));$('#pC2',s)?.addEventListener('change',e=>setC(e.target.value,true));
  $('#pSwap',s)?.addEventListener('click',()=>{[BR.color,BR.color2]=[BR.color2,BR.color];rr()});
  $$('[data-sw]',s).forEach(b=>b.onclick=()=>setC(b.dataset.sw));
  $('#pHex',s)?.addEventListener('change',e=>{const v=e.target.value.trim();if(/^#?[0-9a-f]{6}$/i.test(v))setC(v[0]==='#'?v:'#'+v)});
  $('#pClear',s)?.addEventListener('click',()=>{if(!ED.paint)return;snap();ED.paint=null;drawEditor()});
  $('#pHideL',s)?.addEventListener('click',()=>{ED.paintHidden=!ED.paintHidden;drawEditor()});
  /* selection */
  $$('[data-sm]',s).forEach(b=>b.onclick=()=>{BR.sel=b.dataset.sm;rr()});
  $$('#sMode button',s).forEach(b=>b.onclick=()=>{BR.selMode=b.dataset.v;rr()});
  $('#selSubj',s)?.addEventListener('click',()=>{if(ED.it.k!=='portrait')return toast('No clear subject found here. Try a photo with a person or pet, or use the Lasso.');snap();ED.selp=subjPath();drawEditor()});
  $('#selSky',s)?.addEventListener('click',()=>{snap();ED.selp=[[0,0],[1,0],[1,.42],[.7,.38],[.5,.44],[.3,.36],[0,.42]];drawEditor()});
  $('#selAll',s)?.addEventListener('click',()=>{snap();ED.selp=[[0,0],[1,0],[1,1],[0,1]];drawEditor()});
  $('#sNone',s)?.addEventListener('click',()=>{snap();ED.selp=null;drawEditor()});
  $('#sInv',s)?.addEventListener('click',()=>{snap();ED.selInv=!ED.selInv;drawEditor();toast(ED.selInv?'Selection inverted':'Selection back to normal')});
  $('#sErase',s)?.addEventListener('click',()=>{snap();maskOp(c=>{c.globalCompositeOperation='destination-out';c.fillStyle='#000';selFill(c)});toast('Erased inside the selection')});
  $('#sEraseD',s)?.addEventListener('click',()=>{snap();paintOp(c=>{c.globalCompositeOperation='destination-out';selFill(c)})});
  $('#sFill',s)?.addEventListener('click',()=>{snap();paintOp(c=>{c.globalCompositeOperation=BR.blend;c.globalAlpha=BR.opacity/100;c.fillStyle=BR.color;selFill(c)})});
  /* background removal */
  const R=ED.bgr||(ED.bgr={...ED_BG_DEF});
  $('#bgSubj',s)?.addEventListener('change',e=>{R.subject=e.target.value});$('#bgEdge',s)?.addEventListener('change',e=>{R.edge=e.target.value;drawEditor()});
  $('#bgFea',s)?.addEventListener('input',e=>{R.feather=+e.target.value;$('#bgFeaV',s).textContent=e.target.value+' px';applyBg()});
  $('#bgShift',s)?.addEventListener('input',e=>{R.shift=+e.target.value;$('#bgShiftV',s).textContent=e.target.value+' px';applyBg()});
  $$('#bgKind button',s).forEach(b=>b.onclick=()=>{snap();R.kind=b.dataset.v;if(!ED.nobg&&R.kind!=='transparent'){ED.nobg=true}drawEditor()});
  $('#bgCol',s)?.addEventListener('input',e=>{R.color=e.target.value;applyBg()});
  $('#bgShadow',s)?.addEventListener('change',e=>{R.shadow=e.target.checked;applyBg()});
  $('#bgPick',s)?.addEventListener('click',()=>{R.photo=ITEMS.find(i=>i.k==='beach'||i.k==='mountain')?.id;applyBg();toast('Background photo chosen')});
  $('#bgKeep',s)?.addEventListener('click',()=>{BR.mode='brush';BR.target='photo';BR.restore=true;toast('Brush over parts to bring back');ED.tool='draw';drawEditor()});
  $('#bgDrop',s)?.addEventListener('click',()=>{BR.mode='erase';BR.target='photo';BR.restore=false;ED.tool='draw';drawEditor();toast('Brush over parts to remove')});
  $('#rmSpot',s)?.addEventListener('click',()=>{BR.mode='brush';BR.type='heal';ED.tool='draw';drawEditor();toast('Click spots to heal them')});
  $('#rmObj',s)?.addEventListener('click',()=>{BR.mode='brush';BR.type='heal';BR.size=40;ED.tool='draw';drawEditor();toast('Brush over what you want gone. It’s filled in from its surroundings.')});
};
function subjPath(){const pts=[];for(let a=0;a<=Math.PI*2;a+=Math.PI/14){pts.push([.5+Math.cos(a)*.1,.34+Math.sin(a)*.13])}return [[.36,1],[.37,.62],[.42,.5],...pts.filter(p=>p[1]<.42),[.58,.5],[.63,.62],[.64,1]]}
/* ---------- canvases on the document ---------- */
drawEditor=function(){_drawEditor();const doc=$('#doc');if(!doc)return;
  ED.paint=ED.paint??null;ED.mask=ED.mask??null;
  doc.insertAdjacentHTML('beforeend',`<canvas id="pCv" class="pcv ${ED.paintHidden?'hid':''}"></canvas><svg id="selSvg" class="selsvg" viewBox="0 0 1 1" preserveAspectRatio="none"></svg><div id="pCur" class="pcur"></div>`);
  const cv=$('#pCv');const r=doc.getBoundingClientRect(),k=doc.offsetWidth?r.width/doc.offsetWidth:1;const W=Math.round(doc.offsetWidth*Math.min(2,devicePixelRatio||1)),H=Math.round(doc.offsetHeight*Math.min(2,devicePixelRatio||1));cv.width=W;cv.height=H;
  if(ED.paint){const im=new Image();im.onload=()=>cv.getContext('2d').drawImage(im,0,0,W,H);im.src=ED.paint}
  if(!$('#pMask'))document.body.insertAdjacentHTML('beforeend','<canvas id="pMask" width="480" height="360" hidden></canvas>');
  const mk=$('#pMask');mk.width=480;mk.height=Math.round(480*doc.offsetHeight/doc.offsetWidth);const mc=mk.getContext('2d');mc.globalCompositeOperation='source-over';mc.fillStyle='#000';mc.fillRect(0,0,mk.width,mk.height);
  if(ED.mask){const im=new Image();im.onload=()=>{mc.clearRect(0,0,mk.width,mk.height);mc.drawImage(im,0,0,mk.width,mk.height);pushMask()};im.src=ED.mask}else doc.style.removeProperty('--pmask');
  doc.classList.toggle('masked',!!ED.mask);drawSel();applyBg();bindPaint(doc,cv);pCursor()};
function pushMask(){const doc=$('#doc');if(!doc)return;const u=$('#pMask').toDataURL();doc.style.setProperty('--pmask',`url(${u})`);doc.classList.add('masked');return u}
function maskOp(fn){const mk=$('#pMask');const c=mk.getContext('2d');c.save();fn(c,mk.width,mk.height,true);c.restore();ED.mask=pushMask()}
function paintOp(fn){const cv=$('#pCv');const c=cv.getContext('2d');c.save();fn(c,cv.width,cv.height);c.restore();ED.paint=cv.toDataURL()}
function selFill(c){const W=c.canvas.width,H=c.canvas.height;c.beginPath();if(ED.selInv){c.rect(0,0,W,H)}ED.selp.forEach((p,i)=>i?c.lineTo(p[0]*W,p[1]*H):c.moveTo(p[0]*W,p[1]*H));c.closePath();if(BR.selFeather)c.filter=`blur(${BR.selFeather*W/600}px)`;c.fill('evenodd')}
function selClip(c){if(!ED.selp)return;const W=c.canvas.width,H=c.canvas.height;c.beginPath();if(ED.selInv)c.rect(0,0,W,H);ED.selp.forEach((p,i)=>i?c.lineTo(p[0]*W,p[1]*H):c.moveTo(p[0]*W,p[1]*H));c.closePath();c.clip('evenodd')}
function drawSel(tmp){const svg=$('#selSvg');if(!svg)return;const p=tmp||ED.selp;svg.innerHTML=p?`<path d="M${p.map(q=>q.join(' ')).join(' L')} Z" vector-effect="non-scaling-stroke"/>`+`<path class="ants2" d="M${p.map(q=>q.join(' ')).join(' L')} Z" vector-effect="non-scaling-stroke"/>`:''}
function applyBg(){const doc=$('#doc');if(!doc)return;const R=ED.bgr||ED_BG_DEF;const bgl=$('.bgl',doc),sj=$('.subj',doc);
  doc.style.background='';if(bgl){bgl.style.opacity='';bgl.style.filter=bgl.style.filter.replace(/blur\([^)]*\)/,'')}
  if(sj){sj.style.filter=(sj.style.filter||'').replace(/drop-shadow\([^)]*\)|blur\([^)]*\)/g,'')+(ED.nobg&&R.shadow?' drop-shadow(0 18px 14px rgba(0,0,0,.45))':'')+(ED.nobg&&R.feather?` blur(${R.feather/10}px)`:'');sj.style.transform=ED.nobg&&R.shift?`scale(${1+R.shift/200})`:'';sj.style.transformOrigin='bottom center'}
  if(!ED.nobg)return;
  if(R.kind==='color')doc.style.background=R.color;
  else if(R.kind==='gradient')doc.style.background=`linear-gradient(160deg,${R.color},#111)`;
  else if(R.kind==='blur'&&bgl){bgl.style.opacity='1';bgl.style.filter+=' blur(14px)'}
  else if(R.kind==='photo'&&R.photo){doc.style.background=bg(byId(R.photo))}}
/* ---------- pointer drawing ---------- */
function pCursor(){const c=$('#pCur'),doc=$('#doc');if(!c||!doc)return;const on=ED.tool==='draw'&&(BR.mode==='brush'||BR.mode==='erase');c.hidden=!on;const cv=$('#pCv');const k=cv?doc.offsetWidth/cv.width*Math.min(2,devicePixelRatio||1):1;c.style.width=c.style.height=Math.max(4,BR.size*k)+'px';doc.classList.toggle('painting',ED.tool==='draw'||ED.tool==='select'||(ED.tool==='remove'&&BR.type==='heal'))}
function bindPaint(doc,cv){const ctx=cv.getContext('2d');let down=false,last=null,sm=null,start=null,before=null,lasso=null;
  const pt=e=>{const r=cv.getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height,p:e.pressure&&e.pointerType==='pen'?e.pressure:1}};
  const active=()=>ED.tool==='draw'||ED.tool==='select';
  doc.onpointermove=e=>{const c=$('#pCur');if(c){const r=doc.getBoundingClientRect(),k=r.width/doc.offsetWidth;c.style.left=(e.clientX-r.left)/k+'px';c.style.top=(e.clientY-r.top)/k+'px'}if(down)move(pt(e))};
  doc.onpointerdown=e=>{if(!active()||e.button>0)return;if(e.target.closest('.layer'))return;e.preventDefault();doc.setPointerCapture(e.pointerId);begin(pt(e))};
  doc.onpointerup=doc.onpointercancel=e=>{if(down)end(pt(e))};
  function begin(p){down=true;last=p;sm={...p};start=p;
    if(ED.tool==='select'){if(BR.sel==='magic'){down=false;return magic(p)}lasso=[[p.x,p.y]];return}
    snap();
    if(BR.mode==='pick'){down=false;const d=ctx.getImageData(Math.floor(p.x*cv.width),Math.floor(p.y*cv.height),1,1).data;let c;if(d[3]>10)c='#'+[d[0],d[1],d[2]].map(v=>v.toString(16).padStart(2,'0')).join('');else c=`hsl(${ED.it.h||200},40%,55%)`;const t=document.createElement('canvas').getContext('2d');t.fillStyle=c;BR.color=t.fillStyle;BR.recent=[BR.color,...BR.recent.filter(x=>x!==BR.color)].slice(0,8);ED.hist.pop();$('#eSide').innerHTML=edSide();bindSide($('#ov'));return toast('Picked '+BR.color)}
    if(BR.mode==='fill'){down=false;paintOp(c=>{c.globalCompositeOperation=BR.blend;c.fillStyle=BR.color;if(ED.selp)selFill(c);else c.fillRect(0,0,c.canvas.width,c.canvas.height)});return}
    if(BR.mode==='shape'){before=ctx.getImageData(0,0,cv.width,cv.height);return}
    dab(p,p)}
  function move(p){if(ED.tool==='select'){if(BR.sel==='lasso')lasso.push([p.x,p.y]);else lasso=shapePts(start,p,BR.sel);drawSel(lasso);return}
    if(BR.mode==='shape'){ctx.putImageData(before,0,0);shape(start,p);return}
    const a=BR.smooth/100;sm={x:sm.x+(p.x-sm.x)*(1-a),y:sm.y+(p.y-sm.y)*(1-a),p:p.p};dab(last,sm);last={...sm}}
  function end(p){down=false;if(ED.tool==='select'){if(lasso&&lasso.length>2){ED.selp=combineSel(lasso);ED.selInv=false}else ED.selp=null;drawSel();$('#eSide').innerHTML=edSide();bindSide($('#ov'));return}
    if(BR.target==='photo'&&(BR.mode==='erase'||BR.restore)){ED.mask=pushMask();return}ED.paint=cv.toDataURL()}
  function dab(a,b){const toPhoto=BR.target==='photo'&&(BR.mode==='erase'||(BR.mode==='brush'&&BR.restore));
    const c=toPhoto?$('#pMask').getContext('2d'):ctx;const W=c.canvas.width,H=c.canvas.height;c.save();selClip(c);
    const size=Math.max(.5,BR.size*(W/cv.width)*(BR.pressure&&BR.mode==='brush'?(.35+.65*b.p):1)*(cv.width/(doc.offsetWidth||cv.width)));
    const dist=Math.hypot((b.x-a.x)*W,(b.y-a.y)*H),step=Math.max(1,size*BR.spacing/100),n=Math.max(1,Math.ceil(dist/step));
    if(toPhoto){c.globalCompositeOperation=BR.mode==='erase'?'destination-out':'source-over';c.fillStyle='#000'}
    else if(BR.mode==='erase'){c.globalCompositeOperation='destination-out';c.fillStyle='#000'}
    else{c.globalCompositeOperation=BR.type==='highlight'?'multiply':BR.blend;c.fillStyle=BR.color}
    const al=(BR.opacity/100)*(BR.flow/100);
    for(let i=0;i<=n;i++){const x=(a.x+(b.x-a.x)*i/n)*W,y=(a.y+(b.y-a.y)*i/n)*H;const t=BR.mode==='erase'||toPhoto?'pen':BR.type;
      c.globalAlpha=t==='air'?al*.12:t==='marker'?al*.5:t==='highlight'?al*.6:al;
      if(t==='pencil'){c.fillRect(Math.round(x-size/4),Math.round(y-size/4),Math.max(1,size/2),Math.max(1,size/2))}
      else if(t==='marker'||t==='highlight'){c.fillRect(x-size/2,y-size/(t==='highlight'?2:5),size,size/(t==='highlight'?1:2.5))}
      else if(t==='callig'){c.beginPath();c.ellipse(x,y,size/2,size/7,-Math.PI/4,0,7);c.fill()}
      else if(t==='chalk'||t==='spray'){const k=t==='spray'?10:5;for(let j=0;j<k;j++){const rr=Math.random()*size/2,an=Math.random()*7;c.globalAlpha=al*(t==='chalk'?.5:.8);c.fillRect(x+Math.cos(an)*rr,y+Math.sin(an)*rr,t==='chalk'?2:1.5,t==='chalk'?2:1.5)}}
      else if(t==='redact'||t==='heal'){const g=Math.max(6,size/3);for(let gx=-size/2;gx<size/2;gx+=g)for(let gy=-size/2;gy<size/2;gy+=g){const h=t==='heal'?(ED.it.h||120):((Math.floor((x+gx)/g)*7+Math.floor((y+gy)/g)*13)%360);c.globalAlpha=t==='heal'?.18:1;c.fillStyle=t==='heal'?`hsl(${h},28%,${55+((gx+gy)%7)}%)`:`hsl(${h},8%,${40+((gx*gy)%20)}%)`;c.fillRect(Math.floor((x+gx)/g)*g,Math.floor((y+gy)/g)*g,g,g)}}
      else{const h=BR.hard/100;if(h>.95||BR.mode==='erase'&&h>.95){c.beginPath();c.arc(x,y,size/2,0,7);c.fill()}else{const gr=c.createRadialGradient(x,y,size/2*h,x,y,size/2);const col=c.fillStyle;gr.addColorStop(0,col);gr.addColorStop(1,'rgba(0,0,0,0)');if(BR.mode!=='erase'&&!toPhoto){gr.addColorStop(0,BR.color);gr.addColorStop(1,BR.color+'00')}c.fillStyle=gr;c.beginPath();c.arc(x,y,size/2,0,7);c.fill();c.fillStyle=col}}}
    c.restore();if(toPhoto)$('#doc').style.setProperty('--pmask',`url(${$('#pMask').toDataURL()})`),$('#doc').classList.add('masked')}
  function shape(a,b){const W=cv.width,H=cv.height;ctx.save();selClip(ctx);ctx.globalCompositeOperation=BR.blend;ctx.globalAlpha=BR.opacity/100;ctx.strokeStyle=BR.color;ctx.fillStyle=BR.color2;ctx.lineWidth=BR.size*(cv.width/(doc.offsetWidth||cv.width));ctx.lineCap='round';ctx.lineJoin='round';
    const x1=a.x*W,y1=a.y*H,x2=b.x*W,y2=b.y*H;ctx.beginPath();
    if(BR.shape==='rect')ctx.rect(x1,y1,x2-x1,y2-y1);else if(BR.shape==='ellipse')ctx.ellipse((x1+x2)/2,(y1+y2)/2,Math.abs(x2-x1)/2,Math.abs(y2-y1)/2,0,0,7);else{ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);if(BR.shape==='arrow'){const an=Math.atan2(y2-y1,x2-x1),l=Math.max(12,ctx.lineWidth*3);ctx.moveTo(x2,y2);ctx.lineTo(x2-l*Math.cos(an-.5),y2-l*Math.sin(an-.5));ctx.moveTo(x2,y2);ctx.lineTo(x2-l*Math.cos(an+.5),y2-l*Math.sin(an+.5))}}
    if(BR.shapeFill&&(BR.shape==='rect'||BR.shape==='ellipse'))ctx.fill();ctx.stroke();ctx.restore()}
  function magic(p){snap();ED.selp=p.y<.42?[[0,0],[1,0],[1,.42],[.7,.38],[.5,.44],[.3,.36],[0,.42]]:ED.it.k==='portrait'&&p.x>.33&&p.x<.67?subjPath():[[0,.42],[.3,.36],[.5,.44],[.7,.38],[1,.42],[1,1],[0,1]];ED.selInv=false;drawSel();$('#eSide').innerHTML=edSide();bindSide($('#ov'));toast('Selected the area of similar color')}
  /* TV: D-pad drawing cursor */
  doc.tabIndex=0;let tc={x:.5,y:.5},pen=false;
  doc.onkeydown=e=>{if(!S.tv||!active())return;const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(e.key==='Enter'){pen=!pen;if(pen)begin(tc);else end(tc);e.preventDefault();e.stopImmediatePropagation();return}
    if(d&&(pen||e.shiftKey||doc.classList.contains('tvdraw'))){tc={x:Math.max(0,Math.min(1,tc.x+d[0]*.02)),y:Math.max(0,Math.min(1,tc.y+d[1]*.02)),p:1};const c=$('#pCur');c.style.left=tc.x*doc.offsetWidth+'px';c.style.top=tc.y*doc.offsetHeight+'px';if(pen)move(tc);e.preventDefault();e.stopImmediatePropagation()}};
  doc.onfocus=()=>{if(S.tv&&active()){doc.classList.add('tvdraw');toast('Arrows move the cursor. OK puts the brush down or lifts it. Back leaves the canvas.')}};doc.onblur=()=>doc.classList.remove('tvdraw')}
function shapePts(a,b,k){if(k==='ellipse'){const cx=(a.x+b.x)/2,cy=(a.y+b.y)/2,rx=Math.abs(b.x-a.x)/2,ry=Math.abs(b.y-a.y)/2;return Array.from({length:40},(_,i)=>[cx+Math.cos(i/40*6.283)*rx,cy+Math.sin(i/40*6.283)*ry])}return [[a.x,a.y],[b.x,a.y],[b.x,b.y],[a.x,b.y]]}
function combineSel(p){if(BR.selMode==='new'||!ED.selp)return p;toast(BR.selMode==='add'?'Added to the selection':'Subtracted from the selection');return BR.selMode==='add'?[...ED.selp,...p]:ED.selp}
/* shortcuts while editing a photo */
addEventListener('keydown',e=>{if(!$('#ov.editor:not(.vedit)')||e.target.closest('input,select,textarea,[contenteditable]')||e.ctrlKey||e.metaKey)return;const k=e.key.toLowerCase();
  const m={b:'brush',e:'erase',u:'shape',g:'fill',i:'pick'}[k];if(m){ED.tool='draw';BR.mode=m;drawEditor();return}
  if(k==='['||k===']'){BR.size=Math.max(1,Math.min(200,BR.size+(k===']'?4:-4)));pCursor();const s=$('#pSize');if(s){s.value=BR.size;$('#pSizeV').textContent=BR.size+' px'}return}
  if(k==='x'&&ED.tool==='draw'){[BR.color,BR.color2]=[BR.color2,BR.color];$('#eSide').innerHTML=edSide();bindSide($('#ov'))}});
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
  const o=overlay('player',`<div class="vbar"><button class="ib" id="pX" aria-label="Close">${ic('left')}</button><div class="ttl"><b>${fdate(it.d)}<span class="hide-sm"> · ${it.type==='gif'?'GIF':'Video'}</span></b><small><span class="hide-sm">${it.w}×${it.h} · ${fps} fps · ${it.type==='gif'?'GIF':it.w>=3840?'HEVC Main10 · HDR10 · 48 Mb/s':'H.264 High · 12 Mb/s'} · AAC 48 kHz</span><span class="only-sm">${it.type==='gif'?`GIF · ${it.w}×${it.h}`:`${it.w>=3840?'4K':it.h+'p'} · ${fps} fps${it.w>=3840?' · HDR':''}`}</span></small></div>
   <button class="ib" id="pShare" aria-label="Share">${ic('share')}</button><button class="ib" id="pEdit" title="Edit video (E)" aria-label="Edit video">${ic('scissors')}</button><button class="ib" id="pCap" title="Save this frame as a photo (S)" aria-label="Capture frame">${ic('camera')}</button><button class="ib hide-sm" id="pScope" title="Scopes and stream info" aria-label="Scopes">${ic('scope')}</button><button class="ib" id="pInfo" aria-label="Info">${ic('info')}</button></div>
   <div class="vbody"><div class="pstage"><canvas id="pc" width="1280" height="720" aria-label="Video"></canvas>
    <div class="scopes" id="scopes" hidden><b>Histogram (RGB)</b><canvas id="hist" width="256" height="90"></canvas><div style="margin-top:8px;display:grid;grid-template-columns:auto 1fr;gap:2px 10px;color:#bbb"><span>Frame type</span><b id="ftype">I</b><span>PTS</span><b id="pts">0</b><span>Color</span><b>BT.2020 PQ</b><span>Bitrate</span><b id="br">—</b><span>Dropped</span><b>0</b></div></div></div></div>
   <div class="pctl"><div class="wave">${Array.from({length:120},(_,i)=>`<i style="height:${8+Math.abs(Math.sin(i*1.7)*Math.cos(i*.31))*26}px"></i>`).join('')}</div>
    <div class="tline" id="tl"><div class="strip">${Array.from({length:14},(_,i)=>`<div style="background:${bg({...it,h:(it.h+i*4)%360})}"></div>`).join('')}</div><div class="ab" id="ab" hidden></div><div class="ph-head" id="head"></div></div>
    <div class="prow"><button class="ib" id="pPlay" aria-label="Play (Space)">${ic('play')}</button>
     <button class="ib" id="pFb" title="Back 1 frame (,)" aria-label="Back one frame">${ic('fb')}</button><button class="ib" id="pFf" title="Forward 1 frame (.)" aria-label="Forward one frame">${ic('ff')}</button>
     <span class="tc" id="tc">00:00:00:00</span><span class="tc" style="color:#999" id="fn">frame 0 / ${F}</span><span style="flex:1"></span>
     <button class="btn sm show-sm" id="spdC">1×</button><div class="seg hide-sm" id="spd">${[.1,.25,.5,1,1.5,2,4].map(s=>`<button data-s="${s}" class="${s===1?'on':''}">${s}×</button>`).join('')}</div>
     <span class="hide-sm ab"><button class="btn sm" id="pA" title="Set loop start ([)">A</button><button class="btn sm" id="pB" title="Set loop end (])">B</button><button class="ib" id="pLoop" aria-label="Clear loop">${ic('loop')}</button></span>
     <button class="ib" aria-label="Volume">${ic('vol')}</button><button class="ib" id="pFull" aria-label="Full screen (F)">${ic('full')}</button></div>
    <div class="hide-sm" style="font-size:12px;color:#888;margin-top:6px">Space play · , . one frame · Shift+, . ten frames · ← → 5 s · J K L · [ ] loop A–B · S save frame · E edit</div></div>`);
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
  const SP=[.1,.25,.5,1,1.5,2,4];$('#spdC',o).onclick=()=>{PL.speed=SP[(SP.indexOf(PL.speed)+1)%SP.length];$('#spdC',o).textContent=PL.speed+'×'};
  const tl=$('#tl',o);const scrub=e=>{const r=tl.getBoundingClientRect();seek((e.clientX-r.left)/r.width*PL.F)};
  tl.onpointerdown=e=>{scrub(e);const mv=ev=>scrub(ev);const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up)};addEventListener('pointermove',mv);addEventListener('pointerup',up)};
  const ab=()=>{const el=$('#ab',o);if(PL.a==null){el.hidden=true;return}el.hidden=false;el.style.left=(PL.a/PL.F*100)+'%';el.style.width=(((PL.b??PL.F)-PL.a)/PL.F*100)+'%'};PL.ab=ab;
  $('#pA',o).onclick=()=>{PL.a=PL.f;if(PL.b!=null&&PL.b<=PL.a)PL.b=null;ab()};$('#pB',o).onclick=()=>{if(PL.a==null)PL.a=0;PL.b=Math.max(PL.f,PL.a+1);ab()};$('#pLoop',o).onclick=()=>{PL.a=PL.b=null;ab()};
  $('#pScope',o).onclick=()=>{PL.scopes=!PL.scopes;$('#scopes',o).hidden=!PL.scopes;$('#pScope',o).classList.toggle('on',PL.scopes);draw()};
  $('#pCap',o).onclick=()=>{play(false);captureStill(it,`frame ${PL.f} (${$('#tc',o).textContent})`)};
  $('#pEdit',o).onclick=()=>openVEditor(it);$('#pShare',o).onclick=()=>mShare([it.id]);
  $('#pInfo',o).onclick=()=>{const ex=$('#info',o);if(ex){ex.remove();o.classList.remove('info-open');return}o.querySelector('.vbody').insertAdjacentHTML('beforeend',infoPanel(it));o.classList.add('info-open');bindInfo(o,it)};
  $('#pFull',o).onclick=()=>{try{(o.requestFullscreen?o.requestFullscreen():null)?.catch?.(()=>{})}catch(e){}};
  draw();
}
function hist(src,dst){const W=src.canvas.width,H=src.canvas.height;const d=src.getImageData(0,0,W,H).data;const r=new Uint32Array(64),g=new Uint32Array(64),b=new Uint32Array(64);for(let i=0;i<d.length;i+=4*37){r[d[i]>>2]++;g[d[i+1]>>2]++;b[d[i+2]>>2]++}
  const mx=Math.max(...r,...g,...b)||1;dst.clearRect(0,0,256,90);dst.globalCompositeOperation='lighter';[[r,'#f33'],[g,'#3f3'],[b,'#36f']].forEach(([a,c])=>{dst.fillStyle=c;for(let i=0;i<64;i++){const h=a[i]/mx*88;dst.fillRect(i*4,90-h,4,h)}});dst.globalCompositeOperation='source-over'}

/* ---------- video editor: cut parts out, split into many ---------- */
let VE=null;
function openVEditor(it){
  if(PL)PL.stop();
  const dur=it.dur||12;VE={it,dur,t:0,segs:[{a:0,b:dur,cut:false}],sel:0,inP:null,outP:null,playing:false,texts:[{a:1,b:Math.min(4,dur),v:'Day one'}],music:false,tz:1,xfade:true,hist:[],fut:[],raf:0,last:0};
  drawVE();
}
function veKeptLen(){return VE.segs.filter(s=>!s.cut).reduce((a,s)=>a+s.b-s.a,0)}
const VTOOLS=[['split','Split','scissors'],['cut','Cut out','trash'],['in','Start','left'],['out','End','right'],['range','Cut range','eraser'],['every','Every 15 s','split'],['speed','Speed','speed'],['text','Text','text'],['audio','Audio','vol'],['filters','Filters','palette'],['crop','Crop','crop'],['stab','Stabilize','frame'],['zoom','Zoom','zoomin']];
function drawVE(){
  const it=VE.it,D=VE.dur,s=VE.segs[VE.sel];
  const o=overlay('editor vedit',`<div class="vbar"><button class="ib" id="vx" aria-label="Close">${ic('x')}</button><div class="ttl"><b>Edit video</b><small>${fdur(veKeptLen())} of ${fdur(D)} · ${VE.segs.filter(x=>!x.cut).length} part${VE.segs.filter(x=>!x.cut).length>1?'s':''}</small></div><span class="ur"><button class="ib" id="veU" title="Undo (Ctrl+Z)" aria-label="Undo" ${VE.hist.length?'':'disabled'}>${ic('undo')}</button><button class="ib" id="veR" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" ${VE.fut.length?'':'disabled'}>${ic('redo')}</button></span><button class="btn sm pri" id="vexp">${ic('download')} Export</button></div>
   <div class="vprev"><canvas id="vc" width="960" height="540"></canvas></div>
   <div class="vtl"><div class="prow"><button class="ib" id="vp" aria-label="Play">${ic(VE.playing?'pause':'play')}</button><span class="tc" id="vt">${fdur(VE.t)}</span><span style="flex:1"></span><span class="hint">${s?(s.cut?'Selected part is cut out':'Tap a part to select it'):''}</span><span class="tzc"><button class="ib" id="tzOut" aria-label="Zoom timeline out">${ic('zoomout')}</button><b>${VE.tz}×</b><button class="ib" id="tzIn" aria-label="Zoom timeline in">${ic('zoomin')}</button></span></div>
    <div class="tlscroll" id="tls"><div class="tlin" style="width:${VE.tz*100}%">
    <div class="track" id="trk">${VE.segs.map((x,i)=>`<div class="seg-c ${x.cut?'cut':''} ${VE.sel===i?'sel':''}" data-i="${i}" style="left:${x.a/D*100}%;width:calc(${(x.b-x.a)/D*100}% - 2px)"><span>${x.cut?'Cut':`Part ${VE.segs.filter((y,j)=>!y.cut&&j<=i).length}`}</span><small>${fdur(x.b-x.a)}${x.zoom>1&&!x.cut?` · zoom ${Math.round(x.zoom*100)}%`:''}</small></div>`).join('')}
     ${VE.inP!=null?`<div class="inout" style="left:${VE.inP/D*100}%;width:${((VE.outP??D)-VE.inP)/D*100}%;border-right-width:${VE.outP!=null?2:0}px"></div>`:''}
     <div class="vhead" id="vhead" style="left:${VE.t/D*100}%"></div></div>
    <div class="track txt">${VE.texts.map(t=>`<div class="seg-c" style="left:${t.a/D*100}%;width:${(t.b-t.a)/D*100}%"><span>${esc(t.v)}</span></div>`).join('')}</div>
    <div class="track aud">${VE.segs.map(x=>`<div class="seg-c ${x.cut?'cut':''}" style="left:${x.a/D*100}%;width:calc(${(x.b-x.a)/D*100}% - 2px)"><span>${x.cut?'Cut':VE.mute?'Muted':'Original sound'}</span></div>`).join('')}</div>
    ${VE.music?`<div class="track mus"><div class="seg-c" style="left:0;width:${Math.min(100,veKeptLen()/D*100)}%"><span>♪ Music · keeps playing across cuts</span></div></div>`:''}</div></div></div>
   ${VE.panel?vePanel():''}
   <div class="vtools">${VTOOLS.map(t=>`<button data-vt="${t[0]}" class="${VE.panel===t[0]?'on':''}" ${t[0]==='range'&&!(VE.inP!=null&&VE.outP!=null)?'disabled':''}>${ic(t[2],22)}<span>${t[0]==='cut'&&s&&s.cut?'Keep':t[1]}</span></button>`).join('')}</div>`);
  const cv=$('#vc',o),ctx=cv.getContext('2d');const fps=30;
  const off=document.createElement('canvas');off.width=cv.width;off.height=cv.height;const octx=off.getContext('2d');
  const draw=()=>{const sg=VE.segs.find(y=>VE.t>=y.a&&VE.t<y.b)||VE.segs[0];let z=sg.zoom||1;if(z>1&&sg.zmode&&sg.zmode!=='hold'){const p=(VE.t-sg.a)/(sg.b-sg.a);z=sg.zmode==='in'?1+(z-1)*p:z-(z-1)*p}
    if(z>1){drawFrame(octx,it,Math.round(VE.t*fps),Math.round(D*fps));const W=cv.width,H=cv.height,w=W/z,h=H/z,cx=(sg.zx??.5)*W,cy=(sg.zy??.5)*H;ctx.drawImage(off,Math.max(0,Math.min(W-w,cx-w/2)),Math.max(0,Math.min(H-h,cy-h/2)),w,h,0,0,W,H)}else drawFrame(ctx,it,Math.round(VE.t*fps),Math.round(D*fps));const tx=VE.texts.find(t=>VE.t>=t.a&&VE.t<=t.b);if(tx){ctx.fillStyle='#fff';ctx.font='800 54px Inter,sans-serif';ctx.textAlign='center';ctx.shadowColor='rgba(0,0,0,.5)';ctx.shadowBlur=12;ctx.fillText(tx.v,480,110);ctx.shadowBlur=0;ctx.textAlign='left'}
    $('#vt',o).textContent=fdur(VE.t)+' / '+fdur(D);$('#vhead',o).style.left=(VE.t/D*100)+'%'};
  const tls=$('#tls',o);if(tls){tls.scrollLeft=VE.tzs||0;tls.onscroll=()=>VE.tzs=tls.scrollLeft;tls.addEventListener('wheel',e=>{if(e.ctrlKey){e.preventDefault();VE.tz=Math.max(1,Math.min(8,VE.tz*(e.deltaY<0?1.25:.8)));VE.tz=Math.round(VE.tz*4)/4;drawVE()}},{passive:false})}
  $('#tzIn',o).onclick=()=>{VE.tz=Math.min(8,VE.tz*2);VE.tzs=(VE.t/D)*tls.scrollWidth*2-tls.clientWidth/2;drawVE()};$('#tzOut',o).onclick=()=>{VE.tz=Math.max(1,VE.tz/2);drawVE()};
  const loop=ts=>{if(!VE.playing)return;VE.t+=(ts-VE.last)/1000;VE.last=ts;const x=VE.segs.find(y=>VE.t>=y.a&&VE.t<y.b);if(x&&x.cut)VE.t=x.b;if(VE.t>=D)VE.t=0;draw();VE.raf=requestAnimationFrame(loop)};
  $('#vp',o).onclick=()=>{VE.playing=!VE.playing;$('#vp',o).innerHTML=ic(VE.playing?'pause':'play');if(VE.playing){VE.last=performance.now();VE.raf=requestAnimationFrame(loop)}};
  const trk=$('#trk',o);
  const seekTo=e=>{const r=trk.getBoundingClientRect();VE.t=Math.max(0,Math.min(D,(e.clientX-r.left)/r.width*D));draw()};
  trk.onpointerdown=e=>{VE.playing=false;seekTo(e);const sg=e.target.closest('.seg-c');const mv=ev=>seekTo(ev);const up=()=>{removeEventListener('pointermove',mv);removeEventListener('pointerup',up);if(sg)VE.sel=+sg.dataset.i;drawVE()};addEventListener('pointermove',mv);addEventListener('pointerup',up)};
  $('#vx',o).onclick=()=>{VE.playing=false;closeOv()};
  const act={split:veSplit,cut:veCut,
   in:()=>{VE.inP=VE.t;if(VE.outP!=null&&VE.outP<=VE.inP)VE.outP=null;drawVE();toast('Start set. Move the playhead and tap End.')},
   out:()=>{if(VE.inP==null)VE.inP=0;VE.outP=Math.max(VE.t,VE.inP+.5);drawVE()},
   range:()=>{splitAt(VE.inP);splitAt(VE.outP);VE.segs.forEach(x=>{if(x.a>=VE.inP-1e-6&&x.b<=VE.outP+1e-6)x.cut=true});VE.inP=VE.outP=null;drawVE();toast('Cut out. The rest joins up seamlessly.')},
   every:()=>{for(let t=15;t<D;t+=15)splitAt(t);drawVE();toast(`Split into ${VE.segs.length} parts`)}};
  ['speed','text','audio','filters','crop','stab','zoom'].forEach(k=>act[k]=()=>{VE.panel=VE.panel===k?null:k;drawVE()});
  $('#vpDone',o)?.addEventListener('click',()=>{VE.panel=null;drawVE()});
  $$('[data-spd]',o).forEach(b=>b.onclick=()=>{veSnap();VE.speed=+b.dataset.spd;drawVE()});
  $('#vpAddT',o)?.addEventListener('click',()=>{const v=$('#vpT',o).value.trim();if(!v)return toast('Type some text first');veSnap();VE.texts.push({a:VE.t,b:Math.min(D,VE.t+3),v});drawVE();toast('Text added for 3 s at the playhead')});
  $('#vpMute',o)?.addEventListener('click',()=>{veSnap();VE.mute=!VE.mute;drawVE()});
  $('#vpMusic',o)?.addEventListener('click',()=>{veSnap();VE.music=!VE.music;drawVE();if(VE.music)toast('Music added on its own track')});
  $('#vpXf',o)?.addEventListener('change',e=>VE.xfade=e.target.checked);
  $('#vpZ',o)?.addEventListener('input',e=>{const sg=VE.segs[VE.sel];if(sg){sg.zoom=+e.target.value/100;e.target.closest('label').querySelector('span').textContent=e.target.value+'%';draw()}});
  $('#vpZ',o)?.addEventListener('pointerdown',veSnap);$('#vpZ',o)?.addEventListener('change',()=>drawVE());
  $$('[data-zm]',o).forEach(b=>b.onclick=()=>{const sg=VE.segs[VE.sel];if(sg){veSnap();sg.zmode=b.dataset.zm;if(!sg.zoom||sg.zoom<=1)sg.zoom=1.5;drawVE()}});
  if(VE.panel==='zoom')cv.onclick=e=>{const r=cv.getBoundingClientRect();const sg=VE.segs[VE.sel];if(!sg)return;veSnap();sg.zx=(e.clientX-r.left)/r.width;sg.zy=(e.clientY-r.top)/r.height;if(!sg.zoom||sg.zoom<=1)sg.zoom=1.5;drawVE();toast('Zoom centered there')};
  $$('.vpanel [data-pick] button,.vpanel .chip',o).forEach(b=>b.addEventListener('click',()=>{b.parentElement.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b))}));
  $('#veU',o).onclick=veUndo;$('#veR',o).onclick=veRedo;
  $$('[data-vt]',o).forEach(b=>b.onclick=()=>{if(['split','cut','in','out','range','every'].includes(b.dataset.vt))veSnap();const f=act[b.dataset.vt];if(f)f();else toast(b.textContent.trim()+' opens its own panel in the full app')});
  $('#vexp',o).onclick=veExport;
  draw();
}
function splitAt(t){const i=VE.segs.findIndex(s=>t>s.a+.2&&t<s.b-.2);if(i<0)return false;const s=VE.segs[i];VE.segs.splice(i,1,{a:s.a,b:t,cut:s.cut},{a:t,b:s.b,cut:s.cut});return i}
function veSplit(){const i=splitAt(VE.t);if(i===false)return toast('Move the playhead inside a part to split it');VE.sel=i+1;drawVE()}
function veCut(){const s=VE.segs[VE.sel];if(!s)return;s.cut=!s.cut;if(VE.segs.every(x=>x.cut)){s.cut=false;return toast('At least one part has to stay')}drawVE()}
function veExport(){const kept=VE.segs.filter(x=>!x.cut);const it=VE.it;const big=it.w>=3840;
  const st={mode:'copy',fmt:'mp4h265',res:'orig',q:'same'};
  const FM=[['mp4h264','MP4 · H.264','Plays everywhere'],['mp4h265','MP4 · H.265','Half the size, keeps HDR'],['webmav1','WebM · AV1','Smallest, newer devices'],['webmvp9','WebM · VP9','For the web'],['mov','MOV · ProRes','For editing apps, very large'],['mkv','MKV','Keeps every track'],['gif','GIF','Short loops, no sound'],['audio','Audio only','M4A or MP3']];
  const est=()=>{if(st.fmt==='audio')return fmtB(veKeptLen()*32e3);const r={orig:big?1:.45,'2160':1,'1440':.55,'1080':.3,'720':.14,'480':.07}[st.res];const c={mp4h264:1.4,mp4h265:.8,webmav1:.6,webmvp9:.9,mov:9,mkv:.8,gif:3}[st.fmt];const qf={same:1,high:.75,med:.45,small:.22}[st.q];return fmtB(veKeptLen()*6e6*r*c*qf)};
  modal(`<header><h2>Export video</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
  <div class="choice" id="ch"><button class="on" data-v="one">${ic('film',22)}<b>One video</b><small>${fdur(veKeptLen())}, cut parts removed</small></button><button data-v="sep" ${kept.length<2?'disabled':''}>${ic('split',22)}<b>${kept.length} separate videos</b><small>${kept.length<2?'Split the video first':'One file per part'}</small></button></div>
  <div class="choice" id="xMode" style="margin-top:8px"><button data-v="orig">${ic('edit',22)}<b>Save to the original</b><small>The original is kept, so you can revert</small></button><button data-v="copy" class="on">${ic('copy',22)}<b>Save as a copy</b><small>A new video next to the original</small></button></div>
  <div class="field"><label>Format</label><div class="fmts" id="xFmt">${FM.map(f=>`<button data-f="${f[0]}" class="${f[0]===st.fmt?'on':''}"><b>${f[1]}</b><small>${f[2]}</small></button>`).join('')}</div></div>
  <div class="grid2">
   <div class="field"><label>Resolution</label><select class="inp" id="xRes"><option value="orig">Original (${it.w>=3840?'4K':it.h+'p'})</option>${['2160','1440','1080','720','480'].map(r=>`<option value="${r}">${r==='2160'?'4K':r+'p'}</option>`).join('')}</select></div>
   <div class="field"><label>Frame rate</label><select class="inp"><option>Original (${big?60:30} fps)</option><option>60 fps</option><option>30 fps</option><option>24 fps</option></select></div>
   <div class="field"><label>Quality</label><select class="inp" id="xQ"><option value="same">Same as original</option><option value="high">High</option><option value="med">Medium</option><option value="small">Small file</option></select></div>
   <div class="field"><label>HDR</label><select class="inp"><option>${big?'Keep HDR':'Not HDR'}</option><option>Convert to SDR (best for sharing)</option></select></div>
   <div class="field"><label>Sound</label><select class="inp"><option>AAC 256 kb/s</option><option>Opus 160 kb/s</option><option>Keep original</option><option>No sound</option></select></div>
   <div class="field"><label>Metadata</label><select class="inp"><option>Remove location</option><option>Keep all</option><option>Remove all</option></select></div>
  </div>
  <details class="more"><summary>More options</summary><div class="field" style="margin-top:10px"><label>Target file size (optional)</label><input class="inp" placeholder="For example 25 MB for email" style="max-width:260px"></div><label class="vp-row" style="color:inherit"><input type="checkbox" checked> Use the GPU to export faster</label><label class="vp-row" style="color:inherit"><input type="checkbox"> Burn in text as subtitles file instead</label></details>
  <p class="muted" style="font-size:13px;margin:12px 0 0">About <b id="xEst">${est()}</b>. Exports with the same format and quality as the original, and cuts on keyframes, are lossless and instant.</p></div>
  <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Export</button></footer>`,m=>{let v='one';const upd=()=>$('#xEst',m).textContent=est();
   $$('#ch button',m).forEach(b=>b.onclick=()=>{v=b.dataset.v;$$('#ch button',m).forEach(x=>x.classList.toggle('on',x===b))});
   $$('#xMode button',m).forEach(b=>b.onclick=()=>{st.mode=b.dataset.v;$$('#xMode button',m).forEach(x=>x.classList.toggle('on',x===b))});
   $$('#xFmt button',m).forEach(b=>b.onclick=()=>{st.fmt=b.dataset.f;$$('#xFmt button',m).forEach(x=>x.classList.toggle('on',x===b));upd()});
   $('#xRes',m).onchange=e=>{st.res=e.target.value;upd()};$('#xQ',m).onchange=e=>{st.q=e.target.value;upd()};
   $('#ok',m).onclick=()=>{closeModal();const fm=FM.find(x=>x[0]===st.fmt)[1];toast(v==='sep'?`Exported ${kept.length} videos (${fm})`:st.mode==='orig'?`Saved to the original (${fm}). Revert any time.`:`Saved a copy (${fm})`);afterSave('video',v==='sep'||st.mode!=='orig',VE.it)}})}

function vePanel(){const p=VE.panel,sp=VE.speed||1;const T={speed:'Speed',text:'Text',audio:'Audio',filters:'Filters',crop:'Crop and rotate',stab:'Stabilize',zoom:'Zoom in on the video'};
  const body={
   speed:`<div class="seg" data-pick>${[0.25,0.5,1,1.5,2,4].map(v=>`<button data-spd="${v}" class="${sp===v?'on':''}">${v}×</button>`).join('')}</div><label class="vp-row"><input type="checkbox" checked> Keep voice pitch</label><p class="vp-note">Applies to the selected part. Select no part to change the whole video.</p>`,
   text:`<div class="vp-line"><input class="inp" id="vpT" placeholder="Type text" maxlength="60"><button class="btn sm pri" id="vpAddT">Add at playhead</button></div><div class="chipset">${['Bold','Classic','Subtitle','Neon','Box'].map((x,i)=>`<button class="chip ${i===0?'on':''}">${x}</button>`).join('')}</div>`,
   audio:`<label class="sl">Original sound<span>${VE.mute?0:100}%</span><input type="range" value="${VE.mute?0:100}"></label><div class="vp-line"><button class="btn sm" id="vpMute">${VE.mute?'Unmute':'Mute'}</button><button class="btn sm">Fade in and out</button><button class="btn sm" id="vpMusic">${VE.music?'Remove music':`${ic('plus')} Add music`}</button></div><label class="vp-row"><input type="checkbox" id="vpXf" ${VE.xfade?'checked':''}> Smooth the sound at each cut (short crossfade, no pops)</label><p class="vp-note">Like other video editors, a part’s own sound is cut with it and the rest closes up. Music you add sits on its own track and keeps playing across the cuts.</p>`,
   zoom:VE.segs[VE.sel]&&!VE.segs[VE.sel].cut?`<label class="sl">Zoom on part ${VE.segs.filter((y,j)=>!y.cut&&j<=VE.sel).length}<span>${Math.round((VE.segs[VE.sel].zoom||1)*100)}%</span><input type="range" min="100" max="300" step="5" value="${Math.round((VE.segs[VE.sel].zoom||1)*100)}" id="vpZ"></label><div class="seg" data-pick>${[['hold','Stay zoomed'],['in','Zoom in slowly'],['out','Zoom out slowly']].map(o=>`<button data-zm="${o[0]}" class="${(VE.segs[VE.sel].zmode||'hold')===o[0]?'on':''}">${o[1]}</button>`).join('')}</div><p class="vp-note">Tap the preview to choose where to zoom. Split first to zoom only part of a clip. To see the timeline closer, use the + and − next to the time.</p>`:`<p class="vp-note">Select a part on the timeline first.</p>`,
   filters:`<div class="chipset">${['None','Vivid','Warm','Cool','Mono','Film','Fade'].map((x,i)=>`<button class="chip ${i===0?'on':''}">${x}</button>`).join('')}</div><label class="sl">Strength<span>100</span><input type="range" value="100"></label>`,
   crop:`<div class="seg" data-pick>${['Original','16:9','9:16','1:1','4:5'].map((a,i)=>`<button class="${i===0?'on':''}">${a}</button>`).join('')}</div><div class="vp-line"><button class="btn sm">Rotate 90°</button><button class="btn sm">Flip</button></div>`,
   stab:`<label class="sl">Strength<span>50</span><input type="range" value="50"></label><p class="vp-note">Analyzed on this device the first time. Edges are cropped slightly.</p>`}[p];
  return `<div class="vpanel"><div class="vp-h"><b>${T[p]}</b><button class="btn sm" id="vpDone">Done</button></div>${body}</div>`}

const veState=()=>JSON.stringify({segs:VE.segs,texts:VE.texts,music:VE.music,mute:VE.mute,speed:VE.speed,inP:VE.inP,outP:VE.outP,sel:VE.sel});
function veSnap(){VE.hist.push(veState());VE.fut=[];if(VE.hist.length>200)VE.hist.shift()}
function veUndo(){if(!VE.hist.length)return toast('Nothing to undo');VE.fut.push(veState());Object.assign(VE,JSON.parse(VE.hist.pop()));drawVE()}
function veRedo(){if(!VE.fut.length)return toast('Nothing to redo');VE.hist.push(veState());Object.assign(VE,JSON.parse(VE.fut.pop()));drawVE()}
/* ================= v3: managers at scale, decoy picker, badges, clean up, guest view ================= */
const STATUS={ok:['ok','OK'],warn:['warn','Slow'],error:['dan','Failing'],paused:['','Paused'],online:['ok','Online'],offline:['','Offline']};
const stTag=k=>`<span class="tag ${STATUS[k][0]}">${STATUS[k][1]}</span>`;

/* backup status badge shown on every thumbnail */
function bkBadge(it){
  if(!S.bk2.badges||S.decoy)return'';
  if(it.up)return `<span class="bk up" title="Backing up now">${ic('upload',13)}</span>`;
  if(!it.local)return `<span class="bk cl" title="Only on your backups (preview on this device)">${ic('cloud',13)}</span>`;
  if(it.copies>=S.bk.min)return `<span class="bk ok" title="Backed up to ${it.copies} places and on this device">${ic('cloudok',13)}</span>`;
  return `<span class="bk wt" title="Waiting: ${it.copies} of ${S.bk.min} copies">${it.copies}/${S.bk.min}</span>`;
}
const LEGEND=`<div class="legend"><span><span class="bk ok">${ic('cloudok',13)}</span>Backed up and on this device</span><span><span class="bk cl">${ic('cloud',13)}</span>Only on backups, preview here</span><span><span class="bk up">${ic('upload',13)}</span>Backing up now</span><span><span class="bk wt">1/2</span>Waiting for more copies</span></div>`;

/* ---------- generic manager: search, filter, sort, select all, bulk actions ---------- */
const MG={dests:{q:'',st:'all',grp:'all',sort:'name',sel:new Set()},devlist:{q:'',st:'all',grp:'all',sort:'name',sel:new Set()},servers:{q:'',st:'all',grp:'all',sort:'name',sel:new Set()}};
const NOUN={dests:'destinations',devlist:'devices',servers:'servers'};
const LIST=k=>k==='dests'?S.dests:k==='servers'?S.devices.filter(d=>d.type==='server'):S.devices.filter(d=>d.type!=='server');
function miniList(kind,label,icn){const L=LIST(kind),off=L.filter(d=>!d.ok).length;
  return group(`${label} · ${L.length}`,`<button class="row nav-row" data-sub="go:${kind}"><span class="search fake">${ic('search')}<span>Search ${L.length} ${NOUN[kind]}</span></span></button>`+L.slice(0,3).map(d=>navRow(`go:${kind}#${d.id}`,kind==='servers'?'server':'devices',d.icon||icn,esc(d.name),`${esc(kind==='servers'?d.os:d.typeName)} · ${esc(d.conn)} · ${esc(d.seen)}`,stTag(d.ok?'online':'offline'))).join('')+(L.length>3?navRow('go:'+kind,kind==='servers'?'server':'devices',icn,`See all ${L.length}`,`${off} offline · search, edit, set ${kind==='servers'?'roles and ':''}sync schedules`):'')||`<div class="row muted">None yet</div>`)}
function vServers(m){vMgr(m,'servers')}
function mgrRows(kind){
  const M=MG[kind];const list=LIST(kind);const q=M.q.toLowerCase();
  let r=list.filter(d=>{const st=kind==='dests'?d.status:(d.ok?'online':'offline');
    if(M.st!=='all'&&!(M.st==='problems'?(st==='error'||st==='warn'):st===M.st))return false;
    const g=kind==='dests'?d.group:d.typeName;if(M.grp!=='all'&&g!==M.grp)return false;
    return !q||[d.name,d.kindName,d.typeName,d.group,d.addr,d.owner,d.os,d.conn,d.sched,d.sync].filter(Boolean).join(' ').toLowerCase().includes(q)});
  const so={name:(a,b)=>a.name.localeCompare(b.name),status:(a,b)=>String(a.status||!a.ok).localeCompare(String(b.status||!b.ok)),items:(a,b)=>(b.count||0)-(a.count||0)}[M.sort]||(()=>0);
  return r.sort(so);
}
function vMgr(m,kind){
  const M=MG[kind],isD=kind==='dests';const list=LIST(kind);
  if(S.sub)return vMgrEdit(m,kind,+S.sub);
  const rows=mgrRows(kind);const groups=[...new Set(list.map(d=>isD?d.group:d.typeName))];
  const probs=isD?list.filter(d=>d.status==='error'||d.status==='warn').length:list.filter(d=>!d.ok).length;
  const allSel=rows.length&&rows.every(d=>M.sel.has(d.id));
  $('#sub').textContent=`${list.length} ${NOUN[kind]} · ${probs} ${isD?'need attention':'offline'}`;
  m.innerHTML=`<div class="pad mgr">
   <button class="btn ghost back" id="mBack">${ic('left')} ${isD?'Backup':'Devices and transfer'}</button>
   <div class="mgr-top"><label class="search big">${ic('search')}<input id="mq" placeholder="Search ${isD?'destinations by name, type, group or address':kind==='servers'?'servers by name, address, OS or role':'devices by name, owner, type or connection'}" value="${esc(M.q)}"></label>
    <button class="btn pri" id="mAdd">${ic('plus')} ${isD?'Add destination':kind==='servers'?'Add a server':'Link a device'}</button></div>
   <div class="mgr-f"><div class="seg" id="mSt">${(isD?[['all','All'],['ok','OK'],['problems','Problems'],['paused','Paused']]:[['all','All'],['online','Online'],['offline','Offline']]).map(o=>`<button data-v="${o[0]}" class="${M.st===o[0]?'on':''}">${o[1]}</button>`).join('')}</div>
    <select class="inp sel" id="mGrp" aria-label="${isD?'Group':'Type'}"><option value="all">${isD?'All groups':'All types'}</option>${groups.map(g=>`<option ${M.grp===g?'selected':''}>${esc(g)}</option>`).join('')}</select>
    <select class="inp sel" id="mSort" aria-label="Sort"><option value="name" ${M.sort==='name'?'selected':''}>Sort by name</option><option value="status" ${M.sort==='status'?'selected':''}>Sort by status</option>${isD?`<option value="items" ${M.sort==='items'?'selected':''}>Sort by items</option>`:''}</select></div>
   <div class="panel mgr-list"><div class="row mgr-h"><button class="ck ${allSel?'on':''}" id="mAll" aria-label="Select all shown"></button><span class="tx"><b>${M.sel.size?`${M.sel.size} selected`:`${rows.length} shown`}</b></span>${M.sel.size?`<button class="btn sm ghost" id="mNone">Clear</button>`:''}</div>
   ${rows.map(d=>{const st=isD?d.status:(d.ok?'online':'offline');return `<div class="row mrow ${M.sel.has(d.id)?'sel':''}" data-id="${d.id}"><button class="ck ${M.sel.has(d.id)?'on':''}" data-ck="${d.id}" aria-label="Select ${esc(d.name)}"></button>${tileIc(isD?'dest':'devices',d.icon)}<span class="tx"><b>${esc(d.name)}</b><small>${isD?`${esc(d.kindName)} · ${esc(d.group)} · ${esc(d.sched)}`:`${esc(d.typeName)} · ${esc(d.os)} · ${esc(d.conn)} · sync ${esc(d.sync).toLowerCase()}`}</small></span><span class="rgt"><small class="muted hide-sm">${esc(isD?d.last:d.seen)}</small>${stTag(st)}</span><span class="chev">${ic('right',18)}</span></div>`}).join('')||`<div class="row muted">Nothing matches “${esc(M.q)}”.</div>`}</div></div>`;
  $('#mBack',m).onclick=()=>go(isD?'backup':'devices');
  const qi=$('#mq',m);qi.oninput=()=>{M.q=qi.value;const pos=qi.selectionStart;vMgr(m,kind);const n=$("#mq",m);n.focus({preventScroll:true});n.setSelectionRange(pos,pos)};
  $$('#mSt button',m).forEach(b=>b.onclick=()=>{M.st=b.dataset.v;vMgr(m,kind)});
  $('#mGrp',m).onchange=e=>{M.grp=e.target.value;vMgr(m,kind)};$('#mSort',m).onchange=e=>{M.sort=e.target.value;vMgr(m,kind)};
  $('#mAll',m).onclick=()=>{if(allSel)rows.forEach(d=>M.sel.delete(d.id));else rows.forEach(d=>M.sel.add(d.id));vMgr(m,kind)};
  $('#mNone',m)?.addEventListener('click',()=>{M.sel.clear();vMgr(m,kind)});
  $$('.mrow',m).forEach(r=>r.onclick=e=>{const id=+r.dataset.id;if(e.target.closest('[data-ck]')||M.sel.size){M.sel.has(id)?M.sel.delete(id):M.sel.add(id);return vMgr(m,kind)}S.sub=String(id);vMgr(m,kind);$('#main').scrollTop=0});
  $('#mAdd',m).onclick=()=>isD?mAddDest():mLink();
  mgrBar(kind);
}
function mgrBar(kind){
  $('.selbar')?.remove();const M=MG[kind],n=M.sel.size,isD=kind==='dests';$('#app').classList.toggle('has-sel',n>0);if(!n)return;
  const bar=document.createElement('div');bar.className='selbar';
  bar.innerHTML=`<b>${n} selected</b><span class="acts"><button data-a="sched">${ic('calendar')}${isD?'Schedule':'Sync schedule'}</button><button data-a="now">${ic('refresh')}${isD?'Back up now':'Sync now'}</button><button data-a="test">${ic('wifi')}Test</button><button data-a="pause">${ic('pause')}Pause</button><button data-a="resume">${ic('play')}Resume</button>${isD?`<button data-a="group">${ic('folder')}Group</button>`:''}<button data-a="remove">${ic('trash')}${isD?'Remove':'Revoke'}</button></span><button data-a="clear" aria-label="Clear selection">${ic('x')}</button>`;
  bar.onclick=e=>{const a=e.target.closest('button')?.dataset.a;if(!a)return;const ids=[...M.sel];const list=LIST(kind);const items=list.filter(d=>M.sel.has(d.id));
    if(a==='clear'){M.sel.clear();return route()}
    if(a==='sched')return mSchedule(items,kind);
    if(a==='now')return toast(`${isD?'Backing up to':'Syncing with'} ${n} ${NOUN[kind]}, ${S.bk2.parallel} at a time`);
    if(a==='test')return toast(`Testing ${n}: ${n-1} OK, 1 slow (results in each row)`);
    if(a==='pause'||a==='resume'){items.forEach(d=>{if(isD)d.status=a==='pause'?'paused':'ok';else d.sync=a==='pause'?'Manual':'Instantly'});M.sel.clear();route();return toast(`${n} ${a==='pause'?'paused':'resumed'}`)}
    if(a==='group')return promptBox(`Move ${n} to group`,'Offsite',v=>{items.forEach(d=>d.group=v);M.sel.clear();route();toast(`Moved ${n} to ${v}`)});
    if(a==='remove')return confirmBox(`${isD?'Remove':'Revoke'} ${n} ${NOUN[kind]}?`,isD?'FluidGallery stops backing up to them. Files already there stay until you delete them there.':'They lose access right away and keys are rotated.',isD?'Remove':'Revoke',()=>{if(isD)S.dests=S.dests.filter(d=>!M.sel.has(d.id));else S.devices=S.devices.filter(d=>!M.sel.has(d.id));M.sel.clear();route();toast(`${n} ${isD?'removed':'revoked'}`)})};
  $('#app').append(bar);
}
function schedEditor(cur){
  return `<div class="field"><label>How often</label><select class="inp" id="sMode"><option value="new">On every new photo</option><option value="every">Every…</option><option value="daily">Daily at a time</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="manual">Only when I tap Back up now</option><option value="cron">Advanced (cron)</option></select></div>
   <div class="srow" id="sEvery"><label>Every</label><input class="inp" type="number" min="1" value="6" style="width:90px" aria-label="Interval"><select class="inp sel" aria-label="Unit"><option>minutes</option><option selected>hours</option><option>days</option><option>weeks</option><option>months</option></select></div>
   <div class="srow" id="sTime" hidden><label>At</label><input class="inp" type="time" value="02:00" style="width:140px" aria-label="Time"></div>
   <div class="srow" id="sDays" hidden><label>On</label><div class="seg" data-multi>${['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,i)=>`<button class="${i===6?'on':''}">${d}</button>`).join('')}</div></div>
   <div class="srow" id="sCron" hidden><label>Cron</label><input class="inp mono" value="0 2 * * *" aria-label="Cron expression"></div>
   <p class="muted" style="font-size:13px;margin:4px 0 12px">Currently: ${esc(cur)}</p>`;
}
function bindSched(s){const mode=$('#sMode',s);const show=()=>{const v=mode.value;$('#sEvery',s).hidden=v!=='every';$('#sTime',s).hidden=!['daily','weekly','monthly'].includes(v);$('#sDays',s).hidden=v!=='weekly';$('#sCron',s).hidden=v!=='cron'};mode.onchange=show;show();
  $$('[data-multi]',s).forEach(g=>g.onclick=e=>{const b=e.target.closest('button');if(b)b.classList.toggle('on')});
  return ()=>{const v=mode.value;return v==='new'?'On every new photo':v==='every'?`Every ${$('#sEvery input',s).value} ${$('#sEvery select',s).value}`:v==='daily'?`Daily, ${$('#sTime input',s).value}`:v==='weekly'?`Weekly, ${$$('#sDays .on',s).map(b=>b.textContent).join(' ')||'Sun'} ${$('#sTime input',s).value}`:v==='monthly'?`Monthly, 1st, ${$('#sTime input',s).value}`:v==='manual'?'Manual':`Cron ${$('#sCron input',s).value}`}}
function mSchedule(items,kind){
  const isD=kind==='dests';
  modal(`<header><h2>${isD?'Backup schedule':'Sync schedule'} for ${items.length}</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <p class="muted" style="margin-top:0">${items.slice(0,4).map(d=>esc(d.name)).join(', ')}${items.length>4?` and ${items.length-4} more`:''}</p>
   ${schedEditor(items.length===1?(items[0].sched||items[0].sync):'mixed')}
   <div class="panel"><div class="row"><span class="tx"><b>Only on Wi-Fi</b></span><span class="sw on" data-tog></span></div><div class="row"><span class="tx"><b>Only while charging</b></span><span class="sw" data-tog></span></div>
   <div class="row"><span class="tx"><b>Spread start times</b><small>So ${items.length} ${isD?'backups':'devices'} don’t all start at once</small></span><span class="sw on" data-tog></span></div></div></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Apply to ${items.length}</button></footer>`,s=>{const get=bindSched(s);$('#ok',s).onclick=()=>{const v=get();items.forEach(d=>{if(isD)d.sched=v;else d.sync=v});closeModal();MG[kind].sel.clear();route();toast(`Schedule set for ${items.length}: ${v}`)}});
}
function vMgrEdit(m,kind,id){
  const isD=kind==='dests';const d=(LIST(kind)).find(x=>x.id===id);if(!d){S.sub='';return vMgr(m,kind)}
  const st=isD?d.status:(d.ok?'online':'offline');
  m.innerHTML=`<div class="pad narrow">${subHead(esc(d.name),isD?'All destinations':kind==='servers'?'All servers':'All devices')}
   <div class="hero slim">${tileIc(isD?'dest':'devices',d.icon)}<div class="tx"><b>${esc(isD?d.kindName:d.typeName)}</b><small class="muted">${isD?`${fmtN(d.count)} items · ${d.used} GB · last ${esc(d.last)}`:`${esc(d.os)} · ${esc(d.conn)} · seen ${esc(d.seen)}`}</small></div>${stTag(st)}</div>
   ${group('General',`<div class="field pad-f"><label>Name</label><input class="inp" id="eName" value="${esc(d.name)}"></div>`+(isD?`<div class="field pad-f"><label>Address or endpoint</label><input class="inp" value="${esc(d.addr)}"></div><div class="field pad-f"><label>Group</label><input class="inp" value="${esc(d.group)}"></div><div class="field pad-f"><label>Folder or bucket</label><input class="inp" value="fluidgallery/"></div><div class="row"><span class="tx"><b>Credentials</b><small>Stored encrypted on this device</small></span><button class="btn sm">Change</button></div>`+swRow('eEnc',true,'Encrypt before upload','Off only for a destination you want to browse directly')+swRow('eOn',d.status!=='paused','Enabled'):`<div class="row"><span class="tx"><b>Owner</b></span><span class="muted">${esc(d.owner)}</span></div>`+swRow('eSend',d.send,'Can send photos here')+swRow('eRecv',d.recv,'Can receive photos from here')+swRow('eLib',d.lib,'Keeps a synced copy of the library')+swRow('eTgt',d.target,'Can be a backup destination')))}
   ${group(isD?'Schedule':'Sync',`<div class="row"><span class="tx"><b>${isD?'Backs up':'Syncs'}</b><small>${esc(isD?d.sched:d.sync)}</small></span><button class="btn sm" id="eSched">Change</button></div>`+swRow('eWifi',isD?d.wifi:true,'Only on Wi-Fi')+swRow('eChg',isD?d.charging:false,'Only while charging'))}
   ${isD?group('Keep',`<div class="row"><span class="tx"><b>What this backup carries</b><small>See Backup › What’s in your backups</small></span><select class="inp sel" id="eInc"><option>Same as default (${bkIncSummary()})</option><option>Exact copy</option><option>Photos and organizing</option><option>Photos only</option></select></div><div class="row"><span class="tx"><b>Old versions</b></span><select class="inp sel"><option>Everything</option><option>Daily 7, weekly 4, monthly 12</option><option>Last 30</option></select></div><div class="row"><span class="tx"><b>When a photo is deleted here</b></span><select class="inp sel"><option>Keep it on this destination</option><option>Delete after 30 days</option><option>Delete right away</option></select></div>`):group('Connection',`<div class="row"><span class="tx"><b>Prefer</b></span><select class="inp sel"><option>LAN, then VPN, then internet</option><option>LAN only</option><option>VPN only</option></select></div>`)}
   ${kind==='servers'?group('Server',`<div class="row"><span class="tx"><b>Role</b></span><select class="inp sel"><option>Backup and web version</option><option>Backup only</option><option>Relay only (stores nothing)</option></select></div><div class="row"><span class="tx"><b>Version</b></span><span class="muted">0.1.0 · ${esc(d.os)}</span></div><div class="row"><span class="tx"><b>Memory</b></span><span class="muted">${20+d.id%9} MB idle</span></div><div class="row"><span class="tx"><b>Web version</b><small>https://${esc(d.name.toLowerCase().replace(/[^a-z0-9]+/g,'-'))}.home.example</small></span><button class="btn sm" id="sTotp">Two-step sign-in</button></div><div class="row"><span class="tx"><b>Admin page</b></span><button class="btn sm" id="sAdm">Open</button></div>`,'The server stores only encrypted data it can’t read.'):''}
   <div class="btnrow"><button class="btn" id="eTest">${ic('refresh')} Test connection</button><button class="btn pri" id="eSave">Save</button><button class="btn dan" id="eDel">${isD?'Remove':'Revoke'}</button></div></div>`;
  bindSub(m,mm=>vMgr(mm,kind));
  $$('.row .sw',m).forEach(x=>x.addEventListener('click',()=>x.classList.toggle('on')));
  $('#eSched',m).onclick=()=>mSchedule([d],kind);$('#sTotp',m)?.addEventListener('click',mTotp);$('#sAdm',m)?.addEventListener('click',()=>toast('Opens the admin page in your browser'));
  $('#eTest',m).onclick=()=>mTest(d.name,st==='error');
  $('#eSave',m).onclick=()=>{d.name=$('#eName',m).value||d.name;S.sub='';vMgr(m,kind);toast('Saved')};
  $('#eDel',m).onclick=()=>confirmBox(`${isD?'Remove':'Revoke'} ${d.name}?`,isD?'Backups already there stay until you delete them there.':'It loses access right away.',isD?'Remove':'Revoke',()=>{if(isD)S.dests=S.dests.filter(x=>x!==d);else S.devices=S.devices.filter(x=>x!==d);S.sub='';vMgr(m,kind)});
}
function vDests(m){vMgr(m,'dests')}
function vDevList(m){vMgr(m,'devlist')}

/* ---------- decoy library: pick by hand or random safe photos ---------- */
function decoyPool(){const c=S.decoyCfg;const a=c.when==='any'?new Date(0):new Date(c.from+'T00:00'),b=c.when==='between'?new Date(c.to+'T23:59'):new Date(8.64e15);
  return ITEMS.filter(i=>!i.hidden&&c.things.includes(i.k)&&c.places.includes(i.place.n)&&i.d>=a&&i.d<=b&&!(i.p.length&&!i.p.every(x=>c.people.includes(x)))&&!(c.noDocs&&(i.k==='doc'||i.type==='shot'))&&i.type!=='video')}
function rollDecoy(){const c=S.decoyCfg;const pool=decoyPool().slice();const out=[];
  for(const id of c.picked){const it=ITEMS.find(i=>i.id===id);if(it)out.push(it)}
  if(c.mode!=='hand'){while(out.length<c.count&&pool.length){const it=pool.splice(Math.floor(Math.random()*pool.length),1)[0];if(!out.includes(it))out.push(it)}}
  return out.map(i=>({...i,gps:c.noGps?false:i.gps,meta:c.noGps?false:i.meta,fav:false})).sort((a,b)=>b.d-a.d)}
let DECOY_PREVIEW=null;
function vDecoy(m){
  const c=S.decoyCfg;if(!DECOY_PREVIEW)DECOY_PREVIEW=rollDecoy();
  const thingKeys=Object.keys(TAGS);
  m.innerHTML=`<div class="pad narrow wide2">${subHead('Decoy photos','Decoy and panic PINs')}
   <p class="muted" style="margin-top:-8px">The decoy PIN opens a normal-looking library made only of these “safe” photos. Nothing else (Hidden, albums, backups, devices) shows.</p>
   <div class="seg wide" id="dMode" style="margin-bottom:18px">${[['random','Random safe photos'],['hand','Only ones I pick'],['both','Both']].map(o=>`<button data-v="${o[0]}" class="${c.mode===o[0]?'on':''}">${o[1]}</button>`).join('')}</div>
   ${c.mode!=='hand'?`${group('Things, from your real library',`<div class="row"><div class="chipset" id="dThings">${thingKeys.map(k=>`<button class="chip ${c.things.includes(k)?'on':''}" data-k="${k}">${TAGS[k][0]}</button>`).join('')}</div></div>`)}
   ${group('Places you know',`<div class="row"><div class="chipset" id="dPlaces">${PLACES.map(p=>`<button class="chip ${c.places.includes(p.n)?'on':''}" data-p="${esc(p.n)}">${esc(p.n.split(',')[0])}</button>`).join('')}</div></div>`)}
   ${group('Known people and pets',`<div class="row"><div class="chipset" id="dPeople">${PEOPLE.map((p,i)=>p.gone||p.into!=null?'':`<button class="chip ${c.people.includes(i)?'on':''}" data-pp="${i}">${esc(p.n.split(' ')[0])}</button>`).join('')}<button class="chip ${c.things.includes('pet')?'on':''}" data-k="pet">${ic('heart',12)} Biscuit (pet)</button></div></div>`+swRow('dKeepNames',c.keepNames,'Keep their names in the decoy','People and Places in the decoy show these names, so it looks like a real, organized library. Off: they appear unnamed.'),c.people.length?'Only photos where everyone in them is someone you turned on.':'Nobody turned on, so photos with people in them are never used.')}
   ${group('When they were taken',`<div class="row"><div class="seg wide" id="dWhen">${[['since','From a date until now'],['between','Between two dates'],['any','Any time']].map(o=>`<button data-v="${o[0]}" class="${c.when===o[0]?'on':''}">${o[1]}</button>`).join('')}</div></div>${c.when==='any'?'':`<div class="row wrap-row"><span class="muted">From</span><input type="date" class="inp sel" id="dFrom" value="${c.from}" aria-label="From">${c.when==='between'?`<span class="muted">to</span><input type="date" class="inp sel" id="dTo" value="${c.to}" aria-label="To">`:'<span class="muted">until today, new photos included</span>'}</div>`}`)}
   ${group('How many and how often',`<div class="row"><span class="tx"><b>Number of photos</b><small>${c.count}</small></span><input type="range" min="12" max="400" value="${c.count}" id="dCount" style="max-width:220px"></div>`+swRow('dShuffle',c.shuffle,'Pick new ones each time the decoy opens','Otherwise the same set stays, which looks more natural'))}
   ${group('Never use',swRow('dNoDocs',c.noDocs,'Documents, receipts and screenshots')+swRow('dNoGps',c.noGps,'Location and camera info','Decoy copies show no metadata'),'Hidden photos are never used.')}`:''}
   <div class="sec-h"><h2>${c.mode==='hand'?'Your picks':'Preview'}</h2><span class="muted">Showing ${Math.min(20,DECOY_PREVIEW.length)} of ${DECOY_PREVIEW.length} · ${c.picked.size} picked by hand · ${fmtN(decoyPool().length)} match</span><span class="grow"></span>${c.mode!=='hand'?`<button class="btn sm" id="dRoll">${ic('refresh')} Shuffle</button>`:''}<button class="btn sm" id="dPick">${ic('plus')} Pick photos</button></div>
   <div class="grid" style="--ts:96px">${DECOY_PREVIEW.slice(0,20).map(i=>`<div class="t" data-id="${i.id}">${ph(i)}${c.picked.has(i.id)?'<span class="tl">Picked</span>':''}<button class="xbtn" data-x="${i.id}" aria-label="Don’t use this one">${ic('x',14)}</button></div>`).join('')||'<div class="muted">Nothing matches. Turn on more things or places.</div>'}</div>
   <div class="btnrow" style="margin-top:18px"><button class="btn pri" id="dSave">Save decoy library</button><button class="btn" id="dTry">Try the decoy PIN</button></div></div>`;
  bindSub(m,()=>{go('privacy');S.sub='decoy';route()});$('#subBack',m).onclick=()=>{go('privacy');S.sub='decoy';route()};
  const re=()=>{DECOY_PREVIEW=null;vDecoy(m)};
  $$('#dMode button',m).forEach(b=>b.onclick=()=>{c.mode=b.dataset.v;re()});
  $$('#dPeople [data-k]',m).forEach(b=>b.onclick=()=>{const k=b.dataset.k;c.things=c.things.includes(k)?c.things.filter(x=>x!==k):[...c.things,k];re()});
  $$('#dThings [data-k]',m).forEach(b=>b.onclick=()=>{const k=b.dataset.k;c.things=c.things.includes(k)?c.things.filter(x=>x!==k):[...c.things,k];re()});
  $$('#dPlaces [data-p]',m).forEach(b=>b.onclick=()=>{const k=b.dataset.p;c.places=c.places.includes(k)?c.places.filter(x=>x!==k):[...c.places,k];re()});
  $$('#dPeople [data-pp]',m).forEach(b=>b.onclick=()=>{const k=+b.dataset.pp;c.people=c.people.includes(k)?c.people.filter(x=>x!==k):[...c.people,k];re()});
  $$('#dWhen button',m).forEach(b=>b.onclick=()=>{c.when=b.dataset.v;re()});
  $('#dFrom',m)?.addEventListener('change',e=>{c.from=e.target.value;re()});$('#dTo',m)?.addEventListener('change',e=>{c.to=e.target.value;re()});
  $('#dCount',m)?.addEventListener('change',e=>{c.count=+e.target.value;re()});
  [['#dKeepNames','keepNames'],['#dShuffle','shuffle'],['#dNoFaces','noFaces'],['#dNoDocs','noDocs'],['#dNoGps','noGps']].forEach(([id,k])=>$(id,m)?.addEventListener('click',()=>{c[k]=!c[k];re()}));
  $('#dRoll',m)?.addEventListener('click',re);
  $$('[data-x]',m).forEach(b=>b.onclick=e=>{e.stopPropagation();const id=+b.dataset.x;c.picked.delete(id);DECOY_PREVIEW=DECOY_PREVIEW.filter(i=>i.id!==id);vDecoy(m)});
  $('#dPick',m).onclick=()=>mPickDecoy(m);
  $('#dSave',m).onclick=()=>{DECOY.length=0;DECOY.push(...DECOY_PREVIEW);toast(`Decoy library saved: ${DECOY.length} photos`)};
  $('#dTry',m).onclick=()=>{DECOY.length=0;DECOY.push(...DECOY_PREVIEW);lockScreen('app')};
}
function mPickDecoy(page){
  const c=S.decoyCfg;let q='';const pool=ITEMS.filter(i=>!i.hidden&&i.type!=='video');
  modal(`<header><h2>Pick safe photos</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body"><label class="search" style="display:flex;width:100%;margin-bottom:10px">${ic('search')}<input id="pq" placeholder="Filter: food, Kyoto, 2024…"></label><div class="grid" id="pg" style="--ts:84px;max-height:52vh;overflow:auto"></div></div><footer><span class="muted" id="pc" style="margin-right:auto;align-self:center"></span><button class="btn pri" data-close id="pdone">Done</button></footer>`,s=>{
   const draw=()=>{const r=pool.filter(i=>matches(i,q)).slice(0,240);$('#pg',s).innerHTML=r.map(i=>`<div class="t ${c.picked.has(i.id)?'sel':''}" data-id="${i.id}">${ph(i)}<span class="ck"></span></div>`).join('');$('#pc',s).textContent=`${c.picked.size} picked`};
   $('#pq',s).oninput=e=>{q=e.target.value;draw()};
   $('#pg',s).onclick=e=>{const t=e.target.closest('.t');if(!t)return;const id=+t.dataset.id;c.picked.has(id)?c.picked.delete(id):c.picked.add(id);t.classList.toggle('sel');$('#pc',s).textContent=`${c.picked.size} picked`};
   draw();$('#pdone',s).addEventListener('click',()=>{DECOY_PREVIEW=null;vDecoy(page)});
  },'wide');
}

/* ---------- clean up (similar, duplicates, blurry, screenshots, large videos) ---------- */
let CU='similar';
function vCleanup(m){
  const items=visibleItems();
  const tabs=[['similar','Similar'],['dupes','Exact duplicates'],['blurry','Blurry'],['shots','Old screenshots'],['big','Large videos']];
  const pickT={dupes:items.filter((i,n)=>n%97===0),blurry:items.filter((i,n)=>n%61===3&&i.type==='photo'),shots:items.filter(i=>i.type==='shot'&&(TODAY-i.d)/864e5>30),big:items.filter(i=>i.type==='video'&&i.size>3e8)};
  if(CU==='similar'){vSimilar(m);m.querySelector('.pad').insertAdjacentHTML('afterbegin',cuTabs(tabs,pickT,items));bindCu(m);return}
  const list=pickT[CU];const tot=list.reduce((a,i)=>a+i.size,0);
  m.innerHTML=`<div class="pad">${cuTabs(tabs,pickT,items)}<div class="banner info">${ic('similar')}<div style="flex:1"><b>${list.length} items · ${fmtB(tot)}</b>. ${{dupes:'Byte-for-byte copies. One of each is kept.',blurry:'Out of focus or shaky, found on this device.',shots:'Screenshots older than 30 days.',big:'Videos over 300 MB. Converting to H.265 keeps the quality at about half the size.'}[CU]}</div>${CU==='big'?`<button class="btn sm" id="cuConv">Convert all</button>`:''}<button class="btn sm dan" id="cuDel">Delete ${list.length}</button></div>${list.length?gridHTML(list,'month'):'<div class="empty"><h2>Nothing to clean up</h2></div>'}</div>`;
  bindCu(m);bindGrid($('.pad',m),list,'month');
  $('#cuDel',m).onclick=()=>confirmBox(`Delete ${list.length} items?`,`They go to Recently deleted for 30 days. Frees ${fmtB(tot)}.`,'Delete',()=>toast(`${fmtB(tot)} moved to Recently deleted`));
  $('#cuConv',m)?.addEventListener('click',()=>{CONVQ=list.map(i=>i.id);go('converter')});
}
function cuTabs(tabs,pickT,items){return `<div class="seg wide cu" id="cuT" style="margin-bottom:16px">${tabs.map(t=>`<button data-v="${t[0]}" class="${CU===t[0]?'on':''}">${t[1]}${t[0]!=='similar'?` <span class="muted">${pickT[t[0]].length}</span>`:''}</button>`).join('')}</div>`}
function bindCu(m){$$('#cuT button',m).forEach(b=>b.onclick=()=>{CU=b.dataset.v;vCleanup(m)})}

/* ---------- guest view: show only selected photos ---------- */
function guestView(ids){
  const list=ids.map(byId).filter(i=>i&&i.type!=='video'&&i.type!=='gif');if(!list.length)return toast('Guest view shows photos only. Pick at least one photo.');S.sel.clear();S.selMode=false;route();
  openViewer(list[0],list);VW.guest=true;VW.info=false;drawViewer();
}
function guestDeco(o){
  o.classList.add('guest');
  o.insertAdjacentHTML('afterbegin',`<div class="guestbar">${ic('lock',16)} Guest view: only these ${VW.list.length} photos. Swiping can’t leave them. Unlock to exit.</div>`);
  $$('#vEdit,#vHide,#vDel,#vShare,#vInfo,#vFav,#vCap,#bEdit,#bHide,#bDel,#bShare,#bFav',o).forEach(b=>b.remove());
  const c=$('#vClose',o);c.replaceWith(c.cloneNode(true));$('#vClose',o).onclick=()=>lockScreen('guest');
}

/* ---------- network log (what FluidGallery connected to) ---------- */
const NETLOG=[['Today 6:21 PM','192.168.1.40:8787','Backup to Home NAS','9.2 MB up'],['Today 2:00 AM','s3.us-west-000.backblazeb2.example','Backup to B2 main bucket','288 MB up'],['Today 9:14 AM','api.github.com','Update check (no personal data)','4 KB'],['Yesterday 6:02 PM','100.64.0.7:8787','Sync with Dan’s laptop','1.1 MB'],['Dec 5','tiles.openfreemap.example','Map tiles for Places','220 KB']];

/* ---------- leak check for Hidden ---------- */
function mLeak(){modal(`<header><h2>Hidden photos leak check</h2></header><div class="body" id="lb"></div><footer><button class="btn pri" data-close>Close</button></footer>`,s=>{
  const n=ITEMS.filter(i=>i.hidden).length;const st=['System gallery and photo pickers','Other apps’ storage and file managers','USB / MTP and SD card','System thumbnail cache','Recent apps screenshots','System cloud backup','Search index, Memories, People, Places'];let i=0;const lb=$('#lb',s);
  const draw=()=>{lb.innerHTML=`<p class="muted" style="margin-top:0">Looking for any of your ${n} hidden items outside FluidGallery…</p><ul class="steps">${st.map((x,j)=>`<li><span class="dot ${j<i?'ok':j===i?'run':''}">${j<i?'✓':''}</span>${x}${j<i?' <span class="muted">· nothing found</span>':''}</li>`).join('')}</ul>${i>=st.length?`<div class="banner info" style="margin:0">${ic('lock')}<div><b>No leaks.</b> Your hidden items can only be opened inside FluidGallery with your PIN or password.</div></div>`:''}`};draw();
  const t=setInterval(()=>{i++;draw();if(i>=st.length)clearInterval(t)},380)})}

/* ---------- themes and custom colours ---------- */
const LOOKS=[['fluid','FluidGallery','#0b62f5','neutral'],['ocean','Ocean','#0e8fa3','cool'],['forest','Forest','#1f8a4c','warm'],['sunset','Sunset','#e0603a','warm'],['grape','Grape','#7b4fe0','tinted'],['rose','Rose','#d14b7f','tinted'],['mint','Mint','#12a383','cool'],['graphite','Graphite','#4b5563','neutral'],['midnight','Midnight','#5b8cff','oled']];
const SURF={neutral:null,warm:'#c89b6d',cool:'#6d8fc8'};
function applyLook(){const L=S.look,r=document.documentElement.style;
  r.setProperty('--acc',L.acc);r.setProperty('--r',L.radius+'px');
  const t=L.surf==='tinted'?L.acc:L.surf==='custom'?L.bgc:SURF[L.surf];
  const mx=(c,p,base)=>t?`color-mix(in srgb,${c} ${p}%,${base})`:base;
  const d0=L.oled?'#000000':mx(t,7,'#0b0c0e'),d1=L.oled?'#0d0d0e':mx(t,10,'#16181b'),d2=L.oled?'#18191b':mx(t,13,'#1f2226');
  r.setProperty('--bg',`light-dark(${mx(t,4,'#ffffff')},${d0})`);r.setProperty('--bg2',`light-dark(${mx(t,9,'#f4f5f7')},${d1})`);r.setProperty('--bg3',`light-dark(${mx(t,14,'#e9ebef')},${d2})`);
  r.setProperty('--line',`light-dark(${mx(t,12,'#e2e5ea')},${mx(t,12,'#2a2e34')})`);}
function lookHTML(){const L=S.look;
  return `${group('Theme',`<div class="row"><div class="looks" id="looks">${LOOKS.map(l=>`<button class="look ${L.preset===l[0]?'on':''}" data-l="${l[0]}"><span class="lk" style="--a:${l[2]};--s:${l[3]==='oled'?'#000':l[3]==='tinted'?`color-mix(in srgb,${l[2]} 18%,#fff)`:SURF[l[3]]?`color-mix(in srgb,${SURF[l[3]]} 22%,#fff)`:'#eef0f3'}"><i></i></span>${l[1]}</button>`).join('')}<button class="look ${L.preset==='custom'?'on':''}" data-l="custom"><span class="lk custom" style="--a:${L.acc}"><i></i></span>Custom</button></div></div>`)}
  ${group('Your colors',`<div class="row"><span class="tx"><b>Accent</b><small>Buttons, links, selection</small></span><span class="rgt"><input type="color" id="lAcc" value="${L.acc}" aria-label="Accent color"><input class="inp sel mono" id="lHex" value="${L.acc}" style="width:110px" aria-label="Accent hex"></span></div>
   <div class="row"><div class="swatches">${['#0b62f5','#0e8fa3','#12a383','#1f8a4c','#c27c00','#e0603a','#e5484d','#d14b7f','#7b4fe0','#4b5563'].map(c=>`<button data-sw="${c}" style="background:${c}" aria-label="Use ${c}" class="${L.acc===c?'on':''}"></button>`).join('')}</div></div>
   <div class="row wrap-row"><span class="tx"><b>Background</b></span><div class="seg" id="lSurf">${[['neutral','Neutral'],['warm','Warm'],['cool','Cool'],['tinted','From accent'],['custom','Pick']].map(o=>`<button data-v="${o[0]}" class="${L.surf===o[0]?'on':''}">${o[1]}</button>`).join('')}</div>${L.surf==='custom'?`<input type="color" id="lBg" value="${L.bgc}" aria-label="Background tint">`:''}</div>`
   +swRow('lOled',L.oled,'Pure black in dark mode','Saves battery on OLED screens')
   +`<div class="row"><span class="tx"><b>Corner roundness</b><small>${L.radius}px</small></span><input type="range" min="0" max="24" value="${L.radius}" id="lRad" style="max-width:200px"></div>`
   +(S.plat==='android'?swRow('lYou',L.you,'Match my wallpaper','Android 12 and later (Material You)'):''))}
  ${group('Share a theme',`<div class="row"><span class="tx"><b>Theme code</b><small class="mono">${themeCode()}</small></span><span class="rgt"><button class="btn sm" id="lCopy">${ic('copy')} Copy</button><button class="btn sm" id="lPaste">Paste a code</button></span></div>`,'A short code anyone can paste in to get the same colors. Contains colors only.')}
  ${group('',`<div class="row"><span class="tx"><b>Reset to FluidGallery default</b></span><button class="btn sm" id="lReset">Reset</button></div>`)}`}
function themeCode(){const L=S.look;return `fg1-${L.acc.slice(1)}-${L.surf}${L.surf==='custom'?'.'+L.bgc.slice(1):''}-${L.oled?1:0}-${L.radius}`}
function bindLook(m){const L=S.look;const re=()=>{applyLook();vSettings(m)};
  $$('#looks [data-l]',m).forEach(b=>b.onclick=()=>{const l=LOOKS.find(x=>x[0]===b.dataset.l);L.preset=b.dataset.l;if(l){L.acc=l[2];L.surf=l[3]==='oled'?'neutral':l[3];L.oled=l[3]==='oled';if(l[3]==='oled')setTheme('dark')}re()});
  const setAcc=v=>{if(/^#[0-9a-f]{6}$/i.test(v)){L.acc=v.toLowerCase();L.preset='custom';re()}};
  $('#lAcc',m).oninput=e=>{L.acc=e.target.value;L.preset='custom';applyLook()};$('#lAcc',m).onchange=e=>setAcc(e.target.value);
  $('#lHex',m).onchange=e=>{const v=e.target.value.trim();setAcc(v.startsWith('#')?v:'#'+v)};
  $$('[data-sw]',m).forEach(b=>b.onclick=()=>setAcc(b.dataset.sw));
  $$('#lSurf button',m).forEach(b=>b.onclick=()=>{L.surf=b.dataset.v;L.preset='custom';re()});
  $('#lBg',m)?.addEventListener('change',e=>{L.bgc=e.target.value;re()});
  $('#lOled',m).onclick=()=>{L.oled=!L.oled;L.preset='custom';re();if(L.oled&&S.theme==='light')toast('Shows in dark mode')};
  $('#lRad',m).oninput=e=>{L.radius=+e.target.value;applyLook();$('#lRad',m).closest('.row').querySelector('small').textContent=L.radius+'px'};$('#lRad',m).onchange=re;
  $('#lYou',m)?.addEventListener('click',()=>{L.you=!L.you;if(L.you){L.acc='#3f7d5c';L.surf='tinted';L.preset='custom'}re()});
  $('#lCopy',m).onclick=()=>copy(themeCode(),'Theme code copied');
  $('#lPaste',m).onclick=()=>promptBox('Paste a theme code','fg1-e0603a-warm-0-18',v=>{const p=v.split('-');if(p[0]!=='fg1'||!/^[0-9a-f]{6}$/i.test(p[1]||''))return toast('That isn’t a FluidGallery theme code');L.acc='#'+p[1];const [sf,bc]=(p[2]||'neutral').split('.');L.surf=sf;if(bc)L.bgc='#'+bc;L.oled=p[3]==='1';L.radius=+(p[4]||14);L.preset='custom';re();toast('Theme applied')});
  $('#lReset',m).onclick=()=>{Object.assign(L,{preset:'fluid',acc:'#0b62f5',surf:'neutral',oled:false,radius:14,you:false});re()};
}
/* ================= v6: onboarding, resets ================= */
/* ---------- defaults snapshot (taken at start-up, before any change) ---------- */
const clone=o=>o===undefined?undefined:JSON.parse(JSON.stringify(o));
const DEF={theme:S.theme,look:clone(S.look),ui:clone(S.ui),ai:clone(S.ai),priv:clone(S.priv),bk:clone(S.bk),bk2:clone(S.bk2),upd:clone(S.upd),tor:S.tor,decoyCfg:clone({...S.decoyCfg,picked:[]}),bkInc:clone(S.bkInc)};
const pickKeys=(src,keys)=>Object.fromEntries(keys.filter(k=>k in src).map(k=>[k,clone(src[k])]));
const RESETS={
 appearance:['Appearance and themes','Theme, colors, text size and motion',()=>{setTheme(DEF.theme);Object.assign(S.look,clone(DEF.look));Object.assign(S.ui,clone(DEF.ui));$('#app').classList.remove('big','still');applyLook()}],
 library:['Library and folders','Watched folders, Live photo and RAW pairing, and what happens after saving an edit',()=>{S.ui.stayEdit=false}],
 ai:['Smart features','Turns every smart feature back on. Face and object data is kept.',()=>Object.assign(S.ai,clone(DEF.ai))],
 lang:['Language and shortcuts','Language and every keyboard shortcut',()=>{}],
 meta:['Metadata','What gets removed from new photos and when sharing',()=>Object.assign(S.priv,pickKeys(DEF.priv,['stripNew','stripLevel','stripBefore','shareStrip']))],
 hide:['Hidden photos','Auto-hide, screenshot blocking, fingerprint and suggestions. Hidden photos stay hidden.',()=>Object.assign(S.priv,pickKeys(DEF.priv,['autoHide','blockShots','hidBio','sens']))],
 lock:['App lock','When it locks, fingerprint, wrong-try waits and the erase rule. Your PIN stays the same.',()=>{Object.assign(S.priv,pickKeys(DEF.priv,['lockStart','lockAfter','bio','erase10']));Object.assign(S.lo,{free:5,base:30,mult:2,max:900,eraseN:10})}],
 decoy:['Decoy and panic','Decoy photo rules and switches. Your decoy and panic PINs stay the same.',()=>{Object.assign(S.priv,pickKeys(DEF.priv,['decoy','panic','decoyAlways']));Object.assign(S.decoyCfg,clone(DEF.decoyCfg),{picked:new Set()});DECOY_PREVIEW=null}],
 net:['Network','Offline mode, Tor and map tiles',()=>{S.priv.offline=DEF.priv.offline;S.tor=DEF.tor}],
 free:['Free up space','Copies needed, waiting time and previews',()=>Object.assign(S.bk,pickKeys(DEF.bk,['autoFree','min','keepPreview']))],
 sched:['Schedule and conditions','Wi-Fi, charging, parallel uploads and bandwidth. Each destination’s own schedule is kept.',()=>{Object.assign(S.bk,pickKeys(DEF.bk,['wifi','charging','verify']));Object.assign(S.bk2,clone(DEF.bk2))}],
 what:['What’s in your backups','Back to an exact copy of everything',()=>Object.assign(S.bkInc,clone(DEF.bkInc))],
 updates:['Automatic updates','How often to check, what to do and the channel',()=>Object.assign(S.upd,clone(DEF.upd))],
};
const SUBRESET={'settings/library':'library','settings/ai':'ai','settings/lang':'lang','privacy/meta':'meta','privacy/hide':'hide','privacy/lock':'lock','privacy/decoy':'decoy','privacy/net':'net','backup/free':'free','backup/sched':'sched','backup/what':'what','about/':'updates'};
function resetRow(k){const r=RESETS[k];return group('',`<div class="row"><span class="tx"><b>Reset ${r[0].toLowerCase()} to defaults</b><small>${r[1]}</small></span><button class="btn sm" data-reset="${k}">${ic('refresh')} Reset</button></div>`)}
function bindReset(m){$$('[data-reset]',m).forEach(b=>b.onclick=()=>{const k=b.dataset.reset,r=RESETS[k];confirmBox(`Reset ${r[0].toLowerCase()}?`,`${r[1]}. Everything else stays as it is.`,'Reset',()=>{r[2]();route();toast(`${r[0]} back to defaults`)},false)})}
function injectReset(m){const k=SUBRESET[`${S.view}/${S.sub||''}`];const pad=$('.pad',m);if(!k||!pad||$('[data-reset]',m))return;pad.insertAdjacentHTML('beforeend',resetRow(k));bindReset(m)}
['vSettings','vPrivacy','vBackup','vAbout'].forEach(n=>{const f=window[n];window[n]=function(m){f(m);injectReset(m);if(n==='vSettings')settingsExtras(m)}});
function settingsExtras(m){
  const pad=$('.pad',m);if(!pad)return;
  if(!S.sub){pad.insertAdjacentHTML('beforeend',group('Help',`<button class="row nav-row" id="replayOnb">${tileIc('about','sparkle')}<span class="tx"><b>Replay the welcome tour</b><small>The animated intro from the first start</small></span><span class="chev">${ic('right',18)}</span></button>`+navRow('reset','dan','refresh','Reset','Settings, data, or everything')));
    $('#replayOnb',m).onclick=()=>onboarding(0);bindSub(m,vSettings)}
  else if(S.sub==='reset'){pad.innerHTML=`${subHead('Reset','Settings')}
    ${group('Settings',`<div class="row"><span class="tx"><b>Reset all settings</b><small>Every setting goes back to its default. Photos, albums, hidden items, backups, linked devices and your PINs are kept.</small></span><button class="btn sm" id="rsAll">Reset settings</button></div>
     <div class="row"><span class="tx"><b>Export settings</b><small>A file you can import on another device. No photos, PINs or keys.</small></span><button class="btn sm" id="rsExp">${ic('download')} Export</button></div>
     <div class="row"><span class="tx"><b>Import settings</b></span><button class="btn sm" id="rsImp">${ic('upload')} Import</button></div>`,'Each section also has its own Reset at the bottom of its page.')}
    ${group('Data',`<div class="row"><span class="tx"><b>Reset all data</b><small>Start over: settings, albums, people names, captions, search index, linked devices and backup setup. You choose whether photos and videos stay.</small></span><button class="btn sm dan" id="rsData">Reset data…</button></div>`)}`;
    $('#subBack',m).onclick=()=>{S.sub='';vSettings(m)};
    $('#rsAll',m).onclick=()=>confirmBox('Reset all settings?','Every setting goes back to its default. Your photos, albums, hidden items, backups, linked devices and PINs stay.','Reset settings',()=>{Object.values(RESETS).forEach(r=>r[2]());route();toast('All settings back to defaults')});
    $('#rsExp',m).onclick=()=>toast('Saved fluidgallery-settings.json');$('#rsImp',m).onclick=()=>toast('Pick a fluidgallery-settings.json file');
    $('#rsData',m).onclick=mResetData}
}
function mResetData(){let keep=true,bk=false;
  modal(`<header><h2>Reset all data</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <div class="choice" id="rdK"><button data-v="keep" class="on"><b>Keep my photos and videos</b><small>They stay on this device. Everything FluidGallery added is removed.</small></button><button data-v="all"><b>Also delete photos and videos</b><small>Removes every photo and video, hidden ones too, from this device.</small></button></div>
   <div class="panel" style="margin-bottom:12px">${['Settings and themes','Albums, favorites, captions and people names','Search index, faces and things (rebuilt later)','Linked devices and backup destinations (keys revoked)','Edit history (edited photos keep their current look)'].map(x=>`<div class="row"><span class="dot ok">✓</span><span class="tx">${x}</span></div>`).join('')}<div class="row" id="rdPh"><span class="dot">–</span><span class="tx">Photos and videos on this device are kept</span></div></div>
   <label class="vp-row" style="color:inherit;margin-bottom:12px" id="rdBkL" hidden><input type="checkbox" id="rdBk"> Also delete them from my backups (can’t be undone)</label>
   <div class="field"><label>Type RESET to confirm</label><input class="inp" id="rdT" autocomplete="off" placeholder="RESET"></div>
   <p class="muted" style="font-size:13px;margin:0">You’ll be asked for your PIN. FluidGallery then starts fresh with the welcome tour.</p></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn dan" id="ok" disabled>Reset data</button></footer>`,s=>{
    const upd=()=>{$('#rdPh',s).innerHTML=keep?'<span class="dot">–</span><span class="tx">Photos and videos on this device are kept</span>':`<span class="dot bad">!</span><span class="tx"><b>${fmtN(ITEMS.length)} photos and videos are deleted from this device</b>${bk?' and from every backup':''}</span>`;$('#rdBkL',s).hidden=keep;$('#ok',s).disabled=$('#rdT',s).value.trim().toUpperCase()!=='RESET';$('#ok',s).textContent=keep?'Reset data':'Reset and delete photos'};
    $$('#rdK button',s).forEach(b=>b.onclick=()=>{keep=b.dataset.v==='keep';$$('#rdK button',s).forEach(x=>x.classList.toggle('on',x===b));upd()});
    $('#rdBk',s).onchange=e=>{bk=e.target.checked;upd()};$('#rdT',s).oninput=upd;
    $('#ok',s).onclick=()=>{closeModal();Object.values(RESETS).forEach(r=>r[2]());ALBUMS.length=0;if(!keep){S.wiped=true}S.view='library';shell();toast(keep?'Data reset. Your photos are still here.':'Everything was reset');setTimeout(()=>onboarding(0),500)}});
}

/* ---------- system permission prompts (look like the OS's own) ---------- */
S.perm=S.perm||{photos:null,notif:null,web:null};
function sysPrompt(icon,title,btns,cb,web){const s=document.createElement('div');s.className='sysp-scrim'+(web?' web':'');
  s.innerHTML=`<div class="sysp" role="alertdialog" aria-modal="true">${web?`<div class="sysp-site">${ic('lock',13)} fluidgallery.app</div>`:`<div class="sysp-ic">${ic(icon,26)}</div>`}<h3>${title}</h3><div class="sysp-b">${btns.map((b,i)=>`<button data-i="${i}">${b}</button>`).join('')}</div></div>`;
  $('#app').append(s);$$('[data-i]',s).forEach(b=>b.onclick=()=>{s.remove();cb(+b.dataset.i)})}
function obLibChoice(o){const b=$('#obLib button.on',o);return b?[...$$('#obLib button',o)].indexOf(b):0}
function obAskLibrary(o,next){const c=obLibChoice(o);
  if(c===2)return next();
  if(S.plat==='android'&&!S.tv){if(S.perm.photos)return next();
    return sysPrompt('photos','Allow <b>FluidGallery</b> to access photos and videos on this device?',['Allow all','Select photos and videos','Don’t allow'],i=>{
      S.perm.photos=['all','some','no'][i];
      if(i===1)toast('Android’s photo picker opens. FluidGallery only sees what you pick.');
      if(i===2){const n=$('.ob-note',o);if(n){n.innerHTML='<b>FluidGallery can’t see your photos yet.</b> It starts empty. You can allow access later in Settings › Privacy, or Android settings.';n.classList.add('warn')}S.perm.photos=null;return setTimeout(next,1400)}
      next()})}
  if(S.plat==='web'){if(S.perm.web)return next();
    return sysPrompt('','Let <b>fluidgallery.app</b> view files in “Pictures”?<small>The site will be able to see all files in this folder while it’s open. FluidGallery keeps them on this device.</small>',['View files','Cancel'],i=>{if(i===0){S.perm.web='yes';next()}else toast('No folder chosen. You can pick one later.')},true)}
  next()}
function obAskNotif(o,next){const sel=$('[data-bk].on',o);if(S.plat!=='android'||!sel||sel.dataset.bk==='x'||S.perm.notif)return next();
  sysPrompt('bell','Allow <b>FluidGallery</b> to send you notifications?<small>Used only to show backup progress, so Android doesn’t stop it in the background.</small>',['Allow','Don’t allow'],i=>{S.perm.notif=i===0?'yes':'no';if(i===1)toast('Backups still run while FluidGallery is open');next()})}
/* ---------- onboarding ---------- */
let OB=0;
const OBS=[
 {k:'welcome',t:'Welcome to FluidGallery',p:'A fast, private home for your photos and videos. Open source, no ads, no tracking.'},
 {k:'private',t:'Private by design',p:'Everything runs on your devices. Faces and things are recognized offline. Backups are encrypted before they leave.'},
 {k:'library',t:'Bring in your photos',p:'Use what’s already on this device, or pick the folders to watch.'},
 {k:'backup',t:'Back up, then free up space',p:'Keep copies on your own server, a drive or any cloud. Photos leave this device only after enough copies are confirmed.'},
 {k:'lock',t:'Lock it your way',p:'A PIN or password keeps FluidGallery private. You can add a decoy PIN and hide photos later.'},
 {k:'smart',t:'Smart, and still offline',p:'Find people, pets and things without anything being uploaded. Turn any of it off.'},
 {k:'look',t:'Make it yours',p:'Pick light or dark and a color. Change it any time in Settings.'},
 {k:'done',t:'You’re all set',p:'Your library is ready. Replay this tour any time in Settings, under Help.'}];
function obVisual(k){
  const tiles=n=>ITEMS.filter(i=>i.type==='photo'&&i.k!=='doc').slice(0,n);
  if(k==='welcome')return `<div class="obv"><div class="ob-stage"><div class="ob-float">${tiles(6).map((it,i)=>`<div class="obt f${i}">${ph(it)}</div>`).join('')}</div><div class="ob-logo">${logo(104)}</div></div></div>`;
  if(k==='private')return `<div class="obv"><div class="ob-stage"><div class="ob-vault"><div class="ob-shield">${ic('shield',64)}</div>${tiles(5).map((it,i)=>`<div class="obt v${i}">${ph(it)}</div>`).join('')}</div><div class="ob-chips">${['On this device','Encrypted','No tracking','Open source'].map((c,i)=>`<span class="chip" style="animation-delay:${.6+i*.25}s">${ic('check',14)} ${c}</span>`).join('')}</div></div></div>`;
  if(k==='library')return `<div class="obv"><div class="ob-stage"><div class="ob-grid">${tiles(16).map((it,i)=>`<div class="obt" style="animation-delay:${i*70}ms">${ph(it)}</div>`).join('')}</div><div class="ob-count"><b id="obN">0</b> photos and videos found</div></div></div>`;
  if(k==='backup')return `<div class="obv"><div class="ob-stage"><div class="ob-bk"><div class="obt big">${ph(tiles(1)[0])}<span class="bk ok ob-badge">${ic('cloudok',13)}</span></div><div class="ob-lines"><i></i><i></i></div><div class="ob-dests"><span>${ic('server',26)}<small>Home server</small></span><span>${ic('cloud',26)}<small>Cloud</small></span></div></div><div class="ob-copies">Copies confirmed <b class="ob-c">0</b> of ${S.bk.min}</div></div></div>`;
  if(k==='lock')return `<div class="obv"><div class="ob-stage"><div class="ob-lock">${ic('lock',54)}<div class="dots ob-dots"><i></i><i></i><i></i><i></i></div></div></div></div>`;
  if(k==='smart'){const it=ITEMS.find(i=>i.k==='portrait');return `<div class="obv"><div class="ob-stage"><div class="ob-scan">${ph(it)}<div class="ob-line"></div><div class="ob-box b1"><span>${esc(PEOPLE[it.p[0]||0].n.split(' ')[0])}</span></div><div class="ob-box b2"><span>Sky</span></div></div></div></div>`}
  if(k==='look')return `<div class="obv"><div class="ob-stage"><div class="ob-mini"><div class="m-side"><i></i><i></i><i></i></div><div class="m-main"><div class="m-bar"></div><div class="m-grid">${tiles(9).map(it=>`<div>${ph(it)}</div>`).join('')}</div><div class="m-btn"></div></div></div></div></div>`;
  return `<div class="obv"><div class="ob-stage"><div class="ob-burst">${tiles(10).map((it,i)=>`<div class="obt b${i}">${ph(it)}</div>`).join('')}<div class="ob-logo sm">${logo(80)}</div></div></div></div>`;
}
function obControls(k){
  if(k==='welcome')return `<button class="btn ghost" id="obRestore">${ic('devices')} I already use FluidGallery</button><p class="muted ob-note">Restore from a backup, or link to your other device.</p>`;
  if(k==='private')return `<div class="panel">${swRow('obStrip',S.priv.stripNew,'Remove location from new photos','You can still keep it per photo')}${swRow('obOff',S.priv.offline,'Start in offline mode','No connections at all until you turn it off')}</div>`;
  if(k==='library'&&S.tv)return `<div class="seg wide" id="obLib" data-pick><button class="on">From my server</button><button>From my phone</button><button>A USB drive</button></div><p class="muted ob-note">A TV has no camera roll. Show photos from your FluidGallery server, a linked phone, or a drive plugged into the TV.</p>`;
  if(k==='library')return `<div class="seg wide" id="obLib" data-pick><button class="on">${S.plat==='android'?'All photos and videos':'My Pictures folder'}</button><button>Choose folders</button><button>Start empty</button></div><p class="muted ob-note">${S.plat==='android'?'Android will ask once for access to photos and videos.':'Nothing is copied. FluidGallery reads the folders where they are.'}</p>`;
  if(k==='backup')return `<div class="ob-opts">${[['server','Home server'],['cloud','Cloud storage'],['folder','Drive or folder'],['x','Later']].map((o,i)=>`<button class="ob-opt ${i===3?'on':''}" data-bk="${o[0]}">${o[0]==='x'?ic('right',20):ic(o[0],20)}<span>${o[1]}</span></button>`).join('')}</div><div class="row ob-row"><span class="tx"><b>Copies before freeing space</b></span><span class="stepper"><button class="ib" id="obM" aria-label="Fewer">−</button><b id="obMin">${S.bk.min}</b><button class="ib" id="obP" aria-label="More">+</button></span></div>`;
  if(k==='lock')return `<div class="seg wide" id="obLk" data-pick><button class="on">PIN</button><button>Password</button><button>No lock</button></div><div class="vp-line" style="margin-top:12px"><button class="btn pri" id="obPin">${ic('key')} Set a PIN</button>${S.plat==='android'||S.plat==='windows'?`<label class="vp-row" style="color:inherit"><input type="checkbox" checked> Also allow ${S.plat==='windows'?'Windows Hello':'fingerprint'}</label>`:''}</div>`;
  if(k==='smart')return `<div class="panel">${[['faces','People and pets','4 MB'],['objects','Things and places','6 MB'],['similar','Similar photos','Built in']].map(a=>swRow('ob_'+a[0],S.ai[a[0]],a[1],a[2])).join('')}</div>`;
  if(k==='look')return `<div class="seg wide" id="obMode">${['system','light','dark'].map(t=>`<button data-v="${t}" class="${S.theme===t?'on':''}">${t==='system'?'Match system':t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div><div class="swatches" id="obSw" style="margin-top:14px">${LOOKS.slice(0,8).map(l=>`<button data-l="${l[0]}" style="background:${l[2]}" class="${S.look.preset===l[0]?'on':''}" aria-label="${l[1]}"></button>`).join('')}</div>`;
  if(k==='done')return `<ul class="ob-sum">${[['Library',S.plat==='android'?({all:'All photos and videos',some:'Selected photos only'}[S.perm.photos]||'Empty, no access yet'):'My Pictures folder'],['Backups',`${S.bk.min} copies before freeing space`],['Lock','PIN'],['Smart features',Object.values(S.ai).filter(Boolean).length+' on']].map(r=>`<li><span class="muted">${r[0]}</span><b>${r[1]}</b></li>`).join('')}</ul>`;
  return '';
}
function onboarding(i){OB=Math.max(0,Math.min(OBS.length-1,i));const s=OBS[OB],last=OB===OBS.length-1;
  const ex=$('#ov.onb'),html=(`<div class="ob-top"><span class="ob-step">${OB+1} of ${OBS.length}</span><button class="btn ghost sm" id="obSkip" ${last?'style="visibility:hidden"':''}>Skip</button></div>
   <div class="ob-body k-${s.k}">${obVisual(s.k)}<div class="ob-text"><h1>${s.t}</h1><p>${s.p}</p><div class="ob-ctl">${obControls(s.k)}</div></div></div>
   <div class="ob-foot"><button class="btn" id="obBack" ${OB?'':'style="visibility:hidden"'}>${ic('left')} Back</button><div class="ob-dots2">${OBS.map((_,j)=>`<button class="${j===OB?'on':''}" data-j="${j}" aria-label="Step ${j+1}"></button>`).join('')}</div><button class="btn pri" id="obNext">${OB===0?'Get started':last?'Open my library':'Continue'} ${last?'':ic('right')}</button></div>`);const o=ex||overlay('onb','');o.innerHTML=html;o.classList.toggle('stepped',!!ex);
  const finish=()=>{S.onbDone=true;try{sessionStorage.setItem('fg-onb','1')}catch(e){}closeOv();S.view='library';shell()};
  $('#obNext',o).onclick=()=>{if(last)return finish();const go_=()=>onboarding(OB+1);if(s.k==='library')return obAskLibrary(o,go_);if(s.k==='backup')return obAskNotif(o,go_);go_()};$('#obBack',o).onclick=()=>onboarding(OB-1);$('#obSkip',o).onclick=()=>{if(!last)finish()};
  $$('.ob-dots2 [data-j]',o).forEach(b=>b.onclick=()=>onboarding(+b.dataset.j));
  $$('[data-pick]',o).forEach(g=>g.onclick=e=>{const b=e.target.closest('button');if(b)$$('button',g).forEach(x=>x.classList.toggle('on',x===b))});
  $$('.ob-ctl .sw',o).forEach(x=>x.addEventListener('click',()=>x.classList.toggle('on')));
  $('#obRestore',o)?.addEventListener('click',()=>mRestore(true));
  $('#obStrip',o)?.addEventListener('click',()=>S.priv.stripNew=!S.priv.stripNew);$('#obOff',o)?.addEventListener('click',()=>S.priv.offline=!S.priv.offline);
  $$('[data-bk]',o).forEach(b=>b.onclick=()=>{$$('[data-bk]',o).forEach(x=>x.classList.toggle('on',x===b));if(b.dataset.bk!=='x')toast('You can finish setting this up right after the tour')});
  $('#obM',o)?.addEventListener('click',()=>{S.bk.min=Math.max(1,S.bk.min-1);$('#obMin',o).textContent=S.bk.min});$('#obP',o)?.addEventListener('click',()=>{S.bk.min=Math.min(3,S.bk.min+1);$('#obMin',o).textContent=S.bk.min});
  $('#obPin',o)?.addEventListener('click',()=>mSetSecret('main'));
  Object.keys(S.ai).forEach(k=>$('#ob_'+k,o)?.addEventListener('click',()=>S.ai[k]=!S.ai[k]));
  $$('#obMode button',o).forEach(b=>b.onclick=()=>{setTheme(b.dataset.v);$$('#obMode button',o).forEach(x=>x.classList.toggle('on',x===b))});
  $$('#obSw [data-l]',o).forEach(b=>b.onclick=()=>{const l=LOOKS.find(x=>x[0]===b.dataset.l);Object.assign(S.look,{preset:l[0],acc:l[2],surf:l[3]==='oled'?'neutral':l[3],oled:l[3]==='oled'});applyLook();$$('#obSw button',o).forEach(x=>x.classList.toggle('on',x===b))});
  const n=$('#obN',o);if(n){const tot=ITEMS.length;let v=0;const t=setInterval(()=>{v=Math.min(tot,v+Math.ceil(tot/40));if(!document.body.contains(n))return clearInterval(t);n.textContent=fmtN(v);if(v>=tot)clearInterval(t)},30)}
  const c=$('.ob-c',o);if(c){let v=0;const t=setInterval(()=>{if(!document.body.contains(c))return clearInterval(t);v++;c.textContent=Math.min(v,S.bk.min);if(v>=S.bk.min)clearInterval(t)},900)}
  o.onkeydown=null;requestAnimationFrame(obFit);
}
function obFit(){const v=$('#ov.onb .obv'),st=v&&$('.ob-stage',v);if(!st)return;const ph=$('#app').classList.contains('sm')||v.closest('.ov').clientWidth<=760;const k=Math.min(ph?1:1.15,(v.clientWidth-8)/340,(v.clientHeight-4)/340);st.style.setProperty('--s',Math.max(.45,k).toFixed(3))}
addEventListener('resize',()=>obFit());
addEventListener('keydown',e=>{if(!$('#ov.onb')||$('#scrim'))return;if(e.key==='ArrowRight')onboarding(OB+1);else if(e.key==='ArrowLeft')onboarding(OB-1)});
/* ================= v7: what goes into backups, and restore ================= */
const BKINC=[
 ['Your photos',[
  ['photos','Photos and videos','Always included',1],
  ['orig','Originals and edit history','Restored photos keep their edits, and you can still undo them',0,'+3%'],
  ['live','Live and motion photos','The motion part and its pairing with the still',0,'+6%'],
  ['raw','RAW and JPEG pairs','Kept together as one item',0,'+18%'],
  ['trash','Recently deleted','Items still in the bin come back to the bin',0,'+1%']]],
 ['How you organized them',[
  ['albums','Albums and favorites','Album order, covers, shared album links, favorites and ratings'],
  ['captions','Captions and notes','Everything you wrote on a photo'],
  ['fixes','Dates and places you fixed','Your corrections win over the camera’s data'],
  ['stacks','Stacks and bursts','Grouped bursts, picks and similar-photo stacks']]],
 ['What FluidGallery found',[
  ['people','People and pets','Names, merged faces, “not this person” fixes and hidden people'],
  ['things','Things and places','Your custom labels and corrections. Found labels are rebuilt if left out.'],
  ['index','Search index and face data','Restores instantly instead of rescanning for hours',0,'+0.4%']]],
 ['Private',[
  ['hidden','Hidden photos','Stay encrypted with your hidden-photos PIN. Without it nobody can open them, not even from the backup.'],
  ['decoy','Decoy and panic setup','Decoy photo rules. PINs are never stored, only a check value.',0,'',1]]],
 ['App',[
  ['settings','Settings and themes','Every setting, theme and keyboard shortcut'],
  ['devices','Linked devices and destinations','The list and their schedules. Keys must be re-approved after a restore.']]]];
const BKALL=BKINC.flatMap(g=>g[1]);
const BKPRE={exact:['Exact copy','Everything, so a restore looks just like before',BKALL.filter(r=>!r[5]).map(r=>r[0])],
 organized:['Photos and organizing','Photos, albums, people and fixes. No settings or devices.',['photos','orig','live','raw','albums','captions','fixes','stacks','people','things','hidden']],
 photos:['Photos only','Smallest. Albums, people and tags are not kept.',['photos','live']]};
function bkPreset(){const on=BKALL.filter(r=>S.bkInc[r[0]]&&!r[5]).map(r=>r[0]).sort().join();return Object.keys(BKPRE).find(k=>BKPRE[k][2].slice().sort().join()===on)||'custom'}
function bkIncSummary(){const p=bkPreset();return p==='custom'?`Custom · ${BKALL.filter(r=>S.bkInc[r[0]]).length} of ${BKALL.length}`:BKPRE[p][0]}
function bkIncHTML(){return BKINC.map(([g,rows])=>group(g,rows.map(r=>`<div class="row"><span class="tx"><b>${r[1]}${r[4]?` <span class="muted" style="font-weight:400;font-size:12px">${r[4]}</span>`:''}${r[5]?' <span class="tag">Off by default</span>':''}</b><small>${r[2]}</small></span>${sw(!!S.bkInc[r[0]],'bi_'+r[0],r[3]?'disabled':'')}</div>`).join(''))).join('')}
function vBkWhat(){const p=bkPreset();
  return `${subHead('What’s in your backups','Backup')}
   <p class="muted" style="margin:0 0 12px">Choose what a backup carries, so a restore brings back exactly what you had.</p>
   <div class="choice c3" id="biPre">${Object.entries(BKPRE).map(([k,v])=>`<button data-p="${k}" class="${p===k?'on':''}"><b>${v[0]}</b><small>${v[1]}</small></button>`).join('')}</div>
   ${p==='custom'?`<p class="muted" style="margin:-4px 0 12px;font-size:13px">Custom choice, set below.</p>`:''}
   ${bkIncHTML()}
   ${group('',`<div class="row"><span class="tx"><b>Each destination can be different</b><small>For example everything on your server, photos only on a friend’s drive. Set it on the destination’s page.</small></span><button class="btn sm" data-sub="go:dests">Destinations</button></div>`,'Everything is encrypted on this device before it’s sent. Organizing data is a few MB, so an exact copy costs almost nothing extra.')}`}
function bindBkWhat(m,rerender){
  $$('#biPre [data-p]',m).forEach(b=>b.onclick=()=>{const on=BKPRE[b.dataset.p][2];BKALL.forEach(r=>{if(!r[5])S.bkInc[r[0]]=on.includes(r[0])});rerender()});
  BKALL.forEach(r=>$('#bi_'+r[0],m)?.addEventListener('click',()=>{if(r[3])return;S.bkInc[r[0]]=!S.bkInc[r[0]];if(r[0]==='decoy'&&S.bkInc.decoy)toast('Anyone with this backup and its password could tell a decoy exists');rerender()}))}
/* ---------- restore (v7.1: first-time restore takes server details or a file) ---------- */
const RSRC={server:['server','FluidGallery server','Your own server or NAS'],s3:['cloud','Cloud storage','B2, S3, R2, Wasabi, MinIO'],remote:['folder','SFTP, WebDAV or SMB','Any server you can log in to'],file:['download','Backup file or drive','A .fgb file, folder or USB drive']};
function rsFields(t){const f=(l,ph,id,type='text')=>`<div class="field"><label>${l}</label><input class="inp" id="${id}" type="${type}" placeholder="${ph}" autocomplete="off"></div>`;
  if(t==='server')return `${f('Server address','https://photos.example.home or 192.168.1.40:8787','rsAddr')}
   <div class="seg wide" id="rsAuth" style="margin-bottom:10px"><button class="on" data-a="pw">Username and password</button><button data-a="code">Pairing code</button></div>
   <div id="rsAuthF"><div class="grid2">${f('Username','your name on the server','rsUser')}${f('Password','••••••••','rsPw','password')}</div></div>`;
  if(t==='s3')return `<div class="grid2"><div class="field"><label>Provider</label><select class="inp" id="rsProv">${['Backblaze B2','Amazon S3','Cloudflare R2','Wasabi','MinIO','Other S3-compatible'].map(x=>`<option>${x}</option>`).join('')}</select></div>${f('Endpoint','s3.us-west-000.backblazeb2.example','rsEnd')}</div>
   <div class="grid2">${f('Bucket','my-photos','rsBucket')}${f('Folder in bucket (optional)','fluidgallery/','rsPre')}</div>
   <div class="grid2">${f('Access key ID','key ID','rsKey')}${f('Secret key','••••••••','rsSec','password')}</div>`;
  if(t==='remote')return `<div class="grid2"><div class="field"><label>Type</label><select class="inp" id="rsProto"><option>SFTP</option><option>WebDAV</option><option>SMB (Windows share)</option></select></div>${f('Host','nas.local','rsHost')}</div>
   <div class="grid2">${f('Port','22','rsPort')}${f('Folder','/backups/fluidgallery','rsPath')}</div>
   <div class="grid2">${f('Username','username','rsUser')}${f('Password','••••••••','rsPw','password')}</div><button class="btn sm ghost" id="rsKeyF" style="margin-bottom:10px">${ic('key')} Use a key file instead</button>`;
  return `<div class="drop" id="rsDrop">${ic('download',28)}<b>Choose a backup file or folder</b><small>A .fgb file, an exported folder, or a USB drive. ${S.plat==='android'?'Works with USB-C drives and SD cards.':'You can also drop it here.'}</small><button class="btn sm" id="rsPick">Choose…</button></div>`}
function mRestore(fromOnb){let mode='merge',src=fromOnb?'other':'known',typ='server',found=false;const snaps=['Today 6:21 PM','Yesterday 6:02 PM','Dec 1 (weekly)','Nov 1 (monthly)'];
  const inB=BKALL.filter(r=>S.bkInc[r[0]]),pick=Object.fromEntries(inB.map(r=>[r[0],true]));
  modal(`<header><h2>Restore from a backup</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body" id="rsBody"></div>
   <footer>${fromOnb?`<button class="btn ghost" id="rsLink">Link a device instead</button>`:''}<button class="btn" id="rsDry" hidden>Dry run</button><button class="btn pri" id="ok">Connect</button></footer>`,s=>{
   const body=$('#rsBody',s);
   const draw=()=>{const known=src==='known',ready=found||known;
    body.innerHTML=`${!fromOnb?`<div class="field"><label>From</label><select class="inp" id="rsSrc">${S.dests.slice(0,6).map((d,i)=>`<option value="${i}">${esc(d.name)}</option>`).join('')}<option value="other" ${src==='other'?'selected':''}>Somewhere else…</option></select></div>`:`<p class="muted" style="margin:0 0 12px">Where is your backup? FluidGallery connects, checks it, and shows what’s inside before anything is restored.</p>`}
     ${known?'':`<div class="rs-types" id="rsType">${Object.entries(RSRC).map(([k,v])=>`<button data-t="${k}" class="${typ===k?'on':''}">${ic(v[0],20)}<b>${v[1]}</b><small>${v[2]}</small></button>`).join('')}</div>
     <div id="rsF">${rsFields(typ)}</div>
     <div class="field"><label>Backup password or recovery key</label><input class="inp" id="rsPass" type="password" placeholder="The password you set when backups were turned on" autocomplete="off"><small class="muted" style="font-size:12px">Backups are encrypted on your device, so the server alone can’t open them.</small></div>`}
     <div id="rsFound">${ready?`<div class="banner ok rs-ok">${ic('cloudok')}<div><b>${known?'Backup ready':'Found your backup'}</b> · ${fmtN(4532)} photos and videos, 182 GB, last made today 6:21 PM</div></div>
      <div class="field"><label>Version</label><select class="inp" id="rsSnap">${snaps.map(x=>`<option>${x}</option>`).join('')}</select></div>
      <div class="choice" id="rsMode"><button data-v="merge" class="${mode==='merge'?'on':''}"><b>Add to what’s here</b><small>Nothing on this device is removed. Duplicates are skipped.</small></button><button data-v="replace" class="${mode==='replace'?'on':''}"><b>Exactly like the backup</b><small>This device ends up the same as when the backup was made.</small></button></div>
      <h3 class="gt" style="margin:4px 0 6px">What to bring back</h3>
      <div class="panel rs-list">${inB.map(r=>`<label class="row"><span class="tx"><b>${r[1]}</b></span><input type="checkbox" data-r="${r[0]}" ${pick[r[0]]?'checked':''} ${r[3]?'disabled':''}></label>`).join('')}</div>
      <p class="muted" style="font-size:13px;margin:8px 0 0">Hidden photos come back locked. You’ll need your hidden-photos PIN to open them.</p>`:''}</div>`;
    $('#ok',s).textContent=ready?'Restore':'Connect';$('#rsDry',s).hidden=!ready;
    $('#rsSrc',s)?.addEventListener('change',e=>{src=e.target.value==='other'?'other':'known';found=false;draw()});
    $$('#rsType [data-t]',s).forEach(b=>b.onclick=()=>{typ=b.dataset.t;found=false;draw()});
    $$('#rsAuth button',s).forEach(b=>b.onclick=()=>{$$('#rsAuth button',s).forEach(x=>x.classList.toggle('on',x===b));$('#rsAuthF',s).innerHTML=b.dataset.a==='code'?`<div class="field"><label>Pairing code</label><input class="inp" id="rsCode" placeholder="The code shown on the server’s admin page" autocomplete="off"></div><button class="btn sm ghost" id="rsQr" style="margin-bottom:10px">${ic('qr')} Scan the server’s QR code</button>`:`<div class="grid2"><div class="field"><label>Username</label><input class="inp" id="rsUser" placeholder="your name on the server"></div><div class="field"><label>Password</label><input class="inp" id="rsPw" type="password" placeholder="••••••••"></div></div>`;$('#rsQr',s)?.addEventListener('click',()=>toast('Camera opens to scan the code'))});
    $('#rsPick',s)?.addEventListener('click',()=>{const d=$('#rsDrop',s);d.innerHTML=`${ic('check',24)}<b>fluidgallery-backup-2026-12-01.fgb</b><small>182 GB · USB drive “PHOTOS”</small><button class="btn sm ghost" id="rsPick2">Change</button>`;d.classList.add('picked');$('#rsPick2',s).onclick=()=>draw()});
    $('#rsKeyF',s)?.addEventListener('click',()=>toast('Pick an SSH key file'));
    $$('#rsMode button',s).forEach(b=>b.onclick=()=>{mode=b.dataset.v;$$('#rsMode button',s).forEach(x=>x.classList.toggle('on',x===b))});
    $$('[data-r]',s).forEach(c=>c.onchange=()=>pick[c.dataset.r]=c.checked)};
   draw();
   $('#rsLink',s)?.addEventListener('click',()=>{closeModal();mLink()});
   $('#rsDry',s).onclick=()=>toast(`Dry run: ${fmtN(4532)} items checked, ${mode==='replace'?'212 would be removed, ':''}38 new, nothing broken`);
   $('#ok',s).onclick=()=>{if(!(found||src==='known')){const b=$('#ok',s);b.disabled=true;b.textContent='Connecting…';setTimeout(()=>{b.disabled=false;found=true;draw();$('#rsFound',s).scrollIntoView({block:'start',behavior:'smooth'})},900);return}
    const v=$('#rsSnap',s).value;closeModal();const n=Object.values(pick).filter(Boolean).length;toast(`Restoring ${n} kinds of data from ${v}…`);setTimeout(()=>toast('Restore finished and checked against the backup'),1600)}});
}
/* ================= v9: people and pets — known / unknown, rename, merge, hide, remove ================= */
const UNK=Array.from({length:12},(_,i)=>({id:i,n:'',count:3+((i*7)%19),h:i*29,skin:['#8d5a3b','#f0c9a6','#b07a52','#c99067','#f3d3bd','#e2b48f'][i%6],shirt:['#d94f4f','#2f5d8a','#e0a526','#3a8f5c','#7a4fb5','#1f8a9a'][i%6],gone:false}));
const PETS=[{n:'Biscuit',k:'pet',h:30,named:true},{n:'',k:'pet',h:200,named:false,count:14}];
let PSEL=null; // selection mode: Set of keys like "k3" (known) or "u5" (unknown)
const pAlive=()=>PEOPLE.map((p,i)=>({...p,i})).filter(p=>!p.gone&&p.into==null);
const unkFace=u=>`<div class="ph" style="background:radial-gradient(circle at 50% 40%,${u.skin} 0 17%,transparent 17.5%),radial-gradient(ellipse at 50% 100%,${u.shirt} 0 38%,transparent 38.5%),linear-gradient(hsl(${u.h},30%,72%),hsl(${u.h},25%,58%))"></div>`;
function pCount(i){return visibleItems().filter(x=>x.p.includes(i)).length}
vPeople=function(m){
  if(S.person!=null&&typeof S.person==='string'&&S.person[0]==='u')return vUnknown(m,+S.person.slice(1));
  if(S.person!=null)return vPerson(m,S.person);
  const known=pAlive().filter(p=>!p.hid),hidden=pAlive().filter(p=>p.hid),unk=UNK.filter(u=>!u.gone&&!u.n);
  const sel=PSEL;const n=sel?sel.size:0;
  const card=(key,face,name,sub,extra='')=>`<div class="face ${sel&&sel.has(key)?'psel':''}" data-pk="${key}" tabindex="0" role="button">${sel?`<span class="pck ${sel.has(key)?'on':''}">${ic('check',14)}</span>`:''}<div class="cv">${face}</div><b style="font-size:14px">${name}</b><br><small class="muted">${sub}</small>${extra}</div>`;
  m.innerHTML=`<div class="pad"><div class="banner info">${ic('shield')}<div style="flex:1">Faces are found and grouped <b>on this device</b>. Nothing is uploaded, and you can turn it off in Settings → Smart features.</div></div>
   <div class="ptools">${sel?`<button class="btn" id="pDone">Done</button><span class="muted">${n} selected</span><span class="grow"></span>
      <button class="btn" id="pMergeSel" ${n<2?'disabled':''}>${ic('merge')} Merge${n>=2?` ${n}`:''}</button><button class="btn" id="pHideSel" ${n?'':'disabled'}>${ic('eyeoff')} Hide</button><button class="btn dan" id="pDelSel" ${n?'':'disabled'}>${ic('trash')} Remove</button>`
     :`<button class="btn" id="pSel">${ic('check')} Select</button><span class="grow"></span>${hidden.length?`<button class="btn ghost" id="pShowHid">${ic('eye')} Hidden people (${hidden.length})</button>`:''}`}</div>
   <div class="sec-h"><h2>Known</h2><span class="muted">${known.length} people</span></div>
   <div class="faces">${known.map(p=>card('k'+p.i,ph({k:'portrait',p:[p.i],h:p.i*40}),esc(p.n),pCount(p.i)+' photos')).join('')||'<p class="muted">No named people yet.</p>'}</div>
   <div class="sec-h"><h2>Unknown</h2><span class="muted">${unk.length} faces without a name · add a name, or merge them into someone you know</span></div>
   <div class="faces">${unk.map(u=>card('u'+u.id,unkFace(u),'<span class="muted">Add a name</span>',u.count+' photos')).join('')||'<p class="muted">Everyone has a name.</p>'}</div>
   <div class="sec-h"><h2>Pets</h2></div>
   <div class="faces">${PETS.filter(p=>!p.gone).map((p,i)=>`<div class="face" data-pet="${i}" tabindex="0" role="button"><div class="cv">${ph({k:'pet',h:p.h,p:[]})}</div><b style="font-size:14px">${p.named?esc(p.n):'<span class="muted">Add a name</span>'}</b><br><small class="muted">${p.named?visibleItems().filter(x=>x.k==='pet').length:p.count} photos</small></div>`).join('')}</div>
   <p class="muted" style="font-size:13px;margin-top:20px">Names, merges and hidden people stay on your devices and go into backups if you choose (Backup › What’s in your backups).</p></div>`;
  $('#pSel',m)?.addEventListener('click',()=>{PSEL=new Set();vPeople(m)});$('#pDone',m)?.addEventListener('click',()=>{PSEL=null;vPeople(m)});
  $('#pShowHid',m)?.addEventListener('click',()=>mHiddenPeople(m));
  $$('[data-pk]',m).forEach(b=>b.onclick=()=>{const k=b.dataset.pk;if(PSEL){PSEL.has(k)?PSEL.delete(k):PSEL.add(k);return vPeople(m)}S.person=k[0]==='k'?+k.slice(1):k;vPeople(m)});
  $$('[data-pet]',m).forEach(b=>b.onclick=()=>{const p=PETS[+b.dataset.pet];if(p.named){go('things');S.thing='pet';vThings($('#main'))}else mName({pet:+b.dataset.pet},m)});
  $('#pMergeSel',m)?.addEventListener('click',()=>mMergeSel(m));
  $('#pHideSel',m)?.addEventListener('click',()=>{PSEL.forEach(k=>{if(k[0]==='k')PEOPLE[+k.slice(1)].hid=true;else UNK[+k.slice(1)].gone=true});toast(`${PSEL.size} hidden from People, search and memories. Photos stay.`);PSEL=null;vPeople(m)});
  $('#pDelSel',m)?.addEventListener('click',()=>{const n=PSEL.size;confirmBox(`Remove ${n} ${n>1?'people':'person'}?`,'Their names and face groups are removed. Photos stay in your library. Faces may be found again unless you also choose Hide.','Remove',()=>{PSEL.forEach(k=>{if(k[0]==='k')PEOPLE[+k.slice(1)].gone=true;else UNK[+k.slice(1)].gone=true});PSEL=null;vPeople(m);toast(`Removed. Photos are still in your library.`)})});
};
function vPerson(m,i){const p=PEOPLE[i];if(!p||p.gone){S.person=null;return vPeople(m)}
  const items=visibleItems().filter(x=>x.p.includes(i));$('#ttl').textContent=p.n;$('#sub').textContent=`${items.length} photos`;
  m.innerHTML=`<div class="pad"><div class="ptools"><button class="btn" id="back">${ic('left')} People</button><span class="grow"></span>
    <button class="btn" id="pRen">${ic('edit')} Rename</button><button class="btn" id="pMerge">${ic('merge')} Merge with…</button><button class="btn" id="pNot">${ic('x')} Not ${esc(p.n.split(' ')[0])}…</button>
    <button class="btn" id="pHide">${ic(p.hid?'eye':'eyeoff')} ${p.hid?'Show':'Hide'}</button><button class="btn dan" id="pDel">${ic('trash')} Remove</button></div>
   ${p.hid?`<div class="banner warn">${ic('eyeoff')}<div>Hidden: ${esc(p.n)} doesn’t show in People, search or memories.</div></div>`:''}
   ${gridHTML(items,'month')}</div>`;
  $('#back',m).onclick=()=>{S.person=null;go('people')};bindGrid($('.pad',m),items,'month');
  $('#pRen',m).onclick=()=>mName({k:i},m);$('#pMerge',m).onclick=()=>mMergeInto(i,m);
  $('#pHide',m).onclick=()=>{p.hid=!p.hid;vPerson(m,i);toast(p.hid?`${p.n} is hidden from People, search and memories`:`${p.n} shows again`)};
  $('#pDel',m).onclick=()=>confirmBox(`Remove ${esc(p.n)}?`,'The name and face group are removed. The photos stay in your library.','Remove',()=>{p.gone=true;S.person=null;go('people');toast(`${p.n} removed. Photos are still in your library.`)});
  $('#pNot',m).onclick=()=>{S.selMode=true;refreshSel&&refreshSel(m);toast(`Pick the photos that aren’t ${p.n.split(' ')[0]}, then choose “Not this person” in the bar`)};
}
function vUnknown(m,id){const u=UNK[id];if(!u||u.gone||u.n){S.person=null;return vPeople(m)}
  const items=visibleItems().filter(x=>x.k==='portrait').slice(id*3,id*3+u.count);$('#ttl').textContent='Who is this?';$('#sub').textContent=`${u.count} photos`;
  m.innerHTML=`<div class="pad"><div class="ptools"><button class="btn" id="back">${ic('left')} People</button><span class="grow"></span>
    <button class="btn pri" id="uName">${ic('edit')} Add a name</button><button class="btn" id="uMerge">${ic('merge')} It’s someone I know…</button><button class="btn" id="uHide">${ic('eyeoff')} Hide</button><button class="btn dan" id="uDel">${ic('trash')} Not a face</button></div>
   ${gridHTML(items,'month')}</div>`;
  $('#back',m).onclick=()=>{S.person=null;go('people')};bindGrid($('.pad',m),items,'month');
  $('#uName',m).onclick=()=>mName({u:id},m);$('#uMerge',m).onclick=()=>mMergeInto('u'+id,m);
  $('#uHide',m).onclick=()=>{u.gone=true;S.person=null;go('people');toast('Hidden. This face won’t be suggested again.')};
  $('#uDel',m).onclick=()=>{u.gone=true;S.person=null;go('people');toast('Removed. Thanks, this helps face grouping on this device.')};
}
function mName(t,m){const cur=t.k!=null?PEOPLE[t.k].n:t.pet!=null?PETS[t.pet].n:'';
  const known=pAlive();
  modal(`<header><h2>${t.k!=null?'Rename':'Add a name'}</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <div class="field"><label>Name</label><input class="inp" id="nmIn" value="${esc(cur)}" placeholder="${t.pet!=null?'Pet’s name':'Name'}" autocomplete="off"></div>
   ${t.u!=null?`<p class="muted" style="font-size:13px;margin:0 0 6px">Or pick someone you already named to merge this face into them:</p><div class="chipset" id="nmSug">${known.map(p=>`<button class="chip" data-i="${p.i}">${esc(p.n)}</button>`).join('')}</div>`:''}</div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok">Save</button></footer>`,s=>{
   const inp=$('#nmIn',s);setTimeout(()=>inp.focus(),30);
   $$('#nmSug [data-i]',s).forEach(b=>b.onclick=()=>{closeModal();UNK[t.u].gone=true;S.person=null;go('people');toast(`Merged into ${PEOPLE[+b.dataset.i].n}`)});
   $('#ok',s).onclick=()=>{const v=inp.value.trim();if(!v)return toast('Type a name');closeModal();
     if(t.k!=null){PEOPLE[t.k].n=v;vPerson(m,t.k)}
     else if(t.pet!=null){PETS[t.pet].n=v;PETS[t.pet].named=true;vPeople(m)}
     else{const ex=pAlive().find(p=>p.n.toLowerCase()===v.toLowerCase());UNK[t.u].gone=true;
       if(ex){toast(`${v} already exists, so this face was merged into them`)}else{PEOPLE.push({n:v,skin:UNK[t.u].skin,shirt:UNK[t.u].shirt});toast(`Named ${v}`)}S.person=null;go('people')}}});
}
function mMergeInto(src,m){const srcName=typeof src==='number'?PEOPLE[src].n:'this face';const list=pAlive().filter(p=>p.i!==src);
  modal(`<header><h2>Merge ${esc(srcName)} with…</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <p class="muted" style="margin-top:0">Pick who this really is. Their photos are combined under one name.</p>
   <div class="faces small">${list.map(p=>`<button class="face" data-to="${p.i}"><div class="cv">${ph({k:'portrait',p:[p.i],h:p.i*40})}</div><b style="font-size:13px">${esc(p.n)}</b></button>`).join('')}</div></div>
   <footer><button class="btn" data-close>Cancel</button></footer>`,s=>{
   $$('[data-to]',s).forEach(b=>b.onclick=()=>{const to=+b.dataset.to;closeModal();doMerge([src],to);S.person=typeof src==='number'?to:null;go('people');if(S.person==null)return;S.person=to;route()})});
}
function doMerge(srcs,to){let n=0;srcs.forEach(s=>{if(typeof s==='number'){ITEMS.forEach(it=>{const k=it.p.indexOf(s);if(k>=0){it.p.splice(k,1);if(!it.p.includes(to))it.p.push(to);n++}});PEOPLE[s].into=to}else UNK[+String(s).slice(1)].gone=true});
  toast(`Merged into ${PEOPLE[to].n}${n?` · ${n} photos moved`:''}. Undo in the next hour from People.`)}
function mMergeSel(m){const ks=[...PSEL];const kn=ks.filter(k=>k[0]==='k').map(k=>+k.slice(1));
  const opts=kn.length?kn:pAlive().map(p=>p.i);
  modal(`<header><h2>Merge ${ks.length} into one</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body">
   <p class="muted" style="margin-top:0">Keep which name?</p><div class="faces small">${opts.map(i=>`<button class="face" data-to="${i}"><div class="cv">${ph({k:'portrait',p:[i],h:i*40})}</div><b style="font-size:13px">${esc(PEOPLE[i].n)}</b></button>`).join('')}</div></div>
   <footer><button class="btn" data-close>Cancel</button></footer>`,s=>{
   $$('[data-to]',s).forEach(b=>b.onclick=()=>{const to=+b.dataset.to;closeModal();doMerge(ks.filter(k=>k!=='k'+to).map(k=>k[0]==='k'?+k.slice(1):k),to);PSEL=null;vPeople(m)})});
}
function mHiddenPeople(m){const h=pAlive().filter(p=>p.hid);
  modal(`<header><h2>Hidden people</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body" style="padding:6px 0">${h.map(p=>`<div class="row"><span class="tx"><b>${esc(p.n)}</b><small>${pCount(p.i)} photos</small></span><button class="btn sm" data-un="${p.i}">Show again</button></div>`).join('')}</div>`,s=>{
   $$('[data-un]',s).forEach(b=>b.onclick=()=>{PEOPLE[+b.dataset.un].hid=false;closeModal();vPeople(m)})});
}
/* ---------- lock screen: PIN or password (FluidTV Launcher style) ---------- */
let LK=null;
function lockScreen(mode){
  LK={mode,kind:'pin',val:'',msg:'',bad:false};drawLock();
}
function drawLock(){
  const p=S.pin,now=Date.now(),wait=p.lockUntil>now?Math.ceil((p.lockUntil-now)/1000):0;
  const isPin=LK.kind==='pin';const n=LK.val.length;
  const counter=isPin?`${n} / 12 digits`:`${n} / 64 characters`;
  const o=overlay('lock',`<div style="width:100%;max-width:380px">${logo(64)}<h2>${LK.mode==='vault'?'Unlock Hidden':LK.mode==='guest'?'Unlock to leave guest view':'FluidGallery is locked'}</h2>
   <div class="seg" id="lkKind" style="margin:10px auto"><button data-v="pin" class="${isPin?'on':''}">PIN</button><button data-v="pw" class="${isPin?'':'on'}">Password</button></div>
   ${isPin?`<div class="dots">${Array.from({length:Math.max(4,n)},(_,i)=>`<i class="${i<n?'f':''}"></i>`).join('')}</div>`:`<input class="inp" type="password" id="lkPw" placeholder="Password" autocomplete="current-password" style="margin:14px auto 6px;display:block" value="${esc(LK.val)}">`}
   <div class="msg">${counter}</div>
   <div class="msg ${LK.bad?'bad':''}" id="lkMsg">${wait?`Too many wrong tries. Try again in ${wait} s.`:esc(LK.msg)}</div>
   ${isPin?`<div class="pad3">${[1,2,3,4,5,6,7,8,9].map(d=>`<button data-d="${d}" ${wait?'disabled':''}>${d}</button>`).join('')}<button data-d="bk" aria-label="Delete">⌫</button><button data-d="0" ${wait?'disabled':''}>0</button><button data-d="ok" aria-label="Unlock" style="background:#0b62f5">${ic('check',26)}</button></div>`:`<button class="btn pri" id="lkGo" style="margin:10px auto" ${wait?'disabled':''}>Unlock</button>`}
   ${S.priv.bio&&!wait&&(LK.mode!=='vault'||S.priv.hidBio)?`<div><button class="btn ghost" style="color:#fff;border-color:rgba(255,255,255,.3);margin-top:16px" id="lkBio">${ic('key')} ${S.plat==='windows'?'Use Windows Hello':'Use fingerprint'}</button></div>`:''}
   <div><button class="btn ghost lk-leave" style="color:#fff;border-color:rgba(255,255,255,.3);margin-top:10px" id="lkCancel">${LK.mode==='app'?(S.tv?'Exit to TV home':S.plat==='android'?'Close app':S.plat==='web'?'Close tab':'Quit FluidGallery'):'Cancel'}</button></div></div>`);
  $$('#lkKind button',o).forEach(b=>b.onclick=()=>{LK.kind=b.dataset.v;LK.val='';LK.msg='';drawLock()});
  $$('[data-d]',o).forEach(b=>b.onclick=()=>lockKey(b.dataset.d));
  if(S.tv&&!isPin){const box=document.createElement('div');box.className='tvkbd';const rows=LK.sym?['1234567890','!@#$%&*?-_','.,:;/()+=\'']:['qwertyuiop','asdfghjkl','zxcvbnm'];
    box.innerHTML=rows.map((r,ri)=>`<div>${r.split('').map((c,ci)=>`<button data-c="${esc(c)}" ${ri+ci===0?'data-first':''}>${LK.shift?c.toUpperCase():c}</button>`).join('')}</div>`).join('')+`<div><button data-c="shift" class="w">${LK.shift?'ABC':'abc'}</button><button data-c="sym" class="w">${LK.sym?'abc':'?123'}</button><button data-c=" " class="w3">space</button><button data-c="del" class="w">⌫</button><button data-c="go" class="w go">Unlock</button></div>`;
    const pwi=$('#lkPw',o);pwi.readOnly=true;pwi.after(box);
    $$('[data-c]',box).forEach(b=>b.onclick=()=>{const c=b.dataset.c;if(c==='shift')LK.shift=!LK.shift;else if(c==='sym')LK.sym=!LK.sym;else if(c==='del')LK.val=LK.val.slice(0,-1);else if(c==='go')return tryUnlock();else if(LK.val.length<64)LK.val+=LK.shift?c.toUpperCase():c;drawLock()})}
  const pw=$('#lkPw',o);if(pw&&!S.tv){pw.focus();pw.oninput=()=>{LK.val=pw.value;$('.msg',o).textContent=`${LK.val.length} / 64 characters`};pw.onkeydown=e=>{if(e.key==='Enter')tryUnlock()}}
  $('#lkGo',o)?.addEventListener('click',tryUnlock);
  $('#lkBio',o)?.addEventListener('click',()=>unlockOk());
  $('#lkCancel',o)?.addEventListener('click',()=>{if(LK.mode==='app'){toast(S.tv?'Back on the TV home screen. FluidGallery stays locked.':'FluidGallery closed. It stays locked until you unlock it.');return}LK=null;closeOv();if(S.tv)setTimeout(()=>tvRestore(),20)});
  if(wait)setTimeout(()=>{if(LK&&$('#ov.lock'))drawLock()},1000);
}
function loWait(t){const L=S.lo;if(t<L.free)return 0;const s=L.base*Math.pow(L.mult,t-L.free);return L.max?Math.min(L.max,Math.round(s)):Math.round(s)}
const fsec=s=>s<60?s+' s':s<3600?Math.round(s/60)+' min':s<86400?(s/3600).toFixed(s%3600?1:0)+' h':(s/86400).toFixed(1)+' days';
function lockKey(d){
  if(S.pin.lockUntil>Date.now())return;
  if(d==='bk')LK.val=LK.val.slice(0,-1);else if(d==='ok')return tryUnlock();else if(LK.val.length<12)LK.val+=d;
  LK.msg=LK.val.length&&LK.val.length<4?`${4-LK.val.length} more digit${4-LK.val.length>1?'s':''}`:'';LK.bad=false;drawLock();
}
function tryUnlock(){
  const v=LK.val,p=S.pin;
  if(LK.kind==='pin'&&v.length<4){LK.msg='At least 4 digits';LK.bad=true;return drawLock()}
  if(LK.kind!=='pin'&&!v){LK.msg='Type your password';LK.bad=true;return drawLock()}
  if(v===S.pins.main||v==='correct horse battery')return unlockOk();
  if(v===S.pins.decoy&&S.priv.decoy){p.tries=0;S.decoy=true;S.vaultOpen=false;closeOv();S.view='library';shell();return}
  if(v===S.pins.panic&&S.priv.panic)return panicWipe();
  p.tries++;LK.val='';LK.bad=true;
  const L=S.lo,left=L.eraseN-p.tries;
  if(S.priv.erase10&&p.tries>=L.eraseN)return panicWipe();
  const secs=loWait(p.tries);if(secs)p.lockUntil=Date.now()+secs*1000;
  LK.msg=S.priv.erase10&&left<=3?`Wrong. ${left} tries before FluidGallery erases its data.`:secs?'':`Wrong ${LK.kind==='pin'?'PIN':'password'}. ${L.free-p.tries} tries left before a wait.`;
  drawLock();
}
function unlockOk(){S.pin.tries=0;S.pin.lockUntil=0;const m=LK.mode;LK=null;closeOv();if(m==='vault'){S.vaultOpen=true;go('hidden')}else if(m==='guest'){route()}else{S.decoy=false;shell()}}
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
   <div class="row"><span class="sw on" data-tog></span><div class="tx"><b>Convert HEIC to JPEG for compatibility</b></div></div>
   <div class="row"><span class="sw" data-tog></span><div class="tx"><b>Blur faces of other people</b><small>Everyone except the people you pick stays blurred</small></div></div></div></div>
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
   $('#tst',s).onclick=()=>toast('Connected, wrote and read back a test file');$('#ok',s).onclick=()=>{S.dests.unshift({id:Date.now(),name:cur,kind:'s3',kindName:cur,icon:'cloud',group:'Offsite',sched:'Daily, 03:00',status:'ok',addr:'not tested yet',last:'Never',count:0,used:0,wifi:true,charging:false,enc:true,on:true});closeModal();route();toast(`${cur} added. First backup runs tonight.`)}});
}
function mSetSecret(what='main'){
  let kind='pin';const TT={main:'Change PIN or password',decoy:'Change decoy PIN',panic:'Change panic PIN'};const common=['password1234','123456789012','qwertyuiop12','iloveyou1234'];
  modal(`<header><h2>${TT[what]}</h2></header><div class="body">${what==='panic'?'<div class="banner warn" style="margin-bottom:12px">Typing this PIN on the lock screen erases this device’s library. Pick one you won’t type by accident.</div>':what==='decoy'?'<p class="muted" style="margin-top:0">Typing this PIN opens the decoy library instead of yours.</p>':''}<div class="seg" id="sk" style="margin-bottom:14px;${what==='main'?'':'display:none'}"><button data-v="pin" class="on">PIN</button><button data-v="pw">Password</button></div>
   <div class="field"><label id="l1">New PIN</label><input class="inp" id="s1" type="password" inputmode="numeric" autocomplete="new-password"><small class="muted" id="c1">0 / 12 digits</small></div>
   <div class="field"><label>Type it again</label><input class="inp" id="s2" type="password" inputmode="numeric" autocomplete="new-password"><small class="muted" id="c2"></small></div>
   <div class="bar" id="strB" style="display:none"><i style="width:0"></i></div><p class="muted" style="font-size:13px">Your current one keeps working until you save. Changing it re-wraps your data key, so nothing is re-encrypted. Recovery words are offered next.</p></div>
   <footer><button class="btn" data-close>Cancel</button><button class="btn pri" id="ok" disabled>Save</button></footer>`,s=>{
    const s1=$('#s1',s),s2=$('#s2',s);
    const check=()=>{const v=s1.value,w=s2.value;let ok=false,msg='';
      if(kind==='pin'){s1.value=v.replace(/\D/g,'').slice(0,12);s2.value=w.replace(/\D/g,'').slice(0,12);const n=s1.value.length;msg=`${n} / 12 digits${n<4?` · ${4-n} more digit${4-n>1?'s':''}`:''}`;ok=n>=4;const clash=Object.entries(S.pins).find(([k,p])=>k!==what&&p===s1.value);if(clash&&n>=4){msg+=` · same as your ${clash[0]==='main'?'unlock':clash[0]} PIN, pick another`;ok=false}}
      else{const n=v.length;msg=`${n} / 64 characters${n<12?` · ${12-n} more character${12-n>1?'s':''}`:''}`;if(common.includes(v.toLowerCase())){msg+=' · too common, pick another';ok=false}else ok=n>=12&&n<=64;
        const sc=Math.min(100,n*4+(/[A-Z]/.test(v)?10:0)+(/\d/.test(v)?10:0)+(/[^\w]/.test(v)?15:0));const b=$('#strB i',s);b.style.width=sc+'%';b.style.background=sc<50?'var(--danger)':sc<75?'var(--warn)':'var(--ok)'}
      $('#c1',s).textContent=msg;const same=s1.value===s2.value;$('#c2',s).textContent=s2.value&&!same?'Doesn’t match yet':s2.value&&same?'Matches':'';$('#ok',s).disabled=!(ok&&same)};
    s1.oninput=s2.oninput=check;
    $$('#sk button',s).forEach(b=>b.onclick=()=>{kind=b.dataset.v;$$('#sk button',s).forEach(x=>x.classList.toggle('on',x===b));$('#l1',s).textContent=kind==='pin'?'New PIN':'New password';[s1,s2].forEach(i=>{i.value='';i.inputMode=kind==='pin'?'numeric':'text'});$('#strB',s).style.display=kind==='pin'?'none':'block';check()});
    $('#ok',s).onclick=()=>{if(kind==='pin')S.pins[what]=s1.value;closeModal();toast(`${what==='main'?'':what[0].toUpperCase()+what.slice(1)+' '}${kind==='pin'?'PIN':'password'} saved`.replace(/^P/,'P'));route()};
  });
}
function mKeys(){const K=[['Ctrl K','Command palette'],['?','Keyboard shortcuts'],['Ctrl L','Lock now'],['S','Select mode'],['Ctrl + scroll','Zoom time scale'],['Shift + click','Select a range'],['← →','Previous / next photo'],['I','Info and metadata'],['E','Edit'],['Space','Play / pause'],[', .','One frame back / forward'],['J K L','Rewind / pause / forward'],['[ ]','Loop start / end'],['Ctrl Z','Undo in editor'],['\\','Compare with original'],['Esc','Close']];
  modal(`<header><h2>Keyboard shortcuts</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body"><div class="keys">${K.map(k=>`<div>${k[1]}<kbd>${k[0]}</kbd></div>`).join('')}</div></div>`)}
function palette(){
  const cmds=[...NAV.filter(n=>typeof n!=='string').map(n=>[`Go to ${n[1]}`,()=>go(n[0]),n[2]]),['Lock now',()=>lockScreen('app'),'lock'],['Toggle offline mode',()=>{S.priv.offline=!S.priv.offline;shell()},'plane'],['Select a date range',()=>{go('library');mRange(visibleItems())},'calendar'],['Link a device',()=>mLink(),'qr'],['Check for updates',()=>{go('settings');setTimeout(()=>$('#chk')?.click(),50)},'update'],['Remove metadata from all photos',()=>mStrip(ITEMS.map(i=>i.id)),'shield'],['Free up space',()=>go('backup'),'cloudok'],['Keyboard shortcuts',mKeys,'kbd'],['All backup destinations',()=>go('dests'),'cloudok'],['All linked devices',()=>go('devlist'),'devices'],['Choose decoy photos',()=>go('decoy'),'key'],['Change decoy PIN',()=>mSetSecret('decoy'),'key'],['Change panic PIN',()=>mSetSecret('panic'),'key'],['Themes and colors',()=>{go('settings');S.sub='appearance';route()},'palette'],['All servers',()=>go('servers'),'server'],['Hidden leak check',mLeak,'lock']];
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
  if(e.key==='Escape'){if($('#scrim'))return closeModal();if($('#ov.lock')&&LK&&LK.mode!=='vault')return;if($('#ov.guest'))return lockScreen('guest');if($('#ov')){closeOv();return}if(S.sel.size){S.sel.clear();S.selMode=false;route()}return}
  if($('#scrim'))return;
  if($('#ov.lock')){if(LK&&LK.kind==='pin'){if(/^\d$/.test(e.key))lockKey(e.key);else if(e.key==='Backspace')lockKey('bk');else if(e.key==='Enter')lockKey('ok')}return}
  if(typing)return;
  if($('#ov.player')&&PL){const k=e.key;if(k===' '||k==='k'||k==='K'){e.preventDefault();PL.play()}else if(k===','||k==='<'){PL.play(false);PL.seek(PL.f-(e.shiftKey?10:1))}else if(k==='.'||k==='>'){PL.play(false);PL.seek(PL.f+(e.shiftKey?10:1))}else if(k==='ArrowLeft'||k==='j')PL.seek(PL.f-5*PL.fps);else if(k==='ArrowRight'||k==='l')PL.seek(PL.f+5*PL.fps);else if(k==='[')$('#pA').click();else if(k===']')$('#pB').click();else if(k==='s')$('#pCap').click();else if(k==='e')$('#pEdit').click();else if(k==='f')$('#pFull').click();else if(k==='i')$('#pInfo').click();return}
  if($('#ov.vedit')&&VE){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?veRedo():veUndo();return}if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();veRedo();return}}
  if($('#ov.editor')&&VE&&$('#vc')){if(e.key==='s'){veSnap();veSplit()}else if(e.key==='Delete'||e.key==='Backspace'){veSnap();veCut()}else if(e.key==='i')$('[data-vt=in]').click();else if(e.key==='o')$('[data-vt=out]').click();else if(e.key===' '){e.preventDefault();$('#vp').click()}return}
  if($('#ov.editor:not(.vedit)')&&ED){if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y')redo();return}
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
  $('#mkPins').onclick=()=>modal(`<header><h2>Demo PINs (mockup only)</h2><button class="ib" data-close aria-label="Close">${ic('x')}</button></header><div class="body"><p style="margin-top:0">Lock with Ctrl+L or “Lock now”.</p><ul><li><b>${S.pins.main}</b> or password <b>correct horse battery</b>: unlocks</li><li><b>${S.pins.decoy}</b>: decoy library</li><li><b>${S.pins.panic}</b>: panic wipe (Reset brings the demo back)</li><li>Change them in Privacy and security, Decoy and panic PINs</li></ul><p class="muted">All people, places and photos are made up.</p></div>`);
}
initMk();
$("#app").addEventListener("scroll",e=>{if(e.target.id==="app"){e.target.scrollTop=0;e.target.scrollLeft=0}});
{const h=location.hash.slice(1);if(TITLES[h])S.view=h}
applyLook();if(S.priv.decoyAlways)S.decoy=true;
shell();
$('#mkOnb').onclick=()=>{closeModal();onboarding(0)};
try{if(!sessionStorage.getItem('fg-onb')&&!location.hash)onboarding(0)}catch(e){}
/* ================= v8: Android TV ================= */
S.tv=false;S.tvs={saver:true,saverAlb:'Favorites',clock:true,home:true,cast:true,who:false,hideHidden:true,area:'normal',slideSec:5,trans:'kenburns',music:true};
TITLES.home='Home';
const TVNAV=['home','Home','star'];
/* ---------- shell and route wrappers ---------- */
const _shell=shell,_route=route,_vExplore=vExplore,_vAlbum=vAlbum,_vSettings=window.vSettings;
shell=function(){if(S.tv&&NAV[0]!==TVNAV)NAV.unshift(TVNAV);if(!S.tv&&NAV[0]===TVNAV)NAV.shift();
  _shell();$('#app').classList.toggle('tvm',S.tv);if(S.tv){tvTab();setTimeout(()=>tvFocusFirst($('#main')),30)}};
route=function(){if(S.tv&&S.view==='home'){$$('.libfloat').forEach(e=>e.remove());const m=$('#main');m.scrollTop=0;$('#sub').textContent='';vTvHome(m);selbar()}else _route();if(S.tv)tvTab()};
vExplore=function(m){if(S.tv)return vTvSearch(m);return _vExplore(m)};
const _vAlbums=vAlbums;vAlbums=function(m){_vAlbums(m);if(!S.tv||S.album)return;const sel=S.albumSel;$$('[data-alck]',m).forEach(b=>b.tabIndex=-1);
  const bar=$('#newAl',m)?.parentElement;if(bar){bar.insertAdjacentHTML('beforeend',`<button class="btn" id="tvAlSel">${ic('check')} ${S.tvAlSel?'Done selecting':'Select albums'}</button>`);$('#tvAlSel',m).onclick=()=>{S.tvAlSel=!S.tvAlSel;if(!S.tvAlSel)sel.clear();vAlbums(m);$('#tvAlSel',m)?.focus()}}
  $('.cards',m)?.classList.toggle('tvsel',!!S.tvAlSel);
  if(S.tvAlSel)$$('.cards [data-al]',m).forEach(c=>c.onclick=()=>{const id=+c.dataset.al;sel.has(id)?sel.delete(id):sel.add(id);vAlbums(m)})};
vAlbum=function(m){_vAlbum(m);if(!S.tv)return;const a=ALBUMS.find(x=>x.id===S.album);const bar=$('#back',m)?.parentElement;if(bar&&a){bar.insertAdjacentHTML('afterbegin',`<button class="btn pri" id="aSlides">${ic('play')} Slideshow</button>`);$('#aSlides',m).onclick=()=>tvSlides(a.ids.map(byId).filter(Boolean),a.name)}};
window.vSettings=vSettings=function(m){_vSettings(m);if(!S.tv||S.sub)return;const pad=$('.pad',m);if(!pad)return;pad.insertAdjacentHTML('afterbegin',tvSettingsHTML());bindTvSettings(m)};
/* ---------- home ---------- */
function tvMem(){const it=ITEMS.filter(i=>i.type==='photo'&&i.k!=='doc');const yrs={};it.forEach(i=>{const y=i.d.getFullYear();(yrs[y]=yrs[y]||[]).push(i)});
  return Object.keys(yrs).sort().reverse().slice(1,6).map(y=>{const c={};yrs[y].forEach(i=>{if(i.place.n!=='Home')c[i.place.n]=(c[i.place.n]||0)+1});const pl=Object.keys(c).sort((a,b)=>c[b]-c[a])[0]||'Home';const its=yrs[y].filter(i=>i.place.n===pl);return {t:`${new Date().getFullYear()-y} year${new Date().getFullYear()-y>1?'s':''} ago`,s:pl,items:(its.length>5?its:yrs[y]).slice(0,30)}})}
function vTvHome(m){const mem=tvMem(),hero=mem[0]||{t:'Recent',s:'',items:ITEMS.slice(0,20)},vis=visibleItems();
  const card=(it,cls='')=>`<div class="tvc ${cls}" tabindex="0" data-tvi="${it.id}">${ph(it)}${it.type==='video'?`<span class="tvdur">${ic('play',12)} ${Math.floor((it.dur||20)/60)}:${String((it.dur||20)%60).padStart(2,'0')}</span>`:''}</div>`;
  const row=(t,html,more)=>`<section class="tvrow"><h3>${t}${more?`<span class="muted"> · ${more}</span>`:''}</h3><div class="tvscroll">${html}</div></section>`;
  m.innerHTML=`<div class="tvhome">
   <div class="tvhero"><div class="tvhero-bg">${ph(hero.items[0])}</div><div class="tvhero-tx"><small>On this day · ${hero.t}</small><h2>${esc(hero.s)}</h2><p class="muted">${fmtN(hero.items.length)} photos</p>
    <div class="tvhero-b"><button class="btn pri" id="hPlay" data-first>${ic('play')} Play slideshow</button><button class="btn" id="hOpen">${ic('photos')} See all</button></div></div></div>
   ${row('Memories',mem.map((g,i)=>`<div class="tvc mem" tabindex="0" data-mem="${i}">${ph(g.items[0])}<span class="tvcap"><b>${g.t}</b><small>${esc(g.s)}</small></span></div>`).join(''))}
   ${row('Recent',vis.slice(0,14).map(it=>card(it)).join(''),fmtN(vis.length)+' items')}
   ${row('Videos',vis.filter(i=>i.type==='video').slice(0,10).map(it=>card(it,'wide')).join(''))}
   ${row('Albums',ALBUMS.slice(0,10).map(a=>{const c=byId(a.ids[0]);return `<div class="tvc alb" tabindex="0" data-tval="${a.id}">${c?ph(c):''}<span class="tvcap"><b>${esc(a.name)}</b><small>${a.ids.length} items</small></span></div>`}).join(''))}
   ${row('People and pets',PEOPLE.map((p,i)=>`<div class="tvc per" tabindex="0" data-tvp="${i}"><span class="av" style="background:radial-gradient(circle at 50% 38%,${p.skin} 0 22%,transparent 23%),radial-gradient(circle at 50% 100%,${p.shirt} 0 42%,transparent 43%),#d9dde4"></span><b>${esc(p.n.split(' ')[0])}</b></div>`).join(''))}
   ${row('Places',PLACES.slice(1).map(pl=>{const c=ITEMS.find(i=>i.place.n===pl.n);return c?`<div class="tvc alb" tabindex="0" data-tvq="${esc(pl.n.split(',')[0])}">${ph(c)}<span class="tvcap"><b>${esc(pl.n.split(',')[0])}</b></span></div>`:''}).join(''))}
   ${row('Favorites',vis.filter(i=>i.fav).slice(0,14).map(it=>card(it)).join('')||'<p class="muted">Star photos to see them here.</p>')}
  </div>`;
  $('#hPlay',m).onclick=()=>tvSlides(hero.items,`On this day · ${hero.t}`);$('#hOpen',m).onclick=()=>{S.query=hero.s.split(',')[0];go('explore')};
  $$('[data-tvi]',m).forEach(c=>c.onclick=()=>openItem(+c.dataset.tvi,vis));
  $$('[data-mem]',m).forEach(c=>c.onclick=()=>{const g=mem[+c.dataset.mem];tvSlides(g.items,g.t)});
  $$('[data-tval]',m).forEach(c=>c.onclick=()=>{go('albums');S.album=+c.dataset.tval;route()});
  $$('[data-tvp]',m).forEach(c=>c.onclick=()=>{go('people');S.person=+c.dataset.tvp;route()});
  $$('[data-tvq]',m).forEach(c=>c.onclick=()=>{S.query=c.dataset.tvq;go('explore')});
}
/* ---------- search with on-screen keyboard and voice ---------- */
function vTvSearch(m){const q=S.query||'';const res=q?visibleItems().filter(i=>matches(i,q)):[];
  $('#sub').textContent=q?`${fmtN(res.length)} results`:'';
  m.innerHTML=`<div class="tvsearch"><div class="tvkb">
    <div class="tvq">${ic('search')}<span id="tvQ">${q?esc(q):'<span class="muted">Search your photos</span>'}</span></div>
    <button class="btn tvmic" id="tvMic">${ic('vol')} Search by voice</button>
    <div class="keys">${'abcdefghijklmnopqrstuvwxyz1234567890'.split('').map(c=>`<button data-k="${c}">${c}</button>`).join('')}<button data-k=" " class="w2">space</button><button data-k="del" class="w2">${ic('left',14)} delete</button><button data-k="clr" class="w2">clear</button></div>
    <div class="chips">${['Beach','Maya','Dogs','Kyoto','Videos','2024','Snow','Food'].map(s=>`<button class="chip" data-tq="${s}">${s}</button>`).join('')}</div>
    <p class="muted" style="font-size:12px;margin:8px 0 0">Voice search runs on this TV. Nothing is sent anywhere.</p></div>
   <div class="tvres pad" id="tvRes">${/^hidden$/i.test(q.trim())?`<div class="empty"><h2>Hidden photos</h2><p class="muted">Left out of the menu on this TV.</p><button class="btn pri" id="tvHidGo">${ic('lock')} Open Hidden</button></div>`:q?(res.length?gridHTML(res.slice(0,120),'month'):`<div class="empty"><h2>No matches</h2><p class="muted">Try a person, place, thing or year.</p></div>`):`<div class="empty"><h2>Search everything</h2><p class="muted">People and pets, places, things, cameras, dates and text in photos. All on this TV.</p></div>`}</div></div>`;
  if(/^hidden$/i.test(q.trim())){$('#tvHidGo',m).onclick=()=>go('hidden')}else if(res.length)bindGrid($('#tvRes',m),res.slice(0,120),'month');
  const set=v=>{S.query=v;const f=document.activeElement?.dataset;const k=f&&(f.k??f.tq);vTvSearch(m);const back=k!=null&&$(`[data-k="${CSS.escape(k)}"],[data-tq="${CSS.escape(k)}"]`,m);if(back)back.focus()};
  $$('[data-k]',m).forEach(b=>b.onclick=()=>{const k=b.dataset.k;set(k==='del'?q.slice(0,-1):k==='clr'?'':q+k)});
  $$('[data-tq]',m).forEach(b=>b.onclick=()=>set(b.dataset.tq));
  $('#tvMic',m).onclick=()=>{toast('Listening… say a person, place or thing');setTimeout(()=>set('beach'),1100)};
}
/* ---------- slideshow ---------- */
let SL=null;
function tvSlides(list,title){list=list.filter(i=>i.type!=='video'||true).slice(0,60);if(!list.length)return;let i=0,playing=true;
  const o=overlay('slides',`<div class="sl-stage" id="slSt"></div><div class="sl-top"><span>${esc(title||'Slideshow')}</span><b id="slClock"></b></div>
   <div class="sl-cap" id="slCap"></div>
   <div class="sl-bar" id="slBar"><button class="ib" id="slPrev" aria-label="Previous">${ic('skipb')}</button><button class="ib" id="slPlay" aria-label="Pause">${ic('pause')}</button><button class="ib" id="slNext" aria-label="Next">${ic('skipf')}</button>
    <span class="grow"></span><button class="btn sm" id="slSpd">${S.tvs.slideSec} s</button><button class="btn sm" id="slTr">${{kenburns:'Ken Burns',fade:'Fade',pan:'Pan'}[S.tvs.trans]}</button><button class="btn sm" id="slMus">${ic('vol',14)} Music ${S.tvs.music?'on':'off'}</button><button class="btn sm" id="slX">Close</button></div>`);
  const draw=()=>{const it=list[i];const st=$('#slSt',o);const d=document.createElement('div');d.className='sl-img '+S.tvs.trans;d.innerHTML=ph(it);st.append(d);requestAnimationFrame(()=>d.classList.add('in'));[...st.children].slice(0,-2).forEach(x=>x.remove());
    $('#slCap',o).innerHTML=`<b>${esc(it.place.n)}</b><small>${fdate(it.d)}${it.p&&it.p.length?' · '+it.p.map(n=>PEOPLE[n]?.n.split(' ')[0]).filter(Boolean).join(', '):''}</small>`;$('#slClock',o).textContent=S.tvs.clock?new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):''};
  const step=d=>{i=(i+d+list.length)%list.length;draw()};
  const t=setInterval(()=>{if(!document.body.contains(o))return clearInterval(t);if(playing)step(1)},S.tvs.slideSec*1000);
  SL={step,toggle:()=>{playing=!playing;$('#slPlay',o).innerHTML=ic(playing?'pause':'play');toast(playing?'Playing':'Paused')}};
  $('#slPrev',o).onclick=()=>step(-1);$('#slNext',o).onclick=()=>step(1);$('#slPlay',o).onclick=SL.toggle;$('#slX',o).onclick=()=>{SL=null;closeOv();tvFocusFirst($('#main'))};
  $('#slSpd',o).onclick=e=>{const v=[3,5,8,12];S.tvs.slideSec=v[(v.indexOf(S.tvs.slideSec)+1)%v.length];e.currentTarget.textContent=S.tvs.slideSec+' s';toast('New speed starts with the next slideshow')};
  $('#slTr',o).onclick=e=>{const v=['kenburns','fade','pan'];S.tvs.trans=v[(v.indexOf(S.tvs.trans)+1)%3];e.currentTarget.textContent={kenburns:'Ken Burns',fade:'Fade',pan:'Pan'}[S.tvs.trans]};
  $('#slMus',o).onclick=e=>{S.tvs.music=!S.tvs.music;e.currentTarget.innerHTML=`${ic('vol',14)} Music ${S.tvs.music?'on':'off'}`};
  draw();
}
/* ---------- TV settings ---------- */
function tvSettingsHTML(){const T=S.tvs;
  return group('This TV',swRow('tvSaver',T.saver,'Use as screensaver','When the TV is idle, show your photos instead of the default screensaver')+
   `<div class="row"><span class="tx"><b>Screensaver photos</b><small>Hidden and sensitive photos are never shown</small></span><select class="inp sel" id="tvSavAlb">${['Favorites','Memories','All photos',...ALBUMS.slice(0,4).map(a=>a.name)].map(x=>`<option ${T.saverAlb===x?'selected':''}>${x}</option>`).join('')}</select><button class="btn sm" id="tvSavPrev">Preview</button></div>`+
   swRow('tvClock',T.clock,'Show the time on slideshows')+
   swRow('tvHomeRow',T.home,'Memories row on the TV home screen','Shows today’s memories on the Google TV home screen. Turn off on a shared TV.')+
   swRow('tvCast',T.cast,'Show photos from phones','Linked phones can send photos and videos to this TV over your Wi-Fi, end-to-end encrypted')+
   swRow('tvWho',T.who,'Ask who’s watching','Pick a profile when the app opens, like on streaming apps')+
   swRow('tvHid',T.hideHidden,'Leave Hidden out of the menu','Hidden photos are still there. Open them with Search › “hidden” and your PIN.')+
   `<div class="row"><span class="tx"><b>Picture area</b><small>If the edges are cut off on your TV</small></span><select class="inp sel" id="tvArea"><option value="normal" ${T.area==='normal'?'selected':''}>Normal</option><option value="safe" ${T.area==='safe'?'selected':''}>Smaller (more margin)</option></select></div>`,
   'Use the remote: arrows to move, OK to open, Back to go back. Hold OK on a photo to select it.')}
function bindTvSettings(m){const T=S.tvs;const tg=(id,k,fn)=>$(id,m)?.addEventListener('click',()=>{T[k]=!T[k];fn&&fn();vSettings(m);$(id,m)?.focus()});
  tg('#tvSaver','saver');tg('#tvClock','clock');tg('#tvHomeRow','home');tg('#tvCast','cast');tg('#tvWho','who');tg('#tvHid','hideHidden',()=>shell());
  $('#tvSavAlb',m).onchange=e=>T.saverAlb=e.target.value;$('#tvSavPrev',m).onclick=()=>tvSlides(ITEMS.filter(i=>i.type==='photo'&&!i.hidden&&i.k!=='doc').slice(0,40),'Screensaver preview');
  $('#tvArea',m).onchange=e=>{T.area=e.target.value;$('#app').classList.toggle('tvsafe',T.area==='safe')}}
/* ---------- focus and the remote (D-pad) ---------- */
const TVF='button:not([disabled]),a[data-go],input:not([disabled]),select:not([disabled]),[tabindex="0"],.sw';
function tvTab(){const app=$('#app');if(!S.tv)return;
  $$('.nav a,.t[data-id],[data-al],[data-p],[data-pl],tr[data-id],.album,.chip,.row.nav-row,.seg-c,[role=button]',app).forEach(e=>{if(!e.hasAttribute('tabindex')&&e.tagName!=='BUTTON')e.setAttribute('tabindex','0')});
  $$('#main *, #ov *',app).forEach(e=>{if(e.onclick&&!e.hasAttribute('tabindex')&&!/^(BUTTON|INPUT|SELECT|A)$/.test(e.tagName)&&!e.querySelector('button,input,.t,[data-id],.row,[tabindex]'))e.setAttribute('tabindex','0')});
  if(S.tvs.hideHidden)$$('.nav a[data-go=hidden]',app).forEach(a=>a.hidden=true)}
function tvVisible(e){if(e.hidden||e.closest('[hidden]'))return false;const r=e.getBoundingClientRect();if(!r.width||!r.height)return false;const cs=getComputedStyle(e);return cs.visibility!=='hidden'&&cs.display!=='none'}
function tvScope(){return $('.sysp-scrim')||$('#scrim')||$('#ov')||$('#app')}
function tvFocusables(sc){return $$(TVF,sc).filter(tvVisible).filter(e=>sc!==$('#app')||!e.closest('#ov,#scrim'))}
function tvFocusFirst(sc){if(!S.tv||!sc)return;const list=tvFocusables(sc).filter(e=>!e.closest('#side'));const inView=list.filter(e=>{const r=e.getBoundingClientRect(),v=sc.getBoundingClientRect();return r.top>=v.top-2&&r.bottom<=v.bottom+2});const f=$('[data-first]',sc)||(sc.matches('#scrim,#ov,.sysp-scrim')&&list.find(e=>e.matches('.btn.pri')))||inView.find(e=>!e.closest('.top'))||inView[0]||list[0];if(f){f.focus({preventScroll:false});f.scrollIntoView?.({block:'nearest',inline:'nearest'})}}
function tvRail(){const s=$('#side');return $('.nav a.on',s)||$('.nav a[data-go=home]',s)||$('.nav a',s)}
/* remember where focus was, so a re-render (PIN pad, sliders, lists) keeps your place */
let TVLF=null,TVSIG=null;
function tvSig(e){const sc=tvScope();const same=$$(e.tagName,sc);const d=Object.entries(e.dataset||{}).map(x=>x.join('=')).join('&');return {id:e.id,tag:e.tagName,d,cls:(e.getAttribute('class')||'').replace(/\b(on|sel|active|f)\b/g,'').trim(),t:(e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,30),i:same.indexOf(e)}}
function tvFind(sig,sc){const r=tvFind0(sig,sc);return r&&r.matches(TVF)?r:null}
function tvFind0(sig,sc){if(!sig)return null;if(sig.id){const e=sc.querySelector('#'+CSS.escape(sig.id));if(e&&tvVisible(e))return e}
  const c=$$(sig.tag,sc).filter(tvVisible);if(sig.d){const m=c.filter(e=>Object.entries(e.dataset||{}).map(x=>x.join('=')).join('&')===sig.d);if(m.length===1)return m[0];if(m.length)return m.find(e=>(e.innerText||'').trim().slice(0,30)===sig.t)||m[0]}
  const t=c.filter(e=>(e.innerText||e.getAttribute('aria-label')||'').trim().slice(0,30)===sig.t&&sig.t);if(t.length)return t[0];return c[sig.i]||null}
function tvRestore(){if(TVLF&&document.body.contains(TVLF)&&tvVisible(TVLF))TVLF.focus({preventScroll:true});else tvFocusFirst($('#main'))}
function tvMove(dir){const sc=tvScope();const cur=document.activeElement;
  if(!cur||cur===document.body||!sc.contains(cur)){tvFocusFirst(sc);return true}
  const inRail=!!cur.closest('#side');
  if(inRail&&dir==='right'){tvRestore();return true}
  if(inRail&&dir==='left')return true;
  let list=tvFocusables(sc).filter(e=>inRail?e.closest('#side'):!e.closest('#side'));
  if(!list.length)return false;
  const a=cur.getBoundingClientRect(),ax=a.left+a.width/2,ay=a.top+a.height/2;let best=null,bs=1e9;
  for(const e of list){if(e===cur||cur.contains(e)||e.contains(cur))continue;const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    let p,o,ov;
    if(dir==='right'){if(r.left<a.right-6&&x<=ax+6)continue;p=Math.max(0,r.left-a.right);ov=Math.min(a.bottom,r.bottom)-Math.max(a.top,r.top);o=ov>0?0:Math.abs(y-ay)}
    else if(dir==='left'){if(r.right>a.left+6&&x>=ax-6)continue;p=Math.max(0,a.left-r.right);ov=Math.min(a.bottom,r.bottom)-Math.max(a.top,r.top);o=ov>0?0:Math.abs(y-ay)}
    else if(dir==='down'){if(r.top<a.bottom-6&&y<=ay+6)continue;p=Math.max(0,r.top-a.bottom);ov=Math.min(a.right,r.right)-Math.max(a.left,r.left);o=ov>0?Math.abs(x-ax)*.1:Math.abs(x-ax)}
    else{if(r.bottom>a.top+6&&y>=ay-6)continue;p=Math.max(0,a.top-r.bottom);ov=Math.min(a.right,r.right)-Math.max(a.left,r.left);o=ov>0?Math.abs(x-ax)*.1:Math.abs(x-ax)}
    const s=p+o*2.2;if(s<bs){bs=s;best=e}}
  if(!best){if(dir==='left'&&!inRail&&sc===$('#app')){tvRail()?.focus();return true}return sc===$('#app')}
  best.focus({preventScroll:true});best.scrollIntoView({block:'nearest',inline:'nearest'});return true}
function tvBack(){if($('.sysp-scrim'))return;
  if($('#scrim')){closeModal();return tvRestore()}
  const ov=$('#ov'),ae=document.activeElement;
  if(ov){if(ov.classList.contains('onb'))return;
    if(ov.classList.contains('lock')){$('#lkCancel',ov)?.click();return}
    const media=ov.classList.contains('viewer')||ov.classList.contains('player')||ov.classList.contains('slides');
    if(media&&ov.contains(ae)&&ae!==ov){ae.blur();ov.classList.add('tvidle');return}
    if(ov.classList.contains('editor')){const x=$('#eX,#vx',ov);if(x){x.click();if(!$('#ov.editor'))tvRestore();return}}
    SL=null;closeOv();return tvRestore()}
  const inRail=ae&&ae.closest&&ae.closest('#side');
  if(!inRail){const b=[$('#subBack'),$('#back'),$('#mBack'),$('#main .sub-head button'),$('#main [data-back]')].find(e=>e&&tvVisible(e));
    if(b){b.click();setTimeout(()=>tvFocusFirst($('#main')),20);return}
    if(S.sub){S.sub='';route();return tvFocusFirst($('#main'))}
    if(S.album||S.person!=null||S.place||S.thing){S.album=null;S.person=null;S.place=null;S.thing=null;route();return tvFocusFirst($('#main'))}
    return tvRail()?.focus()}
  if(S.view!=='home'){go('home');$('.nav a[data-go=home]')?.focus();return}
  toast('Press Back again to leave FluidGallery')}
function tvKey(k){if(!S.tv)return false;const ae=document.activeElement,ov=$('#ov');
  if(ae&&ae.id==='doc'&&(k==='Escape'||k==='Backspace'||k==='GoBack')&&$('#eSide')){const f=$('#eSide button');if(f){f.focus();return true}}
  if(ae&&ae.id==='doc'&&typeof ED!=='undefined'&&(ED.tool==='draw'||ED.tool==='select')&&(k.startsWith('Arrow')||k==='Enter')&&ae.onkeydown){ae.onkeydown({key:k,shiftKey:false,preventDefault(){},stopImmediatePropagation(){}});return true}
  const typing=ae&&ae.tagName==='INPUT'&&!['checkbox','radio','range'].includes(ae.type);
  const media=ov&&(ov.classList.contains('viewer')||ov.classList.contains('player')||ov.classList.contains('slides'))&&!$('#scrim');
  const inOv=media&&ov.contains(ae)&&ae!==ov;
  if(k==='Escape'||(k==='Backspace'&&!typing)||k==='GoBack'){tvBack();return true}
  if(k==='Home'){closeModal();closeOv();go('home');setTimeout(()=>tvFocusFirst($('#main')),20);return true}
  if(k==='MediaPlayPause'){if(SL)SL.toggle();else if(PL)PL.play();else if(typeof VE!=='undefined'&&VE&&$('#vp'))$('#vp').click();return true}
  /* video editor timeline: OK on a part selects it; then Left/Right moves the playhead */
  if(ae&&ae.classList&&ae.classList.contains('seg-c')&&typeof VE!=='undefined'&&VE){const i=+ae.dataset.i,sg=VE.segs[i];
    if(k==='Enter'){if(VE.sel===i&&VE.tvScrub){VE.tvScrub=false;toast('Part selected. Use the tools below.')}else{VE.sel=i;VE.tvScrub=true;VE.t=sg.a+.01;toast('Left and right move the playhead. OK again when done.')}drawVE();tvKeep();return true}
    if(VE.tvScrub&&VE.sel===i&&(k==='ArrowLeft'||k==='ArrowRight')){VE.t=Math.max(sg.a,Math.min(sg.b-.01,VE.t+(k==='ArrowLeft'?-1:1)*Math.max(.5,(sg.b-sg.a)/40)));VE.playing=false;drawVE();tvKeep();return true}
    if(k==='ArrowUp'||k==='ArrowDown')VE.tvScrub=false}
  if(k==='Enter'){if(media&&!inOv){if(ov.classList.contains('slides'))SL&&SL.toggle();else if(PL)PL.play();else{ov.classList.remove('tvidle');tvFocusFirst(ov)}return true}
    if(ae&&ae!==document.body&&ae.tagName!=='INPUT'&&ae.tagName!=='SELECT'){if(ae.tagName==='A'&&ae.closest('#side')){ae.click();return true}ae.dispatchEvent(new MouseEvent('click',{bubbles:true}));return true}return false}
  const dir={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'}[k];if(!dir)return false;
  if(typing&&(dir==='left'||dir==='right'))return false;
  if(ae&&ae.type==='range'&&(dir==='left'||dir==='right'))return false;
  if(ae&&ae.tagName==='SELECT'&&(dir==='up'||dir==='down')&&ae.matches(':focus')){}
  if(media&&!inOv){if(dir==='left'||dir==='right'){if(SL){SL.step(dir==='left'?-1:1);return true}return false}ov.classList.remove('tvidle');tvFocusFirst(ov);return true}
  const moved=tvMove(dir);if(moved)return true;
  if(media&&(dir==='left'||dir==='right')){ae.blur();return false}
  return true}
function tvKeep(){const s=TVSIG;requestAnimationFrame(()=>{const e=tvFind(s,tvScope());if(e)e.focus({preventScroll:true})})}
document.addEventListener('keydown',e=>{if(!S.tv)return;if(e.ctrlKey||e.metaKey||e.altKey)return;if(tvKey(e.key)){e.preventDefault();e.stopImmediatePropagation()}},true);
function tvTip(t){let tip=$('#tvTip');const n=t&&t.dataset&&t.dataset.pl;if(!n||t.tagName==='DIV'){tip&&tip.remove();return}
  if(!tip){tip=document.createElement('div');tip.id='tvTip';$('#app').append(tip)}const c=visibleItems().filter(i=>i.place.n===n).length;tip.innerHTML=`<b>${esc(n)}</b><small>${fmtN(c)} photos · OK to open</small>`;
  const a=$('#app').getBoundingClientRect(),r=t.getBoundingClientRect(),k=a.width/$('#app').offsetWidth;tip.style.left=((r.left+r.width/2-a.left)/k)+'px';tip.style.top=((r.top-a.top)/k-8)+'px'}
document.addEventListener('focusin',e=>{if(!S.tv)return;const t=e.target;tvTip(t);if(t.closest('#main'))TVLF=t;if(t.closest('#app'))TVSIG=tvSig(t);const s=$('#side');if(s)s.classList.toggle('tvopen',s.contains(t))});
/* after any re-render: tag new controls, and put focus back where it was */
let tvPend=0;new MutationObserver(()=>{if(!S.tv||tvPend)return;tvPend=requestAnimationFrame(()=>{tvPend=0;tvTab();const sc=tvScope();const ae=document.activeElement;
  if(ae&&ae!==document.body&&sc.contains(ae))return;
  const ov=$('#ov');const media=sc===ov&&(ov.classList.contains('viewer')||ov.classList.contains('player')||ov.classList.contains('slides'));
  const back=tvFind(TVSIG,sc);if(back&&!(sc===$('#app')&&back.closest('#side')&&!TVSIG))return back.focus({preventScroll:true});
  if(!media)tvFocusFirst(sc)})}).observe($('#app'),{childList:true,subtree:true});
/* ---------- mockup: TV form factor, scaled 960×540 screen, on-screen remote ---------- */
function tvFit(){if(!S.tv)return;const st=$('#stage');const w=st.clientWidth-250,h=st.clientHeight-30;const k=Math.max(.5,Math.min(w/960,h/540));document.body.style.setProperty('--tvk',k.toFixed(3))}
addEventListener('resize',tvFit);
function setForm(v){const was=S.tv;S.tv=v==='tv';S.phone=v==='phone';document.body.classList.toggle('phone',S.phone);document.body.classList.toggle('tv',S.tv);
  if(S.tv){S.plat='android';$$('#mkPlat button').forEach(b=>b.classList.toggle('on',b.dataset.v==='android'));if(!was){S.view='home';S.sub=''}}
  else if(was&&S.view==='home')S.view='library';
  $('#tvRemote').hidden=!S.tv;closeOv();closeModal();shell();tvFit()}
function tvViewBtns(){mkBtns('#mkView',[['desktop','Desktop'],['phone','Phone'],['tv','TV']],S.tv?'tv':S.phone?'phone':'desktop',setForm)}
document.body.insertAdjacentHTML('beforeend',`<div id="tvRemote" hidden aria-label="TV remote (mockup)"><div class="rm-top"><button data-rk="Power" title="Not in the mockup">⏻</button><button data-rk="Mic" title="Voice search">${ic('vol',16)}</button></div>
  <div class="dpad"><button data-rk="ArrowUp" class="u" aria-label="Up">▲</button><button data-rk="ArrowLeft" class="l" aria-label="Left">◀</button><button data-rk="Enter" class="ok">OK</button><button data-rk="ArrowRight" class="r" aria-label="Right">▶</button><button data-rk="ArrowDown" class="d" aria-label="Down">▼</button></div>
  <div class="rm-row"><button data-rk="Escape" title="Back">${ic('left',16)}</button><button data-rk="Home" title="Home">⌂</button><button data-rk="MediaPlayPause" title="Play or pause">⏯</button></div><small>Keyboard works too: arrows, Enter, Esc</small></div>`);
$('#tvRemote').addEventListener('mousedown',e=>e.preventDefault());
$('#tvRemote').onclick=e=>{const b=e.target.closest('[data-rk]');if(!b)return;const k=b.dataset.rk;
  if(k==='Mic'){closeModal();closeOv();S.query='';go('explore');setTimeout(()=>$('#tvMic')?.click(),50);return}
  if(k==='Power')return toast('The remote’s power button turns off the TV');
  if(!tvKey(k)&&k.startsWith('Arrow')){const ev=new KeyboardEvent('keydown',{key:k,bubbles:true});document.dispatchEvent(ev)}};
$('#mkPlat').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(S.tv&&b.dataset.v!=='android'){S.tv=false;document.body.classList.remove('tv');$('#tvRemote').hidden=true;if(S.view==='home')S.view='library';shell()}setTimeout(tvViewBtns)});
tvViewBtns();
/* ================= v11: layout follows the window, every shape ================= */
/* The rule is a copy of web/src/lib/breakpoints.js (the real app's single source); keep in step. */
const BP={medium:600,expanded:1000,wide:1600,tallMaxWidth:840,tallRatio:1.5,short:540,tiny:360};
function classify(w,h){const hc=h<BP.tiny?'tiny':h<BP.short?'short':'tall';const narrowTall=w<BP.tallMaxWidth&&h/w>=BP.tallRatio;
  const wc=w<BP.medium||narrowTall?'compact':w<BP.expanded?'medium':w<BP.wide?'expanded':'wide';const land=w>h*1.2;
  const nav=wc==='compact'&&!(hc!=='tall'&&land)?'tabs':wc==='compact'||wc==='medium'?'rail':'sidebar';
  const navw=nav==='tabs'?0:nav==='rail'?84:wc==='wide'?264:240;
  const shape=hc==='tiny'?'very-short':hc==='short'&&land?'short-wide':wc==='compact'?'narrow-tall':wc==='medium'?'medium':wc==='wide'?'very-wide':'wide';
  return{wc,hc,nav,navw,shape}}
const SIZES=[['fit','Fit window',0,0],['narrow-tall','Narrow tall',390,844],['medium','Medium',820,1180],['wide','Wide',1440,900],['very-wide','Very wide',2560,1080],['short-wide','Short wide',844,390],["very-short","Very short",1280,340]];
S.size='fit';
function sizeFit(){const a=$('#app');if(S.size==='fit'||S.tv){a.style.removeProperty('--fk');return}
  const st=$('#stage'),z=SIZES.find(x=>x[0]===S.size);const k=Math.min(1,(st.clientWidth-24)/z[2],(st.clientHeight-24)/z[3]);a.style.setProperty('--fk',k.toFixed(3))}
function setSize(v){S.size=v;const a=$('#app'),z=SIZES.find(x=>x[0]===v);
  if(v==='fit'){document.body.classList.remove('sized');a.style.width='';a.style.height=''}
  else{if(S.tv||S.phone)setForm('desktop'),tvViewBtns();document.body.classList.add('sized');a.style.width=z[2]+'px';a.style.height=z[3]+'px'}
  sizeFit();layoutNow()}
function sizeBtns(){mkBtns('#mkSize',SIZES.map(z=>[z[0],z[1]]),S.size,setSize);$('#mkSize').insertAdjacentHTML('beforeend',`<span class="mk-dim" id="mkDim"></span>`)}
let lastNav='';
function layoutNow(){const a=$('#app');const w=a.offsetWidth,h=a.offsetHeight;if(!w||!h)return;const L=classify(w,h);const d=a.dataset;
  d.w=L.wc;d.h=L.hc;d.nav=S.tv?'tv':L.nav;d.shape=L.shape;a.style.setProperty('--navw',(L.nav==='tabs'?240:L.navw)+'px');
  const dim=$('#mkDim');if(dim)dim.textContent=`${w}×${h} · ${L.shape.replace('-',' ')}`;
  if(L.nav!==lastNav){lastNav=L.nav;if(L.nav!=='tabs')$('#side')?.classList.remove('open')}}
new ResizeObserver(layoutNow).observe($('#app'));
addEventListener('resize',sizeFit);
sizeBtns();layoutNow();
$('#mkView').addEventListener('click',()=>{if(S.size!=='fit'){S.size='fit';document.body.classList.remove('sized');$('#app').style.width='';$('#app').style.height='';sizeBtns()}setTimeout(layoutNow,30)});
