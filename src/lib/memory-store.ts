import * as local from './memory-store-local'
import * as cloud from './memory-store-cloud'
import { useCloudStorage } from './cloud-db'
export { MemoryError, validMemoryId } from './memory-store-local'
export type { MemoryStatus } from './memory-store-local'
export async function addMemory(...args: Parameters<typeof local.addMemory>): Promise<ReturnType<typeof local.addMemory>> {
  return useCloudStorage() ? await cloud.addMemory(...args) : local.addMemory(...args)
}
export async function publicMemories(...args: Parameters<typeof local.publicMemories>): Promise<ReturnType<typeof local.publicMemories>> {
  return useCloudStorage() ? await cloud.publicMemories(...args) : local.publicMemories(...args)
}
export async function moderationMemories(...args: Parameters<typeof local.moderationMemories>): Promise<ReturnType<typeof local.moderationMemories>> {
  return useCloudStorage() ? await cloud.moderationMemories(...args) : local.moderationMemories(...args)
}
export async function readMemoryPhoto(...args: Parameters<typeof local.readMemoryPhoto>): Promise<ReturnType<typeof local.readMemoryPhoto>> {
  return useCloudStorage() ? await cloud.readMemoryPhoto(...args) : local.readMemoryPhoto(...args)
}
export async function moderateMemory(...args: Parameters<typeof local.moderateMemory>): Promise<ReturnType<typeof local.moderateMemory>> {
  return useCloudStorage() ? await cloud.moderateMemory(...args) : local.moderateMemory(...args)
}
