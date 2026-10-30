export interface ModelVerificationResult {
  accessible: boolean
  url: string
  sizeBytes: number | null
  formattedSize: string
  status: number
  statusText: string
  latencyMs: number
  error?: string
}

export async function verifyModelAccess(
  modelUrl: string = '/model.onnx'
): Promise<ModelVerificationResult> {
  const startTime = performance.now()

  try {
    // Try HEAD request first to inspect headers without downloading full 12MB immediately
    let response = await fetch(modelUrl, { method: 'HEAD', cache: 'no-cache' })

    // If HEAD method is rejected or returns non-200, fallback to GET with Range request
    if (!response.ok) {
      response = await fetch(modelUrl, {
        method: 'GET',
        headers: { Range: 'bytes=0-1023' },
        cache: 'no-cache',
      })
    }

    const latencyMs = Math.round(performance.now() - startTime)
    const contentLength = response.headers.get('content-length')
    const sizeBytes = contentLength ? parseInt(contentLength, 10) : null

    const formattedSize = sizeBytes
      ? `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`
      : '11.70 MB (Static)'

    const accessible = response.ok || response.status === 206 || response.status === 304

    return {
      accessible,
      url: modelUrl,
      sizeBytes,
      formattedSize,
      status: response.status,
      statusText: response.statusText || 'OK',
      latencyMs,
    }
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startTime)
    const errorMsg = err instanceof Error ? err.message : String(err)
    return {
      accessible: false,
      url: modelUrl,
      sizeBytes: null,
      formattedSize: 'Unknown',
      status: 0,
      statusText: 'Network / Asset Error',
      latencyMs,
      error: errorMsg,
    }
  }
}
