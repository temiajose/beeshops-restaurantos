import { describe, expect, it, vi, afterEach } from 'vitest'
import { render, screen, waitFor, cleanup } from '@testing-library/react'
import React from 'react'

// One paid order with two bar items; the accepted return must not count
const mockData = [
  {
    id: 'order-1',
    closed_at: new Date().toISOString(),
    profiles: { full_name: 'Alex' },
    order_items: [
      {
        quantity: 3,
        total_price: 300,
        destination: 'bar',
        status: 'delivered',
        return_accepted: false,
        menu_items: { name: 'Beer', menu_categories: { destination: 'bar' } },
      },
      {
        quantity: 2,
        total_price: 200,
        destination: 'bar',
        status: 'delivered',
        return_accepted: true,
        menu_items: { name: 'Whisky', menu_categories: { destination: 'bar' } },
      },
    ],
  },
]

vi.mock('../../../lib/supabase', () => {
  const query = {
    select: () => query,
    eq: () => query,
    gte: () => query,
    lt: () => Promise.resolve({ data: mockData, error: null }),
  }
  return { supabase: { from: () => query } }
})

import OrdersByWaitronTab from './OrdersByWaitronTab'

describe('OrdersByWaitronTab', () => {
  afterEach(() => {
    cleanup()
  })

  it('excludes return_accepted items from waitron totals', async () => {
    render(<OrdersByWaitronTab destinations={['bar']} title="Bar Waitron Orders" />)

    await waitFor(() => {
      expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument()
    })

    // Row should show only the non-return_accepted item totals: qty 3, total ₦300
    expect(screen.getByText('Alex')).toBeInTheDocument()
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('₦300')).toBeInTheDocument()

    // Should NOT include the excluded item's amount (would have been 5 / ₦500)
    expect(screen.queryByText('5')).not.toBeInTheDocument()
    expect(screen.queryByText('₦500')).not.toBeInTheDocument()
  })
})
