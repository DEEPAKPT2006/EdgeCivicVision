import { useEffect, useRef, useState, useCallback } from 'react'

export type InferenceEngine = 'webgpu' | 'wasm'
export type WorkerStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface WorkerState {
  status: WorkerStatus
  engine: InferenceEngine
  modelUrl: string
  statusMessage: string
  errorMessage: string | null
  lastInferenceTimeMs: number
}

export function useDetectorWorker(modelUrl: string = '/model.onnx') {
  const [state, setState] = useState<WorkerState>({
    status: 'idle',
    engine: 'wasm',
    modelUrl,
    statusMessage: 'Worker standby',
    errorMessage: null,
    lastInferenceTimeMs: 0,
  })

  const workerRef = useRef<Worker | null>(null)

  const initWorker = useCallback(
    (preferWebGPU: boolean = true) => {
      if (workerRef.current) {
        workerRef.current.terminate()
        workerRef.current = null
      }

      setState((prev) => ({
        ...prev,
        status: 'loading',
        statusMessage: `Connecting ONNX Worker (${preferWebGPU ? 'WebGPU' : 'WASM'})...`,
        errorMessage: null,
      }))

      try {
        const worker = new Worker(
          new URL('../workers/detector.worker.ts', import.meta.url),
          { type: 'module' }
        )

        worker.onmessage = (event: MessageEvent) => {
          const { type, payload } = event.data || {}

          switch (type) {
            case 'STATUS': {
              setState((prev) => ({
                ...prev,
                status: payload?.status || prev.status,
                statusMessage: payload?.message || prev.statusMessage,
                engine: payload?.engine || prev.engine,
              }))
              break
            }

            case 'LOADED': {
              setState((prev) => ({
                ...prev,
                status: 'ready',
                engine: payload?.engine || 'wasm',
                statusMessage: `Model loaded on ${payload?.engine?.toUpperCase()}`,
                errorMessage: null,
              }))
              break
            }

            case 'RESULT': {
              setState((prev) => ({
                ...prev,
                lastInferenceTimeMs: payload?.inferenceTimeMs ?? 0,
                engine: payload?.engine || prev.engine,
              }))
              break
            }

            case 'ERROR': {
              setState((prev) => ({
                ...prev,
                status: 'error',
                errorMessage: payload?.error || 'Worker error',
                statusMessage: payload?.message || 'Error running model',
              }))
              break
            }
          }
        }

        worker.onerror = (err) => {
          console.error('[useDetectorWorker] Worker error event:', err)
          setState((prev) => ({
            ...prev,
            status: 'error',
            errorMessage: err.message || 'Worker thread failed to execute.',
            statusMessage: 'Worker failure',
          }))
        }

        workerRef.current = worker

        // Trigger initialization
        worker.postMessage({
          type: 'INIT',
          payload: {
            modelUrl,
            preferWebGPU,
          },
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        setState((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: msg,
          statusMessage: 'Failed to create Web Worker',
        }))
      }
    },
    [modelUrl]
  )

  useEffect(() => {
    initWorker(true)

    return () => {
      if (workerRef.current) {
        workerRef.current.terminate()
        workerRef.current = null
      }
    }
  }, [initWorker])

  const toggleEngine = useCallback(() => {
    const nextEnginePrefer = state.engine !== 'webgpu'
    initWorker(nextEnginePrefer)
  }, [state.engine, initWorker])

  return {
    ...state,
    reloadModel: () => initWorker(state.engine === 'webgpu'),
    toggleEngine,
  }
}
