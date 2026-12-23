(() => {
  const icons = {
    follow: 'M20.8 5.8a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z',
    star: 'M12 2 15 8.5 22 9.5 17 14.4 18.2 21.5 12 18 5.8 21.5 7 14.4 2 9.5 9 8.5Z',
    merge: 'M5 8v8M5 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM5 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM5 8q0 5 7 5t7 3',
    raid: 'M3 12h18m-7-7 7 7-7 7M3 6l6 6-6 6',
    sub: 'M12 2Q13 11 22 12 13 13 12 22 11 13 2 12 11 11 12 2Z'
  };

  function element(tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    return el;
  }

  const clips = new Map([
    ['yo', 'horn.wav'], ['welcome', 'Magic_Chime.mp3'],
    ['pizza', 'Magic_Chime.mp3'], ['flex', 'flex.mp3']
  ]);

  function createTicker(root, sound = false) {
    let playing;
    function play(kind) {
      if (!sound || !clips.has(kind)) return;
      playing?.pause();
      playing = new Audio('sounds/' + clips.get(kind));
      playing.volume = 0.35;
      playing.play().catch(error => console.warn('Slaybot audio unavailable', error));
    }
    const strip = element('div', '');
    strip.className = 'strip';
    const lane = element('div', '');
    lane.className = 'lane';
    const line = element('div', '');
    line.className = 'line';
    lane.append(line);
    strip.append(lane);
    root.append(strip);

    const queue = [];
    let busy = false;
    async function scroll() {
      busy = true;
      while (queue.length) {
        const { kind, user, action, subject } = queue.shift();
        const ns = 'http://www.w3.org/2000/svg';
        const icon = document.createElementNS(ns, 'svg');
        icon.setAttribute('viewBox', '0 0 24 24');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', icons[kind] || icons.sub);
        icon.append(path);
        line.replaceChildren(icon, element('b', user), element('span', action));
        if (subject) line.append(element('strong', subject));

        // A constant speed within each layout keeps longer messages readable.
        const from = lane.clientWidth;
        const to = -line.offsetWidth;
        const pixelsPerSecond = root.clientWidth * (root.classList.contains('phone') ? .134 : .104);
        if (!from || !pixelsPerSecond) continue;
        root.classList.add('active');
        play(kind);
        const travel = line.animate([
          { transform: 'translateX(' + from + 'px)' },
          { transform: 'translateX(' + to + 'px)' }
        ], { duration: (from - to) / pixelsPerSecond * 1000, easing: 'linear', fill: 'both' });
        await travel.finished;
        travel.cancel();
        line.replaceChildren();
      }
      root.classList.remove('active');
      busy = false;
    }

    return event => {
      if (queue.length >= 8) queue.shift();
      queue.push(event);
      if (!busy) scroll();
    };
  }

  const root = document.querySelector('.overlay .ticker');
  if (root) {
    // Local files work without a server for layout tests. Live mode never fakes an alert.
    const params = new URLSearchParams(location.search);
    root.classList.toggle('phone', params.get('layout') === 'phone' ||
      (!params.has('layout') && innerWidth / innerHeight < 16));
    // Only the shared wide OBS source owns the audio for both canvases.
    const show = createTicker(root, params.get('layout') === 'wide' && params.get('sound') === '1');
    if (params.get('demo') === '1') {
      show({ kind: 'star', user: '@octocat', action: 'starred', subject: 'bdougie/slaybot' });
    } else if (location.protocol !== 'file:') {
      const events = new EventSource('/events');
      events.onmessage = event => show(JSON.parse(event.data));
    }
  } else {
    window.createTicker = createTicker;
  }
})();
