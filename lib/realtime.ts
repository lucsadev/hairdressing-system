// Realtime layer backed by Supabase `postgres_changes` channels.
// Public API: connect/disconnect/subscribe/unsubscribe/on/off plus the
// `isConnected` and `connectionState` getters. The old socket.io wrapper's
// `once`, `publish` and `updateAuth` members are intentionally removed —
// postgres_changes is read-only server->client and supabase-js manages
// auth and reconnection on its own.
import type { RealtimeChannel } from '@supabase/supabase-js'
import { client } from './client'

type EventHandler = (...args: unknown[]) => void

export interface SubscribeResult {
  ok: boolean
  channel: string
  error?: { code: string; message: string }
}

// 'appointments' -> 'appointment', 'blocked_slots' -> 'blocked_slot', 'staff' -> 'staff'
const singular = (table: string) => table.endsWith('s') ? table.slice(0, -1) : table

const TIMEOUT_MS = 10000

class RealtimeClient {
  private channels = new Map<string, RealtimeChannel>()
  private eventListeners = new Map<string, Set<EventHandler>>()
  private connected = false
  private connectPromise: Promise<void> | null = null

  // Establishes the realtime connection. Rejects on CHANNEL_ERROR/TIMED_OUT
  // (or a 10s timeout) so callers' try/catch actually observes failures.
  async connect(): Promise<void> {
    if (this.connected) return
    if (this.connectPromise) return this.connectPromise
    this.connectPromise = this.openConnection().finally(() => {
      this.connectPromise = null
    })
    return this.connectPromise
  }

  private async openConnection(): Promise<void> {
    // postgres_changes channels handle connect/reconnect internally; probe with
    // a throwaway channel to observe the first status callback.
    const probe = client.channel('connection_probe')
    const result = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      let settled = false
      const finish = (outcome: { ok: boolean; error?: string }) => {
        if (settled) return
        settled = true
        if (timeoutId) clearTimeout(timeoutId)
        resolve(outcome)
      }
      const timeoutId = setTimeout(
        () => finish({ ok: false, error: `Connection timeout after ${TIMEOUT_MS}ms` }),
        TIMEOUT_MS
      )
      probe.subscribe((status) => {
        if (status === 'SUBSCRIBED') finish({ ok: true })
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          finish({ ok: false, error: `Realtime ${status} while connecting` })
        }
      })
    })
    try { await client.removeChannel(probe) } catch { /* already closed */ }
    if (!result.ok) throw new Error(result.error ?? 'Realtime connection failed')
    this.connected = true
  }

  async disconnect(): Promise<void> {
    // Snapshot channels and clear state SYNCHRONOUSLY first so a re-running
    // setup can't have its fresh state wiped by this stale in-flight disconnect.
    const snapshot = [...this.channels.values()]
    this.channels.clear()
    this.eventListeners.clear()
    this.connected = false
    for (const channel of snapshot) {
      try { await client.removeChannel(channel) } catch { /* channel already closed */ }
    }
    try { await client.realtime.disconnect() } catch { /* already disconnected */ }
  }

  // Subscribe to a public table. Resolves with the same { ok, channel, error }
  // shape the old socket.io wrapper returned. Emits the singular event
  // ('INSERT_appointment') for every table and the bare verb ('INSERT') only
  // for blocked_slots — the only table app/providers.tsx listens on bare verbs.
  async subscribe(table: string): Promise<SubscribeResult> {
    const existing = this.channels.get(table)
    if (existing) {
      // A cached channel may have failed previously — only report success if
      // it actually joined. A wedged channel is dropped (removed from supabase
      // and the map) so the NEXT subscribe() creates a fresh one.
      const joined = existing.state === 'joined'
      if (!joined) {
        this.channels.delete(table)
        try { await client.removeChannel(existing) } catch { /* already closed */ }
      }
      return {
        ok: joined,
        channel: table,
        error: joined ? undefined : { code: 'NOT_JOINED', message: 'channel not joined' }
      }
    }

    try {
      await this.connect()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Connection failed'
      return { ok: false, channel: table, error: { code: 'CONNECTION_FAILED', message } }
    }

    const event = singular(table)
    const channel = client
      .channel(`${table}_changes`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        (payload) => {
          const type = payload.eventType as string
          const row = ((payload.eventType === 'DELETE' ? payload.old : payload.new) ?? null) as Record<string, unknown> | null
          this.emit(`${type}_${event}`, row)
          if (table === 'blocked_slots') this.emit(type, row)
        }
      )

    // Keep the channel registered before awaiting status so supabase-js's
    // auto-rejoin behavior stays untouched on failures.
    this.channels.set(table, channel)

    return new Promise<SubscribeResult>((resolve) => {
      let settled = false
      const finish = (outcome: SubscribeResult) => {
        if (settled) return
        settled = true
        if (timeoutId) clearTimeout(timeoutId)
        resolve(outcome)
      }
      const timeoutId = setTimeout(
        () => {
          console.error('realtime subscribe timeout:', table)
          finish({ ok: false, channel: table, error: { code: 'SUBSCRIBE_TIMEOUT', message: `Subscription timeout on ${table}` } })
        },
        TIMEOUT_MS
      )
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log(`[realtime] subscribed to ${table}`)
          finish({ ok: true, channel: table })
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error(`[realtime] channel error on ${table}`)
          finish({ ok: false, channel: table, error: { code: status, message: `Channel ${status} on ${table}` } })
        }
      })
    })
  }

  async unsubscribe(table: string): Promise<void> {
    const channel = this.channels.get(table)
    if (!channel) return
    this.channels.delete(table)
    try { await client.removeChannel(channel) } catch { /* already closed */ }
  }

  private emit(event: string, ...args: unknown[]) {
    const handlers = this.eventListeners.get(event)
    if (!handlers) return
    for (const handler of handlers) {
      try { handler(...args) } catch (err) { console.error(`[realtime] handler error for ${event}:`, err) }
    }
  }

  on(event: string, handler: EventHandler): () => void {
    if (!this.eventListeners.has(event)) this.eventListeners.set(event, new Set())
    this.eventListeners.get(event)!.add(handler)
    return () => this.off(event, handler)
  }

  off(event: string, handler: EventHandler): void {
    this.eventListeners.get(event)?.delete(handler)
  }

  get isConnected(): boolean {
    return this.connected && client.realtime.isConnected()
  }

  get connectionState(): string {
    return client.realtime.connectionState()
  }
}

export const realtime = new RealtimeClient()
