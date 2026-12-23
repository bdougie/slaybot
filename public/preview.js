const samples = {
  yo: { user: '@octocat', action: 'is hype!' },
  welcome: { user: '@octocat', action: 'joined the party!' },
  flex: { user: '@octocat', action: 'is flexing!' },
  pizza: { user: '@octocat', action: 'called for pizza!' },
  star: { user: '@octocat', action: 'starred', subject: 'bdougie/slaybot' },
  merge: { user: '@octocat', action: 'shipped', subject: 'bdougie/slaybot#42' },
  follow: { user: '@patchwork', action: 'followed' },
  sub: { user: '@patchwork', action: 'subscribed' },
  raid: { user: '@devclub', action: 'raided with', subject: '46 viewers' }
};
const roots = [...document.querySelectorAll('.ticker')];
const tickers = roots.map((root, index) => window.createTicker(root, index === 0));
const button = document.querySelector('#play');
const select = document.querySelector('#sample');
function preview() {
  const kind = select.value;
  button.disabled = true;
  button.textContent = 'Playing…';
  tickers.forEach(show => show({ kind, ...samples[kind] }));
  Promise.all(roots.map(root => root.querySelector('.line').getAnimations()[0]?.finished))
    .then(() => {
      button.disabled = false;
      button.textContent = 'Play alert';
    });
}
button.addEventListener('click', preview);
preview();
