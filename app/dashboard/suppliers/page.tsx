'use client'

import { SuppliersTable } from '@/components/SuppliersTable'
import { ProtectedRoute } from '@/components/ProtectedRoute'

export default function SuppliersPage() {
  return (
    <ProtectedRoute redirectTo="/login">
      <SuppliersTable />
    </ProtectedRoute>
  )
}
