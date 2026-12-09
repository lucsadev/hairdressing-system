'use client'

import { OrdersTable } from '@/components/OrdersTable'
import { ProtectedRoute } from '@/components/ProtectedRoute'

export default function OrdersPage() {
  return (
    <ProtectedRoute redirectTo="/login">
      <OrdersTable />
    </ProtectedRoute>
  )
}
