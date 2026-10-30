import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { HazardReport } from '../types/report'

export interface CivicVisionDBSchema extends DBSchema {
  pending_reports: {
    key: string
    value: HazardReport
  }
}

const DB_NAME = 'CivicVisionDB'
const DB_VERSION = 1
const STORE_NAME = 'pending_reports'

export async function getDB(): Promise<IDBPDatabase<CivicVisionDBSchema>> {
  return openDB<CivicVisionDBSchema>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        console.log(`[IndexedDB] Created object store "${STORE_NAME}" in database "${DB_NAME}"`)
      }
    },
  })
}

export async function savePendingReport(report: HazardReport): Promise<void> {
  const db = await getDB()
  await db.put(STORE_NAME, report)
  console.log('[IndexedDB] Report saved successfully:', report.id)
}

export async function getPendingReports(): Promise<HazardReport[]> {
  const db = await getDB()
  return await db.getAll(STORE_NAME)
}

export async function deletePendingReport(id: string): Promise<void> {
  const db = await getDB()
  await db.delete(STORE_NAME, id)
  console.log('[IndexedDB] Deleted report from pending store:', id)
}

export async function clearAllPendingReports(): Promise<void> {
  const db = await getDB()
  await db.clear(STORE_NAME)
  console.log('[IndexedDB] Cleared all reports from pending store')
}

export async function getPendingReportCount(): Promise<number> {
  const db = await getDB()
  return await db.count(STORE_NAME)
}
