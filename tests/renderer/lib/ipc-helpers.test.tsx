/**
 * VS-239 — ipc-helpers unit-test.
 *
 * IpcError propagerar code/field via React Query för per-fält-rendering
 * (M100-mönster). ipcCall unwrappar IpcResult — kastar vid success: false
 * så React Query går till error-state.
 */
import { describe, it, expect } from 'vitest'
import {
  IpcError,
  ipcCall,
} from '../../../src/renderer/lib/ipc-helpers'
import type { IpcResult } from '../../../src/shared/types'

describe('IpcError', () => {
  it('exposes code, message, optional field', () => {
    const err = new IpcError('Boom', 'VALIDATION_ERROR', 'amount_ore')
    expect(err.message).toBe('Boom')
    expect(err.code).toBe('VALIDATION_ERROR')
    expect(err.field).toBe('amount_ore')
    expect(err.name).toBe('IpcError')
  })

  it('is instanceof Error', () => {
    const err = new IpcError('x', 'UNEXPECTED_ERROR')
    expect(err instanceof Error).toBe(true)
  })

  it('field is optional', () => {
    const err = new IpcError('x', 'NOT_FOUND')
    expect(err.field).toBeUndefined()
  })
})

describe('ipcCall', () => {
  it('returns data on success', async () => {
    const fn = async (): Promise<IpcResult<{ id: number }>> => ({
      success: true,
      data: { id: 42 },
    })
    const result = await ipcCall(fn)
    expect(result).toEqual({ id: 42 })
  })

  it('throws IpcError with code/field on failure', async () => {
    const fn = async (): Promise<IpcResult<unknown>> => ({
      success: false,
      error: 'Validering misslyckades',
      code: 'VALIDATION_ERROR',
      field: 'amount_ore',
    })
    await expect(ipcCall(fn)).rejects.toThrow(IpcError)
    try {
      await ipcCall(fn)
    } catch (e) {
      expect(e).toBeInstanceOf(IpcError)
      const err = e as IpcError
      expect(err.code).toBe('VALIDATION_ERROR')
      expect(err.field).toBe('amount_ore')
      expect(err.message).toBe('Validering misslyckades')
    }
  })

  it('throws without field when not provided', async () => {
    const fn = async (): Promise<IpcResult<unknown>> => ({
      success: false,
      error: 'Inte hittad',
      code: 'NOT_FOUND',
    })
    try {
      await ipcCall(fn)
      expect.fail('expected throw')
    } catch (e) {
      const err = e as IpcError
      expect(err.field).toBeUndefined()
    }
  })

  it('propagates underlying promise rejections', async () => {
    const fn = async (): Promise<IpcResult<unknown>> => {
      throw new Error('Network down')
    }
    await expect(ipcCall(fn)).rejects.toThrow('Network down')
  })

  it('returns void/undefined when data is undefined', async () => {
    const fn = async (): Promise<IpcResult<void>> => ({
      success: true,
      data: undefined,
    })
    const result = await ipcCall(fn)
    expect(result).toBeUndefined()
  })
})
