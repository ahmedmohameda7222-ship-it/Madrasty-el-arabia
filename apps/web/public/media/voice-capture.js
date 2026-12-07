class MadrastyVoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(2048);
    this.used = 0;
    this.stopped = false;
    this.paused = false;
    this.port.onmessage = ({ data }) => {
      if (this.stopped) return;
      if (data === "pause") {
        this.paused = true;
        this.flush();
        this.port.postMessage("paused");
        return;
      }
      if (data === "resume") { this.paused = false; return; }
      if (data !== "finish") return;
      this.flush();
      this.stopped = true;
      this.port.postMessage("finished");
    };
  }

  flush() {
    if (!this.used) return;
    const last = this.block.slice(0, this.used);
    this.port.postMessage(last, [last.buffer]);
    this.block = new Float32Array(2048);
    this.used = 0;
  }

  process(inputs) {
    if (this.stopped) return false;
    if (this.paused) return true;
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (const sample of samples) {
      this.block[this.used++] = sample;
      if (this.used === this.block.length) {
        this.port.postMessage(this.block, [this.block.buffer]);
        this.block = new Float32Array(2048);
        this.used = 0;
      }
    }
    return true;
  }
}

registerProcessor("madrasty-voice", MadrastyVoiceCapture);
