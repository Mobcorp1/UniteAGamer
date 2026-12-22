(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const path = '/public-assets/studio/';
  const still = id => path + id + '.webp';
  const products = {
    arc: [
      ['blueprints','Blueprint tracker'], ['intel','Raid Intelligence map'],
      ['trade','Create a trade listing'], ['planner','Raid planner'],
      ['scrappy','Scrappy upgrades'], ['bench','Workbench tracker'],
      ['match','Match Raider preferences'], ['loadout','Favourite loadout']
    ],
    gta: [
      ['world','Leonida collectible map'], ['pins','Mural location and filters'],
      ['murals','Collectible search'], ['activities','Activities and stunts'],
      ['selector','UAG Radio stations'], ['progressweb','Discovery progress']
    ],
    uag: [
      ['search','Match-A-Gamer search filters'], ['rituals','DOSE pre-game routine'],
      ['recipes','Recipe browser']
    ]
  };
  const menu = $('#menu');
  const narrow = matchMedia('(max-width:910px)');
  function setMenu(open) {
    menu.hidden = !narrow.matches;
    menu.setAttribute('aria-expanded', String(open));
    $('#links').hidden = narrow.matches && !open;
  }
  menu.addEventListener('click', () => setMenu($('#links').hidden));
  narrow.addEventListener('change', () => setMenu(false));
  $('#links').addEventListener('click', () => setMenu(false));
  menu.setAttribute('aria-label','Navigation menu');
  setMenu(false);

  const gallery = $('#gallery');
  let list, index, touch;
  function display(step) {
    index = (index + step + list.length) % list.length;
    const [file, caption] = list[index];
    $('.full-size img').src = $('.full-size').href = still(file);
    $('.full-size img').alt = caption + ' in the development build';
    $('.gallery-nav strong').textContent = caption;
    $('.gallery-nav small').textContent = (index + 1) + ' / ' + list.length + '  ·  Demo data';
  }
  document.querySelectorAll('.browse').forEach(button => {
    if (!gallery.showModal) return;
    button.hidden = false;
    button.addEventListener('click', () => {
      const id = button.dataset.product;
      $('#gallery-title').textContent = $('#title-' + id).textContent;
      list = products[id];
      index = 0;
      display(0);
      gallery.showModal();
    });
  });
  $('#gallery .close').onclick = () => gallery.close();
  $('.gallery-nav button:first-child').onclick = () => display(-1);
  $('.gallery-nav button:last-child').onclick = () => display(1);
  gallery.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight') display(1);
    if (event.key === 'ArrowLeft') display(-1);
  });
  gallery.addEventListener('touchstart', e => { touch = e.touches[0].clientX; }, {passive:true});
  gallery.addEventListener('touchend', e => {
    const delta = touch - e.changedTouches[0].clientX;
    if (Math.abs(delta) > 55) display(Math.sign(delta));
  }, {passive:true});

  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  const player = $('.player');
  const watch = $('#watch');
  const seek = $('#seek');
  const play = $('#play');
  const action = $('.end-action');
  const expand = $('#expand');
  const opening = $('.opening');
  const screen = $('.screen');
  const duration = 30;
  const chapters = [
    [0, 'intro', 'One platform.<br><em>More possibilities.</em>', 'mark'],
    [3, 'lineup', 'Your games.<br>Your progress.<br><em>Your community.</em>', 'trio'],
    [6, 'arc', 'Track. Trade.<br><em>Plan. Survive.</em>', 'blueprints', 'Blueprint tracker'],
    [8.6, 'arc', 'Build your<br><em>trade.</em>', 'trade', 'Create a listing'],
    [10.6, 'arc', 'Know the<br><em>terrain.</em>', 'intel', 'Raid Intelligence'],
    [13, 'gta', 'Explore more.<br><em>Miss nothing.</em>', 'route', 'Interactive map'],
    [16.3, 'gta', 'Track each<br><em>find.</em>', 'activities', 'Collectibles & activities'],
    [18.1, 'gta', 'Pick your<br><em>station.</em>', 'selector', 'UAG Radio'],
    [20, 'uag', 'Built by gamers.<br><em>For gamers.</em>', 'search', 'Match-A-Gamer filters'],
    [23.1, 'uag', 'Get ready<br><em>to play.</em>', 'rituals', 'DOSE gaming routines'],
    [26, 'finale', 'The next level of gaming<br><em>starts here.</em>', 'mark', 'UniteAGamer.com']
  ];
  const identity = {
    arc: ['/public-assets/showcase/arc-icon-v2.webp','UAG ARC Raiders Hub'],
    gta: ['/public-assets/showcase/gta-icon.webp','UAG GTA Hub'],
    uag: [still('emblem'),'Unite A Gamer']
  };
  let scenes, clip, playing = false, time = 0, origin = 0, raf = 0, active = -1;
  function assemble() {
    scenes = chapters.map(([start,kind,title,id,label],i) => {
      const node = document.createElement('div');
      const brand = identity[kind];
      const portrait = ['trade','selector','search','rituals'].includes(id);
      const mark = brand ? '<div class="badge"><img src="' + brand[0] + '" alt="">' + brand[1] + '</div>' : '';
      let visual;
      if (id === 'trio') {
        visual = Object.values(identity).map(([src]) => '<img src="' + src + '" alt="">').join('');
      } else if (id === 'route' && !reduced.matches && document.createElement('video').canPlayType('video/mp4')) {
        visual = '<video playsinline muted preload="auto" poster="' + still('pins') + '" src="' + path + 'route.mp4"></video>';
      } else {
        visual = '<img src="' + still(id === 'route' ? 'pins' : id) + '" alt="">';
      }
      // Secondary screens sit behind the active phone at a different depth.
      if (id === 'search' || id === 'trade') {
        const pair = id === 'search' ? ['recipes','rituals'] : ['match','scrappy'];
        visual = '<img class="wing" src="' + still(pair[0]) + '" alt="">' + visual +
          '<img class="wing right" src="' + still(pair[1]) + '" alt="">';
      }
      node.hidden = true;
      node.className = 'frame ' + kind + (portrait ? ' tall' : '');
      node.innerHTML = '<div class="lines">' + mark + '<b>' + title + '</b>' +
        (label ? '<span>' + label + '</span>' : '') + '</div><div class="visual">' + visual + '</div>';
      screen.append(node);
      const length = (chapters[i + 1]?.[0] ?? duration) - start;
      return {node, start, length, visual:node.querySelector('.visual'), lines:node.querySelector('.lines')};
    });
    clip = screen.querySelector('video');
    if (clip) {
      clip.muted = true;
      clip.addEventListener('error', () => {
        const fallback = new Image();
        fallback.alt = '';
        fallback.src = still('pins');
        clip.replaceWith(fallback);
        clip = null;
      }, {once:true});
    }
  }

  // A single clock drives transport, perspective and the short muted recording.
  const limit = x => Math.min(1,Math.max(0,x));
  function draw(jump = false) {
    let i = chapters.length - 1;
    while (time < chapters[i][0]) --i;
    const {node,start,length,visual,lines} = scenes[i];
    const elapsed = time - start;
    const motion = !reduced.matches;
    if (i !== active || jump) {
      if (active >= 0 && active !== i) scenes[active].node.hidden = true;
      active = i;
      node.hidden = false;
      action.hidden = i !== scenes.length - 1;
      if (clip) {
        clip.pause();
        clip.hidden = !motion;
        if (!motion) clip.parentElement.style.backgroundImage = 'url(' + still('pins') + ')';
        else clip.parentElement.style.backgroundImage = '';
        if (motion && node.contains(clip)) {
          clip.currentTime = elapsed;
          if (playing) clip.play().catch(() => {});
        }
      }
    }
    if (motion) {
      const enter = Math.pow(1-limit(elapsed/.58),3);
      const leave = i === scenes.length-1 ? 0 : Math.pow(limit((elapsed-length+.3)/.3),2);
      const fraction = elapsed/length;
      const side = i%2 ? -1 : 1;
      node.style.opacity = String((i===0 ? 1 : limit(elapsed/.16)) * (1-leave));
      visual.style.transform = 'perspective(1400px) translate3d(' +
        (side*(enter*16-leave*7)) + '%,' + (enter*7) + '%,0) rotateY(' +
        (side*(enter*18+3-4*fraction)) + 'deg) scale(' + (.93 + fraction*.07 - enter*.15) + ')';
      for (const wing of visual.querySelectorAll('.wing')) {
        const sign = wing.classList.contains('right') ? 1 : -1;
        wing.style.transform = 'translateX(' + sign*(45 + limit(elapsed/.9)*30) + '%) rotate(' +
          sign*(4 + fraction*6) + 'deg)';
      }
      lines.style.transform = 'translate3d(0,' + (enter*15-leave*9) + '%,0)';
      screen.style.setProperty('--sweep', (fraction*135 - 25) + '%');
    } else {
      node.style.opacity = '1';
      visual.style.transform = lines.style.transform = 'none';
    }
    seek.value = time.toFixed(1);
    const clock = '0:' + String(Math.floor(time)).padStart(2,'0');
    if ($('output').textContent !== clock) {
      $('output').textContent = clock;
      seek.setAttribute('aria-valuetext', clock + ' of 0:30');
    }
  }
  function tick(now) {
    time = Math.min(duration, Math.max(0,(now-origin)/1000));
    draw();
    if (time >= duration) run(false);
    else raf = requestAnimationFrame(tick);
  }
  function run(value) {
    cancelAnimationFrame(raf);
    playing = value;
    if (playing && time >= duration) time = 0;
    play.setAttribute('aria-label', playing ? 'Pause' : time >= duration ? 'Replay' : 'Play');
    play.textContent = playing ? 'Ⅱ' : '▶';
    origin = performance.now() - time*1000;
    draw(true);
    if (playing) raf = requestAnimationFrame(tick);
  }
  function close(focus = true) {
    run(false);
    if (document.fullscreenElement === player) document.exitFullscreen().catch(() => {});
    player.hidden = true;
    opening.style.visibility = '';
    if (focus) watch.focus({preventScroll:true});
  }
  watch.hidden = false;
  watch.onclick = () => {
    if (!scenes) assemble();
    time = 0;
    opening.style.visibility = 'hidden';
    player.hidden = false;
    player.focus({preventScroll:true});
    player.scrollIntoView({block:'nearest',behavior:'instant'});
    run(true);
  };
  play.onclick = () => run(!playing);
  $('#restart').onclick = () => { time = 0; run(true); };
  seek.oninput = () => {
    time = Number(seek.value);
    if (time === duration) run(false);
    else {
      origin = performance.now() - time*1000;
      draw(true);
    }
  };
  $('.player .close').onclick = () => close();
  action.onclick = () => { close(false); $('#beta-email').focus({preventScroll:true}); };
  if (document.fullscreenEnabled && player.requestFullscreen) {
    expand.hidden = false;
    expand.onclick = async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await player.requestFullscreen();
      } catch { expand.hidden = true; }
    };
    document.addEventListener('fullscreenchange', () =>
      expand.setAttribute('aria-label',document.fullscreenElement ? 'Exit full screen' : 'Full screen'));
  }
  player.onkeydown = event => {
    if (event.key === 'Escape' && !document.fullscreenElement) close();
    if (event.target === player && event.code === 'Space') {
      event.preventDefault();
      run(!playing);
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && playing) run(false);
  });
  reduced.addEventListener('change', () => { if (!player.hidden) run(false); });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && playing && !document.fullscreenElement) run(false);
    }).observe($('#cinematic'));
  }
})();
