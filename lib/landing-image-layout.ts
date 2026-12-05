import { z } from 'zod';

export const landingImageLayoutSchema = z.object({
  width: z.number().int().min(25).max(100).nullable(),
  fit: z.enum(['contain', 'cover']),
  zoom: z.number().int().min(100).max(250),
  x: z.number().int().min(0).max(100),
  y: z.number().int().min(0).max(100),
}).strict();

export type LandingImageLayout = z.infer<typeof landingImageLayoutSchema>;

export const defaultLandingImageLayout: LandingImageLayout = {
  width: null, fit: 'contain', zoom: 100, x: 50, y: 50,
};
