import axios from 'axios'
import type { MatchRecord, PageResponse } from './contracts'

export const apiClient = axios.create({ baseURL: '/api', timeout: 1400, headers: { 'Content-Type': 'application/json' } })

export async function fetchRanking(page: number, configKey: string, signal?: AbortSignal): Promise<PageResponse<MatchRecord>> {
  const { data } = await apiClient.get<PageResponse<MatchRecord>>('/ranking', { params: { page, config: configKey }, signal })
  return data
}

export async function fetchHistory(page: number, signal?: AbortSignal): Promise<PageResponse<MatchRecord>> {
  const { data } = await apiClient.get<PageResponse<MatchRecord>>('/history', { params: { page }, signal })
  return data
}

export async function registerMatch(record: MatchRecord): Promise<MatchRecord> {
  const { data } = await apiClient.post<MatchRecord>('/matches', record)
  return data
}
