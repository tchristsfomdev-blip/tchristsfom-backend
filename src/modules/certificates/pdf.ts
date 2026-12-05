/**
 * Optional PDF generation module — intentionally empty / stubbed.
 * Certificate PDFs are expected to be rendered by the Next.js frontend
 * using GET /v1/admin/certificates/preview-data. Wire a PDF library here
 * later if server-side generation is required.
 */

export type CertificatePdfInput = {
  studentName: string;
  certification: string;
  duration: string;
  completionDate: string;
  certificateNo: string;
  cpdRef: string;
  signatories: {
    authorised: string;
    academic: string;
    accreditation: string;
  };
};

export async function generateCertificatePdf(
  _input: CertificatePdfInput,
): Promise<Buffer | null> {
  return null;
}
