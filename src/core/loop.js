// The single requestAnimationFrame loop. Modules register update(dt, elapsed);
// render() runs after all updates. Updates live in an array (indexed loop) so
// iterating them allocates nothing per frame.
const MAX_DT = 0.1; // seconds; avoids huge jumps after a hidden tab or a hitch

export function createLoop(render) {
  const updates = [];
  let raf = 0;
  let last = 0;
  let elapsed = 0;
  let running = false;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    let dt = last ? (now - last) / 1000 : 0;
    last = now;
    if (dt > MAX_DT) dt = MAX_DT;
    elapsed += dt;
    for (let i = 0; i < updates.length; i++) updates[i](dt, elapsed);
    render(dt);
  }

  function remove(fn) {
    const i = updates.indexOf(fn);
    if (i !== -1) updates.splice(i, 1);
  }

  return {
    add(fn) {
      updates.push(fn);
      return () => remove(fn);
    },
    remove,
    start() {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    get running() { return running; },
  };
}
