// Stand-in set cards, drawn in code. Made-up acts. Used by the landing page and by the transition, so the two match.
const ACTS=['Glass Harbor','Mira Vale','Night Ferry','Paper Suns','Odd Hours','Low Tide Radio','June Atlas','The Kilns','Static Bloom','Velvet Yard','Cinder Fox','Halogen'];
export const NAMES=ACTS.map((_,i)=>'set-'+i),BACK=[13,10,20],RADIUS=14;
export function draw(c,name,w,h,d){const i=+name.split('-')[1],g=c.getContext('2d');c.width=Math.round(w*d);c.height=Math.round(h*d);g.scale(c.width/w,c.height/h);const u=[285,328,38,172][i%4];
  g.beginPath();g.roundRect(0,0,w,h,RADIUS);g.clip();const q=g.createLinearGradient(0,0,w,h);q.addColorStop(0,`hsl(${u} 75% 52%)`);q.addColorStop(1,`hsl(${u+45} 70% 24%)`);g.fillStyle=q;g.fillRect(0,0,w,h);
  g.fillStyle='#fff';g.font=`700 ${Math.min(19,w*.12)}px system-ui,sans-serif`;g.textBaseline='top';g.fillText(ACTS[i],12,12);g.globalAlpha=.85;g.font=`500 13px system-ui,sans-serif`;g.fillText(`${5+(i%5)}:${i%2?'30':'00'} PM`,12,36);g.globalAlpha=1;
  for(let k=0;k<2+i%4;k++){g.fillStyle=`hsl(${(u+90+k*55)%360} 80% 66%)`;g.beginPath();g.arc(20+k*17,h-20,10,0,7);g.fill()}}
