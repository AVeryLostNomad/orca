import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

const APP_STAR_SOURCE_VALUES = ['settings', 'landing'] as const

// Main validates untrusted renderer sources against this closed enum before attaching star telemetry.
export const appStarSourceSchema = lazyZodSchema(() => z.enum(APP_STAR_SOURCE_VALUES))
export type AppStarSource = z.infer<typeof appStarSourceSchema>
