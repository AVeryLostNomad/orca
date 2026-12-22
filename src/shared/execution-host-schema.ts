import { z } from 'zod'
import { parseExecutionHostId, type ExecutionHostId } from './execution-host/execution-host'
import { lazyZodSchema } from './schema/lazy-zod-schema'

export const executionHostIdSchema = lazyZodSchema(() =>
  z.custom<ExecutionHostId>(
    (value) => typeof value === 'string' && Boolean(parseExecutionHostId(value))
  )
)
