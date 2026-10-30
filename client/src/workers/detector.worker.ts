import * as ort from '@onnxruntime/web'

// Polyfill Emscripten Module helper if undefined in worker to prevent runtime crashes during error reporting
if (typeof self !== 'undefined') {
  const g = self as any
  g.Module = g.Module || {}
  if (typeof g.Module.getValue !== 'function') {
    g.Module.getValue = (ptr: number, type: string = 'i32') => {
      const buf = g.Module.buffer || (g.Module.HEAP8 && g.Module.HEAP8.buffer)
      if (!buf) return 0
      try {
        const view = new DataView(buf)
        if (type === 'i32' || type === '*' || type === 'i64') return view.getInt32(ptr, true)
        if (type === 'float') return view.getFloat32(ptr, true)
        if (type === 'double') return view.getFloat64(ptr, true)
        if (type === 'i16') return view.getInt16(ptr, true)
        return view.getInt8(ptr)
      } catch {
        return 0
      }
    }
  }
}

// Configure ONNX Runtime Web to load matching wasm binaries
ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/'
ort.env.wasm.numThreads = 2

const MODEL_PATH = '/model.onnx'
const INPUT_WIDTH = 640
const INPUT_HEIGHT = 640
const CONFIDENCE_THRESHOLD = 0.35
const IOU_THRESHOLD = 0.45

let session: ort.InferenceSession | null = null
let isInitializing = false
let hasInitFailed = false
let activeEngine: 'webgpu' | 'wasm' = 'wasm'

// Reusable canvas & context for fast offscreen preprocessing in worker
let offscreenCanvas: OffscreenCanvas | null = null
let offscreenCtx: OffscreenCanvasRenderingContext2D | null = null

// Reusable Float32Array to avoid per-frame GC allocations
const floatBuffer = new Float32Array(3 * INPUT_WIDTH * INPUT_HEIGHT)

export type SeverityGrade = 'Minor' | 'Moderate' | 'Severe'

export interface DetectionBox {
  id: string
  label: string
  confidence: number
  // [xCenter, yCenter, width, height] normalized (0.0 - 1.0)
  box: [number, number, number, number]
  // Pixel coordinates in 640x640 space
  xMin: number
  yMin: number
  xMax: number
  yMax: number
  severityGrade: SeverityGrade
  normalizedArea: number // Area percentage (0 - 100%)
}

// Initialize session pointing to /model.onnx with ['webgpu', 'wasm'] fallback
async function initSession(modelUrl: string = MODEL_PATH): Promise<void> {
  if (session || isInitializing) return
  isInitializing = true
  hasInitFailed = false

  self.postMessage({
    type: 'STATUS',
    payload: { status: 'loading', message: `Initializing ONNX session from ${modelUrl}...` },
  })

  // 1. Try WebGPU first if supported by browser environment
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator
  if (hasWebGPU) {
    try {
      session = await ort.InferenceSession.create(modelUrl, {
        executionProviders: ['webgpu'],
        graphOptimizationLevel: 'all',
      })
      activeEngine = 'webgpu'
      console.log('[DetectorWorker] InferenceSession created with WebGPU backend')
    } catch (gpuErr) {
      const gpuErrorMsg = gpuErr instanceof Error ? gpuErr.message : String(gpuErr)
      console.warn('[DetectorWorker] Failed with webgpu, falling back purely to wasm:', gpuErrorMsg)
      session = null
    }
  }

  // 2. Fallback to WebAssembly SIMD
  if (!session) {
    try {
      session = await ort.InferenceSession.create(modelUrl, {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
      })
      activeEngine = 'wasm'
      console.log('[DetectorWorker] InferenceSession created with WASM backend')
    } catch (wasmErr) {
      const wasmErrorMsg = wasmErr instanceof Error ? wasmErr.message : String(wasmErr)
      console.warn('[DetectorWorker] WASM session initialization failed:', wasmErrorMsg)
      session = null
      hasInitFailed = true

      self.postMessage({
        type: 'ERROR',
        payload: { error: wasmErrorMsg, message: 'Inference session creation failed.' },
      })
      isInitializing = false
      return
    }
  }

  if (session) {
    self.postMessage({
      type: 'READY',
      payload: {
        engine: activeEngine,
        modelUrl,
        inputNames: session.inputNames,
        outputNames: session.outputNames,
      },
    })
  }

  isInitializing = false
}

// Compute Intersection-over-Union (IoU) between two bounding boxes
function calculateIoU(a: DetectionBox, b: DetectionBox): number {
  const x1 = Math.max(a.xMin, b.xMin)
  const y1 = Math.max(a.yMin, b.yMin)
  const x2 = Math.min(a.xMax, b.xMax)
  const y2 = Math.min(a.yMax, b.yMax)

  const intersection = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  if (intersection <= 0) return 0

  const areaA = Math.max(0, a.xMax - a.xMin) * Math.max(0, a.yMax - a.yMin)
  const areaB = Math.max(0, b.xMax - b.xMin) * Math.max(0, b.yMax - b.yMin)
  const union = areaA + areaB - intersection

  return union > 0 ? intersection / union : 0
}

// Non-Maximum Suppression (NMS)
function nonMaximumSuppression(boxes: DetectionBox[], iouThreshold: number): DetectionBox[] {
  // Sort descending by confidence
  boxes.sort((a, b) => b.confidence - a.confidence)

  const selected: DetectionBox[] = []

  for (const candidate of boxes) {
    let shouldSelect = true
    for (const kept of selected) {
      if (calculateIoU(candidate, kept) >= iouThreshold) {
        shouldSelect = false
        break
      }
    }
    if (shouldSelect) {
      selected.push(candidate)
    }
  }

  return selected
}

// Convert image data or ImageBitmap to normalized float32 tensor [1, 3, 640, 640]
function preprocessFrame(
  imageBitmap?: ImageBitmap,
  imageData?: ImageData
): ort.Tensor | null {
  if (!offscreenCanvas) {
    offscreenCanvas = new OffscreenCanvas(INPUT_WIDTH, INPUT_HEIGHT)
    offscreenCtx = offscreenCanvas.getContext('2d', { willReadFrequently: true })
  }

  if (!offscreenCtx) return null

  let rawData: Uint8ClampedArray

  if (imageBitmap) {
    offscreenCtx.drawImage(imageBitmap, 0, 0, INPUT_WIDTH, INPUT_HEIGHT)
    imageBitmap.close() // Free GPU memory immediately
    const extracted = offscreenCtx.getImageData(0, 0, INPUT_WIDTH, INPUT_HEIGHT)
    rawData = extracted.data
  } else if (imageData) {
    if (imageData.width === INPUT_WIDTH && imageData.height === INPUT_HEIGHT) {
      rawData = imageData.data
    } else {
      offscreenCtx.putImageData(imageData, 0, 0)
      offscreenCtx.drawImage(offscreenCanvas, 0, 0, INPUT_WIDTH, INPUT_HEIGHT)
      const extracted = offscreenCtx.getImageData(0, 0, INPUT_WIDTH, INPUT_HEIGHT)
      rawData = extracted.data
    }
  } else {
    return null
  }

  const channelSize = INPUT_WIDTH * INPUT_HEIGHT
  const rOffset = 0
  const gOffset = channelSize
  const bOffset = channelSize * 2

  // RGB planar normalization (0.0 - 1.0)
  for (let i = 0; i < channelSize; i++) {
    const srcIndex = i * 4
    floatBuffer[rOffset + i] = rawData[srcIndex] / 255.0
    floatBuffer[gOffset + i] = rawData[srcIndex + 1] / 255.0
    floatBuffer[bOffset + i] = rawData[srcIndex + 2] / 255.0
  }

  return new ort.Tensor('float32', floatBuffer, [1, 3, INPUT_WIDTH, INPUT_HEIGHT])
}

// Process frame inference and post detection results back
async function processInference(payload: {
  imageBitmap?: ImageBitmap
  imageData?: ImageData
  timestamp?: number
}): Promise<void> {
  // If session is not ready, trigger init once without infinite looping
  if (!session) {
    if (!isInitializing && !hasInitFailed) {
      await initSession()
    }
    // Release ImageBitmap to avoid memory leaks if session unavailable
    if (payload.imageBitmap) {
      payload.imageBitmap.close()
    }
    self.postMessage({
      type: 'DETECTIONS',
      payload: { boxes: [], latencyMs: 0, timestamp: payload.timestamp },
    })
    return
  }

  const startTime = performance.now()

  try {
    const inputTensor = preprocessFrame(payload.imageBitmap, payload.imageData)
    if (!inputTensor) {
      self.postMessage({
        type: 'DETECTIONS',
        payload: { boxes: [], latencyMs: 0, timestamp: payload.timestamp },
      })
      return
    }

    const inputName = session.inputNames[0] || 'images'
    const feeds: Record<string, ort.Tensor> = { [inputName]: inputTensor }

    const results = await session.run(feeds)
    const inferenceTime = performance.now() - startTime

    // Parse YOLOv8 output tensor [1, 5, 8400]
    const outputName = session.outputNames[0] || 'output0'
    const outputTensor = results[outputName]

    const candidateBoxes: DetectionBox[] = []

    // Standard TypedArray .data access - no .getValue()
    if (outputTensor && outputTensor.data) {
      const data = outputTensor.data as Float32Array
      const numAnchors = 8400

      for (let i = 0; i < numAnchors; i++) {
        // Channel 4 is confidence
        const confidence = data[4 * numAnchors + i]

        if (confidence >= CONFIDENCE_THRESHOLD) {
          const xCenter = data[i]
          const yCenter = data[1 * numAnchors + i]
          const width = data[2 * numAnchors + i]
          const height = data[3 * numAnchors + i]

          const xMin = Math.max(0, xCenter - width / 2)
          const yMin = Math.max(0, yCenter - height / 2)
          const xMax = Math.min(INPUT_WIDTH, xCenter + width / 2)
          const yMax = Math.min(INPUT_HEIGHT, yCenter + height / 2)

          // Area percentage: (w * h) / (640 * 640) * 100
          const normalizedArea = Number((((width * height) / (INPUT_WIDTH * INPUT_HEIGHT)) * 100).toFixed(2))
          const severityGrade: SeverityGrade =
            normalizedArea < 5 ? 'Minor' : normalizedArea <= 15 ? 'Moderate' : 'Severe'

          candidateBoxes.push({
            id: `det_${i}_${Math.round(confidence * 100)}`,
            label: 'Pothole',
            confidence,
            box: [
              xCenter / INPUT_WIDTH,
              yCenter / INPUT_HEIGHT,
              width / INPUT_WIDTH,
              height / INPUT_HEIGHT,
            ],
            xMin,
            yMin,
            xMax,
            yMax,
            severityGrade,
            normalizedArea,
          })
        }
      }
    }

    // Apply Non-Maximum Suppression (IoU = 0.45)
    const filteredBoxes = nonMaximumSuppression(candidateBoxes, IOU_THRESHOLD)

    self.postMessage({
      type: 'DETECTIONS',
      payload: {
        boxes: filteredBoxes,
        latencyMs: Math.round(inferenceTime),
        timestamp: payload.timestamp,
        engine: activeEngine,
      },
    })
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    console.error('[DetectorWorker] Inference failed:', errorMsg)
    self.postMessage({
      type: 'ERROR',
      payload: { error: errorMsg },
    })
  }
}

// Worker message router
self.onmessage = async (event: MessageEvent) => {
  const { type, payload } = event.data || {}

  switch (type) {
    case 'INIT': {
      await initSession(payload?.modelUrl || MODEL_PATH)
      break
    }

    case 'PROCESS_FRAME': {
      await processInference(payload || {})
      break
    }

    default:
      console.warn('[DetectorWorker] Unrecognized command:', type)
  }
}

// Auto-initialize session on worker spawn
void initSession()
