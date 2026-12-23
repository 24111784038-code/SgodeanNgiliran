import * as local from './offline-cashier-auth-local'
import * as cloud from './offline-cashier-auth-cloud'
import { useCloudStorage } from './cloud-db'
export type { OfflineRef } from './offline-cashier-auth-local'
export async function reconcileOnlineCashier(...args: Parameters<typeof local.reconcileOnlineCashier>): Promise<ReturnType<typeof local.reconcileOnlineCashier>> {
  return useCloudStorage() ? await cloud.reconcileOnlineCashier(...args) : local.reconcileOnlineCashier(...args)
}
export async function rememberOnlineCashier(...args: Parameters<typeof local.rememberOnlineCashier>): Promise<ReturnType<typeof local.rememberOnlineCashier>> {
  return useCloudStorage() ? await cloud.rememberOnlineCashier(...args) : local.rememberOnlineCashier(...args)
}
export async function authenticateOffline(...args: Parameters<typeof local.authenticateOffline>): Promise<ReturnType<typeof local.authenticateOffline>> {
  return useCloudStorage() ? await cloud.authenticateOffline(...args) : local.authenticateOffline(...args)
}
export async function canUseOfflineSession(...args: Parameters<typeof local.canUseOfflineSession>): Promise<ReturnType<typeof local.canUseOfflineSession>> {
  return useCloudStorage() ? await cloud.canUseOfflineSession(...args) : local.canUseOfflineSession(...args)
}
export async function revokeOfflineSession(...args: Parameters<typeof local.revokeOfflineSession>): Promise<ReturnType<typeof local.revokeOfflineSession>> {
  return useCloudStorage() ? await cloud.revokeOfflineSession(...args) : local.revokeOfflineSession(...args)
}
