import { useCallback, useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { Crown, Minus, Plus } from 'lucide-react'
import { Helmet } from 'react-helmet-async'
import DonateModal from '@/components/donations/DonateModal'
import type { DonateModalFormValues } from '@/components/donations/DonateModal'
import BlessingsSuccessScreen from '@/components/donations/BlessingsSuccessScreen'
import type { DonorInfo } from '@/components/donations/BlessingsSuccessScreen'
import templeView from '@/assets/side_view.png'
import Container from '@/components/ui/Container'
import { useRazorpay } from '@/hooks/useRazorpay'
import { createOrder, verifyPayment } from '@/services/donationService'
import { ApiHttpError } from '@/services/api'
import { formatCurrency } from '@/utils/formatCurrency'
import { cn } from '@/utils/cn'
import { trackLandingPageView, trackInitiateCheckout, trackPurchase, trackPaymentFailed } from '@/utils/metaPixel'

const CAMPAIGN_ID = 13
const SEVA_NAME = 'Govardhan Hills Temple Construction'
const MIN_AMOUNT = 2100

// Seva tiers and membership options follow projects.iskconmangalore.org
const SEVAS = [
  { id: 'brick', amount: 2100, label: 'Brick Seva', popular: false },
  { id: 'sqfeet', amount: 5000, label: 'Sq. Feet Seva', popular: true },
] as const

const MEMBERSHIPS = [
  { amount: 108000, label: 'Dharma Sevak' },
  { amount: 255555, label: 'Dharma Karta' },
  { amount: 555555, label: 'Dharmaadhikari' },
  { amount: 1055555, label: 'Maha Dharmaadhikari' },
  { amount: 2525108, label: 'Mukhya Dharmaadhikari' },
  { amount: 5050108, label: 'Vishesha Dharmaadhikari' },
] as const

const formatRupees = (amount: number) => formatCurrency(amount, { maximumFractionDigits: 0 })

type Selection = { kind: 'seva'; id: string } | { kind: 'membership'; amount: number } | { kind: 'custom' }

type RazorpayHandlerResponseSimple = {
  razorpay_order_id?: string
  razorpay_payment_id?: string
  razorpay_signature?: string
}

export default function GovardhanHillsPage() {
  const razorpay = useRazorpay()
  const [quantities, setQuantities] = useState<Record<string, number>>({ brick: 1, sqfeet: 1 })
  const [selection, setSelection] = useState<Selection>({ kind: 'seva', id: 'sqfeet' })
  const [customAmount, setCustomAmount] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [blessings, setBlessings] = useState<{
    receiptNumber: string
    amount: number
    donorInfo: DonorInfo
  } | null>(null)

  const selectedSeva = selection.kind === 'seva' ? SEVAS.find((s) => s.id === selection.id) : undefined
  const selectedQty = selectedSeva ? quantities[selectedSeva.id] : 1

  const donateAmount =
    selection.kind === 'seva'
      ? (selectedSeva?.amount ?? 0) * selectedQty
      : selection.kind === 'membership'
        ? selection.amount
        : Number(customAmount) || 0

  const sevaLabel =
    selectedSeva
      ? selectedQty > 1
        ? `${selectedQty} × ${selectedSeva.label}`
        : selectedSeva.label
      : selection.kind === 'membership'
        ? (MEMBERSHIPS.find((m) => m.amount === selection.amount)?.label ?? 'Membership Seva')
        : 'Custom Donation'

  useEffect(() => {
    trackLandingPageView(SEVA_NAME)
  }, [])

  const changeQuantity = (id: string, delta: number) => {
    setQuantities((prev) => ({ ...prev, [id]: Math.max(1, prev[id] + delta) }))
    setSelection({ kind: 'seva', id })
    setCustomAmount('')
    setError(null)
  }

  const selectSeva = (id: string) => {
    setSelection({ kind: 'seva', id })
    setCustomAmount('')
    setError(null)
  }

  const selectMembership = (amount: number) => {
    setSelection({ kind: 'membership', amount })
    setCustomAmount('')
    setError(null)
  }

  const handleCustomChange = (value: string) => {
    setCustomAmount(value.replace(/\D/g, ''))
    setSelection({ kind: 'custom' })
    setError(null)
  }

  const handleDonateClick = useCallback(() => {
    if (donateAmount < MIN_AMOUNT) {
      setError(`Please enter an amount of at least ${formatRupees(MIN_AMOUNT)} (Brick Seva).`)
      return
    }
    setModalOpen(true)
    trackInitiateCheckout(donateAmount, SEVA_NAME, 'temple-construction')
  }, [donateAmount])

  const handleModalSubmit = useCallback(
    async (values: DonateModalFormValues) => {
      setIsSubmitting(true)
      try {
        await razorpay.reload()

        const amount = Math.round(donateAmount)
        const donorName = values.fullName.trim()
        const panNormalized = values.pan?.trim() ? values.pan.trim().toUpperCase() : undefined
        const donorAddress = {
          house: values.house?.trim() || undefined,
          street: values.street?.trim() || undefined,
          city: values.city?.trim() || undefined,
          state: values.state?.trim() || undefined,
          pincode: values.pincode?.trim() || undefined,
        }
        const donorEmail = (values.email ?? '').trim()

        const order = await createOrder({
          campaignId: CAMPAIGN_ID,
          amount,
          donorEmail,
          donorName,
          donorPhone: values.phone.trim(),
          donorPAN: panNormalized,
          donorAddress,
          dedication: `Seva: ${sevaLabel}`,
        })

        await new Promise<void>((resolvePromise, rejectPromise) => {
          void razorpay
            .openPayment(order, {
              donorName,
              donorEmail,
              donorPhone: values.phone.trim(),
              description: SEVA_NAME,
              themeColor: '#6D071A',
              onSuccess(response: RazorpayHandlerResponseSimple) {
                void (async () => {
                  try {
                    if (
                      typeof response.razorpay_order_id !== 'string' ||
                      typeof response.razorpay_payment_id !== 'string' ||
                      typeof response.razorpay_signature !== 'string'
                    ) {
                      rejectPromise(new Error('invalid razorpay response'))
                      return
                    }

                    const donation = await verifyPayment({
                      razorpay_order_id: response.razorpay_order_id,
                      razorpay_payment_id: response.razorpay_payment_id,
                      razorpay_signature: response.razorpay_signature,
                    })

                    trackPurchase(amount, SEVA_NAME, donation.receiptNumber, 'temple-construction')

                    setModalOpen(false)
                    setBlessings({
                      receiptNumber: donation.receiptNumber,
                      amount,
                      donorInfo: {
                        name: donorName,
                        email: donorEmail || undefined,
                        phone: values.phone.trim(),
                        pan: panNormalized,
                        address: donorAddress,
                      },
                    })
                    resolvePromise()
                  } catch (error: unknown) {
                    console.error('[DonateModal] verify failed', error)
                    trackPaymentFailed(amount, SEVA_NAME, error instanceof Error ? error.message : 'Unknown error')
                    rejectPromise(error instanceof Error ? error : new Error('verify failed'))
                  }
                })()
              },
              onFailure(reason: unknown) {
                trackPaymentFailed(amount, SEVA_NAME, reason instanceof Error ? reason.message : 'Payment dismissed')
                rejectPromise(reason instanceof Error ? reason : new Error('payment dismissed'))
              },
            })
            .catch((error: unknown) => {
              trackPaymentFailed(amount, SEVA_NAME, error instanceof Error ? error.message : 'Checkout bootstrap failed')
              rejectPromise(error instanceof Error ? error : new Error('checkout bootstrap failed'))
            })
        })
      } catch (error) {
        const message =
          error instanceof ApiHttpError
            ? error.message
            : error instanceof Error
              ? error.message
              : 'Something went wrong. Please try again.'
        console.error('[DonateModal] error', message, error)
        trackPaymentFailed(donateAmount, SEVA_NAME, message)
        alert(message)
      } finally {
        setIsSubmitting(false)
      }
    },
    [donateAmount, razorpay, sevaLabel],
  )

  return (
    <>
      <Helmet>
        <title>Govardhan Hills Temple Construction · ISKCON Mangalore</title>
        <meta
          name="description"
          content="Support the construction of the Centre for Culture & Education at Govardhan Hills, Mangalore — Brick Seva, Sq. Feet Seva and membership sevas. 80G tax exempt."
        />
      </Helmet>

      <section className="relative flex min-h-[70vh] items-center overflow-hidden">
        <img src={templeView} alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/45 to-black/70" />
        <Container size="xl" className="relative py-20 text-center text-white">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="mx-auto max-w-3xl space-y-5"
          >
            <span className="inline-block rounded-full border border-white/30 bg-white/10 px-4 py-1.5 text-sm backdrop-blur">
              Building the Tallest Temple of Coastal Karnataka
            </span>
            <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">
              Be Part of <span className="text-gold-300">Divine History</span> — Support Our{' '}
              <span className="text-gold-300">Sacred Mission</span>
            </h1>
            <p className="text-lg text-white/85">
              Join us in constructing a magnificent Centre for Culture &amp; Education at Govardhan Hills, Mangalore.
              Your contribution will create a <strong>spiritual beacon</strong> for generations to come — a place of
              worship, learning, and community service.
            </p>
            <a
              href="#support-our-mission"
              className="inline-block rounded-full bg-saffron px-8 py-3 font-semibold text-white shadow-lg transition hover:bg-saffron/90"
            >
              Donate Now
            </a>
          </motion.div>
        </Container>
        <a
          href="#support-our-mission"
          className="absolute bottom-6 left-1/2 -translate-x-1/2 text-center text-sm text-white/80"
        >
          Scroll to see the impact
          <span className="mt-1 block text-xl">↓</span>
        </a>
      </section>

      <section id="support-our-mission" className="scroll-mt-20 bg-neutral-100 px-4 py-14 sm:py-16">
        <div className="mx-auto max-w-2xl rounded-3xl bg-white p-5 shadow-lg sm:p-10">
          <div className="text-center">
            <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">Support Our Mission</h2>
            <p className="mt-2 text-slate-500">Every contribution builds the temple of tomorrow</p>
          </div>

          <div className="mt-8 space-y-3">
            {SEVAS.map((seva) => {
              const qty = quantities[seva.id]
              const active = selection.kind === 'seva' && selection.id === seva.id
              return (
                <div key={seva.id} className="flex items-stretch gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => changeQuantity(seva.id, -1)}
                    disabled={qty <= 1}
                    aria-label={`Decrease ${seva.label}`}
                    className="flex w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 text-saffron transition hover:border-saffron disabled:opacity-30 disabled:hover:border-slate-200 sm:w-14"
                  >
                    <Minus className="h-4 w-4" strokeWidth={3} />
                  </button>
                  <button
                    type="button"
                    onClick={() => selectSeva(seva.id)}
                    className={cn(
                      'relative flex min-w-0 flex-1 flex-wrap items-baseline justify-center gap-x-3 rounded-xl border-2 px-3 py-3.5 transition',
                      active ? 'border-saffron bg-orange-50' : 'border-slate-200 bg-white hover:border-saffron/60',
                    )}
                  >
                    <span className="text-xl font-bold text-slate-900 sm:text-2xl">{formatRupees(seva.amount * qty)}</span>
                    <span className="font-medium text-slate-500">
                      {seva.label}
                      {qty > 1 && ` × ${qty}`}
                    </span>
                    {seva.popular && (
                      <span className="absolute -top-2.5 right-2 rounded-md bg-orange-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                        Popular
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => changeQuantity(seva.id, 1)}
                    aria-label={`Increase ${seva.label}`}
                    className="flex w-11 shrink-0 items-center justify-center rounded-xl border-2 border-slate-200 text-saffron transition hover:border-saffron sm:w-14"
                  >
                    <Plus className="h-4 w-4" strokeWidth={3} />
                  </button>
                </div>
              )
            })}
          </div>

          <div className="mt-5 rounded-2xl border-2 border-amber-200 bg-gradient-to-b from-amber-50 to-white p-4">
            <div className="flex items-center justify-center gap-2 border-b border-amber-200 pb-3 text-sm font-bold uppercase tracking-wider text-amber-800">
              <Crown className="h-4 w-4 text-amber-500" />
              Membership Seva Options
            </div>
            <div className="mt-3 space-y-2">
              {MEMBERSHIPS.map((m) => {
                const active = selection.kind === 'membership' && selection.amount === m.amount
                return (
                  <button
                    key={m.amount}
                    type="button"
                    onClick={() => selectMembership(m.amount)}
                    className={cn(
                      'flex w-full items-center justify-between gap-3 rounded-lg border-2 px-4 py-2.5 text-left font-semibold transition',
                      active
                        ? 'border-amber-500 bg-amber-100 text-amber-900'
                        : 'border-amber-100 bg-white text-slate-800 hover:border-amber-300',
                    )}
                  >
                    <span>{m.label}</span>
                    <span className="text-amber-700">{formatRupees(m.amount)}</span>
                  </button>
                )
              })}
            </div>
          </div>

          <input
            type="text"
            inputMode="numeric"
            value={customAmount}
            onChange={(e) => handleCustomChange(e.target.value)}
            placeholder={`Enter a custom amount of ${formatRupees(MIN_AMOUNT)} or more`}
            aria-label="Custom amount"
            className={cn(
              'mt-5 w-full rounded-xl border-2 px-4 py-3 text-center text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-saffron',
              selection.kind === 'custom' ? 'border-saffron' : 'border-slate-200',
            )}
          />

          {error && <p className="mt-3 text-center text-sm text-red-600">{error}</p>}

          <button
            type="button"
            onClick={handleDonateClick}
            className="mt-5 w-full rounded-xl bg-gradient-to-r from-saffron to-orange-500 py-4 text-lg font-bold text-white shadow-md transition hover:brightness-105"
          >
            Donate Now{donateAmount > 0 && ` · ${formatRupees(donateAmount)}`}
          </button>
          <p className="mt-4 text-center text-sm text-slate-500">Avail 80G tax exemption on your donation.</p>
        </div>
      </section>

      <DonateModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        amount={donateAmount}
        sevaName={SEVA_NAME}
        sevaType={sevaLabel}
        onSubmit={handleModalSubmit}
        isSubmitting={isSubmitting}
      />

      {blessings && (
        <BlessingsSuccessScreen
          amount={blessings.amount}
          receiptNumber={blessings.receiptNumber}
          campaignTitle={SEVA_NAME}
          donorInfo={blessings.donorInfo}
          onClose={() => setBlessings(null)}
        />
      )}
    </>
  )
}
