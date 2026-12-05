import { z } from "zod";

export const verificationBodySchema = z.object({
  requester: z.object({
    name: z.string().trim().min(1).max(120),
    organisation: z.string().trim().min(1).max(160),
    email: z.string().trim().email().max(180),
    purpose: z.enum(["employment", "admission", "other"]),
  }),
  student: z.object({
    fullName: z.string().trim().min(1).max(120),
    studentId: z.string().trim().min(1).max(40),
    dateOfBirth: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "dateOfBirth must be YYYY-MM-DD"),
  }),
  consent: z.literal(true),
});

export type VerificationBody = z.infer<typeof verificationBodySchema>;
