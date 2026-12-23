import * as local from './capacity-store-local'
import * as cloud from './capacity-store-cloud'
import { useCloudStorage } from './cloud-db'
export { CapacityError, MAX_VISITOR_CAPACITY } from './capacity-store-local'
export type { CapacitySnapshot, CapacityActor, CapacityTicket, CapacityEvent, LocalCapacityTicket } from './capacity-store-local'
export async function readCapacity(...args: Parameters<typeof local.readCapacity>): Promise<ReturnType<typeof local.readCapacity>> {
  return useCloudStorage() ? await cloud.readCapacity(...args) : local.readCapacity(...args)
}
export async function initializeCapacity(...args: Parameters<typeof local.initializeCapacity>): Promise<ReturnType<typeof local.initializeCapacity>> {
  return useCloudStorage() ? await cloud.initializeCapacity(...args) : local.initializeCapacity(...args)
}
export async function recordCapacityEntry(...args: Parameters<typeof local.recordCapacityEntry>): Promise<ReturnType<typeof local.recordCapacityEntry>> {
  return useCloudStorage() ? await cloud.recordCapacityEntry(...args) : local.recordCapacityEntry(...args)
}
export async function recordCapacityExit(...args: Parameters<typeof local.recordCapacityExit>): Promise<ReturnType<typeof local.recordCapacityExit>> {
  return useCloudStorage() ? await cloud.recordCapacityExit(...args) : local.recordCapacityExit(...args)
}
export async function correctCapacity(...args: Parameters<typeof local.correctCapacity>): Promise<ReturnType<typeof local.correctCapacity>> {
  return useCloudStorage() ? await cloud.correctCapacity(...args) : local.correctCapacity(...args)
}
export async function readPendingCapacityEvents(...args: Parameters<typeof local.readPendingCapacityEvents>): Promise<ReturnType<typeof local.readPendingCapacityEvents>> {
  return useCloudStorage() ? await cloud.readPendingCapacityEvents(...args) : local.readPendingCapacityEvents(...args)
}
export async function markCapacityEventSynced(...args: Parameters<typeof local.markCapacityEventSynced>): Promise<ReturnType<typeof local.markCapacityEventSynced>> {
  return useCloudStorage() ? await cloud.markCapacityEventSynced(...args) : local.markCapacityEventSynced(...args)
}
export async function readRecentCapacityEvents(...args: Parameters<typeof local.readRecentCapacityEvents>): Promise<ReturnType<typeof local.readRecentCapacityEvents>> {
  return useCloudStorage() ? await cloud.readRecentCapacityEvents(...args) : local.readRecentCapacityEvents(...args)
}
export async function readCapacityEvent(...args: Parameters<typeof local.readCapacityEvent>): Promise<ReturnType<typeof local.readCapacityEvent>> {
  return useCloudStorage() ? await cloud.readCapacityEvent(...args) : local.readCapacityEvent(...args)
}
export async function readLocalCapacityTicket(...args: Parameters<typeof local.readLocalCapacityTicket>): Promise<ReturnType<typeof local.readLocalCapacityTicket>> {
  return useCloudStorage() ? await cloud.readLocalCapacityTicket(...args) : local.readLocalCapacityTicket(...args)
}
export async function readLocalCapacityTickets(...args: Parameters<typeof local.readLocalCapacityTickets>): Promise<ReturnType<typeof local.readLocalCapacityTickets>> {
  return useCloudStorage() ? await cloud.readLocalCapacityTickets(...args) : local.readLocalCapacityTickets(...args)
}
export async function cancelLocalCapacityTicket(...args: Parameters<typeof local.cancelLocalCapacityTicket>): Promise<ReturnType<typeof local.cancelLocalCapacityTicket>> {
  return useCloudStorage() ? await cloud.cancelLocalCapacityTicket(...args) : local.cancelLocalCapacityTicket(...args)
}
export async function markLocalTicketSynced(...args: Parameters<typeof local.markLocalTicketSynced>): Promise<ReturnType<typeof local.markLocalTicketSynced>> {
  return useCloudStorage() ? await cloud.markLocalTicketSynced(...args) : local.markLocalTicketSynced(...args)
}
export async function readCapacitySyncCounts(...args: Parameters<typeof local.readCapacitySyncCounts>): Promise<ReturnType<typeof local.readCapacitySyncCounts>> {
  return useCloudStorage() ? await cloud.readCapacitySyncCounts(...args) : local.readCapacitySyncCounts(...args)
}
export async function claimCapacitySync(...args: Parameters<typeof local.claimCapacitySync>): Promise<ReturnType<typeof local.claimCapacitySync>> {
  return useCloudStorage() ? await cloud.claimCapacitySync(...args) : local.claimCapacitySync(...args)
}
export async function renewCapacitySync(...args: Parameters<typeof local.renewCapacitySync>): Promise<ReturnType<typeof local.renewCapacitySync>> {
  return useCloudStorage() ? await cloud.renewCapacitySync(...args) : local.renewCapacitySync(...args)
}
export async function finishCapacitySync(...args: Parameters<typeof local.finishCapacitySync>): Promise<ReturnType<typeof local.finishCapacitySync>> {
  return useCloudStorage() ? await cloud.finishCapacitySync(...args) : local.finishCapacitySync(...args)
}
