// The state of the notch: what the pointer is on, what LocalFlow is doing, and which layout follows from it.
const controls = document.querySelector('.controls');
const buttons = [...controls.querySelectorAll('button')];
let selected = 'microphone';
let hovered = null;
let activeTarget = null;
let state = null;
let meeting = null;
function refresh() {
  if (!state) return;
  // ponytail: capture state owns the existing selector; navigation resumes when capture ends.
  controls.dataset.target = activeTarget || hovered || selected;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.action === (activeTarget || selected)));
  const dictating = Boolean((state.recording || state.starting) && state.recordingTarget === 'microphone');
  window.edgeShape.update({ mode: state.expanded ? 'controls' : 'rest', ...meeting, selected: controls.dataset.target, recording: dictating,
    // Dictation and Niwa keep their sign on the pill during a meeting.
    busyPart: dictating ? 'microphone' : state.agentListening ? 'agent' : null });
}
window.edgePanel = { refresh };
// The notch is never the active window, so the styles use this mark instead of :hover.
function mark(target) {
  const button = target?.closest?.('button') || null;
  document.querySelectorAll('[data-hover]').forEach(element => { if (element !== button) element.removeAttribute('data-hover'); });
  button?.setAttribute('data-hover', '');
  hovered = button && controls.contains(button) ? button.dataset.action : null;
  refresh();
}
const track = event => { if (window.edgeShape.contains(event.clientX)) window.edge.hover(event.clientX); };
document.body.addEventListener('mouseenter', track);
document.body.addEventListener('mousemove', track);
document.body.addEventListener('pointerover', event => mark(event.target));
document.body.addEventListener('focusin', event => mark(event.target));
const leave = () => { mark(null); window.edge.hover(null); };
document.body.addEventListener('mouseleave', leave);
window.edge.onPointer(point => {
  if (!point) { leave(); return; }
  track({ clientX: point[0] });
  mark(document.elementFromPoint(...point));
});
for (const button of buttons) button.addEventListener('click', () => {
  selected = button.dataset.action; refresh();
  // The notch itself asks what to record and grows into the question. During a meeting the button opens its page.
  if (selected === 'transcribe' && !meeting) void window.edge.meeting({ action: 'offer', kind: 'manual' }).catch(() => window.edge.action('transcribe'));
  else window.edge.action(selected);
});
window.edge.onState(next => {
  state = next;
  document.body.dataset.theme = state.theme;
  document.body.classList.toggle('collapsed', !state.expanded);
  const capturing = state.recording || state.starting;
  activeTarget = state.agentListening ? 'agent' : capturing ? state.recordingTarget : null;
  document.body.classList.toggle('recording', Boolean(capturing && state.recordingTarget === 'microphone'));
  document.body.classList.toggle('listening', Boolean(state.agentListening));
  document.body.classList.toggle('busy', Boolean(state.busy));
  selected = state.selected || 'microphone';
  const microphone = document.querySelector('.microphone');
  const label = capturing ? 'Stop dictation' : 'Start dictation';
  microphone.title = label; microphone.setAttribute('aria-label', label);
  const seconds = Math.floor(state.elapsedSeconds || 0);
  document.querySelector('output').textContent = state.starting ? '•••' : state.recording ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '';
  meeting = window.edgeMeeting.state(state);
  refresh();
});
