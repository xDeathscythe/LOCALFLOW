// The meeting on the notch: which layout it has, its words, clock, levels and buttons.
(() => {
  const $ = selector => document.querySelector(selector);
  const text = { eyebrow: $('.eyebrow'), title: $('.title'), micLabel: $('.micLabel'), callLabel: $('.callLabel') };
  const clock = $('.clock'), section = $('.meeting'), mute = $('[data-meeting=mute]');
  const buttons = [...document.querySelectorAll('[data-meeting]')];
  const cards = new Set(['offer', 'recording', 'paused', 'saving', 'processing', 'ready', 'error']);
  let focus = null, expanded = false, received = 0, timer = null, busy = false, failure = '';

  const elapsed = () => Math.max(0, focus?.elapsedMs || 0) + (focus?.kind === 'recording' && !focus.starting ? Date.now() - received : 0);
  function time(short) {
    const seconds = Math.floor(elapsed() / 1000), minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60), two = value => String(value).padStart(2, '0');
    return hours ? short ? `${hours}h${two(minutes % 60)}` : `${hours}:${two(minutes % 60)}:${two(seconds % 60)}` : `${minutes}:${two(seconds % 60)}`;
  }
  function tick() {
    const next = time(!expanded);
    if (clock.textContent === next) return false;
    const grown = clock.textContent.length !== next.length;
    clock.textContent = next;
    if (grown) window.edgeShape.clock(clock.offsetWidth);
    return grown;
  }
  // Words that change in place are exchanged softly; the title usually stays the same through the whole meeting.
  function write(element, value) {
    if (element.textContent === value) return;
    element.textContent = value;
    element.title = value;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) element.animate([{ translate: '0 4px', filter: 'opacity(0)' }, { translate: '0 0', filter: 'opacity(1)' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }
  const percent = () => Math.round(100 * (focus.progress || 0));
  const words = {
    offer: () => [focus.offerKind === 'calendar' ? 'Scheduled now' : focus.offerKind === 'manual' ? 'New meeting' : `Call in ${focus.application || 'another app'}`, focus.title || (focus.offerKind === 'manual' ? 'Record and transcribe?' : 'Transcribe this call?')],
    recording: () => [focus.starting ? 'Starting…' : focus.callEnded ? 'The call has ended' : '', focus.title],
    paused: () => ['Paused, nothing is recorded', focus.title],
    saving: () => ['Saving the recording', focus.title],
    processing: () => [focus.stage === 'summarizing' ? 'Writing the summary' : `Transcribing, ${percent()}%`, focus.title],
    ready: () => ['Your meeting note is ready', focus.title],
    error: () => ['Meeting needs attention', focus.message || focus.title],
  };
  // The layout of the notch while a meeting concerns it, otherwise null.
  function mode() {
    if (!focus || !cards.has(focus.kind)) return null;
    if (expanded) return focus.kind;
    return ['offer', 'recording', 'paused', 'saving', 'processing'].includes(focus.kind) ? `${focus.kind}Compact` : null;
  }
  window.edgeMeeting = {
    // Returns what the shape needs, or null when the notch shows its ordinary buttons.
    state(detail) {
      const next = detail.meeting?.focus || null;
      if (next?.id !== focus?.id || next?.kind !== focus?.kind) failure = '';
      focus = next; expanded = Boolean(detail.meetingExpanded);
      if (!focus) { clearInterval(timer); timer = null; levels(null); return null; }
      received = Date.now();
      const [eyebrow, title] = words[focus.kind]?.() || ['', ''];
      write(text.eyebrow, failure || eyebrow); write(text.title, title || 'Meeting');
      const available = source => focus.sources?.find(value => value.source === source)?.available !== false;
      write(text.micLabel, focus.muted ? 'Muted' : available('microphone') ? 'You' : 'No microphone');
      const quiet = focus.sources?.some(value => value.source === 'remote' && value.quiet);
      write(text.callLabel, !available('remote') ? 'No call audio' : quiet ? 'Silent for 15 s' : focus.application || 'Computer audio');
      const label = focus.muted ? 'Unmute your microphone' : 'Mute your microphone';
      mute.title = label; mute.setAttribute('aria-label', label); mute.setAttribute('aria-pressed', String(Boolean(focus.muted)));
      section.dataset.kind = document.body.dataset.meeting = focus.kind;
      document.body.toggleAttribute('data-muted', Boolean(focus.muted));
      if (focus.kind !== 'recording') levels(null);
      tick();
      window.edgeShape.clock(clock.offsetWidth);
      if (focus.kind === 'recording' && !timer) timer = setInterval(() => { if (tick()) window.edgePanel.refresh(); }, 500);
      if (focus.kind !== 'recording') { clearInterval(timer); timer = null; }
      return mode() && { mode: mode(), progress: focus.stage === 'summarizing' ? 1 : focus.progress || 0, remark: Boolean(focus.starting || focus.callEnded) };
    },
  };

  // The middle bar follows the voice, the outer bars repeat it a moment later.
  const meters = Object.fromEntries(['microphone', 'remote'].map(source => [source, { bars: [...document.querySelectorAll(`.meter[data-source=${source}] i`)], past: [0, 0, 0] }]));
  function levels(value) {
    for (const [source, { bars, past }] of Object.entries(meters)) {
      if (value) { past.unshift(Math.max(0, Math.min(1, value[source] || 0))); past.pop(); } else past.fill(0);
      bars.forEach((bar, index) => { const away = Math.abs(index - 2); bar.style.transform = `scaleY(${(.16 + .84 * past[away] * (1 - .16 * away)).toFixed(2)})`; });
    }
  }
  window.edge.onLevel(value => { if (focus?.kind === 'recording') levels(value); });
  levels(null);

  for (const button of buttons) button.addEventListener('click', async () => {
    if (busy || !focus) return;
    const action = button.dataset.meeting;
    busy = true; document.body.classList.add('working');
    try {
      if (action === 'page') await window.edge.action('transcribe');
      // Without a known call the whole computer is recorded, so one click is always enough to start.
      else if (action === 'accept') await window.edge.meeting({ action, ...(focus.processId ? {} : { processId: 0, loopbackMode: 'system' }) });
      else await window.edge.meeting({ action, id: focus.id, ...(action === 'mute' ? { muted: !focus.muted } : {}) });
    } catch (error) {
      failure = String(error?.message || error).replace(/^Error: /, '');
      write(text.eyebrow, failure);
    } finally { busy = false; document.body.classList.remove('working'); }
  });
})();
