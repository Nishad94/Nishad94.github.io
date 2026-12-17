import { validStreamUrl } from './render-pool.js';

// Remote play must work even on a device that cannot initialize the 3D engine.
if (new URLSearchParams(location.search).get('stream') === '1') {
  document.body.classList.add('remote-play');
  document.getElementById('stream-panel').hidden = false;
  const input = document.getElementById('gpu-stream-url');
  const status = document.getElementById('stream-status');
  const end = document.getElementById('stream-end');
  const setup = document.getElementById('stream-setup');
  const surface = document.getElementById('stream-surface');
  const launch = document.getElementById('gpu-launch');
  let session;

  function reset(message) {
    const previous = session;
    session = null;
    previous?.destroy();
    surface.replaceChildren();
    end.hidden = surface.hidden = true;
    setup.hidden = launch.disabled = false;
    status.textContent = message;
  }

  async function loadPlayer() {
    if (!window.AppStream?.Embed) {
      const script = document.createElement('script');
      script.src = './appstream_embed.js';
      await new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      });
    }
    return window.AppStream.Embed;
  }

  document.getElementById('stream-form').addEventListener('submit', async event => {
    event.preventDefault();
    const url = input.value.trim();
    input.value = '';
    if (!validStreamUrl(url)) {
      status.textContent = 'Use the AWS streaming link issued by the Studio owner.';
      return;
    }
    launch.disabled = true;
    status.textContent = 'Connecting to AWS…';
    try {
      const Embed = await loadPlayer();
      setup.hidden = true;
      end.hidden = surface.hidden = false;
      const player = new Embed(surface.id, { sessionURL: url });
      session = player;
      player.addEventListener(Embed.Events.SESSION_ERROR, () => {
        if (session === player) reset('AWS could not start the stream. Check invite expiry and browser cookie settings.');
      });
      player.addEventListener(Embed.Events.SESSION_STATE_CHANGE, event => {
        if (session !== player) return;
        const state = event.sessionStatus ?? player.getSessionState().sessionStatus;
        if (state === 'Ended' || state === Embed.SessionStatus.Ended) reset('Session ended. Request a new link to reconnect.');
        else if (state === 'Started' || state === Embed.SessionStatus.Started) status.textContent = 'Streaming · AWS GPU';
        else if (state === 'Disconnected' || state === Embed.SessionStatus.Disconnected) status.textContent = 'Disconnected from AWS.';
        else status.textContent = 'Waiting for the remote game…';
      });
    } catch {
      reset('Could not start the embedded AWS player. Check the host domain and request a fresh link.');
    }
  });
  end.onclick = () => {
    session?.endSession();
    status.textContent = 'Ending remote session…';
  };
  window.addEventListener('pagehide', () => {
    input.value = '';
    session?.endSession();
    reset('Session closed.');
  });
} else {
  await import('./app.js');
}
