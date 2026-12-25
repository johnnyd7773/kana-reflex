class Capture extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(320); this.n = 0 }
  process(inputs) {
    const ch = inputs[0][0]
    if (ch) for (const s of ch) {
      this.buf[this.n++] = s
      if (this.n === 320) { this.port.postMessage(this.buf.slice()); this.n = 0 }
    }
    return true
  }
}
registerProcessor('capture', Capture)
