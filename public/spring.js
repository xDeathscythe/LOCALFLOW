// Springs with SwiftUI's parameters: response is the period in seconds, damping the fraction of critical.
// The motion is the closed-form solution, so an interrupted movement continues with its position and speed.
(root => {
  const springs = Object.freeze({
    grow: { response: .36, damping: .8 },
    shrink: { response: .3, damping: .94 },
    select: { response: .22, damping: .86 },
    reveal: { response: .28, damping: .92 },
  });
  const HIDE = .09;
  const decay = spring => spring.damping * 2 * Math.PI / spring.response;
  const frequency = spring => 2 * Math.PI / spring.response * Math.sqrt(1 - spring.damping * spring.damping);

  // Offset is the distance from the target.
  function step(spring, offset, velocity, seconds) {
    const a = decay(spring), w = frequency(spring);
    const fade = Math.exp(-a * seconds), cos = Math.cos(w * seconds), sin = Math.sin(w * seconds) / w;
    return {
      offset: fade * (offset * cos + (velocity + a * offset) * sin),
      velocity: fade * (velocity * cos - (a * velocity + (a * a + w * w) * offset) * sin),
    };
  }
  // Seconds until the remaining movement stays below the precision.
  function settle(spring, offset, velocity, precision) {
    const a = decay(spring), amplitude = Math.hypot(offset, (velocity + a * offset) / frequency(spring));
    return amplitude > precision ? Math.log(amplitude / precision) / a : 0;
  }

  const media = root.matchMedia?.('(prefers-reduced-motion: reduce)');

  // Animates named numbers and paints them once per frame, only while something moves.
  class Motion {
    constructor(values, paint, { now = () => performance.now(), frame = callback => root.requestAnimationFrame(callback), reduced = () => Boolean(media?.matches) } = {}) {
      Object.assign(this, { paint, now, frame, reduced, pending: false });
      this.channels = new Map(Object.entries(values).map(([name, value]) => [name, { from: value, target: value, velocity: 0, start: 0, duration: 0, spring: null }]));
    }
    channel(name, time) {
      const { from, target, velocity, start, duration, spring } = this.channels.get(name);
      const seconds = Math.max(0, (time - start) / 1000);
      if (seconds >= duration) return { value: target, velocity: 0 };
      // Leaving content has no spring: it eases out over a fixed time.
      if (!spring) { const left = 1 - seconds / duration; return { value: target + (from - target) * left * left, velocity: -2 * (from - target) * left / duration }; }
      const next = step(spring, from - target, velocity, seconds);
      return { value: target + next.offset, velocity: next.velocity };
    }
    // Values after the given number of milliseconds, on the current course.
    values(ahead = 0, time = this.now()) {
      return Object.fromEntries([...this.channels.keys()].map(name => [name, this.channel(name, time + ahead).value]));
    }
    target(name) { return this.channels.get(name).target; }
    // Precision is the distance that no longer shows, in the unit of the value.
    to(name, target, spring, precision = .001) {
      const channel = this.channels.get(name);
      if (channel.target === target) return;
      const start = this.now(), { value: from, velocity } = this.channel(name, start);
      const duration = this.reduced() ? 0 : spring ? settle(spring, from - target, velocity, precision) : HIDE;
      Object.assign(channel, { from, target, velocity, start, duration, spring });
      this.wake();
    }
    // Moves something that is not visible without an animation.
    set(name, value) { Object.assign(this.channels.get(name), { from: value, target: value, velocity: 0, duration: 0 }); this.wake(); }
    // Content appears with a spring and leaves quickly.
    show(name, visible) { this.to(name, visible ? 1 : 0, visible ? springs.reveal : null); }
    wake() {
      if (this.pending) return;
      this.pending = true;
      this.frame(() => {
        this.pending = false;
        const time = this.now(), moving = [...this.channels.values()].some(({ start, duration }) => time - start < duration * 1000);
        // Request the next frame first, so an error while painting cannot stop the movement halfway.
        if (moving) this.wake();
        this.paint(this.values(0, time), moving);
      });
    }
  }
  root.LocalFlowSpring = Object.freeze({ springs, step, settle, Motion, HIDE });
})(globalThis);
