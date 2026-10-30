import { getPendingReports, deletePendingReport, getPendingReportCount } from './db'
import type { HazardReport } from '../types/report'

export const DEFAULT_API_ENDPOINT = 'http://localhost:8000/api/reports'

export type QueueChangeListener = (count: number) => void

const queueListeners = new Set<QueueChangeListener>()
let isSyncing = false

export function onQueueChange(listener: QueueChangeListener): () => void {
  queueListeners.add(listener)
  return () => {
    queueListeners.delete(listener)
  }
}

export async function broadcastQueueCount(): Promise<number> {
  try {
    const count = await getPendingReportCount()
    queueListeners.forEach((fn) => {
      try {
        fn(count)
      } catch (err) {
        console.error('[SyncService] Listener error:', err)
      }
    })
    return count
  } catch (err) {
    console.warn('[SyncService] Failed to read queue count:', err)
    return 0
  }
}

export interface FlushResult {
  synced: number
  failed: number
  remaining: number
}

/**
 * Reads all pending reports from IndexedDB and sequentially sends them via POST.
 * On HTTP 200/201 response, deletes the successfully sent item from IndexedDB.
 */
export async function flushPendingReports(
  apiEndpoint: string = DEFAULT_API_ENDPOINT
): Promise<FlushResult> {
  if (isSyncing) {
    const remaining = await getPendingReportCount()
    return { synced: 0, failed: 0, remaining }
  }

  isSyncing = true
  let synced = 0
  let failed = 0

  try {
    const pendingReports: HazardReport[] = await getPendingReports()
    if (pendingReports.length === 0) {
      await broadcastQueueCount()
      return { synced: 0, failed: 0, remaining: 0 }
    }

    console.log(`[SyncService] Starting sync of ${pendingReports.length} pending report(s) to ${apiEndpoint}`)

    for (const report of pendingReports) {
      try {
        const response = await fetch(apiEndpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(report),
        })

        if (response.status === 200 || response.status === 201) {
          await deletePendingReport(report.id)
          synced++
          console.log(`[SyncService] Successfully synced report ${report.id} (${report.hazardType})`)
        } else {
          console.warn(`[SyncService] Remote server returned HTTP ${response.status} for report ${report.id}`)
          failed++
        }
      } catch (networkErr) {
        console.warn(`[SyncService] Network error dispatching report ${report.id}:`, networkErr)
        failed++
        // Stop sequential queue draining when network endpoint is unreachable
        break
      }
    }
  } catch (err) {
    console.error('[SyncService] Error during flushPendingReports:', err)
  } finally {
    isSyncing = false
    await broadcastQueueCount()
  }

  const remaining = await getPendingReportCount()
  return { synced, failed, remaining }
}

/**
 * Register SyncManager background sync tag 'sync-hazard-reports' if supported.
 */
export async function registerBackgroundSync(tag: string = 'sync-hazard-reports'): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return false
  }

  try {
    const registration = await navigator.serviceWorker.ready
    if ('sync' in registration && typeof (registration as any).sync?.register === 'function') {
      await (registration as any).sync.register(tag)
      console.log(`[SyncService] Background sync tag '${tag}' registered with ServiceWorker`)
      return true
    }
  } catch (err) {
    console.warn('[SyncService] Background Sync registration error or unsupported:', err)
  }
  return false
}

// 3. Fallback event listener: window.addEventListener('online', ...) triggers automatic flush
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    console.log('[SyncService] Connectivity restored (online event). Auto-flushing pending reports...')
    void flushPendingReports()
  })

  // Attempt background sync registration on load
  void registerBackgroundSync('sync-hazard-reports')
}
