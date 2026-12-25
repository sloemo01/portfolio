// Bob's own brain: Qwen3 0.6B, running on the visitor's graphics chip. It
// lives in a worker so the sea and Bob keep moving while it thinks.
//   in   { load } | { ask, id, messages } | { stop }
//   out  { progress } | { ready } | { id, text } | { id, done } | { error }
import { AutoModelForCausalLM, AutoTokenizer, InterruptableStoppingCriteria, TextStreamer, env } from '@huggingface/transformers'
// the runtime comes from this site, not from a CDN
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url'

env.backends.onnx.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href }

let mind = null
const stop = new InterruptableStoppingCriteria()

async function load({ model: id, dtype }) {
  const files = {}
  const progress_callback = (p) => {
    if (p.status !== 'progress' || !p.total) return
    files[p.file] = [p.loaded, p.total]
    // the weights are nearly everything; small files would make the bar jump
    const big = Object.values(files).filter((f) => f[1] > 5e7)
    if (big.length) postMessage({ progress: big.reduce((n, f) => n + f[0], 0) / big.reduce((n, f) => n + f[1], 0) })
  }
  const tokenizer = await AutoTokenizer.from_pretrained(id, { progress_callback })
  const model = await AutoModelForCausalLM.from_pretrained(id, { dtype, device: 'webgpu', progress_callback })
  await model.generate({ ...tokenizer('hi'), max_new_tokens: 1 })   // builds the shaders now, not on the first question
  mind = { tokenizer, model }
  postMessage({ ready: true })
}

async function ask({ id, messages, most = 120 }) {
  const { tokenizer, model } = mind
  stop.reset()
  const inputs = tokenizer.apply_chat_template(messages, { add_generation_prompt: true, return_dict: true, enable_thinking: false })
  const streamer = new TextStreamer(tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: (text) => postMessage({ id, text }) })
  await model.generate({ ...inputs, max_new_tokens: most, do_sample: false, repetition_penalty: 1.1, streamer, stopping_criteria: stop })
  postMessage({ id, done: true })
}

let queue = Promise.resolve()
self.onmessage = ({ data }) => {
  if (data.stop) return stop.interrupt()
  queue = queue.then(() => (data.load ? load(data.load) : ask(data))).catch((e) => postMessage({ id: data.id, error: String(e?.message || e) }))
}
