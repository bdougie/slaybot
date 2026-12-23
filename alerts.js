// Allow a fixed vocabulary on air. Raw chat and webhook text never reach OBS.
export function formatAlert(data) {
  if (!data || typeof data !== 'object') return null;
  const { type, user, repo, number, count } = data;
  if (typeof user !== 'string' || !/^[A-Za-z0-9_][A-Za-z0-9_-]{0,38}$/.test(user)) return null;
  const name = user === 'Anonymous' ? user : '@' + user;
  const amount = Number.isSafeInteger(count) && count > 0 && count <= 1e9;
  const alert = (action, subject = '') => ({ kind: type, user: name, action, subject });
  switch (type) {
    case 'yo': return alert('is hype!');
    case 'welcome': return alert('joined the party!');
    case 'flex': return alert('is flexing!');
    case 'pizza': return alert('called for pizza!');
    case 'follow': return alert('followed');
    case 'sub': return alert('subscribed');
    case 'raid': return amount ? alert('raided with', count + (count === 1 ? ' viewer' : ' viewers')) : null;
    case 'gift': return amount ? alert('gifted', count + (count === 1 ? ' sub' : ' subs')) : null;
    case 'cheer': return amount ? alert('cheered', count + (count === 1 ? ' Bit' : ' Bits')) : null;
    case 'star':
    case 'merge':
      if (typeof repo !== 'string' || !/^[a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100}$/i.test(repo)) return null;
      if (type === 'star') return alert('starred', repo);
      if (!Number.isSafeInteger(number) || number < 1) return null;
      return alert('shipped', repo + '#' + number);
    default: return null;
  }
}

export function fromTwitch({ subscription, event }) {
  const user = event.is_anonymous ? 'Anonymous' : event.user_login;
  switch (subscription.type) {
    case 'channel.chat.message': {
      const match = /^!(yo|welcome|flex|pizza)(?:\s+@?([a-z0-9_]{1,25}))?\s*$/i.exec(event.message?.text);
      if (!match) return null;
      const type = match[1].toLowerCase();
      const broadcaster = event.broadcaster_user_id;
      if (type === 'pizza' && (!broadcaster || event.chatter_user_id !== broadcaster)) return null;
      const target = type === 'yo' ? null : match[2];
      return { type, user: target || event.chatter_user_login };
    }
    case 'channel.follow': return { type: 'follow', user };
    case 'channel.subscribe': return event.is_gift ? null : { type: 'sub', user };
    case 'channel.subscription.gift': return { type: 'gift', user, count: event.total };
    case 'channel.cheer': return { type: 'cheer', user, count: event.bits };
    case 'channel.raid': return { type: 'raid', user: event.from_broadcaster_user_login, count: event.viewers };
    default: return null;
  }
}
