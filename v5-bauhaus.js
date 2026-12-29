(() => {
  "use strict";
  const root=document.documentElement;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
  root.classList.add("v5-ready");
  document.body.classList.add("v5-page-enter");

  const logo=document.querySelector(".top_panel .sc_layouts_logo");
  if(logo) logo.style.viewTransitionName="v5-logo";

  // Native cross-document View Transitions are enabled by the CSS navigation rule.
  // Internal anchor links retain their normal history and scroll behavior.
  document.addEventListener("click",event=>{
    const link=event.target.closest("a[href]");
    if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||
       (link.target&&link.target!=="_self")||link.hasAttribute("download")) return;
    const url=new URL(link.href,location.href);
    if(url.origin!==location.origin||url.pathname!==location.pathname||!url.hash) return;
    const target=document.getElementById(decodeURIComponent(url.hash.slice(1)));
    if(!target) return;
    event.preventDefault();
    history.pushState(null,"",url.hash);
    target.scrollIntoView({behavior:reduced?"auto":"smooth",block:"start"});
  },{capture:true});

  const content=document.querySelector(".page_content_wrap")||document.querySelector("#content")||document.body;
  if(!reduced&&"IntersectionObserver" in window){
    const selector=".elementor-top-section:not(.sc_layouts_row),.e-con:not(.e-child),.sc_item,.sc_services_item,.post_item,article,.sc_team_item,.sc_testimonials_item,.elementor-widget-image";
    const nodes=[...content.querySelectorAll(selector)];
    nodes.forEach(el=>{
      if(el.closest(".v5-reveal")) return;
      const card=el.matches(".sc_services_item,.post_item,.sc_team_item,.sc_testimonials_item");
      const siblings=card&&el.parentElement?[...el.parentElement.children].filter(n=>n.matches(".sc_services_item,.post_item,.sc_team_item,.sc_testimonials_item")):[];
      const index=siblings.length>1?siblings.indexOf(el):0;
      el.classList.add("v5-reveal");
      if(card) el.classList.add("v5-stagger-fast");
      el.style.setProperty("--v5-delay",Math.min(index,6)*85+"ms");
    });
    const observer=new IntersectionObserver((entries,io)=>{
      entries.forEach(entry=>{
        if(!entry.isIntersecting) return;
        entry.target.classList.add("v5-visible");
        io.unobserve(entry.target);
      });
    },{rootMargin:"0px 0px -7% 0px",threshold:.07});
    content.querySelectorAll(".v5-reveal").forEach(el=>observer.observe(el));
  }else{
    content.querySelectorAll(".v5-reveal").forEach(el=>el.classList.add("v5-visible"));
  }

  // Smooth parallax uses a single animation loop and eased transforms rather than
  // continuously recalculating layout or running a heavyweight animation library.
  if(!reduced){
    const selectors=[
      ".sc_layouts_title .sc_layouts_title_bg",
      ".rev_slider_wrapper .tp-bgimg",
      ".elementor-background-slideshow",
      ".wp-block-cover__image-background",
      ".sc_parallax",
      ".page_content_wrap .post_featured img",
      ".page_content_wrap .sc_item_featured img",
      ".elementor-widget-image img"
    ];
    const items=[...new Set(selectors.flatMap(s=>[...document.querySelectorAll(s)]))]
      .filter(el=>!el.closest(".v5-no-parallax,.top_panel,.footer_wrap"));
    const states=items.map(el=>{
      el.classList.add("v5-parallax");
      const depth=el.matches(".sc_layouts_title .sc_layouts_title_bg,.rev_slider_wrapper .tp-bgimg")?.15:
        el.matches(".sc_parallax,.elementor-background-slideshow")?.11:.075;
      return {el,depth,current:0,target:0,active:false};
    });
    let frame=0,lastY=scrollY;
    let running=false;
    const measure=()=>{
      const vh=innerHeight,center=vh*.5;
      states.forEach(s=>{
        const r=s.el.getBoundingClientRect();
        s.active=r.bottom>-120&&r.top<vh+120;
        if(!s.active){s.target=0;return;}
        const itemCenter=r.top+r.height*.5;
        s.target=Math.max(-42,Math.min(42,(center-itemCenter)*s.depth));
      });
    };
    const render=()=>{
      running=false;
      let unsettled=false;
      states.forEach(s=>{
        const delta=s.target-s.current;
        if(Math.abs(delta)>.12){s.current+=delta*.12;unsettled=true}else{s.current=s.target}
        if(s.active||Math.abs(s.current)>.12) s.el.style.setProperty("--v5-y",s.current.toFixed(2)+"px");
      });
      if(unsettled) start();
    };
    function start(){if(running)return;running=true;frame=requestAnimationFrame(render)}
    function onScroll(){
      if(Math.abs(scrollY-lastY)>2){lastY=scrollY;measure();start()}
    }
    addEventListener("scroll",onScroll,{passive:true});
    addEventListener("resize",()=>{measure();start()},{passive:true});
    measure();start();
  }

  // Add a restrained zoom-in on photos as they enter the viewport.
  document.querySelectorAll(".post_featured,.sc_item_featured,.elementor-widget-image").forEach(el=>{
    if(el.querySelector("img")) el.classList.add("v5-image-frame");
  });
  const imageObserver=("IntersectionObserver" in window&&!reduced)?new IntersectionObserver(entries=>{
    entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add("v5-visible");imageObserver.unobserve(entry.target)}})
  },{threshold:.15}):null;
  document.querySelectorAll(".v5-image-frame").forEach(el=>{
    if(imageObserver) imageObserver.observe(el); else el.classList.add("v5-visible");
  });

  setTimeout(()=>document.body.classList.remove("v5-page-enter"),1200);
  addEventListener("pageshow",()=>document.body.classList.remove("v5-page-enter"));
})();