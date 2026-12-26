// The audio thread owns one music cursor. Replacing the buffer discards the
// previous song, including any loop. The other cursor is for wind or machinery.
class MechaBloomMixer {
  constructor(rate) {
    this.ramp = Math.max(1, Math.round(rate * .035));
    this.voices = [null, null];
  }
  accept({slot, frames, gain, loop}) {
    if (slot !== 0 && slot !== 1) return;
    if (frames === null) this.voices[slot] = null;
    else if (frames !== undefined) {
      this.voices[slot] = frames.length ? {frames, gain, loop, index:0, level:0} : null;
    } else if (this.voices[slot]) this.voices[slot].gain = gain;
  }
  render(out) {
    out.fill(0);
    for (let slot = 0; slot < this.voices.length; ++slot) {
      const v = this.voices[slot];
      if (!v) continue;
      const n = v.frames.length;
      for (let i=0; i<out.length; ++i) {
        if (v.index === n) {
          if (!v.loop) { this.voices[slot]=null; break; }
          v.index=0;
        }
        v.level += (v.gain-v.level) * (4/this.ramp);
        out[i] += v.frames[v.index++] * v.level;
      }
    }
  }
}
if (typeof registerProcessor === 'function') {
  registerProcessor('mechabloom-score', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.mix = new MechaBloomMixer(sampleRate);
      this.port.onmessage = ({data}) => this.mix.accept(data);
    }
    process(inputs, outputs) { this.mix.render(outputs[0][0]); return true; }
  });
}
