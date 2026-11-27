import { z } from 'zod';

// Quantity must contain at least one digit if provided (e.g., "50L", "2kg/ha", "3 hours")
const quantityField = z.string().max(100, 'Quantity too long')
  .refine((val) => !val || /\d/.test(val), { message: 'Quantity must include a number (e.g., "50L", "2kg/ha")' })
  .optional();

// Product must be meaningful text if provided
const productField = z.string().max(200, 'Product name too long')
  .refine((val) => !val || val.trim().length >= 2, { message: 'Product name too short' })
  .optional();

export const loginSchema = z.object({
  email: z.string().min(1, 'Email is required').email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const signupSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100, 'Name is too long')
    .refine((val) => val.trim().length >= 2, { message: 'Name must be at least 2 characters' }),
  email: z.string().min(1, 'Email is required').email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const groveNameSchema = z.object({
  name: z.string().min(1, 'Grove name is required').max(100, 'Name is too long')
    .refine((val) => val.trim().length >= 2, { message: 'Grove name must be at least 2 characters' }),
});

export const treatmentLogSchema = z.object({
  groveId: z.string().min(1, 'Select a grove'),
  treatmentType: z.enum(['spray', 'fertilizer', 'pruning', 'irrigation', 'biological', 'other'], { error: 'Select a treatment type' }),
  product: z.string().min(2, 'Product name is required (at least 2 characters)').max(200, 'Product name too long'),
  quantity: quantityField,
  notes: z.string().max(1000, 'Notes too long (max 1000 chars)').optional(),
});

export const stepCompletionSchema = z.object({
  notes: z.string().max(1000, 'Notes too long').optional(),
  product: productField,
  quantity: quantityField,
});

export function getFieldErrors(result: any): Record<string, string> {
  if (result.success) return {};
  const errors: Record<string, string> = {};
  const issues = result.error?.issues || result.error?.errors || [];
  issues.forEach((e: any) => {
    const field = e.path?.[0]?.toString();
    if (field && !errors[field]) errors[field] = e.message;
  });
  return errors;
}
