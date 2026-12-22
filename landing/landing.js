// Add to your landing page:  <script src="landing.js" data-slug="your-slug" data-full="/"></script>
// and mark each thing that rises out of the water:  <img data-chif="cover-1" ...>
// It tells kevinhg.com where everything sits, passes on the arrow keys, and does nothing at all when the page is opened by itself.
(()=>{
  const me=document.currentScript,slug=me.dataset.slug,full=me.dataset.full||'/',HOMES=['https://www.kevinhg.com','https://kevinhg.com'];
  const known=o=>HOMES.includes(o)||/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  if(window.parent===window){document.documentElement.dataset.chif='alone';return}
  document.documentElement.dataset.chif='waiting'; // hold your opening frame while this says "waiting"
  let home=null;const send=m=>{if(home)parent.postMessage({chif:1,slug,...m},home)};
  const measure=()=>({w:innerWidth,h:innerHeight,ground:getComputedStyle(document.body).backgroundColor,full:new URL(full,location.href).href,
    pieces:[...document.querySelectorAll('[data-chif]')].filter(e=>e!==document.documentElement).map(e=>{
      const t=getComputedStyle(e),r=e.getBoundingClientRect(),w=e.offsetWidth||r.width,h=e.offsetHeight||r.height; // the box before any CSS turn, plus the turn
      let a=0;if(t.transform!=='none'){const m=new DOMMatrix(t.transform);a=Math.atan2(m.b,m.a)}
      return{name:e.dataset.chif,x:r.x+r.width/2-w/2,y:r.y+r.height/2-h/2,w,h,turn:a,radius:parseFloat(t.borderTopLeftRadius)||0,
        seen:r.bottom>0&&r.right>0&&r.top<innerHeight&&r.left<innerWidth}})});
  const settled=Promise.all([document.fonts?.ready,new Promise(r=>document.readyState==='complete'?r():addEventListener('load',r,{once:true}))]);
  addEventListener('message',async e=>{if(e.source!==parent||!known(e.origin)||!e.data||e.data.chif!==1)return;home=e.origin;const d=e.data.do;
    if(d==='measure'){await settled;send({is:'layout',layout:measure()})}
    if(d==='arrived'){document.documentElement.dataset.chif='here';dispatchEvent(new Event('chif:arrived'))}
    if(d==='leaving'){dispatchEvent(new Event('chif:leaving'));document.documentElement.dataset.chif='waiting';send({is:'layout',layout:measure(),leaving:true})}});
  addEventListener('resize',()=>send({is:'layout',layout:measure()}));
  addEventListener('keydown',e=>{const go={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',Escape:'down'}[e.key];
    if(!go||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable)return;
    // a page that scrolls keeps its own up and down until it reaches the end
    const s=document.scrollingElement;if(e.key==='ArrowUp'&&s.scrollTop>0)return;if(e.key==='ArrowDown'&&s.scrollTop+innerHeight<s.scrollHeight-2)return;
    e.preventDefault();send({is:'go',go})});
})();
