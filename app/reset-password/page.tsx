import type { Metadata } from "next"
import ResetPasswordContent from "@/components/auth/reset-password-content"

export const metadata: Metadata = {
  title: "Reset Password - NTDM Vettrack",
  description: "Choose a new password for your NTDM Vettrack account.",
}

export const dynamic = "force-dynamic"

export default function ResetPasswordPage() {
  return <ResetPasswordContent />
}
